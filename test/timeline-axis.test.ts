import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TIMELINE_AXIS_MAX,
  TIMELINE_TICKS,
  parseClockMinutes,
  timelineSlot,
} from '../apps/desktop/src/lib/timeline-axis.js';

test('分时横轴：上午、下午按交易分钟落位，午休压缩', () => {
  assert.equal(timelineSlot('0930'), 0);
  assert.equal(timelineSlot('1030'), 60);
  assert.equal(timelineSlot('1129'), 119);
  assert.equal(timelineSlot('1130'), 120);
  assert.equal(timelineSlot('1300'), 120);
  assert.equal(timelineSlot('1301'), 121);
  assert.equal(timelineSlot('1459'), 239);
  assert.equal(timelineSlot('1500'), 240);
  assert.equal(timelineSlot('09:30'), 0);
  assert.equal(timelineSlot('13:00'), 120);
});

test('分时横轴：15:00–15:30 盘后时段有独立范围', () => {
  assert.equal(TIMELINE_AXIS_MAX, 270);
  assert.equal(timelineSlot('1501'), 241);
  assert.equal(timelineSlot('1506'), 246);
  assert.equal(timelineSlot('1530'), 270);
  assert.equal(timelineSlot('1531'), null);
});

test('分时横轴：盘前、午休及非法时间不落位', () => {
  assert.equal(timelineSlot('0929'), null);
  assert.equal(timelineSlot('1131'), null);
  assert.equal(timelineSlot('1259'), null);
  assert.equal(timelineSlot(''), null);
  assert.equal(timelineSlot('abc'), null);
  assert.equal(timelineSlot('2400'), null);
  assert.equal(parseClockMinutes('0930'), 570);
  assert.equal(parseClockMinutes('9:30'), 570);
  assert.equal(parseClockMinutes('2026-12-25 09:30'), 570);
  assert.equal(parseClockMinutes('2500'), null);
});

test('分时横轴：刻度覆盖 9:30–11:30 / 13:00–15:00 / 15:30', () => {
  assert.deepEqual(
    TIMELINE_TICKS.map((t) => [t.slot, t.label]),
    [
      [0, '09:30'],
      [60, '10:30'],
      [120, '11:30/13:00'],
      [180, '14:00'],
      [240, '15:00'],
      [270, '15:30'],
    ],
  );
  assert.equal(TIMELINE_TICKS[0].anchor, 'start');
  assert.equal(TIMELINE_TICKS[TIMELINE_TICKS.length - 1].anchor, 'end');
});

test('分时横轴：盘中只占真实时间比例，未收盘不拉满全天', () => {
  // 09:55 只走到 25/270 ≈ 9.3%，而不是原先按点数铺满整个宽度
  assert.ok(timelineSlot('0955')! / TIMELINE_AXIS_MAX < 0.1);
  // 全天最后一笔落在 15:00 或盘后 15:30
  assert.equal(timelineSlot('1500')! / TIMELINE_AXIS_MAX, 240 / 270);
});
