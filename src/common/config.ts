/**
 * 环境变量统一解析 / 启动校验
 *
 * 目标：不新增任何 `.env` 变量，只把现有变量的读取规范化：
 * - 空值 → 默认值
 * - 显式非法值 → 启动时直接报错（不再静默回退）
 * - 数字 / 布尔 / 枚举 / 列表解析一致
 *
 * 约定：内部算法参数（上下文阈值、HTTP 超时等）不在这里暴露为配置，直接写在模块常量。
 */

import { parseHhmm } from './market-time.js';

export class ConfigError extends Error {
  constructor(message: string, public readonly key?: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

function raw(name: string): string | undefined {
  const value = process.env[name];
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

export function envString(name: string, def = ''): string {
  return raw(name) ?? def;
}

export function envRequired(name: string, description = name): string {
  const value = raw(name);
  if (!value) throw new ConfigError(`缺少必填配置 ${name}（${description}）`, name);
  return value;
}

export function envInt(
  name: string,
  def: number,
  opts: { min?: number; max?: number } = {},
): number {
  const value = raw(name);
  if (value === undefined) return def;
  if (!/^-?\d+$/.test(value)) throw new ConfigError(`${name} 必须是整数，当前为 "${value}"`, name);
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new ConfigError(`${name} 超出安全整数范围`, name);
  if (opts.min !== undefined && n < opts.min) throw new ConfigError(`${name} 不能小于 ${opts.min}，当前为 ${n}`, name);
  if (opts.max !== undefined && n > opts.max) throw new ConfigError(`${name} 不能大于 ${opts.max}，当前为 ${n}`, name);
  return n;
}

export function envNumber(
  name: string,
  def: number,
  opts: { min?: number; max?: number } = {},
): number {
  const value = raw(name);
  if (value === undefined) return def;
  const n = Number(value);
  if (!Number.isFinite(n)) throw new ConfigError(`${name} 必须是数字，当前为 "${value}"`, name);
  if (opts.min !== undefined && n < opts.min) throw new ConfigError(`${name} 不能小于 ${opts.min}，当前为 ${n}`, name);
  if (opts.max !== undefined && n > opts.max) throw new ConfigError(`${name} 不能大于 ${opts.max}，当前为 ${n}`, name);
  return n;
}

export function envBool(name: string, def: boolean): boolean {
  const value = raw(name);
  if (value === undefined) return def;
  const v = value.toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(v)) return true;
  if (['false', '0', 'no', 'off'].includes(v)) return false;
  throw new ConfigError(`${name} 必须是 true/false（或 1/0），当前为 "${value}"`, name);
}

export function envEnum<T extends string>(name: string, allowed: readonly T[], def: T): T {
  const value = raw(name);
  if (value === undefined) return def;
  const v = value.toLowerCase() as T;
  if (!allowed.includes(v)) {
    throw new ConfigError(`${name} 必须是 ${allowed.join(' | ')}，当前为 "${value}"`, name);
  }
  return v;
}

export function envList(name: string, def: string[] = [], sep = ','): string[] {
  const value = raw(name);
  if (value === undefined) return def;
  const items = value.split(sep).map((s) => s.trim()).filter(Boolean);
  return Array.from(new Set(items));
}

export type ApiKeyResult = { key: string; source: string };

/** 按 provider 选择 API Key；不再把两把 Key 混用。Google 走 OpenAI 兼容端点。 */
export function resolveApiKey(provider: string): ApiKeyResult {
  const anthropic = raw('ANTHROPIC_API_KEY');
  const openai = raw('OPENAI_API_KEY');
  if (provider === 'anthropic') {
    if (!anthropic) throw new ConfigError('HOTWAVE_PROVIDER=anthropic 时必须配置 ANTHROPIC_API_KEY', 'ANTHROPIC_API_KEY');
    return { key: anthropic, source: 'ANTHROPIC_API_KEY' };
  }
  if (provider === 'openai' || provider === 'google') {
    if (!openai) throw new ConfigError(`HOTWAVE_PROVIDER=${provider} 时必须配置 OPENAI_API_KEY`, 'OPENAI_API_KEY');
    return { key: openai, source: 'OPENAI_API_KEY' };
  }
  throw new ConfigError(`不支持的 HOTWAVE_PROVIDER：${provider}`, 'HOTWAVE_PROVIDER');
}

/**
 * 启动前校验：只校验已经存在的变量；不引入新变量。
 * 返回 warnings（不阻断），非法值抛 ConfigError。
 */
export function validateRuntimeConfig(): string[] {
  const warnings: string[] = [];

  envString('AGENT_RUNTIME_HOST', '127.0.0.1');
  envInt('AGENT_RUNTIME_PORT', 8791, { min: 1, max: 65535 });
  envInt('AGENT_MAX_TURNS', 6, { min: 1 });
  envInt('AGENT_MAX_TOKENS', 8192, { min: 1 });
  envInt('HOTWAVE_HEARTBEAT_INTERVAL_MS', 600_000, { min: 60_000 });
  envNumber('MONITOR_INTERVAL', 5, { min: 0.1 });
  envNumber('MONITOR_PRICE_PCT', 3.0, { min: 0.01 });
  envNumber('MONITOR_VOLUME_RATIO', 2.0, { min: 0.1 });
  envNumber('MAX_POSITION_RATIO', 0.3, { min: 0, max: 1 });
  envNumber('MAX_ORDER_AMOUNT', 100_000, { min: 1 });
  envNumber('PAPER_INITIAL_CASH', 1_000_000, { min: 1 });
  envInt('MAX_LIVE_ORDERS_PER_DAY', 20, { min: 1 });

  envEnum('HOTWAVE_PROVIDER', ['anthropic', 'openai', 'google'] as const, 'anthropic');
  envEnum('TRADE_MODE', ['paper', 'live'] as const, 'paper');
  envEnum('MONITOR_QUOTE_SOURCE', ['auto', 'direct', 'tencent'] as const, 'auto');

  envBool('MONITOR_ENABLED', true);
  envBool('HOTWAVE_HEARTBEAT', true);
  envBool('CHANNELS_ENABLED', false);
  envBool('LIVE_TRADE_ENABLED', false);
  envBool('TRADE_DRY_RUN', false);
  envBool('LIVE_TRADE_SESSION_ONLY', true);

  const hbStart = envString('HEARTBEAT_START', '09:00');
  const hbEnd = envString('HEARTBEAT_END', '15:20');
  if (parseHhmm(hbStart) === null) throw new ConfigError(`HEARTBEAT_START 必须是 HH:MM，当前为 "${hbStart}"`, 'HEARTBEAT_START');
  if (parseHhmm(hbEnd) === null) throw new ConfigError(`HEARTBEAT_END 必须是 HH:MM，当前为 "${hbEnd}"`, 'HEARTBEAT_END');

  const publicUrl = envString('HOTWAVE_PUBLIC_URL');
  if (publicUrl) {
    try {
      const u = new URL(publicUrl);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('protocol');
    } catch {
      throw new ConfigError(`HOTWAVE_PUBLIC_URL 必须是 http(s) URL，当前为 "${publicUrl}"`, 'HOTWAVE_PUBLIC_URL');
    }
  }

  const mode = envEnum('TRADE_MODE', ['paper', 'live'] as const, 'paper');
  const liveEnabled = envBool('LIVE_TRADE_ENABLED', false);
  if (liveEnabled && mode !== 'live') {
    warnings.push('LIVE_TRADE_ENABLED=true 但 TRADE_MODE=paper：实盘不会启用');
  }
  if (mode === 'live' && !liveEnabled) {
    warnings.push('TRADE_MODE=live 但 LIVE_TRADE_ENABLED=false：运行时回退模拟盘');
  }
  if (mode === 'live' && liveEnabled) {
    const user = envString('STOCK_ACCOUNT_USERNAME');
    const pass = envString('STOCK_ACCOUNT_PASSWORD');
    if (!user || !pass) {
      throw new ConfigError('实盘已开启，但 STOCK_ACCOUNT_USERNAME / STOCK_ACCOUNT_PASSWORD 未配置');
    }
  }

  return warnings;
}
