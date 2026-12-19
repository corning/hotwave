// 与 HotWave 运行时通信的统一入口。
// Tauri 下所有请求经 Rust 代理（Token 由 Rust 注入，WebView 不接触网络与 Token）；
// 浏览器里跑 `npm run dev` 预览时退回 fetch + Vite 代理。

import { invoke, Channel } from '@tauri-apps/api/core';

export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export interface ConfigView {
  baseUrl: string;
  home: string;
  hasToken: boolean;
  tokenSource: string;
}

interface SseFrame {
  event: string;
  data: string;
}

interface CallOptions {
  query?: Record<string, any>;
  body?: any;
}

export async function getConfig(): Promise<ConfigView> {
  if (isTauri) {
    return (await invoke('get_config')) as ConfigView;
  }
  return {
    baseUrl: 'http://127.0.0.1:8791',
    home: '浏览器预览（经 Vite 代理）',
    hasToken: false,
    tokenSource: 'preview',
  };
}

export async function saveConfig(baseUrl: string, token?: string | null): Promise<ConfigView> {
  if (!isTauri) {
    throw new Error('浏览器预览模式不支持保存配置，请在桌面端中修改');
  }
  return (await invoke('save_config', {
    baseUrl,
    token: token === undefined ? null : token,
  })) as ConfigView;
}

export interface HotwaveEnv {
  installed: boolean;
  cliPath: string | null;
  homeExists: boolean;
  npmPath: string | null;
  nodeVersion: string | null;
  nodeSupported: boolean;
  runtimeOnline: boolean;
  home: string;
  version: string | null;
  latestVersion: string | null;
  updateAvailable: boolean;
}

export interface InstallHotwaveResult {
  ok: boolean;
  installed: boolean;
  message: string;
  output: string;
}

/** 检测本机是否已安装 HotWave 核心运行时（命令 / 数据目录 / 在线服务任一成立）。 */
export async function checkHotwave(): Promise<HotwaveEnv> {
  if (isTauri) {
    return (await invoke('check_hotwave')) as HotwaveEnv;
  }
  return {
    installed: true,
    cliPath: null,
    homeExists: false,
    npmPath: null,
    nodeVersion: null,
    nodeSupported: true,
    runtimeOnline: false,
    home: '浏览器预览（经 Vite 代理）',
    version: null,
    latestVersion: null,
    updateAvailable: false,
  };
}

/** 未安装时安装、不是最新版本时更新到 npm 最新版（npm install -g hotwave@latest）。 */
export async function installHotwave(): Promise<InstallHotwaveResult> {
  if (!isTauri) {
    return { ok: false, installed: false, message: '浏览器预览模式不支持自动安装 HotWave', output: '' };
  }
  return (await invoke('install_hotwave')) as InstallHotwaveResult;
}

export interface HotwaveEnvView {
  file: string;
  exists: boolean;
  values: Record<string, string>;
  setKeys: string[];
}

/** 读取 ~/.hotwave/.env（敏感项的值不会返回，只在 setKeys 里体现是否已设置）。 */
export async function readHotwaveEnv(): Promise<HotwaveEnvView> {
  if (isTauri) {
    return (await invoke('read_hotwave_env')) as HotwaveEnvView;
  }
  return { file: '~/.hotwave/.env', exists: false, values: {}, setKeys: [] };
}

/** 写入若干项 / 取消若干项，保留 .env 注释结构。 */
export async function writeHotwaveEnv(
  updates: Record<string, string>,
  removals: string[],
): Promise<{ changed: string[]; file: string }> {
  if (!isTauri) {
    throw new Error('浏览器预览模式不支持写入 .env，请在桌面端中修改');
  }
  return (await invoke('write_hotwave_env', { updates, removals })) as { changed: string[]; file: string };
}

export interface RuntimeActionResult {
  ok: boolean;
  message: string;
  output: string;
}

/** 重启本机 HotWave 运行时（停止旧实例 → 用最新 .env 启动新实例）。 */
export async function restartHotwaveRuntime(): Promise<RuntimeActionResult> {
  if (!isTauri) {
    return { ok: false, message: '浏览器预览模式不支持重启运行时', output: '' };
  }
  return (await invoke('restart_hotwave_runtime')) as RuntimeActionResult;
}

export async function callRaw(method: string, path: string, opts: CallOptions = {}): Promise<any> {
  if (isTauri) {
    return invoke('api_request', {
      method,
      path,
      query: opts.query ?? null,
      body: opts.body ?? null,
    });
  }
  try {
    let url = path;
    if (opts.query) {
      const sp = new URLSearchParams();
      for (const [k, v] of Object.entries(opts.query)) {
        if (v === undefined || v === null) continue;
        sp.append(k, String(v));
      }
      const qs = sp.toString();
      if (qs) url += (url.includes('?') ? '&' : '?') + qs;
    }
    const init: RequestInit = { method };
    if (opts.body !== undefined) {
      init.headers = { 'Content-Type': 'application/json' };
      init.body = JSON.stringify(opts.body);
    }
    const res = await fetch(url, init);
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      return { ok: false, error: `非 JSON 响应（HTTP ${res.status}）` };
    }
  } catch (e) {
    return { ok: false, error: `无法连接 HotWave 运行时：${String(e)}` };
  }
}

/** 调用 /api/*，自动解开 { ok, payload } 包装，失败抛出 Error。 */
export async function api<T = any>(method: string, path: string, opts: CallOptions = {}): Promise<T> {
  const raw = await callRaw(method, path, opts);
  if (raw && raw.ok === false) {
    throw new Error(String(raw.error || '请求失败'));
  }
  if (raw && raw.ok === true && typeof raw === 'object' && 'payload' in raw) {
    return raw.payload as T;
  }
  return raw as T;
}

export type SseCallback = (event: string, data: any) => void;

function emitSse(onEvent: SseCallback, event: string, rawData: string) {
  let data: any = rawData;
  try {
    data = JSON.parse(rawData);
  } catch {
    /* 保留字符串 */
  }
  onEvent(event, data);
}

function parseSseBlock(block: string, onEvent: SseCallback) {
  let event = 'message';
  const dataLines: string[] = [];
  for (const rawLine of block.split('\n')) {
    const line = rawLine.replace(/\r$/, '');
    if (!line || line.startsWith(':')) continue;
    if (line.startsWith('event:')) {
      event = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).replace(/^ /, ''));
    }
  }
  if (dataLines.length) emitSse(onEvent, event, dataLines.join('\n'));
}

/**
 * 打开一个 SSE 流。返回停止函数。
 * Tauri 下由 Rust 读取字节流并经 Channel 转发；浏览器预览用 fetch 流解析。
 */
export function startSse(
  path: string,
  opts: { method?: string; body?: any },
  onEvent: SseCallback,
): () => void {
  const method = opts.method || 'GET';
  const body = opts.body === undefined ? null : opts.body;

  if (isTauri) {
    const id = `sse-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const channel = new Channel<SseFrame>();
    channel.onmessage = (frame) => {
      if (frame && typeof frame.event === 'string') {
        emitSse(onEvent, frame.event, String(frame.data ?? ''));
      }
    };
    invoke('start_sse', { id, method, path, body, channel }).catch((e) => {
      onEvent('stream_error', { message: String(e) });
    });
    return () => {
      invoke('stop_sse', { id }).catch(() => {});
    };
  }

  const ctrl = new AbortController();
  (async () => {
    try {
      const init: RequestInit = { method, signal: ctrl.signal };
      if (body !== null) {
        init.headers = { 'Content-Type': 'application/json' };
        init.body = JSON.stringify(body);
      }
      const res = await fetch(path, init);
      if (!res.ok || !res.body) {
        onEvent('stream_error', { message: `请求失败（HTTP ${res.status}）` });
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx = buf.indexOf('\n\n');
        while (idx >= 0) {
          const block = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          parseSseBlock(block, onEvent);
          idx = buf.indexOf('\n\n');
        }
      }
      if (buf.trim()) parseSseBlock(buf, onEvent);
      onEvent('stream_closed', {});
    } catch (e: any) {
      if (e && e.name === 'AbortError') return;
      onEvent('stream_error', { message: String(e) });
    }
  })();

  return () => ctrl.abort();
}
