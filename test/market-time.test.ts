import test from 'node:test';
import assert from 'node:assert/strict';
import {
  beijingDateFromUtc,
  beijingDateStr,
  currentTradingSession,
  isAshareTradingDay,
  isAshareTradingSession,
} from '../src/common/market-time.js';

test('北京时间换算不依赖进程 TZ', () => {
  // 2026-11-29 20:00 UTC = 2026-11-30 04:00 北京
  assert.equal(beijingDateStr(new Date('2026-11-29T20:00:00Z')), '2026-11-30');
  assert.equal(beijingDateFromUtc('2026-11-29 20:00:00'), '2026-11-30');
});

test('交易时段按北京时间 09:25-11:30 / 13:00-15:00', () => {
  // 2026-11-30 是周一
  assert.equal(isAshareTradingSession(new Date('2026-11-30T01:30:00Z')), true); // 09:30
  assert.equal(isAshareTradingSession(new Date('2026-11-30T03:31:00Z')), false); // 11:31
  assert.equal(isAshareTradingSession(new Date('2026-11-30T05:30:00Z')), true); // 13:30
  assert.equal(isAshareTradingSession(new Date('2026-11-30T07:01:00Z')), false); // 15:01
  assert.equal(isAshareTradingSession(new Date('2026-11-29T02:00:00Z')), false); // 周日
});

test('法定节假日不交易（2026-10-01 国庆）', () => {
  assert.equal(isAshareTradingDay(new Date('2026-10-01T02:00:00Z')), false);
  assert.equal(isAshareTradingSession(new Date('2026-10-01T02:00:00Z')), false);
  assert.equal(currentTradingSession(new Date('2026-10-01T02:00:00Z')), 'idle');
});
