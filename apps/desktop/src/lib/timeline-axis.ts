/**
 * 单日分时图的横轴换算（北京时间）。
 *
 * A 股常规交易时段 09:30–11:30、13:00–15:00；部分标的还有 15:00–15:30 盘后交易。
 * 午休不占横轴宽度，因此映射成 0–270 的“交易分钟”槽位：
 *   09:30–11:30 → 0–120
 *   13:00–15:00 → 120–240
 *   15:00–15:30 → 240–270
 * 未发生的时间段留空，已发生的数据按真实时间落位，避免盘中把一小段数据拉满全天。
 */
export const TIMELINE_AXIS_MAX = 270;

export interface TimelineTick {
  slot: number;
  label: string;
  anchor: 'start' | 'middle' | 'end';
}

export const TIMELINE_TICKS: TimelineTick[] = [
  { slot: 0, label: '09:30', anchor: 'start' },
  { slot: 60, label: '10:30', anchor: 'middle' },
  { slot: 120, label: '11:30/13:00', anchor: 'middle' },
  { slot: 180, label: '14:00', anchor: 'middle' },
  { slot: 240, label: '15:00', anchor: 'middle' },
  { slot: 270, label: '15:30', anchor: 'end' },
];

/** 解析 HHMM / HH:MM（也兼容带日期前缀的时间）为当天分钟数；非法返回 null。 */
export function parseClockMinutes(time: string): number | null {
  const match = String(time ?? '').trim().match(/(\d{1,2}):?(\d{2})$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

/** 把分时时间换算成横轴槽位；非交易时段（含午休、盘前、15:30 后）返回 null。 */
export function timelineSlot(time: string): number | null {
  const minutes = parseClockMinutes(time);
  if (minutes === null) return null;
  if (minutes >= 9 * 60 + 30 && minutes <= 11 * 60 + 30) return minutes - (9 * 60 + 30);
  if (minutes >= 13 * 60 && minutes <= 15 * 60) return 120 + minutes - 13 * 60;
  if (minutes > 15 * 60 && minutes <= 15 * 60 + 30) return 240 + minutes - 15 * 60;
  return null;
}
