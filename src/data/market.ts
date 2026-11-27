/**
 * 行情数据入口（provider 注册表）
 *
 * 设计：所有数据消费方只依赖 fetchServerOne / fetchServerOneGet，
 * 具体来源由 provider 决定（direct 内置直连；server 兼容旧 hotwave_server）。
 *
 * 决策 A：hotwave 是唯一数据源，默认 direct；不再依赖后端服务。
 */

export type MarketResult = { ok: boolean; data?: any; error?: string };

export interface MarketDataProvider {
  readonly id: string;
  fetch(path: string, body?: Record<string, unknown>): Promise<MarketResult>;
  fetchGet?(path: string, query?: Record<string, string | number>): Promise<MarketResult>;
}

let current: MarketDataProvider | null = null;

/** 显式注入（测试/多实现时使用） */
export function configureMarketDataProvider(p: MarketDataProvider): MarketDataProvider {
  current = p;
  return p;
}

/** 按环境变量选择 provider；未配置时使用内置 direct */
export async function ensureMarketDataProvider(): Promise<MarketDataProvider> {
  if (current) return current;
  const mode = (process.env.HOTWAVE_DATA_SOURCE || 'direct').toLowerCase();
  if (mode === 'server') {
    const { createServerProvider } = await import('./providers/server.js');
    current = createServerProvider();
    return current;
  }
  const { createDirectProvider } = await import('./providers/direct.js');
  current = createDirectProvider();
  return current;
}

export function marketDataProvider(): MarketDataProvider {
  if (!current) throw new Error('market data provider 未初始化（先调用 ensureMarketDataProvider）');
  return current;
}

/** 兼容旧调用签名：POST /api/hotwave/{path} */
export async function fetchServerOne(path: string, body: Record<string, unknown> = {}): Promise<MarketResult> {
  return marketDataProvider().fetch(path, body);
}

/** 兼容旧调用签名：GET /api/hotwave/{path}?query */
export async function fetchServerOneGet(
  path: string,
  query: Record<string, string | number> = {},
): Promise<MarketResult> {
  const p = marketDataProvider();
  if (p.fetchGet) return p.fetchGet(path, query);
  return p.fetch(path, query);
}
