/**
 * 行情数据入口（provider 注册表）
 *
 * 所有数据消费方只依赖 fetchMarket / fetchMarketGet，具体来源由 provider 决定。
 * 当前只有内置 direct（腾讯/东财/同花顺直连），不依赖任何后端服务。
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

/** 初始化内置 provider（幂等） */
export async function ensureMarketDataProvider(): Promise<MarketDataProvider> {
  if (current) return current;
  const { createDirectProvider } = await import('./providers/direct.js');
  current = createDirectProvider();
  return current;
}

export function marketDataProvider(): MarketDataProvider {
  if (!current) throw new Error('market data provider 未初始化（先调用 ensureMarketDataProvider）');
  return current;
}

/** 行情数据：POST 语义的 path → body */
export async function fetchMarket(path: string, body: Record<string, unknown> = {}): Promise<MarketResult> {
  return marketDataProvider().fetch(path, body);
}

/** 行情数据：GET 语义的 path → query */
export async function fetchMarketGet(
  path: string,
  query: Record<string, string | number> = {},
): Promise<MarketResult> {
  const p = marketDataProvider();
  if (p.fetchGet) return p.fetchGet(path, query);
  return p.fetch(path, query);
}
