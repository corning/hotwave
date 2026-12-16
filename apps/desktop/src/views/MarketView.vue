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
              <input
                v-model="keyword"
                class="input"
                placeholder="搜索股票代码或名称，例如 000001 / 平安银行"
                @keydown.enter="doSearch"
              />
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

            <div class="card">
              <div class="card-title">自选股 <span class="muted">· {{ watchlist.length }}</span></div>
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
                  <div class="card-title" style="margin: 0">日 K</div>
                  <div class="legend">
                    <span><i class="legend-dot updot"></i>涨</span>
                    <span><i class="legend-dot downdot"></i>跌</span>
                    <span v-if="ma5.length" class="ma5-legend">MA5</span>
                  </div>
                </div>
                <div v-if="loadingDetail" class="empty"><div class="spinner"></div></div>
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
import { computed, onMounted, ref } from 'vue';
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

const watchlist = ref<any[]>([]);
const quotes = ref<Record<string, any>>({});
const loading = ref(true);
const keyword = ref('');
const searching = ref(false);
const searchResults = ref<any[]>([]);
const selected = ref<any | null>(null);
const quote = ref<any | null>(null);
const kline = ref<any[]>([]);
const loadingDetail = ref(false);
const detailError = ref('');

function quoteOf(item: any): any {
  return (
    quotes.value[item.symbol] ||
    quotes.value[item.symbol?.replace(/^(sh|sz|bj)/, '')] ||
    Object.values(quotes.value).find((q: any) => q.code === item.symbol || q.symbol === item.symbol) ||
    null
  );
}

async function loadWatchlist() {
  loading.value = true;
  try {
    const list = asArray(await api('GET', '/api/watchlist'));
    watchlist.value = list;
    await loadQuotes(list);
    if (selected.value && !list.some((x) => x.symbol === selected.value!.symbol)) {
      selected.value = null;
      quote.value = null;
      kline.value = [];
    }
  } catch (e) {
    toast(errorText(e), 'error');
  } finally {
    loading.value = false;
  }
}

async function loadQuotes(list: any[]) {
  if (!list.length) {
    quotes.value = {};
    return;
  }
  const symbols = list.map((x) => x.symbol).filter(Boolean).join(',');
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
  } catch {
    /* 行情批量失败不阻塞页面 */
  }
}

async function reload() {
  await loadWatchlist();
  if (selected.value) await selectStock(selected.value.symbol);
}

async function doSearch() {
  const q = keyword.value.trim();
  if (!q) return;
  searching.value = true;
  try {
    const r = await callRaw('GET', '/api/stock/search', { query: { q } });
    const payload = r && r.ok === true ? r.payload : r;
    searchResults.value = asArray(payload);
    if (!searchResults.value.length) toast('没有找到匹配的股票', 'info');
  } catch (e) {
    toast(errorText(e), 'error');
  } finally {
    searching.value = false;
  }
}

async function addDirect() {
  const symbol = keyword.value.trim();
  if (!symbol) return;
  await addWatch({ symbol, name: '', market: '' });
}

async function addWatch(r: any) {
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
    }
  } catch (e) {
    toast(errorText(e), 'error');
  }
}

async function selectStock(symbol: string) {
  const item = watchlist.value.find((x) => x.symbol === symbol) || { symbol };
  selected.value = item;
  loadingDetail.value = true;
  detailError.value = '';
  try {
    const [q, k] = await Promise.all([
      api('GET', '/api/stock/quote', { query: { symbol } }),
      callRaw('GET', '/api/stock/kline', { query: { symbol, limit: 60, period: 'day' } }),
    ]);
    quote.value = q;
    const kp = k && k.ok === true ? k.payload : k;
    kline.value = asArray(kp);
  } catch (e) {
    detailError.value = errorText(e);
    quote.value = null;
    kline.value = [];
  } finally {
    loadingDetail.value = false;
  }
}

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
  if (!store.online) toast('运行时未连接，行情可能无法加载', 'info');
});
</script>

<style scoped>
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

.kline-svg {
  width: 100%;
  height: 190px;
}

.kline-svg .grid line {
  stroke: var(--border);
  stroke-width: 0.6;
}

.kline-svg .axis text {
  fill: var(--text-caption);
  font-size: 9px;
  font-family: var(--font);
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
</style>
