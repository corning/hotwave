/**
 * OCR（ddddocr-node）运行时：TS 直接 spawn Node 工作进程，不再依赖 Python
 *
 * 工作进程脚本：src/trader/captcha/worker.mjs（随 npm 包 src/** 分发）
 *
 * 为什么用 Node：ddddocr-node 直接携带 ONNX 模型（MIT），onnxruntime-node 提供
 * Windows / macOS / Linux 的预编译二进制；用户机器只需要已有的 Node，不再要求安装
 * Python、venv 或 pip 包。一次识别约 0.8-1.5s（含模型加载），验证码只在实盘登录时出现，
 * 因此按需 spawn 一次性进程，进程退出即释放模型与原生库内存。
 *
 * 依赖安装在 hotwave 自己的 node_modules 中（package.json 的 dependencies），
 * 工作进程通过 Node 模块解析直接加载；不存在需要用户手动 install 的步骤。
 *
 * 没有 HTTP 服务、没有端口、没有远程模式：识别就是一次本地进程调用。
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { packageRoot } from './paths.js';

const WORKER = path.join(packageRoot, 'src', 'trader', 'captcha', 'worker.mjs');
const require = createRequire(import.meta.url);
const OCR_HINT = 'OCR 依赖未就绪：hotwave 内置的 ddddocr-node 无法加载，' +
  '请重新安装 hotwave（npm install -g hotwave@latest --registry=https://registry.npmmirror.com）' +
  '后运行 `hotwave ocr status` 检查';

function cap(text: string, limit = 4096): string {
  return text.length > limit ? text.slice(-limit) : text;
}

/** 定位 ddddocr-node 包并读取版本（不加载模型 / 原生库） */
function readOcrPackage(): { version: string; dir: string } | null {
  try {
    const entry = require.resolve('ddddocr-node');
    let dir = path.dirname(entry);
    for (let i = 0; i < 6; i++) {
      const pkgFile = path.join(dir, 'package.json');
      if (fs.existsSync(pkgFile)) {
        try {
          const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
          if (pkg.name === 'ddddocr-node') {
            return { version: String(pkg.version || 'unknown'), dir };
          }
        } catch {
          /* 继续向上找 */
        }
      }
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
    return { version: 'unknown', dir: path.dirname(entry) };
  } catch {
    return null;
  }
}

/** 生成工作进程脚本路径（排障/自测用） */
export function ocrWorkerScript(): string {
  return WORKER;
}

export type OcrInfo = {
  ok: boolean;
  backend: 'node';
  node: string;
  ddddocr: string;
  /** ddddocr-node 所在目录（排障用） */
  dir?: string;
};

/** 环境自检：工作进程脚本 + ddddocr-node 包版本（不加载模型） */
export async function ocrInfo(_opts: { timeoutMs?: number } = {}): Promise<OcrInfo> {
  if (!fs.existsSync(WORKER)) {
    throw new Error('OCR 工作进程脚本缺失: ' + WORKER + '\n' + OCR_HINT);
  }
  const pkg = readOcrPackage();
  if (!pkg) {
    throw new Error('未找到 ddddocr-node 依赖\n' + OCR_HINT);
  }
  return {
    ok: true,
    backend: 'node',
    node: process.version,
    ddddocr: pkg.version,
    dir: pkg.dir,
  };
}

type WorkerCall = { timeoutMs?: number };

/** 调用 Node 工作进程：stdin 一行 JSON → stdout 一行 JSON（过滤 tfjs 等启动日志） */
function runWorker(payload: Record<string, unknown>, opts: WorkerCall = {}): Promise<any> {
  if (!fs.existsSync(WORKER)) return Promise.reject(new Error('OCR 工作进程脚本缺失: ' + WORKER + '\n' + OCR_HINT));
  const timeoutMs = opts.timeoutMs ?? 30_000;

  return new Promise((resolve, reject) => {
    let settled = false;
    const timerRef: { current?: NodeJS.Timeout } = {};
    const finish = (err: Error | null, val?: any) => {
      if (settled) return;
      settled = true;
      if (timerRef.current) clearTimeout(timerRef.current);
      if (err) reject(err);
      else resolve(val);
    };

    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(process.execPath, [WORKER], {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env },
        // Windows：即使调用方进程有控制台，也不要弹出 OCR 工作进程窗口
        windowsHide: true,
      });
    } catch (e) {
      finish(new Error('OCR 工作进程启动失败: ' + ((e as Error).message || String(e)) + '\n' + OCR_HINT));
      return;
    }

    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (b: Buffer) => { stdout = cap(stdout + b.toString('utf8')); });
    child.stderr?.on('data', (b: Buffer) => { stderr = cap(stderr + b.toString('utf8')); });

    timerRef.current = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch { /* ignore */ }
      finish(new Error('OCR 进程超时（' + timeoutMs + 'ms），可能是首次加载 ddddocr-node 模型较慢'));
    }, timeoutMs);

    child.on('error', (e: NodeJS.ErrnoException) => {
      finish(
        new Error(
          'OCR 工作进程启动失败: ' + (e.code === 'ENOENT' ? '找不到 Node 可执行文件 ' + process.execPath : e.message) +
            '\n' + OCR_HINT,
        ),
      );
    });

    child.on('close', (code) => {
      const line = stdout
        .trim()
        .split('\n')
        .filter((l) => l.trim().startsWith('{'))
        .pop();
      if (!line) {
        const diag = stderr.trim().split('\n').slice(-3).join(' | ') || '无输出';
        finish(new Error('OCR 进程异常退出（code=' + code + '）: ' + diag + '\n' + OCR_HINT));
        return;
      }
      let data: any;
      try {
        data = JSON.parse(line);
      } catch {
        finish(new Error('OCR 返回非法 JSON: ' + line.slice(0, 120)));
        return;
      }
      if (!data?.ok) {
        const stage = data?.stage ? '（' + data.stage + '）' : '';
        const err = new Error('OCR 失败' + stage + ': ' + String(data?.error ?? 'unknown'));
        finish(data?.stage === 'import' ? new Error(err.message + '\n' + OCR_HINT) : err);
        return;
      }
      finish(null, data);
    });

    try {
      child.stdin?.end(JSON.stringify(payload) + '\n');
    } catch {
      /* close/error 事件会兜底 */
    }
  });
}

/** 端到端自检：识别内置的 4 位数字验证码样本，返回 expect/code/match */
export async function ocrSelftest(opts: WorkerCall = {}): Promise<{
  ok: boolean;
  expect: string;
  code: string;
  match: boolean;
  image_base64?: string;
  elapsed?: number;
}> {
  return runWorker({ op: 'selftest' }, { timeoutMs: 120_000, ...opts });
}

/** 识别验证码（返回识别文本，可能为空串） */
export async function ocrPredict(
  imageBase64: string,
  opts: WorkerCall & { expectedLength?: number; maxTimes?: number } = {},
): Promise<string> {
  if (!imageBase64 || typeof imageBase64 !== 'string') throw new Error('image_base64 为空');
  const data = await runWorker(
    {
      op: 'predict',
      image_base64: imageBase64,
      expected_length: opts.expectedLength ?? 4,
      max_times: opts.maxTimes ?? 5,
    },
    { timeoutMs: opts.timeoutMs ?? 90_000 },
  );
  return String(data?.code ?? '');
}

/** 给运行时插件/自测用的健康状态 */
export async function localOcrStatus(): Promise<{ ok: boolean; detail?: string }> {
  try {
    const info = await ocrInfo();
    return { ok: true, detail: 'ddddocr-node ' + info.ddddocr + '（Node ' + info.node + '）' };
  } catch (e) {
    return { ok: false, detail: (e as Error).message.split('\n')[0].slice(0, 200) };
  }
}

// ---------------- OCR 状态（供 CLI / HTTP / 桌面端展示） ----------------

export type OcrSetupState = {
  state: 'idle' | 'checking' | 'installing' | 'ready' | 'failed';
  detail: string;
  updatedAt: number;
};

let ocrSetupState: OcrSetupState = { state: 'idle', detail: '', updatedAt: Date.now() };
let ocrEnsureInFlight: Promise<OcrSetup> | null = null;

function setOcrSetupState(state: OcrSetupState['state'], detail: string): void {
  ocrSetupState = { state, detail, updatedAt: Date.now() };
}

export function ocrSetupStatus(): OcrSetupState {
  return { ...ocrSetupState };
}

export type OcrStatusSummary = {
  ready: boolean;
  backend: 'node';
  node: string;
  ddddocr: string;
  /** 运行方式说明 */
  source: string;
  install: OcrSetupState;
  hint?: string;
};

/** 汇总 OCR 当前可用性（不加载模型，不触发自检） */
export async function ocrStatusSummary(): Promise<OcrStatusSummary> {
  const setup = ocrSetupStatus();
  try {
    const info = await ocrInfo();
    const busy = setup.state === 'checking' || setup.state === 'installing';
    const ready = !busy && setup.state !== 'failed';
    return {
      ready,
      backend: 'node',
      node: info.node,
      ddddocr: info.ddddocr,
      source: '内置 ddddocr-node',
      install: setup,
      ...(ready ? {} : { hint: busy ? '正在检测 OCR 模型与原生依赖…' : (setup.detail || OCR_HINT).slice(0, 400) }),
    };
  } catch (e) {
    return {
      ready: false,
      backend: 'node',
      node: process.version,
      ddddocr: 'missing',
      source: '内置 ddddocr-node',
      install: setup,
      hint: ((e as Error).message || OCR_HINT).slice(0, 400),
    };
  }
}

// ---------------- 自检入口（hotwave init / start 调用） ----------------

export type OcrSetup =
  | { status: 'ok'; backend: 'node'; node: string; ddddocr: string }
  | { status: 'skipped'; backend: 'node'; node: string; ddddocr: string; detail: string }
  | { status: 'failed'; backend: 'node'; node: string; ddddocr: string; detail: string };

async function doEnsureOcrRuntime(opts: { quiet?: boolean; install?: boolean } = {}): Promise<OcrSetup> {
  const log = (msg: string) => {
    if (!opts.quiet) console.log(msg);
  };
  let info: OcrInfo;
  try {
    info = await ocrInfo();
  } catch (e) {
    return {
      status: 'failed',
      backend: 'node',
      node: process.version,
      ddddocr: 'missing',
      detail: (e as Error).message,
    };
  }

  if (opts.install === false) {
    return {
      status: 'skipped',
      backend: 'node',
      node: info.node,
      ddddocr: info.ddddocr,
      detail: '已跳过 OCR 自检（--no-ocr）',
    };
  }

  setOcrSetupState('checking', '正在检测内置 OCR（ddddocr-node）…');
  try {
    const st = await ocrSelftest({ timeoutMs: 120_000 });
    if (!st.match) {
      return {
        status: 'failed',
        backend: 'node',
        node: info.node,
        ddddocr: info.ddddocr,
        detail: 'OCR 自测识别结果不一致（期望 ' + st.expect + '，实得 ' + st.code + '）',
      };
    }
    log('[ocr] 已就绪  backend=node  ddddocr-node=' + info.ddddocr + '  node=' + info.node);
    return { status: 'ok', backend: 'node', node: info.node, ddddocr: info.ddddocr };
  } catch (e) {
    return {
      status: 'failed',
      backend: 'node',
      node: info.node,
      ddddocr: info.ddddocr,
      detail: (e as Error).message,
    };
  }
}

/** 幂等的 OCR 自检入口：并发调用共享同一个检查过程。 */
export function ensureOcrRuntime(opts: { quiet?: boolean; install?: boolean } = {}): Promise<OcrSetup> {
  if (ocrEnsureInFlight) return ocrEnsureInFlight;
  if (opts.install !== false) setOcrSetupState('checking', '正在检测内置 OCR（ddddocr-node）…');
  ocrEnsureInFlight = doEnsureOcrRuntime(opts)
    .then((result) => {
      if (result.status === 'ok') {
        setOcrSetupState('ready', 'ddddocr-node ' + result.ddddocr + '（Node ' + result.node + '）');
      } else if (result.status === 'failed') {
        setOcrSetupState('failed', result.detail.split('\n')[0] || 'OCR 自检失败');
      } else {
        setOcrSetupState('idle', result.detail);
      }
      return result;
    })
    .catch((e) => {
      const detail = (e as Error)?.message || String(e);
      setOcrSetupState('failed', detail.slice(0, 300));
      return { status: 'failed', backend: 'node', node: process.version, ddddocr: 'missing', detail } as OcrSetup;
    })
    .finally(() => {
      ocrEnsureInFlight = null;
    });
  return ocrEnsureInFlight;
}
