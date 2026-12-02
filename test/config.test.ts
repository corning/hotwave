import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ConfigError,
  envBool,
  envEnum,
  envInt,
  envList,
  envNumber,
  validateRuntimeConfig,
} from '../src/common/config.js';

function withEnv(values: Record<string, string | undefined>, fn: () => void) {
  const prev = new Map<string, string | undefined>();
  for (const key of Object.keys(values)) {
    prev.set(key, process.env[key]);
    if (values[key] === undefined) delete process.env[key];
    else process.env[key] = values[key]!;
  }
  try { fn(); } finally {
    for (const [key, value] of prev) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test('env 解析：数字/布尔/枚举/列表', () => {
  withEnv({ TEST_INT: '7', TEST_BOOL: 'no', TEST_ENUM: 'LIVE', TEST_LIST: 'a, b,a' }, () => {
    assert.equal(envInt('TEST_INT', 1), 7);
    assert.equal(envBool('TEST_BOOL', true), false);
    assert.equal(envEnum('TEST_ENUM', ['paper', 'live'] as const, 'paper'), 'live');
    assert.deepEqual(envList('TEST_LIST'), ['a', 'b']);
    assert.equal(envNumber('MISSING_X', 3), 3);
  });
});

test('非法值必须启动时失败，而不是静默回退', () => {
  withEnv({ TEST_INT: 'abc' }, () => {
    assert.throws(() => envInt('TEST_INT', 1), ConfigError);
  });
  withEnv({ TEST_BOOL: 'maybe' }, () => {
    assert.throws(() => envBool('TEST_BOOL', false), ConfigError);
  });
  withEnv({ TEST_ENUM: 'foo' }, () => {
    assert.throws(() => envEnum('TEST_ENUM', ['a'] as const, 'a'), ConfigError);
  });
});

test('启动校验：非法 TRADE_MODE / 实盘缺账号', () => {
  withEnv({ TRADE_MODE: 'xxx', LIVE_TRADE_ENABLED: undefined }, () => {
    assert.throws(() => validateRuntimeConfig(), ConfigError);
  });
  withEnv({ TRADE_MODE: 'live', LIVE_TRADE_ENABLED: 'true', STOCK_ACCOUNT_USERNAME: undefined, STOCK_ACCOUNT_PASSWORD: undefined }, () => {
    assert.throws(() => validateRuntimeConfig(), ConfigError);
  });
});
