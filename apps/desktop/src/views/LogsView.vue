<template>
  <div class="view">
    <div class="view-scroll">
      <div class="view-inner">
        <div class="view-head">
          <div>
            <h1>日志</h1>
            <p>交易、风控与系统执行日志。</p>
          </div>
          <div class="head-actions">
            <select v-model="mode" class="input" style="width: 118px" @change="onFilter">
              <option value="">全部模式</option>
              <option value="paper">模拟盘</option>
              <option value="live">实盘</option>
            </select>
            <button class="btn ghost small" :disabled="loading" @click="load">
              <AppIcon name="refresh" :size="14" />刷新
            </button>
          </div>
        </div>

        <div class="card" style="padding: 4px 0">
          <div v-if="loading" class="empty"><div class="spinner"></div></div>
          <div v-else-if="!rows.length" class="empty">
            <div class="empty-icon"><AppIcon name="logs" :size="18" /></div>
            <div>暂无执行日志</div>
          </div>
          <template v-else>
            <div v-for="r in rows" :key="r.id" class="log-row">
              <span class="log-dot" :class="r.status"></span>
              <div class="log-main">
                <div class="log-title">
                  <span>{{ r.title || '执行记录' }}</span>
                  <span v-if="r.mode" class="tag">{{ r.mode === 'live' ? '实盘' : '模拟盘' }}</span>
                  <span v-if="r.log_type && r.log_type !== 'system'" class="tag">{{ logTypeLabel(r.log_type) }}</span>
                  <span v-if="r.strategy_tag" class="tag accent">{{ r.strategy_tag }}</span>
                  <span class="time">{{ fmtTime(r.created_at, true) }}</span>
                </div>
                <div v-if="r.description" class="log-desc">{{ r.description }}</div>
              </div>
            </div>
          </template>
        </div>

        <div class="pager">
          <span class="muted">共 {{ total }} 条 · 第 {{ page }} 页</span>
          <button class="btn small" :disabled="page <= 1 || loading" @click="go(page - 1)">上一页</button>
          <button class="btn small" :disabled="loading || page * pageSize >= total" @click="go(page + 1)">
            下一页
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import AppIcon from '../components/AppIcon.vue';
import { api } from '../lib/api';
import { asArray, errorText, fmtTime, num } from '../lib/format';
import { toast } from '../lib/store';

const rows = ref<any[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = 50;
const mode = ref('');
const loading = ref(false);

function logTypeLabel(t: string): string {
  switch (t) {
    case 'trade':
      return '交易';
    case 'risk_control':
      return '风控';
    case 'alert':
      return '告警';
    default:
      return t;
  }
}

async function load() {
  loading.value = true;
  try {
    const query: Record<string, any> = { page: page.value, pageSize };
    if (mode.value) query.mode = mode.value;
    const p = await api('GET', '/api/execution-logs', { query });
    rows.value = asArray(p?.rows);
    total.value = num(p?.total);
  } catch (e) {
    toast(errorText(e), 'error');
    rows.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

function onFilter() {
  page.value = 1;
  void load();
}

function go(p: number) {
  page.value = Math.max(1, p);
  void load();
}

onMounted(() => {
  void load();
});
</script>

<style scoped>
.pager {
  display: flex;
  align-items: center;
  gap: 8px;
  justify-content: flex-end;
  margin-top: 12px;
  font-size: 12px;
}

.pager .muted {
  margin-right: auto;
}
</style>
