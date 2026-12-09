/**
 * TradeRouter — 交易路由 + 风控闸 + 落库 + 实盘对账
 *
 * 设计要点：
 * - 所有写操作（buy/sell/cancel/liquidate）在本类内串行，覆盖工具、HTTP 清仓、
 *   WebSocket 清仓三条入口；旧版只在工具插件里加锁，HTTP/WS 清仓可绕过。
 * - 实盘下单必须捕获券商委托号并落 pending；后台对账按委托号/股票+价格+数量回写状态。
 * - HTTP 超时/网络错误不盲目重试：先反查当日委托，仍未找到才抛"结果未知"。
 * - 模拟盘拒绝非正数数量、非整手买入、低于现价的限价买 / 高于现价的限价卖。
 * - 风控使用北京时间 + 法定节假日日历；每日实盘下单次数从 DB 持久化读取。
 */

import { EastMoneyTrader } from './eastmoney.js';
import { PaperTrader } from './paper.js';
import { TradeError } from './exceptions.js';
import {
  recordTradeWithLog,
  recordExecutionLog,
  fetchTrades,
  isConfigured,
  pendingLiveTrades,
  updateTradeByEntrustNo,
  countLiveOrdersBetween,
} from './trade-store.js';
import type { TradeRow } from '../data/stores.js';
import {
  beijingDateStr,
  beijingDayEndUtc,
  beijingDayStartUtc,
  isAshareTradingSession,
} from '../common/market-time.js';
import { getTradeDays } from '../common/trading-calendar.js';
import { normalizeStockSymbol, pureStockCode } from '../data/providers/direct/stock-symbol.js';
import { envBool, envEnum, envInt, envNumber } from '../common/config.js';

type Mode = 'paper' | 'live';

interface RiskConfig {
  tradeMode: Mode;
  liveTradeEnabled: boolean;
  maxPositionRatio: number;
  maxOrderAmount: number;
  /** 实盘是否仅允许在 A 股交易时段下单（默认 true） */
  liveSessionOnly: boolean;
  /** 实盘每日下单次数上限（默认 20） */
  maxLiveOrdersPerDay: number;
}

function loadConfig(): RiskConfig {
  return {
    tradeMode: envEnum('TRADE_MODE', ['paper', 'live'] as const, 'paper'),
    liveTradeEnabled: envBool('LIVE_TRADE_ENABLED', false),
    maxPositionRatio: envNumber('MAX_POSITION_RATIO', 0.3, { min: 0, max: 1 }),
    maxOrderAmount: envNumber('MAX_ORDER_AMOUNT', 100_000, { min: 1 }),
    liveSessionOnly: envBool('LIVE_TRADE_SESSION_ONLY', true),
    maxLiveOrdersPerDay: envInt('MAX_LIVE_ORDERS_PER_DAY', 20, { min: 1 }),
  };
}

/** 当年日历是否完整（缺失年份会退化为仅排除周末，需在启动日志中提示） */
export function calendarCoverageWarning(now: Date = new Date()): string | null {
  const year = Number(beijingDateStr(now).slice(0, 4));
  const days = getTradeDays(year);
  return days.calendarComplete
    ? null
    : `交易日历未录入 ${year} 年节假日，当前仅按周末判断交易时段；请更新 src/common/trading-calendar.ts 后重启`;
}

function mapEntrustStatus(raw: string): 'pending' | 'filled' | 'cancelled' | 'rejected' {
  if (/撤/.test(raw)) return 'cancelled';
  if (/拒|废/.test(raw)) return 'rejected';
  if (/已成|成交|完成|部成/.test(raw)) return 'filled';
  return 'pending';
}

export class TradeRouter {
  private static instance: TradeRouter | null = null;
  private paper: PaperTrader;
  private cfg: RiskConfig;
  private initialized = false;
  /** 写操作串行链：buy/sell/cancel/liquidate 共用 */
  private writeQueue: Promise<unknown> = Promise.resolve();
  /** 短期重复下单保护：side:code:price:amount -> 提交时间 */
  private recentLiveOrders = new Map<string, number>();
  private liveOrderCount = new Map<string, number>();
  private reconciler: ReturnType<typeof setInterval> | null = null;

  private constructor() {
    this.cfg = loadConfig();
    this.paper = new PaperTrader();
    const liveTag = this.isLiveReady() ? '⚠️实盘已就绪(真金白银)' : '实盘未就绪';
    const calendarWarning = calendarCoverageWarning();
    if (calendarWarning) console.warn('[TradeRouter] ' + calendarWarning);
    console.log(`[TradeRouter] 模式=${this.cfg.tradeMode} ${liveTag} 实盘时段限制=${this.cfg.liveSessionOnly} 每日上限=${this.cfg.maxLiveOrdersPerDay}`);
  }

  static async getInstance(): Promise<TradeRouter> {
    if (!TradeRouter.instance) TradeRouter.instance = new TradeRouter();
    await TradeRouter.instance.ensureInit();
    return TradeRouter.instance;
  }

  /** 首次使用时从 trades 表重放 PaperTrader 持仓，并启动实盘对账 */
  private async ensureInit(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    if (isConfigured()) {
      try {
        const records = await fetchTrades('paper');
        if (records.length > 0) {
          this.paper.replay(records.map((r) => ({
            stockCode: r.stock_code,
            stockName: r.stock_name,
            bsType: r.bs_type,
            price: r.price,
            amount: r.amount,
            cost: r.cost,
            createdAt: r.created_at,
          })));
        }
      } catch (err) {
        console.error('[TradeRouter] 重放交易记录失败:', (err as Error).message);
      }
    }
    if (this.isLiveReady()) this.startReconciler();
  }

  getMode(): Mode {
    return this.cfg.tradeMode;
  }

  /** 实盘是否真正可用：TRADE_MODE=live 且 LIVE_TRADE_ENABLED=true */
  isLiveReady(): boolean {
    return this.cfg.tradeMode === 'live' && this.cfg.liveTradeEnabled;
  }

  /** 写操作串行锁（工具 / HTTP / WS 共用） */
  private withWriteLock<T>(fn: () => Promise<T>): Promise<T> {
    const prev = this.writeQueue.catch(() => undefined);
    let release!: () => void;
    this.writeQueue = new Promise<void>((resolve) => { release = resolve; });
    return prev.then(fn).finally(() => release()) as Promise<T>;
  }

  private todayKey(): string {
    return beijingDateStr();
  }

  /** 持久化的当日实盘下单次数（重启不丢），内存 Map 作为 DB 失败兜底 */
  private todayOrderCount(): number {
    const key = this.todayKey();
    const dayStart = beijingDayStartUtc(key);
    const dayEnd = beijingDayEndUtc(key);
    let dbCount = 0;
    if (dayStart && dayEnd) {
      try { dbCount = countLiveOrdersBetween(dayStart, dayEnd); } catch { /* ignore */ }
    }
    return Math.max(dbCount, this.liveOrderCount.get(key) ?? 0);
  }

  private bumpLiveOrderCount(): void {
    const key = this.todayKey();
    this.liveOrderCount.set(key, (this.liveOrderCount.get(key) ?? 0) + 1);
  }

  private duplicateLiveOrder(side: 'buy' | 'sell', code: string, price: number, amount: number): void {
    const key = `${side}:${code}:${price.toFixed(3)}:${amount}`;
    const now = Date.now();
    for (const [k, ts] of this.recentLiveOrders) {
      if (now - ts > 120_000) this.recentLiveOrders.delete(k);
    }
    const last = this.recentLiveOrders.get(key);
    if (last && now - last < 120_000) {
      throw new TradeError(`重复下单被拦截：${key} 在 2 分钟内已提交（防止超时重试造成双单）`);
    }
    this.recentLiveOrders.set(key, now);
  }

  /** 风控状态自检（供 trader_mode 工具/API） */
  status() {
    const liveReady = this.isLiveReady();
    const inSession = isAshareTradingSession();
    return {
      mode: this.cfg.tradeMode,
      liveReady,
      maxPositionRatio: this.cfg.maxPositionRatio,
      maxOrderAmount: this.cfg.maxOrderAmount,
      storeConfigured: isConfigured(),
      inTradingSession: inSession,
      liveSessionOnly: this.cfg.liveSessionOnly,
      liveOrdersToday: this.todayOrderCount(),
      maxLiveOrdersPerDay: this.cfg.maxLiveOrdersPerDay,
      calendarWarning: calendarCoverageWarning(),
      warning: liveReady
        ? '⚠️ 实盘模式已就绪：下单将提交真实委托！无人工审批，风险由交易时段/ST/涨跌停/仓位/金额/每日次数前置约束。'
        : undefined,
    };
  }

  async getBalance() {
    return this.isLiveReady()
      ? (await EastMoneyTrader.getInstance()).getBalance()
      : this.paper.getBalance();
  }

  /**
   * 按指定账户查询资金/持仓（只读）。
   *
   * 与 getBalance() 不同：它显式区分 paper/live，不受 TRADE_MODE 影响——
   * 手机端「真实账户」页签用于查看资金账号，即使当前是模拟盘也应能查询。
   */
  async getBalanceFor(mode: Mode) {
    return mode === 'live'
      ? (await EastMoneyTrader.getInstance()).getBalance()
      : this.paper.getBalance();
  }

  async getPositionFor(mode: Mode) {
    return mode === 'live'
      ? (await EastMoneyTrader.getInstance()).getPosition()
      : this.paper.getPosition();
  }

  async getPosition() {
    return this.isLiveReady()
      ? (await EastMoneyTrader.getInstance()).getPosition()
      : this.paper.getPosition();
  }

  async getEntrust() {
    return this.isLiveReady()
      ? (await EastMoneyTrader.getInstance()).getEntrust()
      : this.paper.getEntrust();
  }

  async getCurrentDeal() {
    return this.isLiveReady()
      ? (await EastMoneyTrader.getInstance()).getCurrentDeal()
      : this.paper.getCurrentDeal();
  }

  async getQuotePrice(stockCode: string): Promise<number> {
    return this.paper.getQuotePrice(stockCode);
  }

  /** 对外入口：所有写操作串行，避免心跳/对话/APP 并发重复下单 */
  async buy(stockCode: string, price: number, amount: number, strategyTag = 'manual', reason = ''): Promise<string> {
    return this.withWriteLock(() => this.buyInternal(stockCode, price, amount, strategyTag, reason));
  }

  async sell(stockCode: string, price: number, amount: number, strategyTag = 'manual', reason = ''): Promise<string> {
    return this.withWriteLock(() => this.sellInternal(stockCode, price, amount, strategyTag, reason));
  }

  private normalizeCode(stockCode: string): string {
    const code = normalizeStockSymbol(stockCode);
    if (!/^(sh|sz|bj)\d{6}$/.test(code)) {
      throw new TradeError(`非法股票代码：${stockCode}（应为 6 位 A 股/北交所代码）`);
    }
    return code;
  }

  private validateOrder(price: number, amount: number, side: 'buy' | 'sell'): void {
    if (!Number.isFinite(price) || price < 0) throw new TradeError('价格不能为负数');
    if (price > 1_000_000) throw new TradeError('价格异常（超过 100 万）');
    if (!Number.isInteger(amount) || amount <= 0) throw new TradeError('数量必须为正整数');
    if (side === 'buy' && amount % 100 !== 0) throw new TradeError('买入数量必须是 100 的整数倍');
  }

  /** 市价单（price=0）在模拟盘用实时价；实盘必须显式限价 */
  private async resolvePrice(code: string, price: number, side: 'buy' | 'sell'): Promise<number> {
    if (price > 0) return price;
    if (this.isLiveReady()) throw new TradeError('实盘下单必须提供明确的限价（price=0 仅模拟盘可用）');
    const quote = await this.paper.getQuotePrice(code);
    if (!Number.isFinite(quote) || quote <= 0) throw new TradeError('无法获取实时行情，禁止以 0 元价格下单');
    return quote;
  }

  private async buyInternal(stockCode: string, price: number, amount: number, strategyTag: string, reason: string): Promise<string> {
    const code = this.normalizeCode(stockCode);
    const reasonSection = reason.trim() ? `原因：${reason.trim()}。` : '';
    try {
      this.validateOrder(price, amount, 'buy');
      const effectivePrice = await this.resolvePrice(code, price, 'buy');
      await this.checkOrderRisk(code, effectivePrice, amount, 'buy');

      if (this.isLiveReady()) {
        await this.checkLiveOrderRisk(code, effectivePrice, amount, 'buy');
        this.duplicateLiveOrder('buy', code, effectivePrice, amount);
        const trader = await EastMoneyTrader.getInstance();
        const entrustNo = await trader.buy(code, effectivePrice, amount);
        this.bumpLiveOrderCount();

        const total = effectivePrice * amount;
        const p = await recordTradeWithLog(
          {
            mode: 'live', stockCode: code, stockName: '', bsType: 'buy', price: effectivePrice,
            amount, cost: 0, total, status: 'pending', entrustNo, strategyTag, pnl: 0,
            note: entrustNo ? '' : '券商未返回委托号，待对账匹配',
          },
          {
            mode: 'live', title: `提交买入委托 ${code}`,
            description: `以 ${effectivePrice.toFixed(2)} 元买入 ${amount} 股，策略标签：${strategyTag}。${reasonSection}委托号：${entrustNo || '未返回'}，状态 pending，待对账。`,
            status: 'pending', logType: 'trade', strategyTag,
          },
        );
        this.scheduleReconcile();
        return `⚠️实盘买入委托已提交（pending，待成交确认）：${code}，价格 ${effectivePrice}，数量 ${amount}，委托号 ${entrustNo || '(券商未返回)'}${p.ok ? '' : `\n⚠️警告：${p.error}`}`;
      }

      const res = await this.paper.buy(code, price, amount);
      if (res.status !== 'filled') throw new TradeError(`模拟盘买入失败：${res.reason || '未知原因'}`);
      const p = await recordTradeWithLog(
        {
          mode: 'paper', stockCode: code, stockName: res.stockName ?? '', bsType: 'buy',
          price: res.fillPrice, amount, cost: res.cost, total: res.fillPrice * amount,
          status: 'filled', entrustNo: res.entrustNo, strategyTag, pnl: 0,
        },
        {
          mode: 'paper', title: `买入 ${res.stockName ?? code}(${code})`,
          description: `以 ${res.fillPrice.toFixed(2)} 元买入 ${amount} 股，手续费 ${res.cost}，策略标签：${strategyTag}。${reasonSection}`,
          status: 'success', logType: 'trade', strategyTag,
        },
      );
      const warn = p.ok ? '' : `\n⚠️警告：交易已成交但记录未落库（${p.error}）`;
      return `模拟盘买入成交：${code}，价格 ${res.fillPrice}，数量 ${amount}，委托号 ${res.entrustNo}${warn}`;
    } catch (err) {
      const msg = err instanceof TradeError ? err.message : String(err);
      await recordExecutionLog({
        mode: this.cfg.tradeMode,
        title: `买入 ${code} 被拦截`,
        description: `${msg}${reasonSection ? ' ' + reasonSection : ''}`,
        status: 'failure', logType: 'risk_control', strategyTag,
      });
      throw err;
    }
  }

  private async sellInternal(stockCode: string, price: number, amount: number, strategyTag: string, reason: string): Promise<string> {
    const code = this.normalizeCode(stockCode);
    const reasonSection = reason.trim() ? `原因：${reason.trim()}。` : '';
    try {
      this.validateOrder(price, amount, 'sell');
      const effectivePrice = await this.resolvePrice(code, price, 'sell');
      await this.checkOrderRisk(code, effectivePrice, amount, 'sell');

      if (this.isLiveReady()) {
        await this.checkLiveOrderRisk(code, effectivePrice, amount, 'sell');
        this.duplicateLiveOrder('sell', code, effectivePrice, amount);
        const trader = await EastMoneyTrader.getInstance();
        const entrustNo = await trader.sell(code, effectivePrice, amount);
        this.bumpLiveOrderCount();

        const total = effectivePrice * amount;
        const p = await recordTradeWithLog(
          {
            mode: 'live', stockCode: code, stockName: '', bsType: 'sell', price: effectivePrice,
            amount, cost: 0, total, status: 'pending', entrustNo, strategyTag, pnl: 0,
            note: entrustNo ? '' : '券商未返回委托号，待对账匹配',
          },
          {
            mode: 'live', title: `提交卖出委托 ${code}`,
            description: `以 ${effectivePrice.toFixed(2)} 元卖出 ${amount} 股，策略标签：${strategyTag}。${reasonSection}委托号：${entrustNo || '未返回'}，状态 pending，待对账。`,
            status: 'pending', logType: 'trade', strategyTag,
          },
        );
        this.scheduleReconcile();
        return `⚠️实盘卖出委托已提交（pending，待成交确认）：${code}，价格 ${effectivePrice}，数量 ${amount}，委托号 ${entrustNo || '(券商未返回)'}${p.ok ? '' : `\n⚠️警告：${p.error}`}`;
      }

      const res = await this.paper.sell(code, price, amount);
      if (res.status !== 'filled') throw new TradeError(`模拟盘卖出失败：${res.reason || '持仓不足或 T+1 限制'}`);
      const pnl = res.pnl ?? this.paper.computePnl(code, res.fillPrice, amount);
      const p = await recordTradeWithLog(
        {
          mode: 'paper', stockCode: code, stockName: res.stockName ?? '', bsType: 'sell',
          price: res.fillPrice, amount, cost: res.cost, total: res.fillPrice * amount,
          status: 'filled', entrustNo: res.entrustNo, strategyTag, pnl,
        },
        {
          mode: 'paper', title: `卖出 ${res.stockName ?? code}(${code})`,
          description: `以 ${res.fillPrice.toFixed(2)} 元卖出 ${amount} 股，盈亏 ${pnl.toFixed(2)}，手续费 ${res.cost}，策略标签：${strategyTag}。${reasonSection}`,
          status: 'success', logType: 'trade', strategyTag,
        },
      );
      const warn = p.ok ? '' : `\n⚠️警告：交易已成交但记录未落库（${p.error}）`;
      return `模拟盘卖出成交：${code}，价格 ${res.fillPrice}，数量 ${amount}，委托号 ${res.entrustNo}，盈亏 ${pnl}${warn}`;
    } catch (err) {
      const msg = err instanceof TradeError ? err.message : String(err);
      await recordExecutionLog({
        mode: this.cfg.tradeMode,
        title: `卖出 ${code} 被拦截`,
        description: `${msg}${reasonSection ? ' ' + reasonSection : ''}`,
        status: 'failure', logType: 'risk_control', strategyTag,
      });
      throw err;
    }
  }

  /**
   * 一键清仓：遍历真实账户持仓，逐只提交卖出委托。
   * 保留交易时段闸 + T+1 + 涨跌停；跳过 AI 防失控用的金额/次数/ST（用户主动全卖）。
   */
  async liquidate(reason = '一键清仓'): Promise<{
    liquidated: { stockCode: string; stockName: string; amount: number; price: number; status: string }[];
    failed: { stockCode: string; error: string }[];
    skipped: { stockCode: string; reason: string }[];
    submitted: number;
  }> {
    return this.withWriteLock(async () => {
      if (!this.isLiveReady()) throw new TradeError('清仓仅支持真实账户（实盘模式未就绪）');
      if (!isAshareTradingSession()) {
        throw new TradeError('当前非 A 股交易时段或非交易日，禁止清仓');
      }
      const trader = await EastMoneyTrader.getInstance();
      const positions = await trader.getPosition();
      const liquidated: { stockCode: string; stockName: string; amount: number; price: number; status: string }[] = [];
      const failed: { stockCode: string; error: string }[] = [];
      const skipped: { stockCode: string; reason: string }[] = [];

      for (const p of positions) {
        if (p.currentAmount <= 0) continue;
        if (p.enableAmount <= 0) {
          skipped.push({ stockCode: p.stockCode, reason: '可用数量为0（T+1 当日买入不可卖）' });
          continue;
        }
        const code = this.normalizeCode(p.stockCode);
        const price = p.lastPrice > 0 ? p.lastPrice : p.costPrice;
        if (!Number.isFinite(price) || price <= 0) {
          failed.push({ stockCode: code, error: '无有效行情价，拒绝 0 元卖出' });
          continue;
        }
        try {
          const entrustNo = await trader.sell(code, price, p.enableAmount);
          this.bumpLiveOrderCount();
          await recordTradeWithLog(
            {
              mode: 'live', stockCode: code, stockName: p.stockName, bsType: 'sell',
              price, amount: p.enableAmount, cost: 0, total: price * p.enableAmount,
              status: 'pending', entrustNo, strategyTag: 'liquidate', pnl: 0,
              note: entrustNo ? '' : '券商未返回委托号，待对账匹配',
            },
            {
              mode: 'live', title: `清仓卖出 ${p.stockName}(${code})`,
              description: `一键清仓：卖出 ${p.enableAmount} 股 @ ${price.toFixed(2)}，委托号 ${entrustNo || '未返回'}，待对账。${reason}`,
              status: 'pending', logType: 'trade', strategyTag: 'liquidate',
            },
          );
          liquidated.push({ stockCode: code, stockName: p.stockName, amount: p.enableAmount, price, status: 'pending' });
        } catch (err) {
          const msg = err instanceof TradeError ? err.message : String(err);
          await recordExecutionLog({
            mode: 'live', title: `清仓失败 ${p.stockName}(${code})`,
            description: `一键清仓卖出失败：${msg}`, status: 'failure', logType: 'risk_control', strategyTag: 'liquidate',
          });
          failed.push({ stockCode: code, error: msg });
        }
      }
      if (liquidated.length) this.scheduleReconcile();
      return { liquidated, failed, skipped, submitted: liquidated.length };
    });
  }

  async cancelEntrust(entrustNo: string): Promise<boolean> {
    return this.withWriteLock(async () => {
      if (this.isLiveReady()) {
        const trader = await EastMoneyTrader.getInstance();
        const ok = await trader.cancelEntrust(entrustNo);
        if (ok) {
          await updateTradeByEntrustNo(entrustNo, { status: 'cancelled', note: '用户撤单' });
          await recordExecutionLog({
            mode: 'live', title: `撤销委托 ${entrustNo}`, description: '撤单成功', status: 'success', logType: 'trade',
          });
        }
        return ok;
      }
      return this.paper.cancelEntrust(entrustNo);
    });
  }

  // ===== 风控 =====

  /** 单笔金额 + 单票仓位风控 */
  private async checkOrderRisk(stockCode: string, price: number, amount: number, bs: 'buy' | 'sell') {
    if (!isAshareTradingSession()) {
      throw new TradeError('当前非 A 股交易时段或非交易日，禁止下单');
    }
    const orderAmount = price * amount;
    if (!Number.isFinite(orderAmount) || orderAmount <= 0) throw new TradeError('订单金额非法');
    if (orderAmount > this.cfg.maxOrderAmount) {
      throw new TradeError(`单笔金额 ${orderAmount.toFixed(2)} 超过上限 ${this.cfg.maxOrderAmount}`);
    }
    if (bs === 'buy') {
      const balance = this.isLiveReady()
        ? await (await EastMoneyTrader.getInstance()).getBalance()
        : await this.paper.getBalance();
      const totalAsset = balance[0]?.assetBalance || 0;
      if (totalAsset > 0) {
        const positions = this.isLiveReady()
          ? await (await EastMoneyTrader.getInstance()).getPosition()
          : await this.paper.getPosition();
        const existing = positions.find((p) => pureStockCode(p.stockCode) === pureStockCode(stockCode));
        const heldValue = existing ? existing.marketValue : 0;
        const ratio = (heldValue + orderAmount) / totalAsset;
        if (ratio > this.cfg.maxPositionRatio) {
          throw new TradeError(`下单后 ${stockCode} 仓位占比 ${(ratio * 100).toFixed(1)}% 超过上限 ${this.cfg.maxPositionRatio * 100}%`);
        }
      }
    }
  }

  /**
   * 实盘专属风控：交易时段、每日次数、限价、ST、涨跌停、可用持仓。
   */
  private async checkLiveOrderRisk(stockCode: string, price: number, amount: number, bs: 'buy' | 'sell') {
    if (this.cfg.liveSessionOnly && !isAshareTradingSession()) {
      throw new TradeError('实盘下单仅允许在 A 股交易日 09:25-11:30 / 13:00-15:00 内执行');
    }
    if (this.todayOrderCount() >= this.cfg.maxLiveOrdersPerDay) {
      throw new TradeError(`今日实盘下单次数已达上限 ${this.cfg.maxLiveOrdersPerDay}，拒绝继续下单（防失控）`);
    }
    if (!Number.isFinite(price) || price <= 0) {
      throw new TradeError('实盘下单必须提供明确的限价（price=0 仅模拟盘可用）');
    }

    const trader = await EastMoneyTrader.getInstance();
    const info = await (trader as unknown as {
      getStockInfo(code: string): Promise<{ Name: string; MaxPrice: number; MinPrice: number }>;
    }).getStockInfo(stockCode);

    const name = String(info?.Name ?? '');
    if (name.includes('ST') || name.includes('退')) {
      throw new TradeError(`实盘禁止交易 ST/退市股票：${name}(${stockCode})`);
    }
    if (!Number.isFinite(info.MaxPrice) || !Number.isFinite(info.MinPrice)) {
      throw new TradeError(`无法获取 ${stockCode} 涨跌停价，拒绝实盘下单`);
    }

    if (bs === 'buy') {
      if (price >= info.MaxPrice) {
        throw new TradeError(`${stockCode} 买入价 ${price} 已达涨停价 ${info.MaxPrice}（封死涨停无法买入）`);
      }
      if (price < info.MinPrice) {
        throw new TradeError(`${stockCode} 买入价 ${price} 低于跌停价 ${info.MinPrice}（价格非法）`);
      }
    } else {
      if (price <= info.MinPrice) {
        throw new TradeError(`${stockCode} 卖出价 ${price} 已达跌停价 ${info.MinPrice}（封死跌停无法卖出）`);
      }
      if (price > info.MaxPrice) {
        throw new TradeError(`${stockCode} 卖出价 ${price} 超过涨停价 ${info.MaxPrice}（价格非法）`);
      }
      const positions = await trader.getPosition();
      const pos = positions.find((p) => pureStockCode(p.stockCode) === pureStockCode(stockCode));
      const available = pos?.enableAmount ?? 0;
      if (available < amount) {
        throw new TradeError(`${stockCode} 可用持仓 ${available} 股不足，无法卖出 ${amount} 股（含 T+1 限制）`);
      }
    }
  }

  // ===== 实盘对账 =====

  private scheduleReconcile(): void {
    if (!this.isLiveReady()) return;
    setTimeout(() => { void this.reconcile().catch((e) => console.warn('[TradeRouter] 对账失败:', (e as Error).message)); }, 3000).unref?.();
  }

  private startReconciler(): void {
    if (this.reconciler || !this.isLiveReady()) return;
    this.reconciler = setInterval(() => {
      void this.reconcile().catch((e) => console.warn('[TradeRouter] 定时对账失败:', (e as Error).message));
    }, 60_000);
    this.reconciler.unref?.();
    console.log('[TradeRouter] 实盘委托对账已启动（60s）');
  }

  /**
   * 拉取当日委托，把交易记录中 pending 的实盘单回写为 filled/cancelled/rejected。
   * 委托号缺失的单，按 股票+价格+数量+方向 匹配（券商返回无委托号时的兜底）。
   */
  async reconcile(): Promise<{ checked: number; updated: number }> {
    if (!this.isLiveReady()) throw new TradeError('实盘模式未就绪，无法对账');
    const pending = await pendingLiveTrades();
    if (pending.length === 0) return { checked: 0, updated: 0 };

    const trader = await EastMoneyTrader.getInstance();
    const entrusts = await trader.getEntrust();
    let updated = 0;

    for (const row of pending) {
      let matched = row.entrust_no
        ? entrusts.find((e) => String(e.entrustNo) === String(row.entrust_no))
        : undefined;
      if (!matched) {
        matched = entrusts.find((e) =>
          pureStockCode(e.stockCode) === pureStockCode(row.stock_code) &&
          (e.mmlb ? e.mmlb.includes(row.bs_type === 'buy' ? 'B' : 'S') : e.bsType === row.bs_type) &&
          e.entrustAmount === row.amount &&
          Math.abs(e.entrustPrice - row.price) < 0.001,
        );
      }
      if (!matched) continue;
      const status = mapEntrustStatus(String(matched.entrustStatus ?? ''));
      if (status === 'pending') continue;

      const ok = row.entrust_no
        ? await updateTradeByEntrustNo(row.entrust_no, { status, note: `对账：${matched.entrustStatus}` })
        : false;
      if (!ok) {
        const { getDatabase } = await import('../data/db.js');
        try {
          getDatabase()
            .prepare("UPDATE trades SET status = ?, price = COALESCE(?, price), note = ? WHERE id = ? AND status = 'pending'")
            .run(status, matched.entrustPrice || null, `对账：${matched.entrustStatus}`, row.id);
        } catch { /* ignore */ }
      }
      await recordExecutionLog({
        mode: 'live',
        title: `委托对账 ${row.stock_code}(${row.entrust_no || row.id})`,
        description: `委托状态 ${matched.entrustStatus} → ${status}`,
        status: status === 'filled' ? 'success' : status === 'rejected' ? 'failure' : 'pending',
        logType: 'system',
      });
      updated += 1;
    }
    if (updated) console.log(`[TradeRouter] 对账完成：pending=${pending.length}, 更新=${updated}`);
    return { checked: pending.length, updated };
  }
}
