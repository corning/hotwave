import test from 'node:test';
import assert from 'node:assert/strict';
import { EastMoneyTrader } from '../src/trader/eastmoney.js';

/** 构造只返回固定持仓响应的交易客户端（不发真实网络请求） */
function traderWith(rows: any): any {
  const trader: any = new EastMoneyTrader();
  trader._requestData = async () => rows;
  return trader;
}

test('实盘持仓：浮动盈亏与市值使用券商返回的 Ljyk / Zxsz', async () => {
  const positions = await traderWith([
    {
      Zqdm: '000001', Zqmc: '特一药业',
      Zqsl: '2000', Kysl: '1500', Cbjg: '9.425', Zxjg: '7.880',
      Ljyk: '-3090.39', Ykbl: '-0.163926', Zxsz: '15760.00',
    },
    {
      Zqdm: '600000', Zqmc: '浦发银行',
      Zqsl: '1600', Kysl: '1600', Cbjg: '19.714', Zxjg: '8.500',
      Ljyk: '-17942.63', Ykbl: '-0.568834', Zxsz: '13600.00',
    },
  ]).getPosition();

  assert.equal(positions.length, 2);
  assert.equal(positions[0].incomeBalance, -3090.39);
  assert.equal(positions[0].marketValue, 15760);
  assert.equal(positions[0].currentAmount, 2000);
  assert.equal(positions[0].enableAmount, 1500);
  assert.equal(positions[0].costPrice, 9.425);
  assert.equal(positions[0].lastPrice, 7.88);
  assert.equal(positions[0].stockCode, '000001');
  assert.equal(positions[0].stockName, '特一药业');

  assert.equal(positions[1].incomeBalance, -17942.63);
  assert.equal(positions[1].marketValue, 13600);
});

test('实盘持仓：盈利时同样展示券商正数盈亏', async () => {
  const positions = await traderWith([
    { Zqdm: '000002', Zqmc: '万科A', Zqsl: '1000', Kysl: '1000', Cbjg: '10', Zxjg: '12.5', Ljyk: '2500.12', Zxsz: '12500.00' },
  ]).getPosition();

  assert.equal(positions[0].incomeBalance, 2500.12);
  assert.equal(positions[0].marketValue, 12500);
});

test('实盘持仓：券商字段缺失或为空时回退估算盈亏与市值', async () => {
  const positions = await traderWith([
    { Zqdm: '000001', Zqmc: '特一药业', Zqsl: '2000', Kysl: '2000', Cbjg: '9.425', Zxjg: '7.880', Ljyk: '', Zxsz: '' },
    { Zqdm: '600000', Zqmc: '浦发银行', Zqsl: '1600', Kysl: '1600', Cbjg: '19.714', Zxjg: '8.500' },
  ]).getPosition();

  assert.equal(positions[0].incomeBalance, -3090);
  assert.equal(positions[0].marketValue, 15760);
  assert.equal(positions[1].incomeBalance, -17942.4);
  assert.equal(positions[1].marketValue, 13600);
});

test('实盘持仓：字段全是非法值时盈亏与市值归零而不是 NaN', async () => {
  const positions = await traderWith([
    { Zqdm: '000001', Zqmc: '特一药业', Zqsl: '0', Kysl: '0', Cbjg: '', Zxjg: '--', Ljyk: '--', Zxsz: '' },
  ]).getPosition();

  assert.equal(positions[0].incomeBalance, 0);
  assert.equal(positions[0].marketValue, 0);
  assert.ok(Number.isFinite(positions[0].costPrice) === false);
});

test('实盘持仓：空持仓返回空数组；接口失败抛错', async () => {
  assert.deepEqual(await traderWith([]).getPosition(), []);
  await assert.rejects(() => traderWith(null).getPosition(), /获取持仓失败/);
});
