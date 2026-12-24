import test from 'node:test';
import assert from 'node:assert/strict';
import { EastMoneyTrader } from '../src/trader/eastmoney.js';

// 测试都走 stub，不触发真实网络；凡是启动定时器的用例最后都调用 exit() 清理
function makeTrader(): any {
  return new EastMoneyTrader();
}

test('heartbeat：没有 validateKey 时返回 false，不发请求', async () => {
  const trader = makeTrader();
  let requests = 0;
  trader._requestData = async () => {
    requests += 1;
    return [];
  };
  assert.equal(await trader.heartbeat(), false);
  assert.equal(requests, 0);
});

test('heartbeat：用只读资产查询确认登录态', async () => {
  const trader = makeTrader();
  trader.validateKey = 'key';
  let args: any[] = [];
  trader._requestData = async (...a: any[]) => {
    args = a;
    return [{ Zzc: '100.00' }];
  };
  assert.equal(await trader.heartbeat(), true);
  assert.equal(args[0], 'assets');
  assert.deepEqual(args[2], { quiet: true });

  trader._requestData = async () => null;
  assert.equal(await trader.heartbeat(), false);

  trader._requestData = async () => {
    throw new Error('network down');
  };
  assert.equal(await trader.heartbeat(), false);
});

test('autoLogin：内存中的有效登录态不重复恢复；并发登录只跑一次', async () => {
  const trader = makeTrader();
  let runs = 0;
  let release!: () => void;
  trader._ensureSession = async () => {
    runs += 1;
    await new Promise<void>((resolve) => { release = resolve; });
  };
  const a = trader.autoLogin();
  const b = trader.autoLogin();
  assert.equal(runs, 1);
  release();
  await Promise.all([a, b]);
  assert.equal(trader.loginPromise, null);

  trader.validateKey = 'key';
  trader.lastVerifiedAt = Date.now();
  await trader.autoLogin();
  assert.equal(runs, 1, '内存里的登录态未过期时不应再走登录流程');
  trader.exit();
});

test('autoLogin：恢复本地 session 后先用心跳确认，成功直接复用', async () => {
  const trader = makeTrader();
  const steps: string[] = [];
  trader._reloadSession = async () => {
    steps.push('reload');
    trader.validateKey = 'restored';
    return true;
  };
  trader.heartbeat = async () => {
    steps.push('heartbeat');
    return true;
  };
  trader._loginWithCaptcha = async () => { steps.push('login'); };
  trader._getValidKey = async () => { steps.push('getKey'); };
  trader._saveSession = async () => {};

  await trader.autoLogin();
  assert.deepEqual(steps, ['reload', 'heartbeat']);
  assert.ok(trader.lastVerifiedAt > 0);
  trader.exit();
});

test('autoLogin：恢复的 session 心跳失败后重新登录', async () => {
  const trader = makeTrader();
  let loginCalls = 0;
  trader._reloadSession = async () => {
    trader.validateKey = 'restored';
    return true;
  };
  trader.heartbeat = async () => false;
  trader._loginWithCaptcha = async () => { loginCalls += 1; };
  trader._getValidKey = async () => { trader.validateKey = 'fresh'; };
  trader._saveSession = async () => {};

  await trader.autoLogin();
  assert.equal(loginCalls, 1);
  assert.equal(trader.validateKey, 'fresh');
  trader.exit();
});

test('心跳：成功续期；连续 3 次失败才触发重新登录', async () => {
  const trader = makeTrader();
  trader.validateKey = 'key';
  trader.lastVerifiedAt = 1;
  let relogins = 0;
  trader.heartbeat = async () => false;
  trader.autoLogin = async () => {
    relogins += 1;
    trader.validateKey = 'key';
    trader.lastVerifiedAt = Date.now();
  };

  await trader._heartbeatTick();
  assert.equal(trader.heartbeatFailures, 1);
  assert.equal(relogins, 0);
  await trader._heartbeatTick();
  assert.equal(trader.heartbeatFailures, 2);
  assert.equal(relogins, 0);
  await trader._heartbeatTick();
  assert.equal(relogins, 1);
  assert.equal(trader.heartbeatFailures, 0);
  assert.ok(trader.lastVerifiedAt > 1);

  trader.lastVerifiedAt = 1;
  trader.heartbeat = async () => true;
  await trader._heartbeatTick();
  assert.ok(trader.lastVerifiedAt > 1);
  assert.equal(trader.heartbeatFailures, 0);
});

test('心跳定时器幂等、exit 时清理', () => {
  const trader = makeTrader();
  trader._startHeartbeat();
  const timer = trader.heartbeatTimer;
  assert.ok(timer);
  trader._startHeartbeat();
  assert.equal(trader.heartbeatTimer, timer);
  trader.exit();
  assert.equal(trader.heartbeatTimer, null);
});

test('_getValidKey 从页面解析 em_validatekey，找不到时报错', async () => {
  const trader = makeTrader();
  trader.client = {
    get: async () => ({ data: '<input id="em_validatekey" type="hidden" value="abc123" />' }),
  };
  await trader._getValidKey();
  assert.equal(trader.validateKey, 'abc123');

  trader.client = { get: async () => ({ data: '<html>请登录</html>' }) };
  await assert.rejects(() => trader._getValidKey(), /获取验证key失败/);
});
