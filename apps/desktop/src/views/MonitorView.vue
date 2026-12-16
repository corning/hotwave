<template>
  <div class="view">
    <div class="view-scroll">
      <div class="view-inner">
        <div class="view-head">
          <div>
            <h1>监控</h1>
            <p>盘中实时监控涨跌幅、放量与涨跌停异动，告警通过 SSE 实时推送。</p>
          </div>
          <div class="head-actions">
            <button class="btn ghost small" :disabled="loading" @click="load">
              <AppIcon name="refresh" :size="14" />刷新
            </button>
          </div>
        </div>

        <div class="monitor-stats">
          <span class="tag" :class="status.running ? 'success' : ''">
            {{ status.running ? '监控运行中' : '监控未运行' }}
          </span>
          <span class="tag">监控 {{ items.length }} 项</span>
          <span class="tag">今日告警 {{ status.alertsToday ?? 0 }}</span>
          <span class="tag">{{ sessionLabel(status.tradingSession) }}</span>
          <span v-if="live" class="tag accent">实时推送已连接</span>
        </div>

        <div class="card" style="margin-bottom: 16px">
          <div class="card-title">监控标的</div>
          <div class="search-row" style="margin-bottom: 12px">
            <input
              v-model="addSymbol"
              class="input"
              placeholder="输入代码，例如 sz000001 / sh000001"
              @keydown.enter="subscribe"
            />
            <select v-model="addType" class="input" style="width: 108px">
              <option value="stock">个股</option>
              <option value="index">指数</option>
            </select>
            <button class="btn" :disabled="adding || !addSymbol.trim()" @click="subscribe">
              <AppIcon name="plus" :size="14" />添加
            </button>
          </div>
          <div v-if="items.length" class="monitor-stats" style="margin-bottom: 0">
            <div v-for="it in items" :key="it.id" class="monitor-item">
              <span class="tag">{{ typeLabel(it.type) }}</span>
              <span>{{ it.name || it.symbol }}</span>
              <span v-if="it.name" class="mono muted">{{ it.symbol }}</span>
              <button class="remove" title="移除" @click="unsubscribe(it)">
                <AppIcon name="x" :size="11" />
              </button>
            </div>
          </div>
          <div v-else class="empty" style="padding: 18px 8px">还没有监控标的</div>
          <div v-if="error" class="alert error" style="margin-top: 10px">{{ error }}</div>
        </div>

        <div class="section-title">告警记录 <span class="count">· {{ alerts.length }}</span></div>
        <div v-if="!alerts.length" class="empty">
          <div class="empty-icon"><AppIcon name="monitor" :size="18" /></div>
          <div>暂无告警</div>
        </div>
        <div v-for="a in alerts" :key="a.id || a.timestamp" class="alert-item">
          <div class="alert-top">
            <span class="tag" :class="levelTag(a.level)">{{ levelLabel(a.level) }}</span>
            <strong>{{ a.item?.name || a.item?.symbol || '监控' }}</strong>
            <span class="muted">{{ a.item?.symbol || '' }}</span>
            <span class="time">{{ fmtTime(a.timestamp || a.created_at) }}</span>
          </div>
          <div class="alert-msg">{{ a.message || '触发监控条件' }}</div>
          <div v-if="a.metrics" class="alert-msg muted" style="margin-top: 2px">
            价格 {{ fmtPrice(a.metrics.price) }}
            <template v-if="a.metrics.changePct !== undefined">
              · 涨跌 <span :class="pctClass(a.metrics.changePct)">{{ fmtPct(a.metrics.changePct) }}</span>
            </template>
            <template v-if="a.metrics.ratio !== undefined"> · 量比 {{ fmtNum(a.metrics.ratio) }}</template>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import AppIcon from '../components/AppIcon.vue';
import { api, callRaw, startSse } from '../lib/api';
import { asArray, errorText, fmtNum, fmtPct, fmtPrice, fmtTime, pctClass } from '../lib/format';
import { toast } from '../lib/store';

const status = ref<any>({ running: false, items: [], alertsToday: 0 });
const items = ref<any[]>([]);
const alerts = ref<any[]>([]);
const loading = ref(false);
const live = ref(false);
const error = ref('');
const addSymbol = ref('');
const addType = ref('stock');
const adding = ref(false);
let stopStream: (() => void) | null = null;

function typeLabel(t: string): string {
  switch (t) {
    case 'index':
      return '指数';
    case 'flow':
      return '资金';
    case 'linked':
      return '联动';
    default:
      return '个股';
  }
}

function sessionLabel(s: string): string {
  switch (s) {
    case 'morning':
      return '早盘';
    case 'afternoon':
      return '午盘';
    case 'call':
      return '集合竞价';
    case 'closed':
      return '已收盘';
    default:
      return '非交易时段';
  }
}

function levelLabel(l: string): string {
  return l === 'critical' ? '严重' : l === 'warning' ? '预警' : '提示';
}

function levelTag(l: string): string {
  return l === 'critical' ? 'danger' : l === 'warning' ? 'warn' : '';
}

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const r = await callRaw('GET', '/api/monitor/status');
    if (r && r.ok === true && r.payload) {
      status.value = r.payload;
      items.value = asArray(r.payload.items);
      alerts.value = asArray(r.payload.recentAlerts).slice().reverse();
    } else {
      error.value = String(r?.error || '加载监控状态失败');
    }
  } catch (e) {
    error.value = errorText(e);
  } finally {
    loading.value = false;
  }
}

async function subscribe() {
  const symbol = addSymbol.value.trim();
  if (!symbol || adding.value) return;
  adding.value = true;
  try {
    await api('POST', '/api/monitor/subscribe', { body: { symbol, type: addType.value } });
    addSymbol.value = '';
    toast('已添加监控', 'success');
    await load();
  } catch (e) {
    toast(errorText(e), 'error');
  } finally {
    adding.value = false;
  }
}

async function unsubscribe(it: any) {
  try {
    await api('POST', '/api/monitor/unsubscribe', { body: { symbol: it.symbol } });
    items.value = items.value.filter((x) => x.id !== it.id);
    toast('已移除监控', 'info');
    await load();
  } catch (e) {
    toast(errorText(e), 'error');
  }
}

function connectStream() {
  stopStream = startSse('/api/monitor/alerts', { method: 'GET' }, (event, data) => {
    if (event === 'monitor_status') {
      live.value = true;
      status.value = {
        ...status.value,
        running: !!data?.running,
        alertsToday: data?.alertsToday ?? status.value.alertsToday,
        tradingSession: data?.tradingSession ?? status.value.tradingSession,
      };
      if (typeof data?.items === 'number') {
        // SSE 里 items 是数量；列表以 /api/monitor/status 为准
      }
    } else if (event === 'monitor_alert') {
      live.value = true;
      if (data && data.id && alerts.value.some((x) => x.id === data.id)) return;
      alerts.value.unshift(data);
      if (alerts.value.length > 60) alerts.value.length = 60;
    } else if (event === 'stream_error') {
      live.value = false;
    }
  });
}

onMounted(() => {
  void load();
  connectStream();
});

onBeforeUnmount(() => {
  stopStream?.();
  stopStream = null;
});
</script>
