/**
 * 单用户数据仓库（全部落 ~/.hotwave/data/hotwave.db）
 *
 * 单用户表结构（无 user_id）：
 * trades / execution_logs / heartbeat_reports / monitor_alerts / watchlist / chat_messages / devices
 */

import crypto from 'node:crypto';
import { getDatabase } from './db.js';

// ============== 通用类型 ==============

export interface TradeRecordInput {
  mode: 'paper' | 'live';
  stockCode: string;
  stockName?: string;
  bsType: 'buy' | 'sell';
  price: number;
  amount: number;
  cost: number;
  total: number;
  status: 'pending' | 'filled' | 'cancelled' | 'rejected';
  entrustNo: string;
  strategyTag?: string;
  pnl?: number;
  note?: string;
}

export interface ExecutionLogInput {
  mode: 'paper' | 'live';
  title: string;
  description?: string;
  status?: 'success' | 'failure' | 'pending' | 'skipped';
  logType?: 'trade' | 'risk_control' | 'system' | 'alert';
  tradeId?: number;
  strategyTag?: string;
}

export interface HeartbeatReportOpts {
  source?: 'heartbeat' | 'alert' | 'schedule' | 'error';
  symbol?: string;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  cost?: number;
  triggerReason?: string;
}

export type TradeRow = {
  id: number;
  mode: string;
  stock_code: string;
  stock_name: string;
  bs_type: string;
  price: number;
  amount: number;
  cost: number;
  total: number;
  status: string;
  entrust_no: string;
  strategy_tag: string;
  pnl: number;
  note: string;
  created_at: string;
};

export type ExecutionLogRow = {
  id: number;
  mode: string;
  title: string;
  description: string;
  status: string;
  log_type: string;
  trade_id: number | null;
  strategy_tag: string;
  created_at: string;
};

export type HeartbeatReportRow = {
  id: number;
  run_id: string | null;
  content: string;
  source: string;
  symbol: string | null;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cost: number;
  trigger_reason: string | null;
  created_at: string;
};

export type WatchlistRow = {
  id: number;
  symbol: string;
  name: string;
  market: string;
  type: string;
  note: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type ChatRow = {
  id: number;
  agent_id: string;
  role: 'user' | 'assistant';
  content: string;
  context: string | null;
  attachments: string | null;
  error_message: string | null;
  run_id: string | null;
  created_at: string;
};

export type DeviceRow = {
  id: number;
  device_id: string;
  role: 'mobile' | 'desktop';
  name: string;
  platform: string;
  secret_hash: string;
  created_at: string;
  last_seen_at: string | null;
  revoked_at: string | null;
};

function pageArgs(page = 1, pageSize = 50): { limit: number; offset: number } {
  const size = Math.max(1, Math.min(Number(pageSize) || 50, 200));
  const p = Math.max(1, Number(page) || 1);
  return { limit: size, offset: (p - 1) * size };
}

// ============== 交易记录 ==============

export class TradeStore {
  recordTrade(t: TradeRecordInput): { ok: boolean; row?: TradeRow; error?: string } {
    try {
      const db = getDatabase();
      const stmt = db.prepare(
        `INSERT INTO trades
         (mode, stock_code, stock_name, bs_type, price, amount, cost, total, status, entrust_no, strategy_tag, pnl, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const info = stmt.run(
        t.mode, t.stockCode, t.stockName ?? '', t.bsType, t.price, t.amount,
        t.cost, t.total, t.status, t.entrustNo, t.strategyTag ?? '', t.pnl ?? 0, t.note ?? '',
      );
      const row = db.prepare('SELECT * FROM trades WHERE id = ?').get(Number(info.lastInsertRowid)) as TradeRow;
      return { ok: true, row };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }

  recordExecutionLog(l: ExecutionLogInput): { ok: boolean; error?: string } {
    try {
      getDatabase()
        .prepare(
          `INSERT INTO execution_logs (mode, title, description, status, log_type, trade_id, strategy_tag)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          l.mode, l.title, l.description ?? '', l.status ?? 'pending',
          l.logType ?? 'system', l.tradeId ?? null, l.strategyTag ?? '',
        );
      return { ok: true };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }

  /**
   * 成交记录 + 执行日志同一事务写入。
   * 旧实现两次独立 INSERT：进程在中间崩溃会出现"有成交无日志"或反之。
   */
  recordTradeWithLog(
    t: TradeRecordInput,
    log: ExecutionLogInput,
  ): { ok: boolean; row?: TradeRow; error?: string } {
    const db = getDatabase();
    try {
      let row: TradeRow | undefined;
      const tx = db.transaction(() => {
        const info = db.prepare(
          `INSERT INTO trades
           (mode, stock_code, stock_name, bs_type, price, amount, cost, total, status, entrust_no, strategy_tag, pnl, note)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          t.mode, t.stockCode, t.stockName ?? '', t.bsType, t.price, t.amount,
          t.cost, t.total, t.status, t.entrustNo, t.strategyTag ?? '', t.pnl ?? 0, t.note ?? '',
        );
        row = db.prepare('SELECT * FROM trades WHERE id = ?').get(Number(info.lastInsertRowid)) as TradeRow;
        db.prepare(
          `INSERT INTO execution_logs (mode, title, description, status, log_type, trade_id, strategy_tag)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          log.mode, log.title, log.description ?? '', log.status ?? 'pending',
          log.logType ?? 'system', row.id, log.strategyTag ?? '',
        );
      });
      tx();
      return { ok: true, row };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }

  /** 实盘 pending 对账用：按委托号回写状态/价格/数量 */
  updateTradeByEntrustNo(
    entrustNo: string,
    patch: { status: 'pending' | 'filled' | 'cancelled' | 'rejected'; price?: number; amount?: number; pnl?: number; note?: string },
  ): boolean {
    if (!entrustNo) return false;
    try {
      const info = getDatabase()
        .prepare(
          `UPDATE trades
             SET status = ?,
                 price = COALESCE(?, price),
                 amount = COALESCE(?, amount),
                 pnl = COALESCE(?, pnl),
                 note = COALESCE(?, note)
           WHERE entrust_no = ? AND mode = 'live' AND status = 'pending'`,
        )
        .run(patch.status, patch.price ?? null, patch.amount ?? null, patch.pnl ?? null, patch.note ?? null, entrustNo);
      return info.changes > 0;
    } catch {
      return false;
    }
  }

  /** 委托号缺失时的兜底回写（按 pending 行 id） */
  updateTradeById(
    id: number,
    patch: { status: 'pending' | 'filled' | 'cancelled' | 'rejected'; price?: number; amount?: number; pnl?: number; note?: string },
  ): boolean {
    if (!id) return false;
    try {
      const info = getDatabase()
        .prepare(
          `UPDATE trades
             SET status = ?,
                 price = COALESCE(?, price),
                 amount = COALESCE(?, amount),
                 pnl = COALESCE(?, pnl),
                 note = COALESCE(?, note)
           WHERE id = ? AND mode = 'live' AND status = 'pending'`,
        )
        .run(patch.status, patch.price ?? null, patch.amount ?? null, patch.pnl ?? null, patch.note ?? null, id);
      return info.changes > 0;
    } catch {
      return false;
    }
  }

  listPendingLiveTrades(limit = 200): TradeRow[] {
    return getDatabase()
      .prepare("SELECT * FROM trades WHERE mode = 'live' AND status = 'pending' ORDER BY id DESC LIMIT ?")
      .all(Math.max(1, Math.min(limit, 500))) as TradeRow[];
  }

  /** 指定 UTC 区间内实盘下单次数（每日次数上限持久化，重启不丢） */
  countLiveOrdersBetween(startUtc: string, endUtc: string): number {
    const row = getDatabase()
      .prepare("SELECT COUNT(*) c FROM trades WHERE mode = 'live' AND created_at >= ? AND created_at < ?")
      .get(startUtc, endUtc) as { c: number };
    return row?.c ?? 0;
  }

  fetchTrades(mode: 'paper' | 'live', page = 1, pageSize = 50): TradeRow[] {
    return getDatabase()
      .prepare('SELECT * FROM trades WHERE mode = ? ORDER BY id ASC LIMIT ? OFFSET ?')
      .all(mode, pageArgs(page, pageSize).limit, pageArgs(page, pageSize).offset) as TradeRow[];
  }

  listTrades(mode?: string, page = 1, pageSize = 50): TradeRow[] {
    const { limit, offset } = pageArgs(page, pageSize);
    if (mode) {
      return getDatabase()
        .prepare('SELECT * FROM trades WHERE mode = ? ORDER BY id DESC LIMIT ? OFFSET ?')
        .all(mode, limit, offset) as TradeRow[];
    }
    return getDatabase()
      .prepare('SELECT * FROM trades ORDER BY id DESC LIMIT ? OFFSET ?')
      .all(limit, offset) as TradeRow[];
  }

  countTrades(mode?: string): number {
    const row = mode
      ? (getDatabase().prepare('SELECT COUNT(*) c FROM trades WHERE mode = ?').get(mode) as { c: number })
      : (getDatabase().prepare('SELECT COUNT(*) c FROM trades').get() as { c: number });
    return row?.c ?? 0;
  }

  /** 汇总：笔数 / 盈亏 / 胜率 / 成交额 / 策略维度 */
  statsDetailed(mode?: string): {
    totalCount: number;
    buyCount: number;
    sellCount: number;
    winRate: number;
    totalPnl: number;
    totalAmount: number;
    byStrategy: Array<{ strategyTag: string; count: number; pnl: number }>;
  } {
    const db = getDatabase();
    const where = mode ? 'WHERE mode = ?' : '';
    const arg = mode ? [mode] : [];
    const row = db
      .prepare(
        `SELECT COUNT(*) AS totalCount,
                SUM(CASE WHEN bs_type = 'buy' THEN 1 ELSE 0 END) AS buyCount,
                SUM(CASE WHEN bs_type = 'sell' THEN 1 ELSE 0 END) AS sellCount,
                SUM(CASE WHEN bs_type = 'sell' AND pnl > 0 THEN 1 ELSE 0 END) AS wins,
                COALESCE(SUM(CASE WHEN bs_type = 'sell' THEN pnl ELSE 0 END), 0) AS totalPnl,
                COALESCE(SUM(total), 0) AS totalAmount
           FROM trades ${where}`,
      )
      .get(...arg) as any;
    const sells = Number(row?.sellCount ?? 0);
    const wins = Number(row?.wins ?? 0);
    const byStrategy = db
      .prepare(
        `SELECT strategy_tag AS strategyTag, COUNT(*) AS count, COALESCE(SUM(pnl), 0) AS pnl
           FROM trades ${where}
          GROUP BY strategy_tag
          ORDER BY count DESC`,
      )
      .all(...arg) as any[];
    return {
      totalCount: Number(row?.totalCount ?? 0),
      buyCount: Number(row?.buyCount ?? 0),
      sellCount: sells,
      winRate: sells ? Math.round((wins / sells) * 1000) / 10 : 0,
      totalPnl: Math.round(Number(row?.totalPnl ?? 0) * 100) / 100,
      totalAmount: Math.round(Number(row?.totalAmount ?? 0) * 100) / 100,
      byStrategy: byStrategy.map((r) => ({
        strategyTag: r.strategyTag || 'manual',
        count: Number(r.count),
        pnl: Math.round(Number(r.pnl) * 100) / 100,
      })),
    };
  }

  listExecutionLogs(limit = 50, mode?: string): ExecutionLogRow[] {
    if (mode) {
      return getDatabase()
        .prepare('SELECT * FROM execution_logs WHERE mode = ? ORDER BY id DESC LIMIT ?')
        .all(mode, limit) as ExecutionLogRow[];
    }
    return getDatabase()
      .prepare('SELECT * FROM execution_logs ORDER BY id DESC LIMIT ?')
      .all(limit) as ExecutionLogRow[];
  }

  listExecutionLogsPage(page = 1, pageSize = 50, mode?: string): ExecutionLogRow[] {
    const { limit, offset } = pageArgs(page, pageSize);
    if (mode) {
      return getDatabase()
        .prepare('SELECT * FROM execution_logs WHERE mode = ? ORDER BY id DESC LIMIT ? OFFSET ?')
        .all(mode, limit, offset) as ExecutionLogRow[];
    }
    return getDatabase()
      .prepare('SELECT * FROM execution_logs ORDER BY id DESC LIMIT ? OFFSET ?')
      .all(limit, offset) as ExecutionLogRow[];
  }

  countExecutionLogs(mode?: string): number {
    const row = mode
      ? (getDatabase().prepare('SELECT COUNT(*) c FROM execution_logs WHERE mode = ?').get(mode) as { c: number })
      : (getDatabase().prepare('SELECT COUNT(*) c FROM execution_logs').get() as { c: number });
    return row?.c ?? 0;
  }
}

// ============== 心跳简报 ==============

export class HeartbeatStore {
  record(runId: string, text: string, opts: HeartbeatReportOpts = {}): boolean {
    if (!runId || !text.trim()) return false;
    try {
      const info = getDatabase()
        .prepare(
          `INSERT OR IGNORE INTO heartbeat_reports
           (run_id, content, source, symbol, input_tokens, output_tokens, total_tokens, cost, trigger_reason)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          runId, text, opts.source ?? 'heartbeat', opts.symbol ?? null,
          opts.inputTokens ?? 0, opts.outputTokens ?? 0, opts.totalTokens ?? 0,
          opts.cost ?? 0, opts.triggerReason ?? null,
        );
      return info.changes > 0;
    } catch {
      return false;
    }
  }

  list(limit = 50): HeartbeatReportRow[] {
    return getDatabase()
      .prepare('SELECT * FROM heartbeat_reports ORDER BY id DESC LIMIT ?')
      .all(Math.max(1, Math.min(limit, 200))) as HeartbeatReportRow[];
  }

  latest(): HeartbeatReportRow | undefined {
    return getDatabase().prepare('SELECT * FROM heartbeat_reports ORDER BY id DESC LIMIT 1').get() as HeartbeatReportRow | undefined;
  }

  unreadCount(lastReadAt: string | null): number {
    if (!lastReadAt) {
      const row = getDatabase().prepare('SELECT COUNT(*) c FROM heartbeat_reports').get() as { c: number };
      return row?.c ?? 0;
    }
    const row = getDatabase()
      .prepare('SELECT COUNT(*) c FROM heartbeat_reports WHERE created_at > ?')
      .get(lastReadAt) as { c: number };
    return row?.c ?? 0;
  }
}

// ============== 监控告警 ==============

export class MonitorAlertStore {
  record(alert: unknown): number | null {
    try {
      const info = getDatabase()
        .prepare('INSERT INTO monitor_alerts (payload) VALUES (?)')
        .run(JSON.stringify(alert));
      return Number(info.lastInsertRowid);
    } catch {
      return null;
    }
  }

  recent(limit = 20): any[] {
    const rows = getDatabase()
      .prepare('SELECT payload FROM monitor_alerts ORDER BY id DESC LIMIT ?')
      .all(Math.max(1, Math.min(limit, 200))) as Array<{ payload: string }>;
    return rows
      .map((r) => {
        try {
          return JSON.parse(r.payload);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  }
}

// ============== 自选 ==============

export class WatchlistStore {
  list(): WatchlistRow[] {
    return getDatabase()
      .prepare('SELECT * FROM watchlist ORDER BY sort_order ASC, id ASC')
      .all() as WatchlistRow[];
  }

  add(item: { symbol: string; name?: string; market?: string; type?: string; note?: string }): WatchlistRow {
    const db = getDatabase();
    const symbol = item.symbol.trim();
    const existing = db.prepare('SELECT * FROM watchlist WHERE symbol = ?').get(symbol) as WatchlistRow | undefined;
    if (existing) {
      db.prepare("UPDATE watchlist SET name = ?, market = ?, type = ?, note = ?, updated_at = datetime('now') WHERE symbol = ?")
        .run(item.name ?? existing.name, item.market ?? existing.market, item.type ?? existing.type, item.note ?? existing.note, symbol);
    } else {
      const max = (db.prepare('SELECT COALESCE(MAX(sort_order), 0) m FROM watchlist').get() as { m: number }).m;
      db.prepare('INSERT INTO watchlist (symbol, name, market, type, note, sort_order) VALUES (?, ?, ?, ?, ?, ?)')
        .run(symbol, item.name ?? '', item.market ?? '', item.type ?? 'stock', item.note ?? '', max + 1);
    }
    return db.prepare('SELECT * FROM watchlist WHERE symbol = ?').get(symbol) as WatchlistRow;
  }

  remove(symbol: string): boolean {
    return getDatabase().prepare('DELETE FROM watchlist WHERE symbol = ?').run(symbol).changes > 0;
  }
}

// ============== 对话历史 ==============

export class ChatStore {
  append(
    agentId: string,
    role: 'user' | 'assistant',
    content: string,
    runId?: string,
    errorMessage?: string,
    extra?: { context?: string; attachments?: string },
  ): void {
    if (!content) return;
    try {
      getDatabase()
        .prepare(
          'INSERT INTO chat_messages (agent_id, role, content, context, attachments, run_id, error_message) VALUES (?, ?, ?, ?, ?, ?, ?)',
        )
        .run(
          agentId,
          role,
          content,
          extra?.context ?? null,
          extra?.attachments ?? null,
          runId ?? null,
          errorMessage ?? null,
        );
    } catch {
      /* 历史落库失败不影响对话 */
    }
  }

  history(agentId: string, limit = 100): ChatRow[] {
    const rows = getDatabase()
      .prepare('SELECT * FROM chat_messages WHERE agent_id = ? ORDER BY id DESC LIMIT ?')
      .all(agentId, Math.max(1, Math.min(limit, 500))) as ChatRow[];
    return rows.reverse();
  }

  /**
   * 按日期/游标分页取历史（APP 日历 + 上滑加载）。
   * - date：北京日期 YYYY-MM-DD（含当天）
   * - endDate：北京日期 YYYY-MM-DD（不含该日；客户端传 date+1 作为当天上界）
   * - beforeId：只取 id 小于该游标的更早消息
   * 返回按 id 升序（旧→新），limit+1 用于判断 hasMore。
   */
  historyPage(params: {
    agentId: string;
    limit?: number;
    beforeId?: number;
    startUtc?: string;
    endUtc?: string;
  }): ChatRow[] {
    const limit = Math.max(1, Math.min(params.limit ?? 50, 200));
    const clauses = ['agent_id = ?'];
    const args: unknown[] = [params.agentId];
    if (params.beforeId && params.beforeId > 0) {
      clauses.push('id < ?');
      args.push(params.beforeId);
    }
    if (params.startUtc) {
      clauses.push('created_at >= ?');
      args.push(params.startUtc);
    }
    if (params.endUtc) {
      clauses.push('created_at < ?');
      args.push(params.endUtc);
    }
    const rows = getDatabase()
      .prepare(`SELECT * FROM chat_messages WHERE ${clauses.join(' AND ')} ORDER BY id DESC LIMIT ?`)
      .all(...args, limit + 1) as ChatRow[];
    return rows.reverse();
  }

  clear(agentId: string): number {
    return getDatabase().prepare('DELETE FROM chat_messages WHERE agent_id = ?').run(agentId).changes;
  }
}

// ============== 配对设备（单手机） ==============

export function hashSecret(secret: string): string {
  return crypto.createHash('sha256').update(secret).digest('hex');
}

export class DeviceStore {
  activeMobile(): DeviceRow | undefined {
    return getDatabase()
      .prepare("SELECT * FROM devices WHERE role = 'mobile' AND revoked_at IS NULL ORDER BY id DESC LIMIT 1")
      .get() as DeviceRow | undefined;
  }

  hasActiveMobile(): boolean {
    return !!this.activeMobile();
  }

  list(includeRevoked = false): DeviceRow[] {
    if (includeRevoked) return getDatabase().prepare('SELECT * FROM devices ORDER BY id DESC').all() as DeviceRow[];
    return getDatabase().prepare('SELECT * FROM devices WHERE revoked_at IS NULL ORDER BY id DESC').all() as DeviceRow[];
  }

  /** 新增手机设备；已有活跃手机时抛错（单手机约束的代码侧兜底） */
  createMobile(name: string, platform: string, secretHash: string): DeviceRow {
    if (this.hasActiveMobile()) throw new Error('已存在已配对手机，请先解除配对');
    const deviceId = 'dev_' + crypto.randomBytes(8).toString('hex');
    const db = getDatabase();
    db.prepare("INSERT INTO devices (device_id, role, name, platform, secret_hash) VALUES (?, 'mobile', ?, ?, ?)")
      .run(deviceId, name, platform, secretHash);
    return db.prepare('SELECT * FROM devices WHERE device_id = ?').get(deviceId) as DeviceRow;
  }

  createDesktop(name: string, platform: string, secretHash: string): DeviceRow {
    const deviceId = 'dev_' + crypto.randomBytes(8).toString('hex');
    const db = getDatabase();
    db.prepare("INSERT INTO devices (device_id, role, name, platform, secret_hash) VALUES (?, 'desktop', ?, ?, ?)")
      .run(deviceId, name, platform, secretHash);
    return db.prepare('SELECT * FROM devices WHERE device_id = ?').get(deviceId) as DeviceRow;
  }

  findByDeviceId(deviceId: string): DeviceRow | undefined {
    return getDatabase().prepare('SELECT * FROM devices WHERE device_id = ?').get(deviceId) as DeviceRow | undefined;
  }

  findActiveBySecret(secret: string): DeviceRow | undefined {
    const hash = hashSecret(secret);
    const row = getDatabase()
      .prepare('SELECT * FROM devices WHERE secret_hash = ? AND revoked_at IS NULL LIMIT 1')
      .get(hash) as DeviceRow | undefined;
    return row;
  }

  touch(deviceId: string): void {
    getDatabase().prepare("UPDATE devices SET last_seen_at = datetime('now') WHERE device_id = ?").run(deviceId);
  }

  revoke(deviceId: string): boolean {
    return getDatabase()
      .prepare("UPDATE devices SET revoked_at = datetime('now') WHERE device_id = ? AND revoked_at IS NULL")
      .run(deviceId).changes > 0;
  }

  revokeActiveMobile(): DeviceRow | undefined {
    const active = this.activeMobile();
    if (!active) return undefined;
    this.revoke(active.device_id);
    return active;
  }
}

// ============== 设置 ==============

export class SettingsStore {
  get(key: string): string | undefined {
    const row = getDatabase().prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
    return row?.value;
  }

  set(key: string, value: string): void {
    getDatabase()
      .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')")
      .run(key, value);
  }

  all(): Record<string, string> {
    const rows = getDatabase().prepare('SELECT key, value FROM settings').all() as Array<{ key: string; value: string }>;
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  }
}
