/**
 * APP / 桌面端客户端 API（单用户，设备配对鉴权）
 *
 * 契约沿用原 hotwave_server 的 /api/*，让客户端只需换 host + 用设备密钥：
 *   - 成功：{ ok: true, payload }（chat/history、heartbeat/unread 例外，与 APP 现有解析保持一致）
 *   - 失败：{ ok: false, error }
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Runtime } from './plugins.js';
import { streamChat } from './chat-sse.js';
import { redeem, status as pairStatus, unpair, createTicket } from './pairing.js';
import { fetchServerOne, fetchServerOneGet } from '../data/market.js';
import { TradeRouter } from '../trader/router.js';
import { runtimeState } from './state.js';
import type { DeviceRow } from '../data/stores.js';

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

async function readJson(req: IncomingMessage): Promise<any> {
  let body = '';
  req.on('data', (c) => (body += c));
  await new Promise((r) => req.on('end', r));
  try {
    return JSON.parse(body || '{}');
  } catch {
    return {};
  }
}

function bearer(req: IncomingMessage): string {
  const h = String(req.headers.authorization || '');
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
}

function isLoopback(req: IncomingMessage): boolean {
  const ip = req.socket.remoteAddress || '';
  return ip === '127.0.0.1' || ip === '::1' || ip.startsWith('::ffff:127.0.0.1');
}

type Auth = { ok: true; via: 'device' | 'token' | 'loopback'; device?: DeviceRow } | { ok: false };

function authorize(req: IncomingMessage, deps: ApiDeps): Auth {
  const token = bearer(req);
  if (token) {
    const admin = [process.env.AGENT_RUNTIME_TOKEN, process.env.HOTWAVE_GW_TOKEN].filter(Boolean);
    if (admin.includes(token)) return { ok: true, via: 'token' };
    const device = deps.runtime.data.deviceStore.findActiveBySecret(token);
    if (device) {
      deps.runtime.data.deviceStore.touch(device.device_id);
      return { ok: true, via: 'device', device };
    }
  }
  // 本机回环放行（CLI / 桌面端本地使用），远程必须携带设备密钥
  if (isLoopback(req)) return { ok: true, via: 'loopback' };
  return { ok: false };
}

function todayBeijing(): string {
  return new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
}

/** 北京时间某天 → UTC 时间字符串（SQLite created_at 存 UTC） */
function utcDayStart(date: string): string {
  const ts = Date.parse(date + 'T00:00:00+08:00');
  if (!Number.isFinite(ts)) return '';
  return new Date(ts).toISOString().slice(0, 19).replace('T', ' ');
}

function num(v: unknown, def = 0): number {
  if (v === null || v === undefined || v === '') return def;
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
}

// ============== 路由 ==============

export async function handleClientApi(req: IncomingMessage, res: ServerResponse, deps: ApiDeps): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  const p = url.pathname;
  if (!p.startsWith('/api/') && !p.startsWith('/pair')) return false;

  const method = req.method || 'GET';

  // 健康检查：免鉴权（配对页探测）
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

  const auth = authorize(req, deps);
  if (!auth.ok) {
    json(res, 401, { ok: false, error: 'unauthorized：请先扫码配对，或使用设备密钥' });
    return true;
  }

  // ---- 配对状态 / 解绑 ----
  if (p === '/api/pair/ticket' && method === 'POST') {
    // 仅本机可签发（CLI hotwave pair），避免远程任意取票
    if (auth.via !== 'loopback' && auth.via !== 'token') {
      fail(res, 403, '仅允许在主机本机签发配对票据');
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
    const body = await readJson(req);
    const content = String(body?.content ?? body?.message ?? '').trim();
    if (!content) { fail(res, 400, 'content required'); return true; }
    await streamChat(req, res, deps.agent, content, 'main');
    return true;
  }
  if (p === '/api/chat/history' && method === 'GET') {
    const agentId = url.searchParams.get('agentId') || 'main';
    const messages = deps.agent.getHistory('main');
    // APP 期望字段：id/content/role/agentId/createdAt
    json(res, 200, {
      messages: (messages || [])
        .filter((m: any) => m && m.role && Array.isArray(m.content))
        .map((m: any, i: number) => ({
          id: String(i),
          role: m.role,
          agentId,
          content: (m.content as any[])
            .filter((c) => c && c.type === 'text')
            .map((c) => c.text)
            .join(''),
          createdAt: new Date(m.timestamp || Date.now()).toISOString(),
        })),
    });
    return true;
  }
  if (p === '/api/chat/abort' && method === 'POST') {
    await deps.agent.abort?.();
    ok(res, { aborted: true });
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
  if (p === '/api/approvals' && method === 'GET') {
    // APP 读取 payload.approvals
    ok(res, { approvals: runtimeState.approvals });
    return true;
  }
  if (p.startsWith('/api/approvals/') && method === 'POST') {
    const id = p.slice('/api/approvals/'.length);
    runtimeState.approvals = runtimeState.approvals.filter((a) => a.id !== id);
    ok(res, { id });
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
    r?.ok ? ok(res, r.payload) : fail(res, 400, r?.error?.message || 'subscribe failed');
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
    r?.ok ? ok(res, r.payload) : fail(res, 400, r?.error?.message || 'unsubscribe failed');
    return true;
  }
  if (p === '/api/monitor/search-stocks' && method === 'GET') {
    const q = url.searchParams.get('q') || '';
    const r = await fetchServerOneGet('stocks/search', { q });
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
      ? await fetchServerOneGet(stock.path, stock.query)
      : await fetchServerOne(stock.path, stock.body);
    r.ok ? ok(res, r.data) : fail(res, 502, r.error || '数据获取失败');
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
    const rows = deps.runtime.data.tradeStore.listTrades(mode, 1, 200);
    const buys = rows.filter((r) => r.bs_type === 'buy');
    const sells = rows.filter((r) => r.bs_type === 'sell');
    const winRate = sells.length ? Math.round((sells.filter((r) => r.pnl > 0).length / sells.length) * 1000) / 10 : 0;
    const totalPnl = Math.round(sells.reduce((s, r) => s + (r.pnl || 0), 0) * 100) / 100;
    const totalAmount = Math.round(rows.reduce((s, r) => s + (r.total || 0), 0) * 100) / 100;
    const byStrategy = new Map<string, { count: number; pnl: number }>();
    for (const r of rows) {
      const k = r.strategy_tag || 'manual';
      const cur = byStrategy.get(k) || { count: 0, pnl: 0 };
      cur.count += 1;
      cur.pnl += r.pnl || 0;
      byStrategy.set(k, cur);
    }
    ok(res, {
      totalCount: rows.length,
      buyCount: buys.length,
      sellCount: sells.length,
      winRate,
      totalPnl,
      totalAmount,
      byStrategy: [...byStrategy.entries()].map(([strategyTag, v]) => ({ strategyTag, count: v.count, pnl: Math.round(v.pnl * 100) / 100 })),
    });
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
    const limit = num(url.searchParams.get('limit'), 50);
    ok(res, { rows: deps.runtime.data.tradeStore.listExecutionLogs(limit) });
    return true;
  }
  if (p === '/api/heartbeat-reports' && method === 'GET') {
    const date = url.searchParams.get('date') || todayBeijing();
    const start = utcDayStart(date);
    const rows = deps.runtime.data.heartbeatStore.list(100).filter((r) => (start ? r.created_at >= start : true));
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
    try {
      const trader = await TradeRouter.getInstance();
      const [balance, positions] = await Promise.all([trader.getBalance(), trader.getPosition()]);
      const b = balance?.[0];
      ok(res, {
        mode: trader.getMode(),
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
    const r = await fetchServerOneGet('news', {
      size: num(url.searchParams.get('size'), 10),
      sortEnd: url.searchParams.get('sortEnd') || '',
    });
    r.ok ? ok(res, r.data) : fail(res, 502, r.error || '资讯获取失败');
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
      return { path: 'kline', body: { symbol, days: num(url.searchParams.get('limit'), 60) } };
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
