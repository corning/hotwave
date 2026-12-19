/**
 * 内置数据源（direct）：hotwave 自己直连行情上游，不依赖任何后端服务。
 *
 * 与旧的 /api/hotwave/* 契约保持一致：每个 path 返回 { ok, data }，
 * 因此调用方（finance 工具、PaperTrader、监控引擎、/api 客户端路由）无需感知来源。
 */

import { hotwavePaths } from '../../common/paths.js';
import type { MarketDataProvider, MarketResult } from '../market.js';

import { getStockQuote, getStockKline, getStockTimeline, getStockTrades, getStockDetail, searchStocks, getHotStocks } from './direct/stock-data.js';
import { getEastmoneyF10 } from './direct/eastmoney-data.js';
import { getEastmoneyF10Raw } from './direct/finance-data.js';
import { getEastmoneyRankList, get10jqkaRankList } from './direct/finance-data.js';
import { getAnomalyPool, getBigOrderAlerts } from './direct/market-snapshot.js';
import { getStockList, setStockListDir } from './direct/stock-list.js';
import { getTradeDays } from './direct/trade-days.js';
import { fetchNews } from './news.js';

function fail(e: unknown): MarketResult {
  const msg = (e as Error)?.message ?? String(e);
  return { ok: false, error: '数据获取失败: ' + msg };
}

export function createDirectProvider(): MarketDataProvider {
  // 股票列表落盘到 ~/.hotwave/data（重启免重拉，每日 08:30 后自动刷新）
  setStockListDir(hotwavePaths().data);

  return {
    id: 'direct',

    async fetch(path: string, body: Record<string, unknown> = {}): Promise<MarketResult> {
      try {
        switch (path) {
          case 'quote': {
            const symbol = String(body.symbol ?? '').trim();
            if (!symbol) return { ok: false, error: 'symbol required' };
            return { ok: true, data: await getStockQuote(symbol) };
          }
          case 'detail': {
            const symbol = String(body.symbol ?? '').trim();
            if (!symbol) return { ok: false, error: 'symbol required' };
            return { ok: true, data: await getStockDetail(symbol) };
          }
          case 'quote-batch': {
            const symbols = (body.symbols as string[]) ?? [];
            const rows = await Promise.all(
              symbols.map(async (s) => {
                try {
                  return await getStockQuote(s);
                } catch {
                  return null;
                }
              }),
            );
            return { ok: true, data: rows.filter(Boolean) };
          }
          case 'kline': {
            const symbol = String(body.symbol ?? '').trim();
            if (!symbol) return { ok: false, error: 'symbol required' };
            const days = Number(body.days) > 0 ? Number(body.days) : 60;
            const period = String(body.period ?? 'day');
            return { ok: true, data: await getStockKline(symbol, period, days) };
          }
          case 'timeline': {
            const symbol = String(body.symbol ?? '').trim();
            if (!symbol) return { ok: false, error: 'symbol required' };
            return { ok: true, data: await getStockTimeline(symbol, String(body.range ?? '1d')) };
          }
          case 'trades': {
            const symbol = String(body.symbol ?? '').trim();
            if (!symbol) return { ok: false, error: 'symbol required' };
            return { ok: true, data: await getStockTrades(symbol, Number(body.limit) || 50) };
          }
          case 'f10': {
            const symbol = String(body.symbol ?? '').trim();
            if (!symbol) return { ok: false, error: 'symbol required' };
            const type = body.type ? String(body.type) : '';
            return { ok: true, data: type ? await getEastmoneyF10Raw(type, symbol) : await getEastmoneyF10(symbol) };
          }
          case 'hot': {
            const limit = Number(body.limit) > 0 ? Number(body.limit) : 20;
            const hasStyle = !!(body.period || body.list_type || body.stock_type);
            if (hasStyle) {
              return {
                ok: true,
                data: await get10jqkaRankList(
                  {
                    stock_type: String(body.stock_type ?? 'a'),
                    type: String(body.period ?? 'hour'),
                    list_type: String(body.list_type ?? 'normal'),
                  },
                  limit,
                ),
              };
            }
            return { ok: true, data: await getEastmoneyRankList(String(body.type ?? 'hot'), limit) };
          }
          case 'market': {
            const mode = String(body.mode ?? '');
            if (mode === 'pool') {
              return {
                ok: true,
                data: {
                  pool: await getAnomalyPool({
                    riseMin: Number(body.riseMin) > 0 ? Number(body.riseMin) : 6,
                    riseMax: Number(body.riseMax) > 0 ? Number(body.riseMax) : 9.9,
                    marketValueMax: Number(body.marketValueMax) > 0 ? Number(body.marketValueMax) : 500,
                    limit: Math.min(Number(body.limit) || 20, 50),
                  }),
                },
              };
            }
            if (mode === 'bigorder') {
              return {
                ok: true,
                data: await getBigOrderAlerts({
                  bigOrderMin: Number(body.bigOrderMin) > 0 ? Number(body.bigOrderMin) : 100_000,
                  limit: Math.min(Number(body.limit) || 20, 50),
                }),
              };
            }
            return { ok: false, error: 'mode must be pool or bigorder' };
          }
          case 'stocks': {
            return { ok: true, data: await getStockList() };
          }
          case 'stocks/search': {
            const q = String(body.q ?? body.query ?? '').trim();
            return { ok: true, data: await searchStocks(0, q) };
          }
          case 'hotstocks': {
            const source = body.source ? String(body.source) : undefined;
            return { ok: true, data: await getHotStocks(0, String(body.type ?? 'a'), source) };
          }
          case 'news': {
            const page = await fetchNews(Number(body.size) || 10, String(body.sortEnd ?? ''));
            return { ok: true, data: page };
          }
          case 'trade-days': {
            return { ok: true, data: getTradeDays(Number(body.year) || undefined) };
          }
          default:
            return { ok: false, error: 'unknown data path: ' + path };
        }
      } catch (e) {
        return fail(e);
      }
    },

    async fetchGet(path: string, query: Record<string, string | number> = {}): Promise<MarketResult> {
      try {
        if (path === 'stocks') return { ok: true, data: await getStockList() };
        if (path === 'stocks/search') {
          return { ok: true, data: await searchStocks(0, String(query.q ?? '')) };
        }
        if (path === 'trade-days') {
          return { ok: true, data: getTradeDays(Number(query.year) || undefined) };
        }
        if (path === 'news') {
          const page = await fetchNews(Number(query.size) || 10, String(query.sortEnd ?? ''));
          return { ok: true, data: page };
        }
        return { ok: false, error: 'unknown data path: ' + path };
      } catch (e) {
        return fail(e);
      }
    },
  };
}
