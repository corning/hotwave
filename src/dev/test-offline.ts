/**
 * 离线自测（不依赖任何后端服务）
 *
 * 覆盖：SQLite schema/CRUD、单手机配对约束、内置行情 provider（mock 上游）、
 *       0 元成交护栏、客户端 API（health/配对/鉴权/交易/自选/历史）、数据库备份。
 *
 * 运行：pnpm test:offline
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

// 隔离数据目录：必须在动态 import 之前设置
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'hotwave-offline-'));
process.env.HOTWAVE_HOME = HOME;

const results: Array<{ name: string; ok: boolean; detail?: string }> = [];
async function test(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log('  ✓ ' + name);
  } catch (e) {
    results.push({ name, ok: false, detail: (e as Error).message });
    console.log('  ✗ ' + name + '  — ' + (e as Error).message);
  }
}

const realFetch = globalThis.fetch;

function mockFetch(): void {
  const quote = (code: string) => {
    const parts = new Array(60).fill('0');
    parts[1] = 'TEST';
    parts[2] = code;
    parts[3] = '10.50';
    parts[4] = '10.00';
    parts[5] = '10.10';
    parts[6] = '1200';
    parts[31] = '0.50';
    parts[32] = '5.00';
    parts[37] = '12.6';
    parts[44] = '100';
    parts[45] = '120';
    parts[49] = '1.2';
    parts[30] = '20261127150000';
    return { ok: true, data: 'v_' + code + '="' + parts.join('~') + '"' };
  };

  (globalThis as any).fetch = async (url: string | URL, init?: any) => {
    const u = String(url);
    // 本机 API 调用交给真实 fetch（自测自身要请求 127.0.0.1）
    if (u.startsWith('http://127.0.0.1') || u.startsWith('http://localhost')) {
      return realFetch(url as any, init);
    }
    if (u.includes('qt.gtimg.cn')) {
      const code = u.split('q=')[1].split(',')[0];
      const text = quote(code).data;
      return new Response(new TextEncoder().encode(text), { status: 200 });
    }
    if (u.includes('fqkline')) {
      const sym = decodeURIComponent(u.split('param=')[1].split(',')[0]);
      return Response.json({
        data: { [sym]: { qfqday: [['2026-11-26', '10.1', '10.5', '10.6', '10.0', '1000', '1000000']] } },
      });
    }
    if (u.includes('clist')) {
      return Response.json({ data: { total: 0, diff: [] } });
    }
    throw new Error('unexpected fetch: ' + u + (init ? '' : ''));
  };
}

async function main(): Promise<void> {
  console.log('HOTWAVE_HOME=' + HOME);
  mockFetch();

  const db = await import('../data/db.js');
  const stores = await import('../data/stores.js');
  const market = await import('../data/market.js');
  const direct = await import('../data/providers/direct.js');
  const pairing = await import('../runtime/pairing.js');
  const api = await import('../runtime/api.js');
  const paper = await import('../trader/paper.js');

  await test('SQLite 建库与表结构', () => {
    db.openDatabase();
    const file = db.databaseFile();
    assert.ok(fs.existsSync(file), 'db file missing');
    const tables = db.getDatabase()
      .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
      .all()
      .map((r: any) => r.name);
    for (const t of ['trades', 'execution_logs', 'heartbeat_reports', 'monitor_alerts', 'watchlist', 'chat_messages', 'devices', 'settings']) {
      assert.ok(tables.includes(t), 'missing table ' + t);
    }
    assert.ok(!tables.includes('users'), '不允许多用户表');
  });

  await test('交易/日志/简报/告警/自选 CRUD', () => {
    const t = new stores.TradeStore();
    const r = t.recordTrade({ mode: 'paper', stockCode: '600000', stockName: 'TEST', bsType: 'buy', price: 10.5, amount: 100, cost: 5, total: 1055, status: 'filled', entrustNo: 'P1', strategyTag: 'manual' });
    assert.equal(r.ok, true);
    assert.equal(t.listTrades('paper', 1, 10).length, 1);
    t.recordExecutionLog({ mode: 'paper', title: '测试', status: 'success' });
    assert.equal(t.listExecutionLogs(10).length, 1);

    const h = new stores.HeartbeatStore();
    assert.equal(h.record('run-1', '简报一'), true);
    assert.equal(h.record('run-1', '重复'), false, 'runId 应去重');
    assert.equal(h.list(10).length, 1);

    const m = new stores.MonitorAlertStore();
    m.record({ id: 'a1', level: 'warning' });
    assert.equal(m.recent(5).length, 1);

    const w = new stores.WatchlistStore();
    w.add({ symbol: 'sh600000', name: 'TEST' });
    w.add({ symbol: 'sh600000', name: 'TEST2' });
    assert.equal(w.list().length, 1, 'symbol 唯一');
    assert.equal(w.remove('sh600000'), true);
  });

  await test('内置行情 provider：quote / kline', async () => {
    market.configureMarketDataProvider(direct.createDirectProvider());
    const q = await market.fetchServerOne('quote', { symbol: '600000' });
    assert.equal(q.ok, true, q.error);
    assert.equal(q.data.price, 10.5);
    assert.equal(q.data.name, 'TEST');

    const k = await market.fetchServerOne('kline', { symbol: '600000', days: 5 });
    assert.equal(k.ok, true, k.error);
    assert.equal(k.data[0].close, 10.5);
  });

  await test('行情不可用时禁止 0 元成交', async () => {
    const saved = (globalThis as any).fetch;
    (globalThis as any).fetch = async () => { throw new Error('network down'); };
    try {
      const p = new paper.PaperTrader();
      // 使用未被上方用例缓存的新代码，确保真的走“行情不可用”分支
      const r = await p.buy('600999', 0, 100);
      assert.equal(r.status, 'rejected', '应拒绝 0 价成交');
    } finally {
      (globalThis as any).fetch = saved;
    }
  });

  await test('单手机配对：第二部被拒、解绑后可重新配对', () => {
    const store = new stores.DeviceStore();
    const t1 = pairing.createTicket();
    const d1 = pairing.redeem(store, { ticket: t1.ticket, deviceName: 'Phone A', platform: 'ios' });
    assert.ok(d1.deviceSecret.length > 20);
    assert.equal(store.hasActiveMobile(), true);

    const t2 = pairing.createTicket();
    assert.throws(() => pairing.redeem(store, { ticket: t2.ticket, deviceName: 'Phone B', platform: 'android' }), /已配对手机/);

    const revoked = pairing.unpair(store);
    assert.ok(revoked && revoked.name === 'Phone A');
    const t3 = pairing.createTicket();
    const d3 = pairing.redeem(store, { ticket: t3.ticket, deviceName: 'Phone B', platform: 'android' });
    assert.equal(store.activeMobile()?.name, 'Phone B');
    assert.ok(d3.deviceSecret);
  });

  await test('过期票据被拒绝', () => {
    const store = new stores.DeviceStore();
    pairing.unpair(store);
    assert.throws(() => pairing.redeem(store, { ticket: 'invalid-ticket' }), /无效或已过期/);
  });

  await test('客户端 API：health / 配对鉴权 / 交易 / 自选 / 历史', async () => {
    const runtime = {
      data: {
        deviceStore: new stores.DeviceStore(),
        tradeStore: new stores.TradeStore(),
        heartbeatStore: new stores.HeartbeatStore(),
        monitorAlertStore: new stores.MonitorAlertStore(),
        watchlistStore: new stores.WatchlistStore(),
        chatStore: new stores.ChatStore(),
        settingsStore: new stores.SettingsStore(),
      },
    };
    const fakeAgent = {
      async run() { return { text: 'ok', turns: 1, toolCalls: 0, runId: 'r1' }; },
      getHistory() { return [{ role: 'user', content: [{ type: 'text', text: 'hi' }], timestamp: Date.now() }]; },
      state() { return { status: 'idle' }; },
      abort() {},
    };
    const server = http.createServer((req, res) => {
      void api.handleClientApi(req, res, {
        runtime: runtime as any,
        agent: fakeAgent as any,
        getGateway: () => null,
        callGateway: async () => ({ ok: false }),
        version: 'test',
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as any).port;
    const base = 'http://127.0.0.1:' + port;

    const health = await (await fetch(base + '/api/health')).json() as any;
    assert.equal(health.ok, true);
    assert.equal(health.payload.paired, false);

    const ticket = pairing.createTicket();
    const redeemRes = await fetch(base + '/api/pair/redeem', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket: ticket.ticket, deviceName: 'Phone A', platform: 'ios' }),
    });
    const redeemed = await redeemRes.json() as any;
    assert.equal(redeemed.ok, true, JSON.stringify(redeemed));
    const secret = redeemed.payload.deviceSecret as string;

    const unauthorized = await fetch(base + '/api/trades');
    assert.equal(unauthorized.status, 200, 'loopback 放行（测试环境）');

    const trades = await (await fetch(base + '/api/trades?mode=paper', { headers: { Authorization: 'Bearer ' + secret } })).json() as any;
    assert.equal(trades.ok, true);

    const addWatch = await (await fetch(base + '/api/watchlist', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + secret },
      body: JSON.stringify({ symbol: 'sh600519', name: 'TEST' }),
    })).json() as any;
    assert.equal(addWatch.ok, true);

    const hist = await (await fetch(base + '/api/chat/history?agentId=main', { headers: { Authorization: 'Bearer ' + secret } })).json() as any;
    assert.ok(Array.isArray(hist.messages));

    (server as any).closeAllConnections?.();
    server.close();
  });

  await test('数据库备份（VACUUM INTO）', () => {
    const target = path.join(HOME, 'data', 'backup-test.db');
    const file = db.backupDatabase(target);
    assert.ok(fs.existsSync(file));
    assert.ok(fs.statSync(file).size > 0);
  });

  db.closeDatabase();

  const passed = results.filter((r) => r.ok).length;
  console.log('');
  console.log('通过 ' + passed + ' / ' + results.length);
  if (passed !== results.length) {
    for (const r of results.filter((x) => !x.ok)) console.log('  FAIL: ' + r.name + ' — ' + r.detail);
    process.exit(1);
  }
  process.exit(0);
}

main().catch((e) => {
  console.error('自测异常:', e?.stack || e);
  process.exit(1);
});
