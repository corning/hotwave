/**
 * 北京时间 / A 股交易时段（唯一实现）
 *
 * 中国不实行夏令时，因此固定 UTC+8 即可，不依赖进程 TZ。
 * 所有需要"北京时间"的模块（风控、心跳、监控、模拟盘 T+1、API 日期过滤）
 * 都必须从这里取时间，避免部署在 UTC/海外主机时出现时区漂移。
 */

import { isTradingDay } from './trading-calendar.js';

const BJ_OFFSET_MS = 8 * 3_600_000;

export type BeijingParts = {
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM */
  hhmm: string;
  hour: number;
  minute: number;
  /** 0=周日 … 6=周六（北京日期） */
  dayOfWeek: number;
};

function two(n: number): string {
  return String(n).padStart(2, '0');
}

/** 把一个瞬时转换为北京时间的日期/时间部分 */
export function beijingParts(now: Date = new Date()): BeijingParts {
  const d = new Date(now.getTime() + BJ_OFFSET_MS);
  const date = d.toISOString().slice(0, 10);
  const hour = d.getUTCHours();
  const minute = d.getUTCMinutes();
  return {
    date,
    hhmm: `${two(hour)}:${two(minute)}`,
    hour,
    minute,
    dayOfWeek: d.getUTCDay(),
  };
}

/** 北京日期字符串 YYYY-MM-DD */
export function beijingDateStr(now: Date = new Date()): string {
  return beijingParts(now).date;
}

/** 北京时间的分钟数（00:00 = 0） */
export function beijingMinutes(now: Date = new Date()): number {
  const p = beijingParts(now);
  return p.hour * 60 + p.minute;
}

/** 解析 "HH:MM" 为分钟数；非法返回 null */
export function parseHhmm(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((value || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

/** 是否在活跃时间段内（按北京时间，含边界） */
export function inBeijingTimeWindow(start: string, end: string, now: Date = new Date()): boolean {
  const s = parseHhmm(start);
  const e = parseHhmm(end);
  if (s === null || e === null) return false;
  const m = beijingMinutes(now);
  return s <= e ? m >= s && m <= e : m >= s || m <= e;
}

/** 北京日期是否是 A 股交易日 */
export function isAshareTradingDay(now: Date = new Date()): boolean {
  return isTradingDay(beijingDateStr(now));
}

/**
 * 是否为可下单时段：09:25-11:30 / 13:00-15:00（含开盘集合竞价后的时段）。
 * 非交易日（周末 + 法定节假日）一律 false。
 */
export function isAshareTradingSession(now: Date = new Date()): boolean {
  if (!isAshareTradingDay(now)) return false;
  const m = beijingMinutes(now);
  return (m >= 9 * 60 + 25 && m <= 11 * 60 + 30) || (m >= 13 * 60 && m <= 15 * 60);
}

export type TradingSession = 'pre_open' | 'morning' | 'lunch' | 'afternoon' | 'idle';

/**
 * 粗粒度时段（供监控/通知展示）。非交易日始终 idle，避免节假日误触发。
 */
export function currentTradingSession(now: Date = new Date()): TradingSession {
  if (!isAshareTradingDay(now)) return 'idle';
  const m = beijingMinutes(now);
  if (m < 9 * 60 + 30) return 'pre_open';
  if (m < 11 * 60 + 30) return 'morning';
  if (m < 13 * 60) return 'lunch';
  if (m < 15 * 60) return 'afternoon';
  return 'idle';
}

/** 北京某日 00:00 对应的 UTC 时间字符串（SQLite created_at 存 UTC） */
export function beijingDayStartUtc(dateStr: string): string {
  const ts = Date.parse(`${dateStr}T00:00:00+08:00`);
  if (!Number.isFinite(ts)) return '';
  return new Date(ts).toISOString().slice(0, 19).replace('T', ' ');
}

/** 北京某日次日 00:00 对应的 UTC 时间字符串（用于 [start, end) 过滤） */
export function beijingDayEndUtc(dateStr: string): string {
  const ts = Date.parse(`${dateStr}T00:00:00+08:00`);
  if (!Number.isFinite(ts)) return '';
  return new Date(ts + 86_400_000).toISOString().slice(0, 19).replace('T', ' ');
}

/** 把 SQLite 的 UTC 时间字符串（YYYY-MM-DD HH:MM:SS）转成北京日期 YYYY-MM-DD */
export function beijingDateFromUtc(utc: string): string {
  const raw = (utc || '').trim();
  if (!raw) return beijingDateStr();
  const ts = Date.parse(raw.includes('T') ? raw : raw.replace(' ', 'T') + 'Z');
  return Number.isFinite(ts) ? beijingDateStr(new Date(ts)) : beijingDateStr();
}
