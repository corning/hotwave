<template>
  <div class="view">
    <div class="view-scroll">
      <div class="view-inner">
        <div class="view-head">
          <div>
            <h1>行情</h1>
            <p>自选股与个股行情，数据来自本机 HotWave 运行时。</p>
          </div>
          <div class="head-actions">
            <button class="btn ghost small" :disabled="loading" @click="reload">
              <AppIcon name="refresh" :size="14" />刷新
            </button>
          </div>
        </div>

        <div class="split">
          <div>
            <div class="search-row">
              <div class="search-input-wrap">
                <input
                  v-model="keyword"
                  class="input"
                  placeholder="搜索股票代码或名称，例如 000001 / 平安银行"
                  @keydown.enter="doSearch"
                />
                <button
                  v-if="keyword || searchResults.length"
                  class="search-clear"
                  title="清空搜索"
                  @click="clearSearch"
                >
                  <AppIcon name="x" :size="13" />
                </button>
              </div>
              <button class="btn" :disabled="searching" @click="doSearch">
                <AppIcon name="search" :size="14" />搜索
              </button>
              <button
                class="btn ghost"
                :disabled="!keyword.trim()"
                title="按代码直接加入自选"
                @click="addDirect"
              >
                <AppIcon name="plus" :size="14" />直接添加
              </button>
            </div>

            <div v-if="searchResults.length" class="search-results">
              <div class="search-results-head">
                <span class="muted">搜索结果 · {{ searchResults.length }}</span>
                <button class="icon-btn" title="关闭搜索结果" @click="closeResults">
                  <AppIcon name="x" :size="13" />
                </button>
              </div>
              <div class="search-results-list">
                <div v-for="r in searchResults" :key="r.symbol" class="search-result">
                  <div>
                    <div>{{ r.name || r.symbol }}</div>
                    <div class="code">{{ r.symbol }} · {{ r.tsCode || r.ts_code || '' }}</div>
                  </div>
                  <button class="btn small" @click="addWatch(r)">
                    <AppIcon name="plus" :size="12" />自选
                  </button>
                </div>
              </div>
            </div>

            <div class="card">
              <div class="card-title">
                自选股 <span class="muted">· {{ watchlist.length }}</span>
                <span class="muted" style="font-size: 12px; font-weight: 400; margin-left: 8px">
                  {{ isTradingTime() ? '交易时段 · 每 2 秒自动刷新' : '非交易时段' }}
                  <template v-if="lastUpdated"> · {{ lastUpdated }}</template>
                </span>
              </div>
              <div v-if="loading" class="empty">
                <div class="spinner"></div>
              </div>
              <div v-else-if="!watchlist.length" class="empty">
                <div class="empty-icon"><AppIcon name="market" :size="18" /></div>
                <div>还没有自选股</div>
                <div>在上方搜索并添加，或让 Agent 帮你加自选。</div>
              </div>
              <div v-else class="table-wrap">
                <table class="data">
                  <thead>
                    <tr>
                      <th>名称</th>
                      <th>代码</th>
                      <th class="table-num">最新价</th>
                      <th class="table-num">涨跌幅</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr
                      v-for="item in watchlist"
                      :key="item.symbol"
                      class="watch-row"
                      :class="{ selected: selected && selected.symbol === item.symbol }"
                      @click="selectStock(item.symbol)"
                    >
                      <td>{{ quoteOf(item)?.name || item.name || item.symbol }}</td>
                      <td class="mono">{{ item.symbol }}</td>
                      <td class="table-num mono">{{ quoteOf(item) ? fmtPrice(quoteOf(item).price) : '—' }}</td>
                      <td
                        class="table-num mono"
                        :class="quoteOf(item) ? pctClass(quoteOf(item).pctChg) : 'muted'"
                      >
                        {{ quoteOf(item) ? fmtPct(quoteOf(item).pctChg) : '—' }}
                      </td>
                      <td class="table-num">
                        <button class="icon-btn" title="移除自选" @click.stop="removeWatch(item)">
                          <AppIcon name="x" :size="13" />
                        </button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div class="card">
            <template v-if="selected && quote">
              <div class="quote-hero">
                <div>
                  <div class="card-title" style="margin-bottom: 4px">
                    {{ quote.name || selected.name || selected.symbol }}
                    <span class="mono muted"> {{ quote.symbol || selected.symbol }}</span>
                  </div>
                  <div class="quote-price" :class="pctClass(quote.pctChg)">{{ fmtPrice(quote.price) }}</div>
                </div>
                <div class="quote-meta">
                  <span class="quote-chg" :class="pctClass(quote.pctChg)">
                    {{ num(quote.change) >= 0 ? '+' : '' }}{{ fmtPrice(quote.change) }}
                    {{ fmtPct(quote.pctChg) }}
                  </span>
                  <span class="muted">昨收 {{ fmtPrice(quote.preClose) }}</span>
                </div>
              </div>

              <div class="quote-grid">
                <div><div class="k">今开</div><div class="v">{{ fmtPrice(quote.open) }}</div></div>
                <div><div class="k">最高</div><div class="v up">{{ fmtPrice(quote.high) }}</div></div>
                <div><div class="k">最低</div><div class="v down">{{ fmtPrice(quote.low) }}</div></div>
                <div><div class="k">换手率</div><div class="v">{{ fmtNum(quote.turnover) }}%</div></div>
                <div><div class="k">成交量</div><div class="v">{{ fmtCompact(quote.volume) }}手</div></div>
                <div><div class="k">成交额</div><div class="v">{{ fmtCompact(quote.amount) }}</div></div>
                <div><div class="k">市盈率</div><div class="v">{{ quote.pe ? fmtNum(quote.pe) : '—' }}</div></div>
                <div><div class="k">市净率</div><div class="v">{{ quote.pb ? fmtNum(quote.pb) : '—' }}</div></div>
              </div>

              <div class="kline-wrap">
                <div class="kline-head">
                  <div class="kline-title">
                    <div class="period-tabs">
                      <button
                        v-for="p in periods"
                        :key="p.value"
                        type="button"
                        class="period-tab"
                        :class="{ active: period === p.value }"
                        @click="changePeriod(p.value)"
                      >
                        {{ p.label }}
                      </button>
                    </div>
                  </div>
                  <div v-if="period !== 'minute'" class="legend">
                    <span><i class="legend-dot updot"></i>涨</span>
                    <span><i class="legend-dot downdot"></i>跌</span>
                    <span v-if="ma5.length" class="ma5-legend">MA5</span>
                  </div>
                  <div v-else class="legend">
                    <span><i class="legend-dot price-dot"></i>价格</span>
                    <span><i class="legend-dot avg-dot"></i>均价</span>
                    <span>昨收 {{ fmtPrice(quote.preClose) }}</span>
                  </div>
                </div>
                <div v-if="loadingDetail" class="empty"><div class="spinner"></div></div>
                <template v-else-if="period === 'minute'">
                  <div v-if="!timeline.length" class="empty">暂无分时数据</div>
                  <svg v-else class="kline-svg" viewBox="0 0 600 190" preserveAspectRatio="none">
                    <g class="grid">
                      <line
                        v-for="g in timelineChart.grid"
                        :key="g.y"
                        :x1="timelineChart.padL"
                        :x2="timelineChart.W - timelineChart.padR"
                        :y1="g.y"
                        :y2="g.y"
                      />
                      <line
                        v-for="g in timelineChart.timeGrid"
                        :key="'t' + g.slot"
                        :x1="g.x"
                        :x2="g.x"
                        :y1="timelineChart.padT"
                        :y2="timelineChart.plotBottom"
                      />
                    </g>
                    <g class="axis">
                      <text
                        v-for="g in timelineChart.grid"
                        :key="g.y"
                        :x="timelineChart.W - timelineChart.padR + 6"
                        :y="g.y + 3"
                      >
                        {{ g.label }}
                      </text>
                    </g>
                    <line
                      v-if="timelineChart.preCloseY !== null"
                      class="preclose"
                      :x1="timelineChart.padL"
                      :x2="timelineChart.W - timelineChart.padR"
                      :y1="timelineChart.preCloseY"
                      :y2="timelineChart.preCloseY"
                    />
                    <polyline class="avg-line" :points="timelineChart.avg" />
                    <polyline class="price-line" :points="timelineChart.price" />
                    <g class="time-axis">
                      <line
                        v-for="t in timelineChart.timeTicks"
                        :key="'tick-' + t.slot"
                        class="tick"
                        :x1="t.x"
                        :x2="t.x"
                        :y1="timelineChart.plotBottom"
                        :y2="timelineChart.plotBottom + 4"
                      />
                      <text
                        v-for="t in timelineChart.timeTicks"
                        :key="'label-' + t.slot"
                        :x="t.x"
                        :y="timelineChart.H - 3"
                        :text-anchor="t.anchor"
                      >
                        {{ t.label }}
                      </text>
                    </g>
                  </svg>
                </template>
                <div v-else-if="!kline.length" class="empty">暂无 K 线数据</div>
                <svg v-else class="kline-svg" viewBox="0 0 600 190" preserveAspectRatio="none">
                  <g class="grid">
                    <line v-for="g in chart.grid" :key="g.y" :x1="chart.padL" :x2="chart.W - chart.padR" :y1="g.y" :y2="g.y" />
                  </g>
                  <g class="axis">
                    <text v-for="g in chart.grid" :key="g.y" :x="chart.W - chart.padR + 6" :y="g.y + 3">
                      {{ g.label }}
                    </text>
                  </g>
                  <g class="candles">
                    <g
                      v-for="(c, ci) in chart.candles"
                      :key="ci"
                      :class="c.up ? 'candle up' : 'candle down'"
                    >
                      <line :x1="c.x" :x2="c.x" :y1="c.wickTop" :y2="c.wickBottom" />
                      <rect :x="c.x - c.w / 2" :y="c.top" :width="c.w" :height="Math.max(1, c.height)" />
                    </g>
                  </g>
                  <polyline v-if="chart.ma5" class="ma5" :points="chart.ma5" />
                </svg>
              </div>
            </template>
            <div v-else class="empty">
              <div class="empty-icon"><AppIcon name="trend" :size="18" /></div>
              <div>选择一只自选股查看行情与 K 线</div>
              <div class="muted">也可以直接问 Agent：分析某只股票</div>
            </div>
            <div v-if="detailError" class="alert error" style="margin-top: 10px">{{ detailError }}</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import AppIcon from '../components/AppIcon.vue';
import { api, callRaw } from '../lib/api';
import {
  asArray,
  errorText,
  fmtCompact,
  fmtNum,
  fmtPct,
  fmtPrice,
  num,
  pctClass,
} from '../lib/format';
import { store, toast } from '../lib/store';
import { beijingMinutes, isAshareTradingDay } from '../../../../src/common/market-time';
import { TIMELINE_AXIS_MAX, TIMELINE_TICKS, timelineSlot } from '../lib/timeline-axis';

const watchlist = ref<any[]>([]);
const quotes = ref<Record<string, any>>({});
const loading = ref(true);
const keyword = ref('');
const searching = ref(false);
const searchResults = ref<any[]>([]);
const selected = ref<any | null>(null);
const quote = ref<any | null>(null);
const kline = ref<any[]>([]);
const timeline = ref<any[]>([]);
const loadingDetail = ref(false);
const detailError = ref('');
const lastUpdated = ref('');
let pollTimer: ReturnType<typeof setInterval> | null = null;
let pollingInFlight = false;
let searchSeq = 0;

const POLL_INTERVAL_MS = 2000;
const KLINE_LIMIT = 60;

type ChartPeriod = 'minute' | 'day' | 'week' | 'month';
const periods: Array<{ value: ChartPeriod; label: string }> = [
  { value: 'minute', label: '分时' },
  { value: 'day', label: '日K' },
  { value: 'week', label: '周K' },
  { value: 'month', label: '月K' },
];
const period = ref<ChartPeriod>('day');

function isValidSymbol(symbol: any): boolean {
  const s = String(symbol ?? '').trim();
  return (
    /^(sh|sz|bj)\d{6}$/i.test(s) ||
    /^\d{6}$/.test(s) ||
    /^\d{6}\.(sh|sz|bj)$/i.test(s) ||
    /^idx\d{6}$/i.test(s)
  );
}

/** 把 600519 / sh600519 / 600519.SH 规范成可直接保存的代码；名称返回 null。 */
function normalizeCodeInput(input: string): string | null {
  const raw = String(input ?? '').trim();
  if (/^(sh|sz|bj)\d{6}$/i.test(raw)) return raw.toLowerCase();
  if (/^\d{6}\.(sh|sz|bj)$/i.test(raw)) {
    const [code, market] = raw.split('.');
    return `${market.toLowerCase()}${code}`;
  }
  if (/^\d{6}$/.test(raw)) return raw;
  if (/^idx\d{6}$/i.test(raw)) return raw.toLowerCase();
  return null;
}

/** 与 APP 股票详情一致：A 股交易时段（北京时间）每 2 秒刷新。 */
function isTradingTime(): boolean {
  if (!isAshareTradingDay()) return false;
  const m = beijingMinutes();
  return (m >= 9 * 60 + 30 && m < 11 * 60 + 30) || (m >= 13 * 60 && m < 15 * 60);
}

function touchUpdated(): void {
  lastUpdated.value = new Date().toLocaleTimeString('zh-CN', { hour12: false });
}

function quoteOf(item: any): any {
  return (
    quotes.value[item.symbol] ||
    quotes.value[item.symbol?.replace(/^(sh|sz|bj)/i, '')] ||
    Object.values(quotes.value).find((q: any) => q.code === item.symbol || q.symbol === item.symbol) ||
    null
  );
}

/** 兼容旧版本错误写入的中文名称自选（例如 symbol=万马股份）：唯一匹配时自动修正。 */
async function repairInvalidWatchlist(list: any[]): Promise<boolean> {
  let changed = false;
  for (const item of list) {
    if (isValidSymbol(item.symbol)) continue;
    const q = String(item.name || item.symbol || '').trim();
    if (!q) continue;
    try {
      const r = await callRaw('GET', '/api/stock/search', { query: { q } });
      const matches = asArray(r && r.ok === true ? r.payload : r);
      if (matches.length !== 1) continue;
      const m = matches[0];
      if (!isValidSymbol(m.symbol)) continue;
      // 先添加正确的代码，再删除旧的错误条目，避免中途失败导致自选丢失
      await api('POST', '/api/watchlist', {
        body: {
          symbol: m.symbol,
          name: m.name || item.name || '',
          market: m.market || '',
          type: item.type || 'stock',
          note: item.note || '',
        },
      });
      await api('DELETE', `/api/watchlist/${encodeURIComponent(item.symbol)}`);
      changed = true;
      toast(`已修正自选股代码：${item.symbol} → ${m.symbol} ${m.name || ''}`, 'info', 4000);
    } catch {
      /* 修复失败时保留原条目，用户可手动移除 */
    }
  }
  return changed;
}

async function loadWatchlist() {
  loading.value = true;
  try {
    let list = asArray(await api('GET', '/api/watchlist'));
    if (await repairInvalidWatchlist(list)) {
      list = asArray(await api('GET', '/api/watchlist'));
    }
    watchlist.value = list;
    await loadQuotes(list);
    if (selected.value && !list.some((x) => x.symbol === selected.value!.symbol)) {
      selected.value = null;
      quote.value = null;
      kline.value = [];
      timeline.value = [];
    }
    // 默认选中第一只自选，打开行情页即可看到行情与 K 线
    if (!selected.value && list.length) {
      const first = list.find((x) => isValidSymbol(x.symbol)) || list[0];
      await selectStock(first.symbol);
    }
  } catch (e) {
    toast(errorText(e), 'error');
  } finally {
    loading.value = false;
  }
}

async function loadQuotes(list: any[]): Promise<boolean> {
  const valid = list.filter((x) => isValidSymbol(x.symbol));
  if (!valid.length) {
    quotes.value = {};
    return false;
  }
  const symbols = valid.map((x) => x.symbol).filter(Boolean).join(',');
  try {
    const r = await callRaw('GET', '/api/stock/quote-batch', { query: { symbols } });
    const payload = r && r.ok === true ? r.payload : r;
    const map: Record<string, any> = {};
    if (Array.isArray(payload)) {
      for (const q of payload) {
        if (q && q.symbol) map[q.symbol] = q;
        if (q && q.code) map[q.code] = q;
      }
    } else if (payload && typeof payload === 'object') {
      for (const [k, v] of Object.entries(payload)) {
        if (v && typeof v === 'object') map[k] = v;
      }
    }
    quotes.value = map;
    touchUpdated();
    return true;
  } catch {
    /* 行情批量失败不阻塞页面 */
    return false;
  }
}

async function reload() {
  await loadWatchlist();
  if (selected.value) await selectStock(selected.value.symbol);
}

async function doSearch() {
  const q = keyword.value.trim();
  if (!q) return;
  const seq = ++searchSeq;
  searching.value = true;
  try {
    const r = await callRaw('GET', '/api/stock/search', { query: { q } });
    if (seq !== searchSeq) return;
    const payload = r && r.ok === true ? r.payload : r;
    searchResults.value = asArray(payload);
    if (!searchResults.value.length) toast('没有找到匹配的股票', 'info');
  } catch (e) {
    if (seq !== searchSeq) return;
    toast(errorText(e), 'error');
  } finally {
    if (seq === searchSeq) searching.value = false;
  }
}

/** 清空搜索文字与结果；同时忽略仍在途的搜索响应，避免结果被旧请求重新填回。 */
function clearSearch() {
  searchSeq += 1;
  keyword.value = '';
  searchResults.value = [];
  searching.value = false;
}

/** 只关闭搜索结果列表，保留搜索框文字，方便修改后重新搜索。 */
function closeResults() {
  searchSeq += 1;
  searchResults.value = [];
  searching.value = false;
}

async function addDirect() {
  const raw = keyword.value.trim();
  if (!raw) return;
  const code = normalizeCodeInput(raw);
  if (code) {
    await addWatch({ symbol: code, name: '', market: '' });
    return;
  }
  // 输入的是名称：先搜索；唯一匹配直接添加，多条则让用户从结果中选择
  const seq = ++searchSeq;
  searching.value = true;
  try {
    const r = await callRaw('GET', '/api/stock/search', { query: { q: raw } });
    if (seq !== searchSeq) return;
    const list = asArray(r && r.ok === true ? r.payload : r);
    searchResults.value = list;
    if (list.length === 1) {
      await addWatch(list[0]);
    } else if (list.length > 1) {
      toast('找到多只匹配股票，请在搜索结果中选择', 'info');
    } else {
      toast('未找到匹配股票，请输入 6 位股票代码或完整名称', 'error');
    }
  } catch (e) {
    if (seq !== searchSeq) return;
    toast(errorText(e), 'error');
  } finally {
    if (seq === searchSeq) searching.value = false;
  }
}

async function addWatch(r: any) {
  if (!isValidSymbol(r.symbol)) {
    toast('股票代码格式无效，请输入 6 位代码或从搜索结果添加', 'error');
    return;
  }
  try {
    await api('POST', '/api/watchlist', {
      body: {
        symbol: r.symbol,
        name: r.name || '',
        market: r.market || '',
        type: 'stock',
      },
    });
    toast(`已添加 ${r.name || r.symbol} 到自选`, 'success');
    searchResults.value = searchResults.value.filter((x) => x.symbol !== r.symbol);
    await loadWatchlist();
  } catch (e) {
    toast(errorText(e), 'error');
  }
}

async function removeWatch(item: any) {
  try {
    await api('DELETE', `/api/watchlist/${encodeURIComponent(item.symbol)}`);
    toast(`已移除 ${item.name || item.symbol}`, 'info');
    watchlist.value = watchlist.value.filter((x) => x.symbol !== item.symbol);
    await loadQuotes(watchlist.value);
    if (selected.value?.symbol === item.symbol) {
      selected.value = null;
      quote.value = null;
      kline.value = [];
      timeline.value = [];
      const next = watchlist.value.find((x) => isValidSymbol(x.symbol));
      if (next) await selectStock(next.symbol);
    }
  } catch (e) {
    toast(errorText(e), 'error');
  }
}

async function fetchSelected(symbol: string, p: ChartPeriod = period.value) {
  const quotePromise = api('GET', '/api/stock/quote', { query: { symbol } });
  if (p === 'minute') {
    const [q, t] = await Promise.all([
      quotePromise,
      api('GET', '/api/stock/timeline', { query: { symbol, range: '1d' } }),
    ]);
    return { quote: q, kline: [] as any[], timeline: asArray(t) };
  }
  const [q, k] = await Promise.all([
    quotePromise,
    api('GET', '/api/stock/kline', { query: { symbol, limit: KLINE_LIMIT, period: p } }),
  ]);
  return { quote: q, kline: asArray(k), timeline: [] as any[] };
}

async function selectStock(symbol: string) {
  const item = watchlist.value.find((x) => x.symbol === symbol) || { symbol };
  selected.value = item;
  detailError.value = '';
  if (!isValidSymbol(symbol)) {
    loadingDetail.value = false;
    quote.value = null;
    kline.value = [];
    timeline.value = [];
    detailError.value = '股票代码无效，请移除该自选后重新搜索或输入 6 位代码添加。';
    return;
  }
  loadingDetail.value = true;
  const p = period.value;
  try {
    const data = await fetchSelected(symbol, p);
    if (selected.value?.symbol !== symbol || period.value !== p) return;
    quote.value = data.quote;
    kline.value = data.kline;
    timeline.value = data.timeline;
    touchUpdated();
  } catch (e) {
    detailError.value = errorText(e);
    quote.value = null;
    kline.value = [];
    timeline.value = [];
  } finally {
    if (selected.value?.symbol === symbol && period.value === p) loadingDetail.value = false;
  }
}

async function changePeriod(p: ChartPeriod) {
  if (period.value === p) return;
  period.value = p;
  if (!selected.value || !isValidSymbol(selected.value.symbol)) {
    kline.value = [];
    timeline.value = [];
    return;
  }
  const symbol = selected.value.symbol;
  loadingDetail.value = true;
  detailError.value = '';
  kline.value = [];
  timeline.value = [];
  try {
    const data = await fetchSelected(symbol, p);
    if (selected.value?.symbol !== symbol || period.value !== p) return;
    quote.value = data.quote;
    kline.value = data.kline;
    timeline.value = data.timeline;
    touchUpdated();
  } catch (e) {
    detailError.value = errorText(e);
  } finally {
    if (selected.value?.symbol === symbol && period.value === p) loadingDetail.value = false;
  }
}

async function refreshSelected() {
  if (!selected.value || !isValidSymbol(selected.value.symbol)) return;
  const symbol = selected.value.symbol;
  const p = period.value;
  try {
    const data = await fetchSelected(symbol, p);
    if (selected.value?.symbol !== symbol || period.value !== p) return;
    quote.value = data.quote;
    kline.value = data.kline;
    timeline.value = data.timeline;
    touchUpdated();
  } catch {
    /* 轮询失败静默处理，不打断当前展示 */
  }
}

async function pollMarket() {
  if (pollingInFlight || !store.online) return;
  if (document.visibilityState === 'hidden') return;
  if (!isTradingTime()) return;
  pollingInFlight = true;
  try {
    await Promise.all([
      watchlist.value.length ? loadQuotes(watchlist.value) : Promise.resolve(),
      refreshSelected(),
    ]);
  } finally {
    pollingInFlight = false;
  }
}

function startPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(() => {
    void pollMarket();
  }, POLL_INTERVAL_MS);
}

const timelineChart = computed(() => {
  const W = 600;
  const H = 190;
  const padL = 4;
  const padR = 46;
  const padT = 8;
  const padB = 24; // 底部留给时间刻度
  const plotBottom = H - padB;
  const empty = {
    W,
    H,
    padL,
    padR,
    padT,
    plotBottom,
    grid: [],
    timeGrid: [],
    timeTicks: [],
    price: '',
    avg: '',
    preCloseY: null as number | null,
  };
  const points: Array<{ slot: number; price: number; avgPrice: number }> = [];
  for (const d of timeline.value) {
    const price = num(d.price);
    if (!(price > 0)) continue;
    const slot = timelineSlot(String(d.time ?? ''));
    // 只画交易时段内的点；盘前、午休、15:30 后的数据丢弃
    if (slot === null) continue;
    points.push({ slot, price, avgPrice: num(d.avgPrice) || price });
  }
  if (!points.length) return empty;

  const preClose = num(quote.value?.preClose) || points[0].price;
  const prices = points.map((d) => d.price);
  const avgs = points.map((d) => d.avgPrice);
  let max = Math.max(...prices, ...avgs, preClose);
  let min = Math.min(...prices, ...avgs, preClose);
  if (!Number.isFinite(max) || !Number.isFinite(min) || max <= 0) return empty;
  if (max === min) {
    max += 1;
    min -= 1;
  }
  const padding = (max - min) * 0.08;
  max += padding;
  min -= padding;
  const y = (v: number) => padT + ((max - v) / (max - min)) * (plotBottom - padT);
  // 横轴固定为完整交易时段（09:30–11:30 / 13:00–15:00 / 15:00–15:30），
  // 按真实时间落位，午休不占宽度。盘中未走完的时间段留空，不再把已有数据拉满全天。
  const x = (slot: number) => padL + (slot * (W - padL - padR)) / TIMELINE_AXIS_MAX;
  const price = points.map((d) => `${x(d.slot)},${y(d.price)}`).join(' ');
  const avg = points.map((d) => `${x(d.slot)},${y(d.avgPrice)}`).join(' ');
  const grid = [0, 0.5, 1].map((t) => ({
    y: padT + (plotBottom - padT) * t,
    label: (max - (max - min) * t).toFixed(2),
  }));
  const timeTicks = TIMELINE_TICKS.map((t) => ({ ...t, x: x(t.slot) }));
  return {
    W,
    H,
    padL,
    padR,
    padT,
    plotBottom,
    grid,
    timeGrid: timeTicks.slice(1, -1),
    timeTicks,
    price,
    avg,
    preCloseY: y(preClose),
  };
});

const ma5 = computed(() => {
  const data = kline.value;
  if (data.length < 5) return [];
  const out: number[] = [];
  for (let i = 0; i < data.length; i++) {
    if (i < 4) {
      out.push(NaN);
      continue;
    }
    let sum = 0;
    for (let j = i - 4; j <= i; j++) sum += num(data[j].close);
    out.push(sum / 5);
  }
  return out;
});

const chart = computed(() => {
  const data = kline.value;
  const W = 600;
  const H = 190;
  const padL = 4;
  const padR = 46;
  const padT = 8;
  const padB = 10;
  if (!data.length) {
    return { W, H, padL, padR, candles: [], grid: [], ma5: '' };
  }
  const highs = data.map((d) => num(d.high));
  const lows = data.map((d) => num(d.low));
  let max = Math.max(...highs);
  let min = Math.min(...lows);
  if (max === min) {
    max += 1;
    min -= 1;
  }
  const padding = (max - min) * 0.06;
  max += padding;
  min -= padding;
  const y = (v: number) => padT + ((max - v) / (max - min)) * (H - padT - padB);
  const step = (W - padL - padR) / data.length;
  const w = Math.max(2, Math.min(9, step * 0.62));
  const candles = data.map((d, i) => {
    const open = num(d.open);
    const close = num(d.close);
    const top = y(Math.max(open, close));
    const bottom = y(Math.min(open, close));
    return {
      x: padL + step * i + step / 2,
      w,
      top,
      height: bottom - top,
      wickTop: y(num(d.high)),
      wickBottom: y(num(d.low)),
      up: close >= open,
    };
  });
  const grid = [0, 0.5, 1].map((t) => {
    const val = max - (max - min) * t;
    return { y: padT + (H - padT - padB) * t, label: val.toFixed(2) };
  });
  let ma5Points = '';
  ma5.value.forEach((v, i) => {
    if (Number.isNaN(v)) return;
    ma5Points += `${padL + step * i + step / 2},${y(v)} `;
  });
  return { W, H, padL, padR, candles, grid, ma5: ma5Points.trim() };
});

onMounted(() => {
  void loadWatchlist();
  startPolling();
  if (!store.online) toast('运行时未连接，行情可能无法加载', 'info');
});

onBeforeUnmount(() => {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
});
</script>

<style scoped>
.search-input-wrap {
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
}

.search-input-wrap .input {
  width: 100%;
  padding-right: 32px;
}

.search-clear {
  position: absolute;
  top: 50%;
  right: 6px;
  transform: translateY(-50%);
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: var(--text-caption);
}

.search-clear:hover {
  background: var(--hover);
  color: var(--text);
}

.search-results-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 6px 4px 12px;
  border-bottom: 0.5px solid var(--border);
  font-size: 11.5px;
}

.search-results-head .icon-btn {
  width: 24px;
  height: 24px;
}

.search-results-list {
  max-height: 265px;
  overflow-y: auto;
}

.search-result {
  min-height: 53px;
  box-sizing: border-box;
}

.legend-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 2px;
  margin-right: 4px;
  vertical-align: middle;
}

.updot {
  background: var(--up);
}

.downdot {
  background: var(--down);
}

.ma5-legend {
  color: var(--accent);
}

.kline-title {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: nowrap;
  min-width: 0;
}

.period-tabs {
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: 7px;
  background: var(--surface-2);
  flex: 0 0 auto;
  flex-wrap: nowrap;
}

.period-tab {
  padding: 2px 8px;
  border-radius: 5px;
  font-size: 11px;
  color: var(--text-secondary);
  white-space: nowrap;
  flex: 0 0 auto;
}

.period-tab.active {
  background: var(--surface);
  color: var(--text-strong);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
}

.price-dot {
  background: var(--accent);
}

.avg-dot {
  background: #e6a23c;
}

.kline-svg {
  width: 100%;
  height: 190px;
}

.kline-svg .grid line {
  stroke: var(--border);
  stroke-width: 0.6;
}

.kline-svg .axis text,
.kline-svg .time-axis text {
  fill: var(--text-caption);
  font-size: 9px;
  font-family: var(--font);
}

.kline-svg .time-axis .tick {
  stroke: var(--border);
  stroke-width: 0.6;
}

.kline-svg .candle line {
  stroke-width: 1;
}

.kline-svg .candle rect {
  stroke: none;
}

.kline-svg .candle.up line {
  stroke: var(--up);
}

.kline-svg .candle.up rect {
  fill: var(--up);
}

.kline-svg .candle.down line {
  stroke: var(--down);
}

.kline-svg .candle.down rect {
  fill: var(--down);
}

.kline-svg .ma5 {
  fill: none;
  stroke: var(--accent);
  stroke-width: 1.2;
  opacity: 0.85;
}

.kline-svg .price-line {
  fill: none;
  stroke: var(--accent);
  stroke-width: 1.4;
}

.kline-svg .avg-line {
  fill: none;
  stroke: #e6a23c;
  stroke-width: 1;
  opacity: 0.9;
}

.kline-svg .preclose {
  stroke: var(--text-caption);
  stroke-width: 0.7;
  stroke-dasharray: 3 3;
  opacity: 0.7;
}
</style>
