import test from 'node:test';
import assert from 'node:assert/strict';
import { configureMarketDataProvider } from '../src/data/market.js';

test('模拟盘拒绝负数/0/非整手/低于现价的买入，且不会造钱', async () => {
  configureMarketDataProvider({
    id: 'fake',
    async fetch() {
      return { ok: true, data: { price: 10, name: '测试股' } };
    },
  });
  const { PaperTrader } = await import('../src/trader/paper.js');
  const p = new PaperTrader(100_000);

  for (const [price, amount] of [[10, -100], [10, 0], [10, 99], [9, 100]] as Array<[number, number]>) {
    const res = await p.buy('600000', price, amount);
    assert.equal(res.status, 'rejected');
  }
  const before = (await p.getBalance())[0].enableBalance;
  assert.equal(before, 100_000);

  const ok = await p.buy('600000', 10, 100);
  assert.equal(ok.status, 'filled');
  assert.ok(ok.fillPrice <= 10);
  const positions = await p.getPosition();
  assert.equal(positions.length, 1);
  assert.equal(positions[0].stockCode, 'sh600000');
  assert.equal(positions[0].currentAmount, 100);

  // T+1：当日不可卖
  const sell = await p.sell('sh600000', 10, 100);
  assert.equal(sell.status, 'rejected');
});

test('模拟盘卖出数量不能为 0/负数', async () => {
  configureMarketDataProvider({
    id: 'fake2',
    async fetch() { return { ok: true, data: { price: 10, name: '测试股' } }; },
  });
  const { PaperTrader } = await import('../src/trader/paper.js');
  const p = new PaperTrader(100_000);
  await p.buy('600000', 10, 100);
  await p.releaseT1();
  const a = await p.sell('sh600000', 10, 0);
  const b = await p.sell('sh600000', 10, -10);
  assert.equal(a.status, 'rejected');
  assert.equal(b.status, 'rejected');
});
