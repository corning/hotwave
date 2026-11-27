/**
 * 兼容数据源（server）：沿用旧 hotwave_server 的 /api/hotwave/* 端点。
 *
 * 仅在 HOTWAVE_DATA_SOURCE=server 时使用；开源版默认内置 direct，不需要该服务。
 */

import type { MarketDataProvider, MarketResult } from '../market.js';

const API_BASE = process.env.TRADE_API_BASE || 'http://localhost:8000/api';

export function createServerProvider(): MarketDataProvider {
  return {
    id: 'server',
    async fetch(path: string, body: Record<string, unknown> = {}): Promise<MarketResult> {
      try {
        const res = await fetch(`${API_BASE}/hotwave/${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) return { ok: false, error: 'hotwave_server HTTP ' + res.status };
        const json: any = await res.json();
        return json?.ok ? { ok: true, data: json.data } : { ok: false, error: json?.error || 'hotwave_server 返回异常' };
      } catch (e) {
        return { ok: false, error: 'hotwave_server 数据服务不可用: ' + ((e as Error).message ?? String(e)) };
      }
    },
    async fetchGet(path: string, query: Record<string, string | number> = {}): Promise<MarketResult> {
      try {
        const qs = new URLSearchParams(
          Object.fromEntries(Object.entries(query).map(([k, v]) => [k, String(v)])),
        ).toString();
        const res = await fetch(`${API_BASE}/hotwave/${path}${qs ? '?' + qs : ''}`, {
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) return { ok: false, error: 'hotwave_server HTTP ' + res.status };
        const json: any = await res.json();
        return json?.ok ? { ok: true, data: json.data } : { ok: false, error: json?.error || 'hotwave_server 返回异常' };
      } catch (e) {
        return { ok: false, error: 'hotwave_server 数据服务不可用: ' + ((e as Error).message ?? String(e)) };
      }
    },
  };
}
