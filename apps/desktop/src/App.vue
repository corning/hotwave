<template>
  <div class="shell">
    <aside class="sidebar" :class="{ collapsed: store.sidebarCollapsed }">
      <div class="brand" title="HotWave 热浪">
        <span class="brand-mark"><AppIcon name="wave" :size="15" /></span>
        <span class="brand-name">HotWave</span>
        <span class="brand-version">v{{ version }}</span>
      </div>

      <button class="new-chat" title="新对话" @click="newChat">
        <AppIcon name="plus" :size="15" />
        <span>新对话</span>
        <span class="kbd">⌘N</span>
      </button>

      <nav class="nav">
        <div class="nav-label">工作台</div>
        <button
          v-for="item in navItems"
          :key="item.id"
          class="nav-item"
          :class="{ active: store.view === item.id }"
          :title="item.label"
          @click="selectView(item.id)"
        >
          <AppIcon :name="item.icon" :size="16" />
          <span>{{ item.label }}</span>
          <span v-if="item.id === 'reports' && store.unreadReports" class="nav-badge">
            {{ store.unreadReports }}
          </span>
        </button>
      </nav>

      <div class="spacer"></div>

      <div class="sidebar-foot">
        <div class="status-card" :title="store.config.baseUrl">
          <span class="status-dot" :class="store.online ? 'online' : 'offline'"></span>
          <span class="status-text">
            {{
              store.runtimeInstall.state === 'installing'
                ? '正在处理 HotWave 运行时…'
                : store.online
                  ? `运行时在线 · v${store.health?.version || ''}`
                  : '运行时未连接'
            }}
          </span>
        </div>
        <button
          class="nav-item"
          :class="{ active: store.view === 'settings' }"
          title="设置"
          @click="selectView('settings')"
        >
          <AppIcon name="settings" :size="16" />
          <span>设置</span>
        </button>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <button
          class="icon-btn"
          :title="store.sidebarCollapsed ? '展开侧栏' : '收起侧栏'"
          @click="store.sidebarCollapsed = !store.sidebarCollapsed"
        >
          <AppIcon
            name="collapse"
            :size="17"
            :style="{ transform: store.sidebarCollapsed ? 'rotate(180deg)' : 'none' }"
          />
        </button>
        <span class="topbar-title">{{ currentView.title }}</span>
        <span class="topbar-sub">{{ currentView.sub }}</span>
        <span class="topbar-spacer"></span>
        <span class="topbar-pill" :title="store.config.baseUrl">
          <span class="status-dot" :class="store.online ? 'online' : 'offline'"></span>
          {{ store.online ? '已连接' : '未连接' }}
        </span>
        <button
          class="icon-btn"
          :class="{ active: store.rightPanelOpen }"
          title="运行概览"
          @click="store.rightPanelOpen = !store.rightPanelOpen"
        >
          <AppIcon name="panel" :size="16" />
        </button>
      </header>

      <div v-if="store.ready && !store.online" class="offline-banner">
        <AppIcon name="alert" :size="14" />
        <span v-if="store.runtimeInstall.state === 'installing'">
          {{ store.runtimeInstall.message || '正在安装/更新 HotWave 运行时…' }}
        </span>
        <span v-else-if="store.runtimeInstall.state === 'installed'">
          无法连接 HotWave 运行时（{{ store.config.baseUrl }}）。请确认主机运行时已启动
          （<code>hotwave start</code>），或在
          <button class="icon-btn-like" @click="selectView('settings')">设置</button>
          中检查地址与 Token。
        </span>
        <span v-else-if="store.runtimeInstall.state === 'error'">
          {{ store.runtimeInstall.message }}
        </span>
        <span v-else>
          无法连接 HotWave 运行时（{{ store.config.baseUrl }}）。请确认主机运行时已启动
          （<code>hotwave start</code>），或在
          <button class="icon-btn-like" @click="selectView('settings')">设置</button>
          中修改地址。
        </span>
        <button
          v-if="
            store.runtimeInstall.state === 'error' ||
            store.runtimeInstall.state === 'installed' ||
            (store.runtimeInstall.state === 'idle' && store.runtimeEnv)
          "
          class="icon-btn-like"
          style="margin-left: auto"
          @click="retryInstall"
        >
          重试
        </button>
      </div>

      <div class="workspace">
        <ChatView v-show="store.view === 'chat'" ref="chatRef" />
        <MarketView v-if="store.view === 'market'" />
        <PortfolioView v-if="store.view === 'portfolio'" />
        <ReportsView v-if="store.view === 'reports'" />
        <MonitorView v-if="store.view === 'monitor'" />
        <LogsView v-if="store.view === 'logs'" />
        <SettingsView v-if="store.view === 'settings'" />
        <PairingView v-if="store.view === 'pair'" />
      </div>
    </div>

    <aside v-if="store.rightPanelOpen" class="right-panel">
      <div class="panel-head">
        <span>运行概览</span>
        <button class="icon-btn" style="margin-left: auto; width: 24px; height: 24px" title="刷新" @click="refreshOverview">
          <AppIcon name="refresh" :size="13" />
        </button>
      </div>

      <div class="panel-card">
        <div class="title">运行时</div>
        <div class="panel-stat">
          <span class="label">状态</span>
          <span class="value" :class="store.online ? 'up' : 'down'">
            {{ store.online ? '在线' : '未连接' }}
          </span>
        </div>
        <div class="panel-stat">
          <span class="label">版本</span>
          <span class="value mono">{{ store.health?.version || '—' }}</span>
        </div>
        <div class="panel-stat">
          <span class="label">Agent</span>
          <span class="value">{{ agentStatusText }}</span>
        </div>
        <div v-if="store.agent?.model" class="panel-sub mono">{{ store.agent.model }}</div>
      </div>

      <div class="panel-card">
        <div class="title">
          {{ store.overview.mode === 'live' ? '实盘账户' : '模拟账户' }}
          <span
            v-if="store.overview.mode === 'live' && !store.overview.liveReady"
            class="tag warn"
            style="margin-left: 6px"
          >
            实盘未就绪
          </span>
        </div>
        <template v-if="store.overview.account">
          <div class="panel-big">{{ fmtMoney(store.overview.account.totalAssets ?? 0) }}</div>
          <div class="panel-sub">总资产</div>
          <div class="panel-stat" style="margin-top: 8px">
            <span class="label">可用资金</span>
            <span class="value">{{ fmtMoney(store.overview.account.availableFunds ?? 0) }}</span>
          </div>
          <div class="panel-stat">
            <span class="label">持仓市值</span>
            <span class="value">{{ fmtMoney(store.overview.account.positionMarketValue ?? 0) }}</span>
          </div>
        </template>
        <template v-else-if="store.overview.accountError">
          <div class="panel-sub" style="word-break: break-word">
            {{ store.overview.accountError }}
          </div>
        </template>
        <template v-else>
          <div class="panel-big">{{ store.overview.accountLoading ? '…' : '—' }}</div>
          <div class="panel-sub">总资产</div>
        </template>
        <button class="btn ghost small" style="margin-top: 8px" @click="selectView('portfolio')">
          查看交易
        </button>
      </div>

      <div class="panel-card">
        <div class="title">盘中监控</div>
        <div class="panel-stat">
          <span class="label">引擎</span>
          <span class="value">{{ store.overview.monitor?.running ? '运行中' : '未运行' }}</span>
        </div>
        <div class="panel-stat">
          <span class="label">今日告警</span>
          <span class="value">{{ store.overview.monitor?.alertsToday ?? 0 }}</span>
        </div>
        <div class="panel-stat">
          <span class="label">时段</span>
          <span class="value">{{ monitorSession }}</span>
        </div>
        <button class="btn ghost small" style="margin-top: 8px" @click="selectView('monitor')">
          查看监控
        </button>
      </div>

      <div class="panel-card">
        <div class="title">帮助中心</div>
        <div style="display: flex; flex-direction: column; gap: 2px">
          <button class="nav-item" :class="{ active: store.view === 'pair' }" @click="selectView('pair')">
            <AppIcon name="phone" :size="15" /><span>手机绑定</span>
          </button>
        </div>
      </div>
    </aside>

    <div class="toasts">
      <div v-for="t in store.toasts" :key="t.id" class="toast" :class="t.type">{{ t.message }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import AppIcon from './components/AppIcon.vue';
import ChatView from './views/ChatView.vue';
import MarketView from './views/MarketView.vue';
import PortfolioView from './views/PortfolioView.vue';
import ReportsView from './views/ReportsView.vue';
import MonitorView from './views/MonitorView.vue';
import LogsView from './views/LogsView.vue';
import SettingsView from './views/SettingsView.vue';
import PairingView from './views/PairingView.vue';
import { applyTheme, initDesktop, refreshAgent, refreshOverview, refreshRuntime, retryRuntime, selectView, store } from './lib/store';
import type { ViewId } from './lib/store';
import { fmtMoney } from './lib/format';

const chatRef = ref<InstanceType<typeof ChatView> | null>(null);

const navItems: Array<{ id: ViewId; label: string; icon: string; title: string; sub: string }> = [
  { id: 'chat', label: '对话', icon: 'chat', title: '对话', sub: '与 HotWave Agent 对话投研、交易与监控' },
  { id: 'market', label: '行情', icon: 'market', title: '行情', sub: '自选股、个股行情与日 K' },
  { id: 'portfolio', label: '交易', icon: 'portfolio', title: '交易', sub: '账户资产、持仓与成交记录' },
  { id: 'reports', label: '简报', icon: 'reports', title: '简报', sub: '心跳与定时决策记录' },
  { id: 'monitor', label: '监控', icon: 'monitor', title: '监控', sub: '盘中异动监控与实时告警' },
  { id: 'logs', label: '日志', icon: 'logs', title: '日志', sub: '交易、风控与系统执行日志' },
];

const currentView = computed(() => {
  const found = [
    ...navItems,
    { id: 'settings' as ViewId, label: '设置', icon: 'settings', title: '设置', sub: '连接、外观与关于' },
    { id: 'pair' as ViewId, label: '手机绑定', icon: 'phone', title: '手机绑定', sub: '下载 APP、Tailscale 与配对二维码' },
  ].find((i) => i.id === store.view);
  return found || navItems[0];
});

const version = computed(() => store.health?.version || '0.2.1');

const agentStatusText = computed(() => {
  const s = store.agent?.status;
  if (!s) return '—';
  return s === 'running' ? '运行中' : '空闲';
});

const monitorSession = computed(() => {
  const s = store.overview.monitor?.tradingSession;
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
});

function newChat() {
  selectView('chat');
  chatRef.value?.focusComposer();
}

async function retryInstall() {
  await retryRuntime();
}

let timers: ReturnType<typeof setInterval>[] = [];
let mq: MediaQueryList | null = null;
const onMediaChange = () => {
  if (store.theme === 'system') applyTheme();
};

function onGlobalKeydown(e: KeyboardEvent) {
  const mod = e.metaKey || e.ctrlKey;
  if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'n') {
    e.preventDefault();
    newChat();
  }
  if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') {
    e.preventDefault();
    store.sidebarCollapsed = !store.sidebarCollapsed;
  }
}

onMounted(async () => {
  await initDesktop();
  mq = window.matchMedia('(prefers-color-scheme: dark)');
  mq.addEventListener('change', onMediaChange);
  window.addEventListener('keydown', onGlobalKeydown);
  timers = [
    setInterval(() => void refreshRuntime(), 20000),
    setInterval(() => void refreshAgent(), 6000),
    setInterval(() => void refreshOverview(), 30000),
  ];
});

onBeforeUnmount(() => {
  timers.forEach((t) => clearInterval(t));
  mq?.removeEventListener('change', onMediaChange);
  window.removeEventListener('keydown', onGlobalKeydown);
});
</script>
