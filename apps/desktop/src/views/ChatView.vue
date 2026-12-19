<template>
  <div class="view chat-view">
    <div class="chat-toolbar">
      <div class="chat-toolbar-inner">
        <div class="chat-toolbar-title">
          对话记录
          <span class="muted" style="font-size: 12px; font-weight: 400; margin-left: 8px">
            {{ date || '最近' }}
          </span>
        </div>
        <div class="chat-toolbar-actions">
          <span class="muted" style="font-size: 12px">按日期</span>
          <input
            v-model="date"
            type="date"
            class="input"
            style="width: 150px"
            title="选择日期查看当天对话"
            :disabled="sending || loading"
            @change="onDateChange"
          />
          <button
            v-if="date"
            class="btn small ghost"
            type="button"
            :disabled="sending || loading"
            @click="clearDate"
          >
            查看最近
          </button>
        </div>
      </div>
    </div>

    <div class="chat-scroll" ref="scrollEl" @scroll="onScroll">
      <div class="chat-column">
        <div v-if="loading" class="empty">
          <div class="spinner"></div>
          <span>正在加载对话记录…</span>
        </div>

        <div v-else-if="messages.length === 0" class="hero">
          <template v-if="date">
            <div class="hero-mark">
              <AppIcon name="wave" :size="24" />
            </div>
            <h1>{{ date }} 没有对话记录</h1>
            <p>可以选择其他日期查看当天历史，或回到最近对话继续提问。</p>
            <button class="btn small" type="button" @click="clearDate">查看最近对话</button>
          </template>
          <template v-else>
            <div class="hero-mark">
              <AppIcon name="wave" :size="24" />
            </div>
            <h1>今天想了解哪只股票？</h1>
            <p>对话投研、行情查询、模拟 / 实盘交易、实时监控与盘中简报。</p>
            <div class="suggestions">
              <button
                v-for="s in suggestions"
                :key="s"
                class="suggestion"
                type="button"
                @click="input = s; focusAndSend()"
              >
                <AppIcon name="spark" :size="14" />
                <span>{{ s }}</span>
              </button>
            </div>
          </template>
        </div>

        <template v-else>
          <button
            v-if="hasMore"
            class="load-more"
            type="button"
            :disabled="loadingMore"
            @click="loadMore"
          >
            {{ loadingMore ? '加载中…' : '加载更早的消息' }}
          </button>

          <div v-for="m in messages" :key="m.id" class="msg" :class="m.role">
            <template v-if="m.role === 'user'">
              <div class="msg-user">
                <div class="bubble">{{ m.content }}</div>
              </div>
            </template>
            <template v-else>
              <div class="msg-assistant">
                <div class="assistant-head">
                  <span class="assistant-mark"><AppIcon name="wave" :size="12" /></span>
                  <span>HotWave Agent</span>
                </div>
                <details v-if="m.reasoning" class="reasoning">
                  <summary>思考过程</summary>
                  <div class="reasoning-body">{{ m.reasoning }}</div>
                </details>
                <div v-if="m.tools && m.tools.length" class="tools">
                  <span
                    v-for="(t, ti) in m.tools"
                    :key="ti"
                    class="tool-chip"
                    :class="t.status"
                  >
                    <i class="tool-dot"></i>
                    <span>{{ t.name }}</span>
                    <em>{{ t.status === 'running' ? '执行中' : t.status === 'error' ? '失败' : '完成' }}</em>
                  </span>
                </div>
                <div v-if="m.content" class="assistant-body">
                  <div class="markdown" v-html="renderMarkdown(m.content)"></div>
                </div>
                <div v-if="m.streaming && !m.content && !(m.tools && m.tools.length)" class="typing">
                  <i></i><i></i><i></i>
                </div>
                <div v-if="m.error" class="msg-error">{{ m.error }}</div>
              </div>
            </template>
          </div>
          <div ref="bottomEl"></div>
        </template>
      </div>
    </div>

    <div class="composer-wrap">
      <form class="composer" @submit.prevent="send">
        <textarea
          ref="textareaEl"
          v-model="input"
          rows="1"
          :disabled="sending"
          placeholder="问点什么，例如：分析今天大盘，或帮我看看自选股表现"
          @keydown="onKeydown"
          @input="autoGrow"
        ></textarea>
        <div class="composer-bar">
          <div class="composer-meta">
            <span class="meta-pill" :class="{ on: sending }">
              <i class="dot"></i>{{ sending ? '生成中…' : 'HotWave Agent' }}
            </span>
            <span v-if="store.health && store.agent" class="meta-hint">
              {{ store.agent.model || '' }}
              <template v-if="store.agent.tools"> · {{ store.agent.tools }} 个工具</template>
            </span>
          </div>
          <button v-if="sending" type="button" class="send-btn stop" title="停止生成" @click="stop">
            ■
          </button>
          <button v-else type="submit" class="send-btn" :disabled="!input.trim()" title="发送（Enter）">
            <AppIcon name="arrow-up" :size="16" />
          </button>
        </div>
      </form>
      <div class="composer-foot">Enter 发送 · Shift+Enter 换行 · 内容由 AI 生成，投资决策请谨慎</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue';
import AppIcon from '../components/AppIcon.vue';
import { callRaw, startSse } from '../lib/api';
import { renderMarkdown } from '../lib/markdown';
import { store, toast } from '../lib/store';

interface ToolRun {
  name: string;
  status: 'running' | 'done' | 'error';
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt?: string;
  reasoning?: string;
  tools?: ToolRun[];
  streaming?: boolean;
  error?: string;
}

const messages = ref<ChatMessage[]>([]);
const loading = ref(true);
const loadingMore = ref(false);
const hasMore = ref(false);
const input = ref('');
const date = ref('');
const sending = ref(false);
const scrollEl = ref<HTMLElement | null>(null);
const bottomEl = ref<HTMLElement | null>(null);
const textareaEl = ref<HTMLTextAreaElement | null>(null);
const pinned = ref(true);
let stopStream: (() => void) | null = null;

const suggestions = [
  '分析今日大盘与市场情绪',
  '帮我看看自选股表现',
  '总结今天的异动和资讯',
  '检查当前持仓与账户状态',
];

function nextDayStr(d: string): string {
  const [y, m, day] = d.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, day));
  dt.setUTCDate(dt.getUTCDate() + 1);
  return dt.toISOString().slice(0, 10);
}

function historyQuery(extra: Record<string, any> = {}): Record<string, any> {
  const query: Record<string, any> = { limit: 50, ...extra };
  if (date.value) {
    query.date = date.value;
    // 单日查询使用 [date, 次日) 作为上界，避免跨天
    query.beforeDate = nextDayStr(date.value);
  }
  return query;
}

async function onDateChange() {
  await loadHistory();
}

async function clearDate() {
  date.value = '';
  await loadHistory();
}

function mapRow(row: any): ChatMessage {
  return {
    id: String(row.id ?? `${Date.now()}-${Math.random()}`),
    role: row.role === 'user' ? 'user' : 'assistant',
    content: String(row.content ?? ''),
    createdAt: row.createdAt,
  };
}

async function loadHistory() {
  loading.value = true;
  try {
    const r = await callRaw('GET', '/api/chat/history', { query: historyQuery() });
    if (r && Array.isArray(r.messages)) {
      messages.value = r.messages.map(mapRow);
      hasMore.value = !!r.hasMore;
    } else if (r && r.ok === false) {
      toast(String(r.error || '加载对话历史失败'), 'error');
    }
  } catch (e: any) {
    toast(String(e?.message || e), 'error');
  } finally {
    loading.value = false;
    await nextTick();
    scrollToBottom();
  }
}

async function loadMore() {
  if (loadingMore.value || !messages.value.length) return;
  const oldest = messages.value[0];
  if (!/^\d+$/.test(oldest.id)) {
    hasMore.value = false;
    return;
  }
  loadingMore.value = true;
  const el = scrollEl.value;
  const prevHeight = el?.scrollHeight ?? 0;
  try {
    const r = await callRaw('GET', '/api/chat/history', {
      query: historyQuery({ before: oldest.id }),
    });
    if (r && Array.isArray(r.messages)) {
      const older = r.messages.map(mapRow);
      messages.value = [...older, ...messages.value];
      hasMore.value = !!r.hasMore;
      await nextTick();
      if (el) el.scrollTop = el.scrollHeight - prevHeight + el.scrollTop;
    }
  } catch (e: any) {
    toast(String(e?.message || e), 'error');
  } finally {
    loadingMore.value = false;
  }
}

function scrollToBottom() {
  const el = scrollEl.value;
  if (el) el.scrollTop = el.scrollHeight;
}

function onScroll() {
  const el = scrollEl.value;
  if (!el) return;
  pinned.value = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
}

function autoGrow() {
  const el = textareaEl.value;
  if (!el) return;
  el.style.height = 'auto';
  // border-box 下 scrollHeight 含 padding；加 2px 余量，避免单行文字因 1px 溢出被算成两行
  el.style.height = Math.min(el.scrollHeight + 2, 200) + 'px';
}

function focusComposer() {
  textareaEl.value?.focus();
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !sending.value) {
    e.preventDefault();
    void send();
  }
}

function focusAndSend() {
  void nextTick(() => {
    autoGrow();
    textareaEl.value?.focus();
  });
}

function updateStreamingScroll() {
  if (pinned.value) {
    void nextTick(scrollToBottom);
  }
}

async function send() {
  const text = input.value.trim();
  if (!text || sending.value) return;

  input.value = '';
  void nextTick(autoGrow);
  pinned.value = true;

  messages.value.push({
    id: `u-${Date.now()}`,
    role: 'user',
    content: text,
    createdAt: new Date().toISOString(),
  });
  messages.value.push({
    id: `a-${Date.now()}`,
    role: 'assistant',
    content: '',
    tools: [],
    streaming: true,
  });
  const msg = messages.value[messages.value.length - 1];
  sending.value = true;
  await nextTick();
  scrollToBottom();

  stopStream = startSse('/api/chat/send', { method: 'POST', body: { agentId: 'main', content: text } }, (event, data) => {
    const cur = messages.value[messages.value.length - 1];
    if (!cur) return;
    switch (event) {
      case 'delta':
        cur.content += String(data?.content ?? '');
        break;
      case 'reasoning_delta':
        cur.reasoning = (cur.reasoning || '') + String(data?.text ?? '');
        break;
      case 'thinking': {
        if (!cur.tools) cur.tools = [];
        cur.tools.push({ name: String(data?.tool ?? 'tool'), status: 'running' });
        break;
      }
      case 'thinking_done': {
        const list = cur.tools || [];
        for (let i = list.length - 1; i >= 0; i--) {
          if (list[i].status === 'running' && (!data?.tool || list[i].name === data.tool)) {
            list[i].status = data?.isError ? 'error' : 'done';
            break;
          }
        }
        break;
      }
      case 'final':
        cur.content = String(data?.content ?? cur.content);
        break;
      case 'error':
        cur.error = String(data?.message ?? '运行出错');
        cur.streaming = false;
        break;
      case 'done':
        finishStream(cur);
        break;
      case 'stream_error':
        cur.error = String(data?.message ?? '流式连接失败');
        finishStream(cur);
        break;
      case 'stream_closed':
        if (cur.streaming) {
          if (!cur.content && !cur.error) cur.error = '连接已结束，未收到回复';
          finishStream(cur);
        }
        break;
    }
    updateStreamingScroll();
  });
}

function finishStream(cur: ChatMessage) {
  cur.streaming = false;
  if (cur.tools) {
    for (const t of cur.tools) {
      if (t.status === 'running') t.status = 'done';
    }
  }
  sending.value = false;
  const stopper = stopStream;
  stopStream = null;
  stopper?.();
}

async function stop() {
  const cur = messages.value[messages.value.length - 1];
  const stopper = stopStream;
  stopStream = null;
  stopper?.();
  sending.value = false;
  if (cur && cur.streaming) {
    cur.streaming = false;
    if (!cur.content && !cur.error) cur.error = '已停止生成';
  }
  try {
    await callRaw('POST', '/api/chat/abort', { body: {} });
  } catch {
    /* ignore */
  }
  toast('已停止当前对话', 'info');
}

onMounted(() => {
  void loadHistory();
});

defineExpose({ focusComposer });
</script>
