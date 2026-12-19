import { reactive } from 'vue';
import { callRaw, checkHotwave, getConfig, installHotwave, isTauri, restartHotwaveRuntime, type ConfigView, type HotwaveEnv } from './api';

export type ViewId = 'chat' | 'market' | 'portfolio' | 'reports' | 'monitor' | 'logs' | 'settings' | 'pair';

export interface ToastItem {
  id: number;
  message: string;
  type: 'info' | 'success' | 'error';
}

export type ThemePref = 'system' | 'light' | 'dark';

const THEME_KEY = 'hw-desktop-theme';

export const CLIENT_VERSION = '0.2.7';

function storedTheme(): ThemePref {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch {
    /* ignore */
  }
  return 'system';
}

export const store = reactive({
  ready: false,
  view: 'chat' as ViewId,
  config: {
    baseUrl: '',
    home: '',
    hasToken: false,
    tokenSource: 'none',
  } as ConfigView,
  health: null as any,
  online: false,
  checking: true,
  agent: null as any,
  overview: {
    mode: 'paper' as 'paper' | 'live',
    liveReady: false,
    account: null as any,
    accountError: '',
    accountLoading: false,
    monitor: null as any,
  },
  unreadReports: 0,
  runtimeEnv: null as HotwaveEnv | null,
  runtimeRestartPending: false,
  runtimeInstall: {
    state: 'idle' as 'idle' | 'checking' | 'installing' | 'installed' | 'error',
    message: '',
  },
  theme: storedTheme() as ThemePref,
  resolvedTheme: 'light' as 'light' | 'dark',
  sidebarCollapsed: false,
  rightPanelOpen: true,
  toasts: [] as ToastItem[],
});

let toastSeq = 0;

export function toast(message: string, type: ToastItem['type'] = 'info', ms = 3200) {
  const id = ++toastSeq;
  store.toasts.push({ id, message, type });
  setTimeout(() => {
    const idx = store.toasts.findIndex((t) => t.id === id);
    if (idx >= 0) store.toasts.splice(idx, 1);
  }, ms);
}

export function applyTheme() {
  const dark =
    store.theme === 'dark' ||
    (store.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
  store.resolvedTheme = dark ? 'dark' : 'light';
  document.documentElement.dataset.theme = store.resolvedTheme;
}

export function setTheme(pref: ThemePref) {
  store.theme = pref;
  try {
    localStorage.setItem(THEME_KEY, pref);
  } catch {
    /* ignore */
  }
  applyTheme();
}

export async function refreshRuntime() {
  store.checking = true;
  const r = await callRaw('GET', '/api/health');
  if (r && r.ok === true && r.payload) {
    store.online = true;
    store.health = r.payload;
  } else {
    store.online = false;
    store.health = null;
  }
  store.checking = false;
  if (store.online) {
    void refreshAgent();
    void refreshOverview();
    void refreshUnread();
  }
}

export async function refreshAgent() {
  try {
    const r = await callRaw('GET', '/api/agent/state');
    if (r && r.ok === true) store.agent = r.payload;
  } catch {
    /* ignore */
  }
}

let overviewSeq = 0;

/**
 * 刷新右侧运行概览。
 * 账户数据按当前交易模式（TRADE_MODE）取数，切换模式后不再固定展示模拟账户；
 * 模式变化或请求失败时先清掉旧账户，避免慢请求/失败时继续显示上一模式的数据。
 */
export async function refreshOverview() {
  const seq = ++overviewSeq;
  let mode = store.overview.mode;
  try {
    const status = await callRaw('GET', '/api/trades/status');
    if (seq !== overviewSeq) return;
    if (status && status.ok === true && status.payload) {
      const nextMode: 'paper' | 'live' = status.payload.mode === 'live' ? 'live' : 'paper';
      store.overview.liveReady = status.payload.liveReady === true;
      if (nextMode !== store.overview.mode) {
        store.overview.mode = nextMode;
        store.overview.account = null;
        store.overview.accountError = '';
      }
      mode = nextMode;
    }
  } catch {
    /* 交易状态获取失败时沿用上一次模式 */
  }

  store.overview.accountLoading = true;
  try {
    const acct = await callRaw('GET', '/api/account/summary', { query: { mode } });
    if (seq !== overviewSeq) return;
    if (acct && acct.ok === true) {
      store.overview.account = acct.payload;
      store.overview.accountError = '';
    } else {
      store.overview.account = null;
      store.overview.accountError = String(acct?.error || '账户数据获取失败');
    }
  } catch (e) {
    if (seq !== overviewSeq) return;
    store.overview.account = null;
    store.overview.accountError = `账户数据获取失败：${String(e)}`;
  } finally {
    if (seq === overviewSeq) store.overview.accountLoading = false;
  }

  try {
    const mon = await callRaw('GET', '/api/monitor/status');
    if (seq === overviewSeq && mon && mon.ok === true) store.overview.monitor = mon.payload;
  } catch {
    /* ignore */
  }
}

export async function refreshUnread() {
  try {
    const r = await callRaw('GET', '/api/heartbeat-reports/unread');
    if (r && typeof r.unread === 'number') store.unreadReports = r.unread;
  } catch {
    /* ignore */
  }
}

const VIEW_IDS: ViewId[] = ['chat', 'market', 'portfolio', 'reports', 'monitor', 'logs', 'settings', 'pair'];

export async function checkRuntimeInstall() {
  if (!isTauri) return;
  store.runtimeInstall = { state: 'checking', message: '正在检测 HotWave 运行时…' };
  try {
    const env = await checkHotwave();
    store.runtimeEnv = env;
    if (env.installed) {
      const parts: string[] = [];
      if (env.version) parts.push(`已安装 v${env.version}`);
      else if (env.homeExists) parts.push('已检测到 HotWave 数据目录');
      else parts.push('运行时在线');
      if (env.updateAvailable && env.latestVersion) {
        parts.push(`发现新版本 v${env.latestVersion}`);
        store.runtimeInstall = { state: 'idle', message: parts.join(' · ') + '，可更新' };
      } else {
        if (env.latestVersion) parts.push('已是最新版本');
        store.runtimeInstall = { state: 'installed', message: parts.join(' · ') };
      }
    } else {
      store.runtimeInstall = { state: 'idle', message: '未检测到 HotWave 运行时' };
    }
  } catch (e) {
    store.runtimeInstall = { state: 'error', message: `检测 HotWave 运行时失败：${String(e)}` };
  }
}

export async function installRuntime(): Promise<boolean> {
  if (!isTauri) {
    toast('浏览器预览模式不支持自动安装', 'error');
    return false;
  }
  if (store.runtimeInstall.state === 'installing') return false;
  const isUpdate = !!store.runtimeEnv?.updateAvailable;
  const action = isUpdate ? '更新' : '安装';
  const wasOnline = store.online;
  store.runtimeInstall = {
    state: 'installing',
    message: isUpdate
      ? `正在更新 HotWave 运行时${store.runtimeEnv?.latestVersion ? `到 v${store.runtimeEnv.latestVersion}` : '到最新版'}（npm install -g hotwave@latest --registry=https://registry.npmmirror.com）…`
      : '正在安装 HotWave 运行时（npm install -g hotwave@latest --registry=https://registry.npmmirror.com）…',
  };
  toast(
    isUpdate
      ? `发现 HotWave 新版本${store.runtimeEnv?.latestVersion ? ` v${store.runtimeEnv.latestVersion}` : ''}，正在自动更新…`
      : '未检测到 HotWave 运行时，正在自动安装…',
    'info',
    6000,
  );
  try {
    const r = await installHotwave();
    try {
      store.runtimeEnv = await checkHotwave();
    } catch {
      /* ignore */
    }
    if (r.ok) {
      store.runtimeInstall = {
        state: 'installed',
        message: r.installed
          ? `${r.message}${store.online ? '' : '，请执行 hotwave start 启动运行时'}`
          : `${r.message}，如命令不可用请重新打开终端`,
      };
      toast(r.message || `${action}完成`, 'success', 5000);
      await refreshRuntime();
      // CLI 更新后旧运行时进程仍在内存里跑旧代码（例如 OCR 从 Python 改为 ddddocr-node），
      // 自动重启本地运行时，避免后续请求命中旧版本代码或已删除的脚本文件。
      if (wasOnline && isLocalRuntime()) {
        await syncRuntimeVersionIfNeeded();
      }
      return true;
    }
    store.runtimeInstall = {
      state: 'error',
      message: `${r.message}${r.output ? '：' + r.output.slice(-300) : ''}`,
    };
    toast(r.message, 'error', 7000);
    return false;
  } catch (e) {
    store.runtimeInstall = { state: 'error', message: `${action} HotWave 运行时失败：${String(e)}` };
    toast(`${action} HotWave 运行时失败`, 'error', 6000);
    return false;
  }
}

let envRestartTimer: ReturnType<typeof setTimeout> | null = null;

/** 保存 .env 后调用：1.2 秒内无新修改且运行时在线时自动重启运行时使配置生效。 */
export function scheduleRuntimeRestart(delayMs = 1200) {
  store.runtimeRestartPending = true;
  if (envRestartTimer) clearTimeout(envRestartTimer);
  envRestartTimer = setTimeout(() => {
    envRestartTimer = null;
    if (store.online && store.runtimeRestartPending) {
      void restartRuntime();
    }
  }, delayMs);
}

export async function restartRuntime(): Promise<boolean> {
  if (!isTauri) {
    toast('浏览器预览模式不支持重启运行时', 'error');
    return false;
  }
  if (store.runtimeInstall.state === 'installing') return false;
  store.runtimeInstall = { state: 'installing', message: '正在重启 HotWave 运行时以应用新配置…' };
  toast('正在重启 HotWave 运行时…', 'info', 3000);
  try {
    const r = await restartHotwaveRuntime();
    if (r.ok) {
      store.runtimeRestartPending = false;
      store.runtimeInstall = { state: 'installed', message: r.message };
      await refreshRuntime();
      toast(r.message || '运行时已重启', 'success', 4000);
      return true;
    }
    store.runtimeInstall = {
      state: 'error',
      message: `${r.message}${r.output ? '：' + r.output.slice(-300) : ''}`,
    };
    store.runtimeRestartPending = true;
    toast(r.message || '重启运行时失败', 'error', 7000);
    return false;
  } catch (e) {
    store.runtimeInstall = { state: 'error', message: `重启 HotWave 运行时失败：${String(e)}` };
    store.runtimeRestartPending = true;
    toast('重启 HotWave 运行时失败', 'error', 6000);
    return false;
  }
}

export function isLocalRuntime(): boolean {
  try {
    const host = new URL(store.config.baseUrl).hostname.toLowerCase();
    return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
  } catch {
    return true;
  }
}

/** 已安装 CLI 版本与正在运行的本地运行时版本是否不一致（升级后旧进程未重启）。 */
export function localRuntimeVersionMismatch(): boolean {
  const installed = String(store.runtimeEnv?.version || '').replace(/^v/i, '').trim();
  const running = String(store.health?.version || '').replace(/^v/i, '').trim();
  return Boolean(installed && running && installed !== running);
}

let runtimeSyncPromise: Promise<boolean> | null = null;

/**
 * CLI 已更新但本地运行时仍在跑旧代码时，自动重启运行时加载新版本。
 * 典型场景：桌面端/CLI 升级后，旧的运行时进程仍在运行（例如 OCR 从 Python 改为 ddddocr-node）。
 */
export function syncRuntimeVersionIfNeeded(): Promise<boolean> {
  if (!isTauri || !store.online || !isLocalRuntime() || !localRuntimeVersionMismatch()) {
    return Promise.resolve(false);
  }
  if (runtimeSyncPromise) return runtimeSyncPromise;
  const running = store.health?.version;
  const installed = store.runtimeEnv?.version;
  toast(
    `检测到运行中的本地运行时为 v${running}，已安装 CLI 为 v${installed}，正在重启以加载新版本…`,
    'info',
    6000,
  );
  runtimeSyncPromise = restartRuntime()
    .catch(() => false)
    .finally(() => {
      runtimeSyncPromise = null;
    });
  return runtimeSyncPromise;
}

/** 启动本机 HotWave 运行时（未启动时由 Rust 调用 hotwave start，已在运行时不会重复启动）。 */
export async function startRuntime(): Promise<boolean> {
  if (!isTauri) {
    toast('浏览器预览模式不支持启动运行时', 'error');
    return false;
  }
  if (store.runtimeInstall.state === 'installing') return false;
  store.runtimeInstall = { state: 'installing', message: '正在启动 HotWave 运行时并连接…' };
  try {
    const r = await restartHotwaveRuntime();
    if (r.ok) {
      store.runtimeRestartPending = false;
      store.runtimeInstall = { state: 'installed', message: r.message };
      await refreshRuntime();
      toast(r.message || '运行时已启动', 'success', 4000);
      return true;
    }
    store.runtimeInstall = {
      state: 'error',
      message: `${r.message}${r.output ? '：' + r.output.slice(-300) : ''}`,
    };
    toast(r.message || '启动运行时失败', 'error', 7000);
    return false;
  } catch (e) {
    store.runtimeInstall = { state: 'error', message: `启动 HotWave 运行时失败：${String(e)}` };
    toast('启动 HotWave 运行时失败', 'error', 6000);
    return false;
  }
}

/** 离线横幅/设置页的「重试」：按当前状态选择安装/更新 CLI 或启动本地运行时。 */
export async function retryRuntime(): Promise<boolean> {
  const env = store.runtimeEnv;
  if (env && (!env.installed || env.updateAvailable)) {
    const ok = await installRuntime();
    if (!ok) return false;
    if (!store.online && isLocalRuntime()) return startRuntime();
    return true;
  }
  if (isLocalRuntime()) return startRuntime();
  await refreshRuntime();
  return store.online;
}

export async function initDesktop() {
  const params = new URLSearchParams(window.location.search);
  const themeParam = params.get('theme');
  if (themeParam === 'light' || themeParam === 'dark' || themeParam === 'system') {
    store.theme = themeParam;
  }
  applyTheme();
  const hash = window.location.hash.replace(/^#\/?/, '') as ViewId;
  if (VIEW_IDS.includes(hash)) store.view = hash;
  try {
    store.config = await getConfig();
  } catch {
    /* 保持默认 */
  }
  await refreshRuntime();
  store.ready = true;
  // 安装/首次启动检查：未安装则安装；已安装但不是最新版则更新到最新版。
  // 每个桌面端版本首次启动都会检查一次（即使运行时在线），之后仅在运行时不可用时检查。
  if (isTauri) {
    const localRuntime = isLocalRuntime();
    let firstCheckForThisVersion = true;
    try {
      firstCheckForThisVersion = localStorage.getItem('hw-runtime-checked-version') !== CLIENT_VERSION;
    } catch {
      /* ignore */
    }
    if (!store.online || firstCheckForThisVersion) {
      await checkRuntimeInstall();
      if (firstCheckForThisVersion) {
        try {
          localStorage.setItem('hw-runtime-checked-version', CLIENT_VERSION);
        } catch {
          /* ignore */
        }
      }
      const env = store.runtimeEnv;
      if (env) {
        if (!env.installed) {
          await installRuntime();
        } else if (env.updateAvailable && firstCheckForThisVersion) {
          await installRuntime();
        }
      }
    }
    // 没有配置远程服务器地址（baseUrl 为本机回环）且本地运行时尚未启动时，自动启动并连接。
    if (localRuntime && !store.online) {
      const env = store.runtimeEnv;
      if (!env || env.installed) {
        await startRuntime();
      }
    }
    // 若 CLI 已升级但本地运行时仍是旧进程（例如 Windows 安装器在安装阶段更新了 CLI），
    // 自动重启运行时使其加载新代码；否则会继续使用旧版本，甚至引用已被移除的文件。
    if (localRuntime) {
      await syncRuntimeVersionIfNeeded();
    }
  }
}

export function selectView(view: ViewId) {
  store.view = view;
  const next = `#${view}`;
  if (window.location.hash !== next) {
    try {
      window.history.replaceState(null, '', next);
    } catch {
      /* ignore */
    }
  }
}
