export function num(v: any, def = 0): number {
  if (v === null || v === undefined || v === '') return def;
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
}

export function fmtNum(v: any, digits = 2): string {
  const n = num(v);
  return n.toLocaleString('zh-CN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function fmtPrice(v: any): string {
  return num(v).toFixed(2);
}

export function fmtPct(v: any, withSign = true): string {
  const n = num(v);
  const s = Math.abs(n).toFixed(2) + '%';
  if (!withSign) return s;
  return (n > 0 ? '+' : n < 0 ? '-' : '') + s;
}

export function fmtMoney(v: any, digits = 2): string {
  return '¥' + fmtNum(v, digits);
}

export function fmtCompact(v: any): string {
  const n = num(v);
  const abs = Math.abs(n);
  if (abs >= 1e8) return (n / 1e8).toFixed(2) + '亿';
  if (abs >= 1e4) return (n / 1e4).toFixed(2) + '万';
  return n.toFixed(0);
}

export function pctClass(v: any): string {
  const n = num(v);
  if (n > 0) return 'up';
  if (n < 0) return 'down';
  return 'muted';
}

/** SQLite datetime('now') 为 UTC 无时区字符串；统一恢复为 Date。 */
export function parseServerTime(s: any): Date | null {
  if (!s) return null;
  const str = String(s).trim();
  if (!str) return null;
  if (str.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(str)) {
    const d = new Date(str);
    return isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(str.replace(' ', 'T') + 'Z');
  return isNaN(d.getTime()) ? null : d;
}

export function fmtTime(s: any, withDate = false): string {
  const d = typeof s === 'number' ? new Date(s) : parseServerTime(s);
  if (!d) return String(s ?? '');
  const pad = (n: number) => String(n).padStart(2, '0');
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  if (!withDate) return time;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${time}`;
}

export function todayStr(): string {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return parts;
}

export function asArray<T = any>(v: any): T[] {
  return Array.isArray(v) ? v : [];
}

export function errorText(e: any): string {
  if (!e) return '未知错误';
  if (typeof e === 'string') return e;
  return String(e.message || e.error || e);
}
