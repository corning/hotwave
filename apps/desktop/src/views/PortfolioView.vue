<template>
  <div class="view">
    <div class="view-scroll">
      <div class="view-inner">
        <div class="view-head">
          <div>
            <h1>交易</h1>
            <p>账户资产、持仓与成交记录；默认模拟盘，实盘查询需要主机配置东方财富账号。</p>
          </div>
          <div class="head-actions">
            <div class="segment">
              <button :class="{ active: mode === 'paper' }" @click="switchMode('paper')">模拟盘</button>
              <button :class="{ active: mode === 'live' }" @click="switchMode('live')">实盘</button>
            </div>
            <button class="btn ghost small" :disabled="loading" @click="load">
              <AppIcon name="refresh" :size="14" />刷新
            </button>
          </div>
        </div>

        <div v-if="status" class="monitor-stats">
          <span class="tag" :class="status.mode === 'live' ? 'danger' : 'accent'">
            {{ status.mode === 'live' ? '实盘模式' : '模拟盘模式' }}
          </span>
          <span class="tag" :class="status.inTradingSession ? 'success' : ''">
            {{ status.inTradingSession ? '交易时段' : '非交易时段' }}
          </span>
          <span class="tag">单笔上限 {{ fmtCompact(status.maxOrderAmount) }}</span>
          <span class="tag">单票仓位 {{ Math.round(num(status.maxPositionRatio) * 100) }}%</span>
          <span class="tag">实盘今日下单 {{ status.liveOrdersToday }} / {{ status.maxLiveOrdersPerDay }}</span>
        </div>
        <div v-if="status && status.liveReady" class="alert" style="margin-bottom: 14px">
          ⚠️ {{ status.warning || '实盘模式已就绪：下单将提交真实委托' }}
        </div>
        <div v-if="accountError" class="alert error" style="margin-bottom: 14px">{{ accountError }}</div>

        <div class="stat-grid">
          <div class="stat">
            <div class="stat-label">总资产</div>
            <div class="stat-value">{{ fmtMoney(account?.totalAssets) }}</div>
            <div class="stat-foot">{{ mode === 'live' ? '真实资金账户' : '模拟盘' }}</div>
          </div>
          <div class="stat">
            <div class="stat-label">可用资金</div>
            <div class="stat-value">{{ fmtMoney(account?.availableFunds) }}</div>
            <div class="stat-foot">可立即用于买入</div>
          </div>
          <div class="stat">
            <div class="stat-label">持仓市值</div>
            <div class="stat-value">{{ fmtMoney(account?.positionMarketValue) }}</div>
            <div class="stat-foot">按最新价估算</div>
          </div>
        </div>

        <div class="section-title">
          持仓 <span class="count">· {{ positions.length }}</span>
        </div>
        <div class="card" style="padding: 4px 0">
          <div v-if="loading" class="empty"><div class="spinner"></div></div>
          <div v-else-if="!positions.length" class="empty">暂无持仓</div>
          <div v-else class="table-wrap">
            <table class="data">
              <thead>
                <tr>
                  <th>名称</th>
                  <th>代码</th>
                  <th class="table-num">持仓 / 可用</th>
                  <th class="table-num">成本价</th>
                  <th class="table-num">现价</th>
                  <th class="table-num">市值</th>
                  <th class="table-num">浮动盈亏</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="p in positions" :key="p.stockCode || p.symbol">
                  <td>{{ p.stockName || p.name || '—' }}</td>
                  <td class="mono">{{ p.stockCode || p.symbol }}</td>
                  <td class="table-num mono">{{ p.currentAmount ?? p.amount ?? 0 }} / {{ p.enableAmount ?? p.available ?? 0 }}</td>
                  <td class="table-num mono">{{ fmtPrice(p.costPrice) }}</td>
                  <td class="table-num mono" :class="pctClass(num(p.lastPrice) - num(p.costPrice))">{{ fmtPrice(p.lastPrice) }}</td>
                  <td class="table-num mono">{{ fmtMoney(p.marketValue, 0) }}</td>
                  <td class="table-num mono" :class="pctClass(p.incomeBalance)">{{ fmtMoney(p.incomeBalance || 0) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="section-title">
          成交记录 <span class="count">· 共 {{ tradeTotal }} 条</span>
        </div>
        <div class="card" style="padding: 4px 0">
          <div v-if="!trades.length" class="empty">暂无成交记录</div>
          <div v-else class="table-wrap">
            <table class="data">
              <thead>
                <tr>
                  <th>时间</th>
                  <th>股票</th>
                  <th>方向</th>
                  <th class="table-num">价格</th>
                  <th class="table-num">数量</th>
                  <th class="table-num">金额</th>
                  <th class="table-num">盈亏</th>
                  <th>状态</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="t in trades" :key="t.id">
                  <td class="mono muted">{{ fmtTime(t.created_at) }}</td>
                  <td>{{ t.stock_name || t.stock_code }} <span class="mono muted">{{ t.stock_code }}</span></td>
                  <td>
                    <span class="tag" :class="t.bs_type === 'buy' ? 'danger' : 'success'">
                      {{ t.bs_type === 'buy' ? '买入' : '卖出' }}
                    </span>
                  </td>
                  <td class="table-num mono">{{ fmtPrice(t.price) }}</td>
                  <td class="table-num mono">{{ t.amount }}</td>
                  <td class="table-num mono">{{ fmtMoney(t.total, 0) }}</td>
                  <td class="table-num mono" :class="pctClass(t.pnl)">{{ t.pnl ? fmtMoney(t.pnl, 0) : '—' }}</td>
                  <td><span class="muted">{{ tradeStatusText(t.status) }}</span></td>
                </tr>
              </tbody>
            </table>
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
  fmtMoney,
  fmtPrice,
  fmtTime,
  num,
  pctClass,
} from '../lib/format';
import { toast } from '../lib/store';

const mode = ref<'paper' | 'live'>('paper');
const account = ref<any | null>(null);
const accountError = ref('');
const trades = ref<any[]>([]);
const tradeTotal = ref(0);
const status = ref<any | null>(null);
const loading = ref(false);

const positions = computed(() => asArray(account.value?.positions));

function tradeStatusText(s: string): string {
  switch (s) {
    case 'filled':
      return '已成';
    case 'pending':
      return '待成交';
    case 'cancelled':
      return '已撤';
    case 'rejected':
      return '已拒';
    default:
      return s || '—';
  }
}

async function load() {
  loading.value = true;
  accountError.value = '';
  try {
    try {
      const acct = await api('GET', '/api/account/summary', { query: { mode: mode.value } });
      account.value = acct;
      positions.value = asArray(acct?.positions);
    } catch (e) {
      account.value = null;
      positions.value = [];
      accountError.value = errorText(e);
    }

    try {
      const r = await callRaw('GET', '/api/trades', {
        query: { mode: mode.value, page: 1, pageSize: 30 },
      });
      const payload = r && r.ok === true ? r.payload : r;
      trades.value = asArray(payload?.rows);
      tradeTotal.value = num(payload?.total);
    } catch (e) {
      trades.value = [];
      tradeTotal.value = 0;
    }

    try {
      const st = await callRaw('GET', '/api/trades/status');
      if (st && st.ok === true) status.value = st.payload;
    } catch {
      /* ignore */
    }
  } finally {
    loading.value = false;
  }
}

function switchMode(m: 'paper' | 'live') {
  if (mode.value === m) return;
  mode.value = m;
  void load();
}

onMounted(() => {
  void load();
});
</script>

<style scoped>
.segment {
  display: inline-flex;
  padding: 2px;
  border-radius: 9px;
  background: var(--surface-2);
}

.segment button {
  height: 26px;
  padding: 0 12px;
  border-radius: 7px;
  font-size: 12.5px;
  color: var(--text-secondary);
}

.segment button.active {
  background: var(--surface);
  color: var(--text-strong);
  font-weight: 500;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
}
</style>
