<template>
  <div class="view">
    <div class="view-scroll">
      <div class="view-inner">
        <div class="view-head">
          <div>
            <h1>简报</h1>
            <p>心跳唤醒与定时任务的决策记录；按北京时间自然日查看。</p>
          </div>
          <div class="head-actions">
            <input v-model="date" type="date" class="input" style="width: 150px" @change="load" />
            <button class="btn ghost small" :disabled="loading" @click="load">
              <AppIcon name="refresh" :size="14" />刷新
            </button>
            <button class="btn small" :disabled="!store.unreadReports" @click="markAllRead">
              <AppIcon name="check" :size="12" />全部标为已读
            </button>
          </div>
        </div>

        <div v-if="error" class="alert error" style="margin-bottom: 14px">{{ error }}</div>
        <div v-if="loading" class="empty"><div class="spinner"></div><span>正在加载简报…</span></div>
        <div v-else-if="!reports.length" class="empty">
          <div class="empty-icon"><AppIcon name="reports" :size="18" /></div>
          <div>当天没有简报</div>
          <div class="muted">心跳默认 10 分钟一次，仅在交易日北京时段运行。</div>
        </div>
        <template v-else>
          <div v-for="r in reports" :key="r.id" class="report">
            <div class="report-head">
              <span class="tag" :class="sourceTag(r.source)">{{ sourceLabel(r.source) }}</span>
              <span class="time">{{ fmtTime(r.created_at, true) }}</span>
              <span v-if="r.symbol" class="tag accent">{{ r.symbol }}</span>
              <span v-if="r.total_tokens" class="meta">
                {{ r.total_tokens }} tokens · {{ fmtMoney(r.cost, 4) }}
              </span>
            </div>
            <div class="markdown" v-html="renderMarkdown(r.content)"></div>
            <details v-if="r.trigger_reason" class="reasoning" style="margin-top: 10px; margin-bottom: 0">
              <summary>触发原因</summary>
              <div class="reasoning-body">{{ r.trigger_reason }}</div>
            </details>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import AppIcon from '../components/AppIcon.vue';
import { callRaw } from '../lib/api';
import { asArray, errorText, fmtMoney, fmtTime, todayStr } from '../lib/format';
import { renderMarkdown } from '../lib/markdown';
import { refreshUnread, store, toast } from '../lib/store';

const date = ref(todayStr());
const reports = ref<any[]>([]);
const loading = ref(false);
const error = ref('');

function sourceLabel(s: string): string {
  switch (s) {
    case 'alert':
      return '异动告警';
    case 'schedule':
      return '定时任务';
    default:
      return '心跳';
  }
}

function sourceTag(s: string): string {
  return s === 'alert' ? 'warn' : s === 'schedule' ? 'accent' : '';
}

async function load() {
  if (!date.value) return;
  loading.value = true;
  error.value = '';
  try {
    const r = await callRaw('GET', '/api/heartbeat-reports', { query: { date: date.value } });
    if (r && r.ok === true) {
      reports.value = asArray(r.payload?.rows);
    } else {
      reports.value = [];
      error.value = String(r?.error || '加载简报失败');
    }
  } catch (e) {
    error.value = errorText(e);
  } finally {
    loading.value = false;
  }
}

async function markAllRead() {
  try {
    await callRaw('POST', '/api/heartbeat-reports/read', { body: {} });
    store.unreadReports = 0;
    await refreshUnread();
    toast('已全部标为已读', 'success');
  } catch (e) {
    toast(errorText(e), 'error');
  }
}

onMounted(() => {
  void load();
});
</script>
