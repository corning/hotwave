/**
 * 东财 7×24 快讯（内置数据源）
 *
 * 直接抓取东财快讯列表，60s 内存缓存；分页用 sortEnd 游标。
 */

import { fetchWithFamilyFallback } from '../../common/fetch.js';

const EASTMONEY_URL = 'https://np-listapi.eastmoney.com/comm/web/getFastNewsList';
const CACHE_TTL = 60_000;

type NewsRow = {
  id: string;
  title: string;
  summary: string;
  time: string;
  commentCount: number;
  images: unknown[];
};

type NewsPage = { rows: NewsRow[]; sortEnd: string; hasMore: boolean };

const cache = new Map<number, { ts: number; page: NewsPage }>();

function cleanSummary(summary: string): string {
  let s = (summary || '').trim();
  if (s.startsWith('【')) {
    const end = s.indexOf('】');
    if (end > 0) s = s.substring(end + 1).trim();
  }
  return s;
}

export async function fetchNews(size = 10, sortEnd = ''): Promise<NewsPage> {
  const n = Math.max(Math.min(Number(size) || 10, 50), 1);
  if (!sortEnd) {
    const c = cache.get(n);
    if (c && Date.now() - c.ts < CACHE_TTL) return c.page;
  }
  const url = `${EASTMONEY_URL}?client=web&biz=web_724&fastColumn=102&sortEnd=${encodeURIComponent(sortEnd)}&pageSize=${n}&req_trace=1`;
  const resp = await fetchWithFamilyFallback(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
      Referer: 'https://kuaixun.eastmoney.com/',
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!resp.ok) throw new Error('eastmoney ' + resp.status);
  const json: any = await resp.json();
  const raw = json?.data?.fastNewsList ?? [];
  const rows: NewsRow[] = raw.map((n2: any) => ({
    id: n2.code ?? '',
    title: n2.title ?? '',
    summary: cleanSummary(n2.summary ?? ''),
    time: n2.showTime ?? '',
    commentCount: Number(n2.pinglun_Num ?? 0),
    images: Array.isArray(n2.image) ? n2.image : [],
  }));
  const nextSortEnd = json?.data?.sortEnd ?? '';
  const page: NewsPage = { rows, sortEnd: nextSortEnd, hasMore: rows.length >= n };
  if (!sortEnd) cache.set(n, { ts: Date.now(), page });
  return page;
}
