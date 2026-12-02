import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

test('成交与执行日志同事务写入，pending 可按委托号回写', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'hotwave-trade-'));
  process.env.HOTWAVE_HOME = home;
  const db = await import('../src/data/db.js');
  const { TradeStore } = await import('../src/data/stores.js');
  db.openDatabase();
  const store = new TradeStore();

  const created = store.recordTradeWithLog(
    {
      mode: 'live', stockCode: 'sh600000', stockName: '浦发银行', bsType: 'buy',
      price: 10, amount: 100, cost: 5, total: 1000, status: 'pending',
      entrustNo: 'W1', strategyTag: 'unit', pnl: 0,
    },
    {
      mode: 'live', title: '提交买入', description: 'unit', status: 'pending', logType: 'trade', strategyTag: 'unit',
    },
  );
  assert.equal(created.ok, true);
  assert.equal(store.listTrades('live', 1, 10).length, 1);
  assert.equal(store.listExecutionLogs(10, 'live').length, 1);

  assert.equal(store.updateTradeByEntrustNo('W1', { status: 'filled', note: '对账' }), true);
  const row = store.listTrades('live', 1, 10)[0];
  assert.equal(row.status, 'filled');
  assert.equal(store.listPendingLiveTrades(10).length, 0);

  assert.equal(store.countLiveOrdersBetween('2000-01-01 00:00:00', '2100-01-01 00:00:00'), 1);
  db.closeDatabase();
});
