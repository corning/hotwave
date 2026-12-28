/**
 * APP / 桌面端客户端 API（单用户，设备配对鉴权）
 *
 * 客户端契约（/api/*）：设备密钥鉴权 + 统一响应格式。
 *   - 成功：{ ok: true, payload }（chat/history、heartbeat/unread 例外，与 APP 现有解析保持一致）
 *   - 失败：{ ok: false, error }
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Runtime } from './plugins.js';
import { streamChat } from './chat-sse.js';
import { redeem, status as pairStatus, unpair, createTicket } from './pairing.js';
import { fetchMarket, fetchMarketGet } from '../data/market.js';
import { TradeRouter } from '../trader/router.js';
import { runtimeState } from './state.js';
import { beijingDateStr, beijingDayEndUtc, beijingDayStartUtc } from '../common/market-time.js';
import { authorizeHttp, type AuthContext } from './auth.js';
import { ensureOcrRuntime, ocrStatusSummary } from '../common/ocr.js';
import { AttachmentError, parseStoredAttachments, prepareChatInput } from './attachments.js';

export type ApiDeps = {
  runtime: Runtime;
  agent: any;
  getGateway: () => any;
  callGateway: (method: string, params?: unknown) => Promise<any>;
  version: string;
};

function json(res: ServerResponse, code: number, body: unknown): void {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(body));
}

function ok(res: ServerResponse, payload: unknown): void {
  json(res, 200, { ok: true, payload });
}

function fail(res: ServerResponse, code: number, error: string): void {
  json(res, code, { ok: false, error });
}

const MAX_BODY_BYTES = 1_000_000;
/** 聊天请求需要携带 base64 附件：20MB 原始文件编码后约 27MB，留出 JSON 余量。 */
const MAX_CHAT_BODY_BYTES = 32 * 1024 * 1024;

async function readJson(req: IncomingMessage): Promise<any> {
  let body = '';
  let size = 0;
  req.on('data', (c) => {
    size += Buffer.byteLength(c as Buffer);
    if (size > MAX_BODY_BYTES) {
      req.destroy();
      return;
    }
    body += c;
  });
  await new Promise<void>((resolve) => {
    req.on('end', resolve);
    req.on('close', resolve);
    req.on('error', resolve);
  });
  try {
    return JSON.parse(body || '{}');
  } catch {
    return {};
  }
}

/** 读取 JSON 并允许更大的请求体；超限时返回 { __tooLarge: true }（不提前销毁连接，避免客户端写入报错）。 */
async function readJsonLimited(req: IncomingMessage, maxBytes: number): Promise<any> {
  const chunks: Buffer[] = [];
  let size = 0;
  let tooLarge = false;
  await new Promise<void>((resolve) => {
    req.on('data', (c) => {
      const chunk = Buffer.isBuffer(c) ? c : Buffer.from(c);
      size += chunk.length;
      if (size > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      if (!tooLarge) chunks.push(chunk);
    });
    req.on('end', resolve);
    req.on('close', resolve);
    req.on('error', resolve);
  });
  if (tooLarge) return { __tooLarge: true };
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    return {};
  }
}

function num(v: unknown, def = 0): number {
  if (v === null || v === undefined || v === '') return def;
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
}

function clampPageSize(v: unknown, def = 50): number {
  return Math.min(Math.max(num(v, def), 1), 200);
}

// ============== 路由 ==============

export async function handleClientApi(
  req: IncomingMessage,
  res: ServerResponse,
  deps: ApiDeps,
  authIn?: AuthContext,
): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  const p = url.pathname;
  if (!p.startsWith('/api/') && !p.startsWith('/pair')) return false;

  const method = req.method || 'GET';

  // 健康检查：免鉴权（配对页探测 / 负载均衡探活）
  if (p === '/api/health' && method === 'GET') {
    ok(res, {
      version: deps.version,
      service: 'hotwave-runtime',
      paired: deps.runtime.data.deviceStore.hasActiveMobile(),
      uptimeSec: Math.round(process.uptime()),
    });
    return true;
  }

  // 配对落地页：扫码后若被浏览器打开，给出明确指引（票据在 URL hash 中，服务端不可见）
  if ((p === '/pair' || p === '/pair/') && method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HotWave 配对</title></head>' +
      '<body style="font-family:-apple-system,BlinkMacSystemFont,\"Segoe UI\",sans-serif;max-width:520px;margin:12vh auto;padding:0 24px;line-height:1.7;color:#222">' +
      '<h2>HotWave 配对</h2><p>请用 <b>HotWave APP</b> 扫描二维码完成配对。</p>' +
      '<p style="color:#666">若你是在浏览器中直接打开本页：配对票据只存在于二维码链接的 # 片段中，APP 扫码后会自动提交。' +
      '找不到二维码时，请在主机重新执行 <code>hotwave pair</code>。</p>' +
      '<p style="color:#666">同一实例只允许一部手机；换机请先在主机执行 <code>hotwave unpair</code>。</p></body></html>');
    return true;
  }

  // 配对：票据换取设备密钥（免鉴权，票据本身即凭证）
  if ((p === '/api/pair/redeem' || p === '/pair/redeem') && method === 'POST') {
    const body = await readJson(req);
    try {
      const result = redeem(deps.runtime.data.deviceStore, body);
      ok(res, result);
    } catch (e) {
      fail(res, 400, (e as Error).message);
    }
    return true;
  }

  const auth = authIn ?? authorizeHttp(req, deps.runtime.data.deviceStore);
  if (!auth.ok) {
    json(res, 401, { ok: false, error: auth.reason || 'unauthorized' });
    return true;
  }

  // ---- 配对状态 / 解绑 ----
  if (p === '/api/pair/ticket' && method === 'POST') {
    // 仅本机可签发（CLI hotwave pair）或管理员 Token，避免远程任意取票
    if (auth.via !== 'loopback' && auth.via !== 'admin') {
      fail(res, 403, '仅允许在主机本机或使用管理员 Token 签发配对票据');
      return true;
    }
    if (deps.runtime.data.deviceStore.hasActiveMobile()) {
      const active = deps.runtime.data.deviceStore.activeMobile();
      fail(res, 409, '已配对手机「' + (active?.name || active?.device_id) + '」，请先在主机执行 hotwave unpair');
      return true;
    }
    const ticket = createTicket();
    ok(res, ticket);
    return true;
  }
  if (p === '/api/pair/status' && method === 'GET') {
    ok(res, pairStatus(deps.runtime.data.deviceStore));
    return true;
  }
  if (p === '/api/pair/unpair' && method === 'POST') {
    const revoked = unpair(deps.runtime.data.deviceStore);
    ok(res, { revoked: revoked ? { deviceId: revoked.device_id, name: revoked.name } : null });
    return true;
  }

  // ---- 对话 ----
  if (p === '/api/chat/send' && method === 'POST') {
    const body = await readJsonLimited(req, MAX_CHAT_BODY_BYTES);
    if (body?.__tooLarge) {
      fail(res, 413, '消息或附件过大（请求体上限 32 MB）');
      return true;
    }
    let prepared;
    try {
      prepared = await prepareChatInput(body?.content ?? body?.message, body?.attachments);
    } catch (e) {
      if (e instanceof AttachmentError) fail(res, 400, e.message);
      else fail(res, 500, String((e as Error)?.message ?? e));
      return true;
    }
    await streamChat(req, res, deps.agent, prepared, 'main');
    return true;
  }
  if (p === '/api/chat/history' && method === 'GET') {
    // 单用户单 Agent：历史只落在一个 session（agent_id='main'）。
    // 客户端各自的 agent 标识（hotwave / main / 渠道名）不再作为过滤条件，
    // 否则会出现"库里有记录、接口查不到"的空历史。
    const agentId = 'main';
    const limit = clampPageSize(url.searchParams.get('limit'), 50);
    const beforeId = num(url.searchParams.get('before'), 0);
    const date = (url.searchParams.get('date') || '').trim();
    const beforeDate = (url.searchParams.get('beforeDate') || '').trim();
    const startUtc = /^\d{4}-\d{2}-\d{2}$/.test(date) ? beijingDayStartUtc(date) : '';
    let endUtc = '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(beforeDate)) endUtc = beijingDayStartUtc(beforeDate);
    else if (startUtc) endUtc = beijingDayEndUtc(date);
    const rows = deps.runtime.data.chatStore.historyPage({
      agentId,
      limit,
      ...(beforeId > 0 ? { beforeId } : {}),
      ...(startUtc ? { startUtc } : {}),
      ...(endUtc ? { endUtc } : {}),
    });
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(rows.length - limit) : rows;
    json(res, 200, {
      messages: pageRows
        .filter((row) => row.content.trim().length > 0)
        .map((row) => ({
          id: String(row.id),
          role: row.role,
          agentId: row.agent_id,
          content: row.content,
          attachments: parseStoredAttachments(row.attachments),
          createdAt: new Date(row.created_at.replace(' ', 'T') + 'Z').toISOString(),
        })),
      hasMore,
      pageSize: limit,
    });
    return true;
  }
  if (p === '/api/chat/abort' && method === 'POST') {
    await deps.agent.abort?.();
    ok(res, { aborted: true });
    return true;
  }

  // ---- OCR（实盘验证码识别依赖） ----
  if (p === '/api/ocr/status' && method === 'GET') {
    ok(res, await ocrStatusSummary());
    return true;
  }
  if (p === '/api/ocr/install' && method === 'POST') {
    // 兼容旧版桌面端：OCR 已内置，这里只触发一次幂等自检；用 /api/ocr/status 查看结果
    void ensureOcrRuntime({ quiet: true }).catch((e) => {
      console.warn('[ocr] 手动安装触发失败：' + ((e as Error)?.message ?? e));
    });
    ok(res, { started: true });
    return true;
  }

  // ---- 控制面 ----
  if (p === '/api/agent/state' && method === 'GET') {
    ok(res, deps.agent.state?.('main') ?? runtimeState.snapshot());
    return true;
  }
  if (p === '/api/agent/events' && method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    const send = () => {
      try {
        res.write('event: state\ndata: ' + JSON.stringify(deps.agent.state?.('main') ?? runtimeState.snapshot()) + '\n\n');
      } catch { /* ignore */ }
    };
    send();
    const t = setInterval(send, 5000);
    req.on('close', () => clearInterval(t));
    return true;
  }
  // ---- 监控 ----
  if (p === '/api/monitor/status' && method === 'GET') {
    const gw = deps.getGateway();
    const status = gw ? gw.monitorManager.getStatus() : { running: false, items: 0, alertsToday: 0, uptimeMs: 0, tradingSession: 'idle' };
    ok(res, {
      ...status,
      items: gw ? gw.monitorManager.getItems() : [],
      recentAlerts: deps.runtime.data.monitorAlertStore.recent(20),
      engine: gw ? gw.monitorEngine.status() : { enabled: false, intervalMs: 0, polls: 0 },
    });
    return true;
  }
  if (p === '/api/monitor/subscribe' && method === 'POST') {
    const body = await readJson(req);
    const symbol = String(body?.symbol ?? body?.code ?? '').trim();
    if (!symbol) { fail(res, 400, 'symbol required'); return true; }
    const type = String(body?.type ?? 'stock');
    const r = await deps.callGateway('monitor.subscribe', {
      items: [{ id: type + '-' + symbol, symbol, type, interval: num(body?.interval, 3) }],
    });
    if (r?.ok) ok(res, r.payload);
    else fail(res, 400, r?.error?.message || 'subscribe failed');
    return true;
  }
  if (p === '/api/monitor/unsubscribe' && method === 'POST') {
    const body = await readJson(req);
    const gw = deps.getGateway();
    let ids: string[] = Array.isArray(body?.itemIds) ? body.itemIds : [];
    const symbol = String(body?.symbol ?? '').trim();
    if (!ids.length && symbol && gw) {
      ids = gw.monitorManager.getItems().filter((i: any) => i.symbol === symbol).map((i: any) => i.id);
    }
    if (!ids.length) { fail(res, 400, 'symbol required'); return true; }
    const r = await deps.callGateway('monitor.unsubscribe', { itemIds: ids });
    if (r?.ok) ok(res, r.payload);
    else fail(res, 400, r?.error?.message || 'unsubscribe failed');
    return true;
  }
  if (p === '/api/monitor/search-stocks' && method === 'GET') {
    const q = url.searchParams.get('q') || '';
    const r = await fetchMarketGet('stocks/search', { q });
    ok(res, r.ok ? r.data : []);
    return true;
  }
  if (p === '/api/monitor/alerts' && method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    const sent = new Set<string>();
    const write = (event: string, data: unknown) => {
      try { res.write('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n'); } catch { /* ignore */ }
    };
    const pushStatus = () => {
      const gw = deps.getGateway();
      const s = gw ? gw.monitorManager.getStatus() : { running: false, alertsToday: 0, items: 0, tradingSession: 'idle' };
      write('monitor_status', {
        running: s.running,
        alertsToday: s.alertsToday,
        items: Array.isArray((s as any).items) ? (s as any).items.length : s.items,
        tradingSession: s.tradingSession,
      });
    };
    const pushAlerts = () => {
      const recent = deps.runtime.data.monitorAlertStore.recent(20);
      // recent 为倒序，按时间正序补发未推送过的告警
      for (const a of recent.slice().reverse()) {
        const id = String(a?.id ?? '');
        if (!id || sent.has(id)) continue;
        sent.add(id);
        if (sent.size > 200) sent.delete(sent.values().next().value as string);
        write('monitor_alert', a);
      }
    };
    pushStatus();
    pushAlerts();
    const t = setInterval(() => { pushAlerts(); pushStatus(); }, 5000);
    req.on('close', () => clearInterval(t));
    return true;
  }

  // ---- 行情 ----
  const stock = stockRoute(p, url);
  if (stock) {
    const r = stock.path === 'stocks/search'
      ? await fetchMarketGet(stock.path, stock.query)
      : await fetchMarket(stock.path, stock.body);
    if (r.ok) ok(res, r.data);
    else fail(res, 502, r.error || '数据获取失败');
    return true;
  }

  // ---- 交易记录 ----
  if (p === '/api/trades' && method === 'GET') {
    const mode = (url.searchParams.get('mode') || 'paper') as 'paper' | 'live';
    const page = num(url.searchParams.get('page'), 1);
    const pageSize = num(url.searchParams.get('pageSize'), 50);
    const rows = deps.runtime.data.tradeStore.listTrades(mode, page, pageSize);
    ok(res, { rows, total: deps.runtime.data.tradeStore.countTrades(mode), page, pageSize });
    return true;
  }
  if (p === '/api/trades/stats' && method === 'GET') {
    const mode = (url.searchParams.get('mode') || 'paper') as 'paper' | 'live';
    ok(res, deps.runtime.data.tradeStore.statsDetailed(mode));
    return true;
  }
  if (p === '/api/trades/status' && method === 'GET') {
    const trader = await TradeRouter.getInstance();
    ok(res, trader.status());
    return true;
  }
  if (p === '/api/trades/liquidate' && method === 'POST') {
    try {
      const trader = await TradeRouter.getInstance();
      const result = await trader.liquidate('一键清仓（APP）');
      ok(res, result);
    } catch (e) {
      fail(res, 400, (e as Error).message);
    }
    return true;
  }

  // ---- 执行日志 / 心跳简报 / 自选 / 账户 ----
  if (p === '/api/execution-logs' && method === 'GET') {
    const page = Math.max(1, num(url.searchParams.get('page'), 1));
    const pageSize = clampPageSize(url.searchParams.get('pageSize') ?? url.searchParams.get('limit'), 50);
    const mode = url.searchParams.get('mode') || undefined;
    ok(res, {
      rows: deps.runtime.data.tradeStore.listExecutionLogsPage(page, pageSize, mode),
      total: deps.runtime.data.tradeStore.countExecutionLogs(mode),
      page,
      pageSize,
    });
    return true;
  }
  if (p === '/api/heartbeat-reports' && method === 'GET') {
    const date = url.searchParams.get('date') || beijingDateStr();
    const start = beijingDayStartUtc(date);
    const end = beijingDayEndUtc(date);
    const rows = deps.runtime.data.heartbeatStore
      .list(200)
      .filter((r) => (!start || r.created_at >= start) && (!end || r.created_at < end));
    ok(res, { rows });
    return true;
  }
  if (p === '/api/heartbeat-reports/unread' && method === 'GET') {
    const lastRead = deps.runtime.data.settingsStore.get('heartbeat_last_read') || null;
    json(res, 200, { unread: deps.runtime.data.heartbeatStore.unreadCount(lastRead) });
    return true;
  }
  if (p === '/api/heartbeat-reports/read' && method === 'POST') {
    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    deps.runtime.data.settingsStore.set('heartbeat_last_read', now);
    ok(res, { readAt: now });
    return true;
  }

  if (p === '/api/watchlist' && method === 'GET') {
    ok(res, deps.runtime.data.watchlistStore.list());
    return true;
  }
  if (p === '/api/watchlist' && method === 'POST') {
    const body = await readJson(req);
    const symbol = String(body?.symbol ?? '').trim();
    if (!symbol) { fail(res, 400, 'symbol required'); return true; }
    ok(res, deps.runtime.data.watchlistStore.add({
      symbol,
      name: body?.name ? String(body.name) : '',
      market: body?.market ? String(body.market) : '',
      type: body?.type ? String(body.type) : 'stock',
      note: body?.note ? String(body.note) : '',
    }));
    return true;
  }
  if (p.startsWith('/api/watchlist/') && method === 'DELETE') {
    const symbol = decodeURIComponent(p.slice('/api/watchlist/'.length));
    ok(res, { removed: deps.runtime.data.watchlistStore.remove(symbol) });
    return true;
  }

  if (p === '/api/account/summary' && method === 'GET') {
    // 显式按 mode 取数：模拟/真实账户是两套独立数据源。
    // 旧实现忽略 mode 直接走 TradeRouter（受 TRADE_MODE 控制），
    // 导致 APP「真实账户」页签在模拟盘模式下也显示模拟资产。
    const wanted = url.searchParams.get('mode') === 'live' ? 'live' : 'paper';
    try {
      const trader = await TradeRouter.getInstance();
      const [balance, positions] = await Promise.all([
        trader.getBalanceFor(wanted),
        trader.getPositionFor(wanted),
      ]);
      const b = balance?.[0];
      ok(res, {
        mode: wanted,
        liveReady: trader.isLiveReady(),
        // APP 账户卡片读取的扁平字段
        totalAssets: b?.assetBalance ?? 0,
        availableFunds: b?.enableBalance ?? 0,
        positionMarketValue: b?.marketValue ?? 0,
        balance: b ?? null,
        positions,
      });
    } catch (e) {
      fail(res, 502, (e as Error).message);
    }
    return true;
  }

  if (p === '/api/news/eastmoney' && method === 'GET') {
    const r = await fetchMarketGet('news', {
      size: num(url.searchParams.get('size'), 10),
      sortEnd: url.searchParams.get('sortEnd') || '',
    });
    if (r.ok) ok(res, r.data);
    else fail(res, 502, r.error || '资讯获取失败');
    return true;
  }

  json(res, 404, { ok: false, error: 'not found: ' + p });
  return true;
}

/** /api/stock/* → 内置数据源 path 映射 */
function stockRoute(p: string, url: URL): { path: string; body?: Record<string, unknown>; query?: Record<string, string | number> } | null {
  const symbol = url.searchParams.get('symbol') || url.searchParams.get('code') || '';
  const base = { symbol };
  switch (p) {
    case '/api/stock/quote':
      return { path: 'quote', body: base };
    case '/api/stock/detail':
      return { path: 'detail', body: base };
    case '/api/stock/quote-batch': {
      const raw = url.searchParams.get('symbols') || '';
      return { path: 'quote-batch', body: { symbols: raw.split(',').map((s) => s.trim()).filter(Boolean) } };
    }
    case '/api/stock/kline':
      return {
        path: 'kline',
        body: {
          symbol,
          days: num(url.searchParams.get('limit'), 60),
          period: url.searchParams.get('period') || 'day',
        },
      };
    case '/api/stock/timeline':
      return { path: 'timeline', body: { symbol, range: url.searchParams.get('range') || '1d' } };
    case '/api/stock/trades':
      return { path: 'trades', body: { symbol, limit: num(url.searchParams.get('limit'), 50) } };
    case '/api/stock/f10':
      return { path: 'f10', body: { symbol, type: url.searchParams.get('type') || '' } };
    case '/api/stock/hot':
      // APP 期望 {symbol,name,ts_code,type} 列表（StockSearchResult）
      return { path: 'hotstocks', body: { type: url.searchParams.get('type') || 'a', source: url.searchParams.get('source') || '' } };
    case '/api/stock/search':
      return { path: 'stocks/search', query: { q: url.searchParams.get('q') || '' } };
    default:
      return null;
  }
}
