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
                <div class="bubble">
                  <div v-if="m.attachments && m.attachments.length" class="msg-attachments">
                    <template v-for="(a, ai) in m.attachments" :key="ai">
                      <img
                        v-if="a.kind === 'image' && a.dataUrl"
                        class="msg-image"
                        :src="a.dataUrl"
                        :alt="a.name"
                        :title="a.name"
                      />
                      <div v-else class="msg-file" :title="a.name">
                        <AppIcon name="file-text" :size="14" />
                        <span>{{ a.name }}</span>
                      </div>
                    </template>
                  </div>
                  <div v-if="m.content" class="bubble-text">{{ m.content }}</div>
                </div>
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
      <form
        class="composer"
        :class="{ dragging }"
        @submit.prevent="send"
        @dragover.prevent="dragging = true"
        @dragenter.prevent="dragging = true"
        @dragleave.prevent="onDragLeave"
        @drop.prevent="onDrop"
      >
        <div v-if="pendingAttachments.length" class="composer-attachments">
          <div v-for="a in pendingAttachments" :key="a.id" class="attachment-chip" :title="a.name">
            <img v-if="a.kind === 'image' && a.dataUrl" class="attachment-thumb" :src="a.dataUrl" alt="" />
            <AppIcon v-else name="file-text" :size="14" />
            <span class="attachment-name">{{ a.name }}</span>
            <button
              type="button"
              class="attachment-remove"
              title="移除"
              :disabled="sending"
              @click="removeAttachment(a.id)"
            >
              <AppIcon name="x" :size="11" />
            </button>
          </div>
        </div>
        <textarea
          ref="textareaEl"
          v-model="input"
          rows="1"
          :disabled="sending"
          placeholder="问点什么，例如：分析今天大盘，或帮我看看自选股表现"
          @keydown="onKeydown"
          @input="autoGrow"
          @paste="onPaste"
        ></textarea>
        <div class="composer-bar">
          <div class="composer-meta">
            <button
              type="button"
              class="attach-btn"
              title="添加图片或文件（也可粘贴、拖拽）"
              :disabled="sending"
              @click="pickFiles"
            >
              <AppIcon name="paperclip" :size="15" />
            </button>
            <input
              ref="fileInputEl"
              class="file-input"
              type="file"
              multiple
              :accept="ACCEPT"
              @change="onFilePicked"
            />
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
          <button
            v-else
            type="submit"
            class="send-btn"
            :disabled="(!input.trim() && !pendingAttachments.length) || sending"
            title="发送（Enter）"
          >
            <AppIcon name="arrow-up" :size="16" />
          </button>
        </div>
      </form>
      <div class="composer-foot">
        Enter 发送 · Shift+Enter 换行 · 可粘贴/拖拽图片与 PDF、Word、txt 文件 · 内容由 AI 生成，投资决策请谨慎
      </div>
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

type AttachmentKind = 'image' | 'pdf' | 'docx' | 'doc' | 'text';

interface StoredAttachment {
  name: string;
  mimeType: string;
  kind: AttachmentKind;
  size: number;
  dataUrl?: string;
}

interface PendingAttachment extends StoredAttachment {
  id: string;
  /** base64（不含 data URL 前缀），发送给运行时 */
  data: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt?: string;
  attachments?: StoredAttachment[];
  reasoning?: string;
  tools?: ToolRun[];
  streaming?: boolean;
  error?: string;
}

const ACCEPT =
  'image/png,image/jpeg,image/webp,image/gif,.pdf,.doc,.docx,.txt,.md,.markdown,.csv,.tsv,.json,.log,.xml,.yml,.yaml,.html,.htm,.ini,.cfg,.conf,.sql';
const MAX_ATTACHMENTS = 5;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
const EXT_INFO: Record<string, { mime: string; kind: AttachmentKind }> = {
  '.png': { mime: 'image/png', kind: 'image' },
  '.jpg': { mime: 'image/jpeg', kind: 'image' },
  '.jpeg': { mime: 'image/jpeg', kind: 'image' },
  '.webp': { mime: 'image/webp', kind: 'image' },
  '.gif': { mime: 'image/gif', kind: 'image' },
  '.pdf': { mime: 'application/pdf', kind: 'pdf' },
  '.docx': { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', kind: 'docx' },
  '.doc': { mime: 'application/msword', kind: 'doc' },
  '.txt': { mime: 'text/plain', kind: 'text' },
  '.md': { mime: 'text/markdown', kind: 'text' },
  '.markdown': { mime: 'text/markdown', kind: 'text' },
  '.csv': { mime: 'text/csv', kind: 'text' },
  '.tsv': { mime: 'text/tab-separated-values', kind: 'text' },
  '.json': { mime: 'application/json', kind: 'text' },
  '.log': { mime: 'text/plain', kind: 'text' },
  '.xml': { mime: 'application/xml', kind: 'text' },
  '.yml': { mime: 'application/yaml', kind: 'text' },
  '.yaml': { mime: 'application/yaml', kind: 'text' },
  '.html': { mime: 'text/html', kind: 'text' },
  '.htm': { mime: 'text/html', kind: 'text' },
  '.ini': { mime: 'text/plain', kind: 'text' },
  '.cfg': { mime: 'text/plain', kind: 'text' },
  '.conf': { mime: 'text/plain', kind: 'text' },
  '.sql': { mime: 'text/plain', kind: 'text' },
};
const KIND_LABEL: Record<AttachmentKind, string> = { image: '图片', pdf: 'PDF', docx: 'Word', doc: 'Word', text: '文本' };

const messages = ref<ChatMessage[]>([]);
const loading = ref(true);
const loadingMore = ref(false);
const hasMore = ref(false);
const input = ref('');
const date = ref('');
const sending = ref(false);
const pendingAttachments = ref<PendingAttachment[]>([]);
const dragging = ref(false);
const fileInputEl = ref<HTMLInputElement | null>(null);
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
    attachments: Array.isArray(row.attachments) ? row.attachments : [],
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

function classifyFile(file: File): { mime: string; kind: AttachmentKind } | null {
  const ext = '.' + (file.name.split('.').pop() || '').toLowerCase();
  const info = EXT_INFO[ext];
  const declared = (file.type || '').toLowerCase();
  if (info) {
    const mime = info.kind === 'image' && /^image\/(png|jpeg|webp|gif)$/.test(declared) ? declared : info.mime;
    return { mime, kind: info.kind };
  }
  if (/^image\/(png|jpeg|webp|gif)$/.test(declared)) return { mime: declared, kind: 'image' };
  if (declared === 'application/pdf') return { mime: declared, kind: 'pdf' };
  if (declared === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    return { mime: declared, kind: 'docx' };
  }
  if (declared === 'application/msword') return { mime: declared, kind: 'doc' };
  if (declared.startsWith('text/') || declared === 'application/json') return { mime: declared, kind: 'text' };
  return null;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('read failed'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image load failed'));
    img.src = src;
  });
}

/** 图片过大时缩到最长边 1600px 的 JPEG，避免请求体与历史库过大。 */
async function normalizeImage(
  file: File,
  dataUrl: string,
  mime: string,
): Promise<{ dataUrl: string; mime: string }> {
  if (mime === 'image/gif') return { dataUrl, mime };
  try {
    const img = await loadImage(dataUrl);
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    if (scale === 1 && file.size <= 1.5 * 1024 * 1024) return { dataUrl, mime };
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    canvas.height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return { dataUrl, mime };
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.85), mime: 'image/jpeg' };
  } catch {
    return { dataUrl, mime };
  }
}

async function addFiles(files: File[]) {
  if (sending.value) return;
  for (const file of files) {
    if (pendingAttachments.value.length >= MAX_ATTACHMENTS) {
      toast(`一次最多发送 ${MAX_ATTACHMENTS} 个附件`, 'error');
      break;
    }
    const cls = classifyFile(file);
    if (!cls) {
      toast(`不支持的文件类型：${file.name}`, 'error');
      continue;
    }
    const limit = cls.kind === 'image' ? MAX_IMAGE_BYTES : MAX_FILE_BYTES;
    if (file.size > limit) {
      toast(`文件过大：${file.name}（上限 ${Math.round(limit / 1024 / 1024)} MB）`, 'error');
      continue;
    }
    const used = pendingAttachments.value.reduce((sum, a) => sum + a.size, 0);
    if (used + file.size > MAX_TOTAL_BYTES) {
      toast('附件总大小超过 20 MB', 'error');
      break;
    }
    try {
      let dataUrl = await readAsDataUrl(file);
      let mime = cls.mime;
      if (cls.kind === 'image') {
        const normalized = await normalizeImage(file, dataUrl, mime);
        dataUrl = normalized.dataUrl;
        mime = normalized.mime;
      }
      const comma = dataUrl.indexOf(',');
      if (comma < 0) throw new Error('invalid data url');
      const data = dataUrl.slice(comma + 1);
      pendingAttachments.value.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: file.name,
        mimeType: mime,
        kind: cls.kind,
        size: Math.floor((data.length * 3) / 4),
        dataUrl,
        data,
      });
    } catch {
      toast(`读取文件失败：${file.name}`, 'error');
    }
  }
}

function pickFiles() {
  fileInputEl.value?.click();
}

function onFilePicked(e: Event) {
  const target = e.target as HTMLInputElement;
  const files = Array.from(target.files || []);
  target.value = '';
  if (files.length) void addFiles(files);
}

function removeAttachment(id: string) {
  pendingAttachments.value = pendingAttachments.value.filter((a) => a.id !== id);
}

function onPaste(e: ClipboardEvent) {
  const files: File[] = [];
  const items = e.clipboardData?.items;
  if (items) {
    for (const item of Array.from(items)) {
      if (item.kind !== 'file') continue;
      const file = item.getAsFile();
      if (file) files.push(file);
    }
  }
  if (!files.length) return;
  e.preventDefault();
  void addFiles(files);
}

function onDrop(e: DragEvent) {
  dragging.value = false;
  const files = Array.from(e.dataTransfer?.files || []);
  if (files.length) void addFiles(files);
}

function onDragLeave(e: DragEvent) {
  const current = e.currentTarget as HTMLElement | null;
  const next = e.relatedTarget as Node | null;
  if (!current || !next || !current.contains(next)) dragging.value = false;
}

async function send() {
  const text = input.value.trim();
  if ((!text && !pendingAttachments.value.length) || sending.value) return;

  const pending = pendingAttachments.value.slice();
  input.value = '';
  pendingAttachments.value = [];
  void nextTick(autoGrow);
  pinned.value = true;

  messages.value.push({
    id: `u-${Date.now()}`,
    role: 'user',
    content: text || pending.map((a) => `[${KIND_LABEL[a.kind]}] ${a.name}`).join('\n'),
    attachments: pending.map((a) => ({
      name: a.name,
      mimeType: a.mimeType,
      kind: a.kind,
      size: a.size,
      dataUrl: a.dataUrl,
    })),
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

  const attachments = pending.map((a) => ({ name: a.name, mimeType: a.mimeType, data: a.data }));
  stopStream = startSse('/api/chat/send', { method: 'POST', body: { agentId: 'main', content: text, attachments } }, (event, data) => {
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
