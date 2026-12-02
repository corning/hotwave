/**
 * A 股交易日历（唯一实现）
 *
 * 为什么集中到 common：
 * 风控、心跳、监控、模拟盘 T+1、API 日期过滤都必须使用同一份日历，
 * 否则会出现"风控说能交易、心跳说盘后、T+1 说另一天"的分裂。
 *
 * 生成规则 = 全年工作日(周一~五) − 法定节假日 + 调休上班日(周末补班)。
 *
 * ⚠️ 每年国务院公布次年放假安排（约 11-12 月）后，需更新 HOLIDAYS / MAKEUP_WORKDAYS。
 * 未录入年份退化为"仅排除周末"，并在启动日志中提示。
 */

const HOLIDAYS: Record<number, string[]> = {
  2026: [
    '2026-01-01', '2026-01-02',
    '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20', '2026-02-23',
    '2026-04-06',
    '2026-05-01', '2026-05-04', '2026-05-05',
    '2026-06-19',
    '2026-09-25',
    '2026-10-01', '2026-10-02', '2026-10-05', '2026-10-06', '2026-10-07',
  ],
};

/** 调休上班日（周末补班）。2026 无；次年安排公布后更新。 */
const MAKEUP_WORKDAYS: Record<number, string[]> = {
  2026: [],
};

export interface TradeDaysResult {
  year: number;
  total: number;
  list: string[];
  /** 该年份是否录入了节假日表；false 时仅排除周末 */
  calendarComplete: boolean;
}

const cache = new Map<number, TradeDaysResult>();

/** 生成指定年份的全部 A 股交易日（YYYY-MM-DD 升序） */
export function generateTradeDays(year: number): TradeDaysResult {
  const holidays = new Set(HOLIDAYS[year] ?? []);
  const makeups = new Set(MAKEUP_WORKDAYS[year] ?? []);
  const list: string[] = [];
  const d = new Date(Date.UTC(year, 0, 1));
  while (d.getUTCFullYear() === year) {
    const ymd = d.toISOString().slice(0, 10);
    const dow = d.getUTCDay();
    const isWeekend = dow === 0 || dow === 6;
    if (isWeekend) {
      if (makeups.has(ymd)) list.push(ymd);
    } else if (!holidays.has(ymd)) {
      list.push(ymd);
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return {
    year,
    total: list.length,
    list,
    calendarComplete: Boolean(HOLIDAYS[year]),
  };
}

/** 取指定年份交易日（按北京日期决定年份），带缓存 */
export function getTradeDays(year?: number): TradeDaysResult {
  const y = year ?? new Date(Date.now() + 8 * 3600_000).getUTCFullYear();
  const cached = cache.get(y);
  if (cached) return cached;
  const result = generateTradeDays(y);
  cache.set(y, result);
  return result;
}

/** 某个北京日期（YYYY-MM-DD）是否为 A 股交易日 */
export function isTradingDay(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const year = Number(dateStr.slice(0, 4));
  const days = getTradeDays(year);
  return days.list.includes(dateStr);
}

/** 下一个交易日（用于 T+1 / 盘前提示）；当天是交易日则返回当天 */
export function nextTradingDay(dateStr: string, inclusive = true): string | null {
  const base = new Date(`${dateStr}T00:00:00+08:00`);
  if (Number.isNaN(base.getTime())) return null;
  if (inclusive && isTradingDay(dateStr)) return dateStr;
  for (let i = 1; i <= 370; i++) {
    const d = new Date(base.getTime() + i * 86_400_000);
    const ymd = d.toISOString().slice(0, 10);
    if (isTradingDay(ymd)) return ymd;
  }
  return null;
}
