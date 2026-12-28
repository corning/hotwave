/**
 * Agent 运行时（单进程）
 *
 * 一个进程承担全部职责：
 *   - HTTP :8791  对话 SSE、客户端 /api、控制面、监控、WebSocket /ws
 *   - 心跳定时唤醒、监控告警、通知路由（NotificationRouter）
 *
 * 端口固定：只监听 AGENT_RUNTIME_PORT（默认 8791），HTTP 与 WebSocket 共用；
 */
// Node 版本守卫：项目依赖 ESM 与原生模块预编译，要求 Node >= 22.12
// （22.12 起默认支持 require(ESM)；CLI 入口在动态加载本文件前也有同样的守卫）。
// 常见坑：DevEco Studio / 系统自带的 node 18 会遮蔽 nvm，导致 ERR_REQUIRE_ESM。
const [NODE_MAJOR, NODE_MINOR] = process.version.replace(/^v/, '').split('.').map(Number);
const nodeVersionOk = NODE_MAJOR > 22 || (NODE_MAJOR === 22 && NODE_MINOR >= 12);
if (Number.isFinite(NODE_MAJOR) && !nodeVersionOk) {
  console.error(
    '[runtime] Node 版本过低：当前 ' + process.version + '，需要 >= 22.12。\n' +
    '  常见原因：shell 命中了旧版 Node（如 DevEco Studio 自带、系统 /usr/local/bin）。\n' +
    '  处理：nvm use 22+，或把 nvm 的 bin 目录前置到 PATH 后重试。',
  );
  process.exit(1);
}
import '../common/env.js';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'node:http';
import { streamChat } from './chat-sse.js';
import { handleClientApi } from './api.js';
import { closeDatabase } from '../data/db.js';
import { buildRuntime } from './plugins.js';
import { runtimeState } from './state.js';
import { buildModel } from './model.js';
import { AttachmentError, prepareChatInput } from './attachments.js';
import { startGatewayServer } from './rpc/server.js';
import { handlers, type GwClient } from './rpc/handlers.js';
import { KernelAgent } from './kernel-agent.js';
import {
  authorizeHttp,
  checkRequestOrigin,
  isPublicPath,
  type AuthContext,
} from './auth.js';
import { ensureAdminToken } from '../common/security.js';
import { envBool, envInt, envString, resolveApiKey, validateRuntimeConfig } from '../common/config.js';
import { ensureHotwaveHome, resolveWorkspaceDir, hotwavePaths, packageRoot } from '../common/paths.js';
import { acquireRuntimeLock } from '../common/instance-lock.js';
import { loadedEnvFiles } from '../common/env.js';
import { buildSystemPrompt } from './prompt.js';
import { ensureOcrRuntime } from '../common/ocr.js';

/** 工作区：AGENT_WORKSPACE 覆盖，否则 ~/.hotwave/workspace（见 common/paths.ts） */
const WORKSPACE = resolveWorkspaceDir();
const STARTED = Date.now();
const VERSION = (() => {
  try {
    const file = path.join(packageRoot, 'package.json');
    return (JSON.parse(fs.readFileSync(file, 'utf8')).version as string) ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
})();

async function readJson(req: any): Promise<any> {
  let body = '';
  req.on('data', (c: any) => (body += c));
  await new Promise((r) => req.on('end', r));
  try { return JSON.parse(body || '{}'); } catch { return {}; }
}

function json(res: any, code: number, data: unknown) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(data));
}

async function main() {
  // 配置在进入主流程后解析：非法值会作为启动错误清晰输出，而不是模块加载阶段崩栈
  const PORT = envInt('AGENT_RUNTIME_PORT', 8791, { min: 1, max: 65535 });
  const HOST = envString('AGENT_RUNTIME_HOST', '127.0.0.1');

  // 用户级目录首次初始化：~/.hotwave/{workspace,config,sessions} + .env 模板 + 旧 workspace 迁移
  const init = ensureHotwaveHome({ workspaceDir: WORKSPACE });
  console.log('[runtime] home=' + hotwavePaths().home + ' workspace=' + WORKSPACE);
  const adminToken = ensureAdminToken();
  if (adminToken.created) {
    console.log(
      adminToken.persisted
        ? '[runtime] 已生成 WebSocket 管理员 Token 并写入 ' + adminToken.envFile
        : '[runtime] 已生成 WebSocket 管理员 Token（写入 .env 失败，仅本进程有效）',
    );
  }

  // 单实例守卫：同一 HOTWAVE_HOME 只允许一个运行时。
  // 多开会共享同一数据目录与交易账户，导致告警/交易回执互相覆盖；
  // 这里直接拒绝启动，而不是"带病运行"。
  // 接管旧实例：只认命令行 --take-over（不再从 .env / 环境变量读开关）
  const TAKE_OVER = process.argv.includes('--take-over');
  try {
    await acquireRuntimeLock(
      {
        pid: process.pid,
        startedAt: new Date().toISOString(),
        host: HOST,
        port: PORT,
        workspace: WORKSPACE,
        home: hotwavePaths().home,

      },
      { takeOver: TAKE_OVER },
    );
  } catch (e) {
    console.error(String((e as Error)?.message ?? e));
    process.exit(1);
  }
  console.log('[runtime] env=' + (loadedEnvFiles.length ? loadedEnvFiles.join(' + ') : '(无 .env，仅进程环境)'));
  if (init.migratedFrom) console.log('[runtime] 旧工作区已迁移: ' + init.migratedFrom);
  if (init.envCreated) {
    console.log(
      init.envMigratedFrom
        ? '[runtime] 配置已迁移到 ' + hotwavePaths().envFile + '（旧文件保留）'
        : '[runtime] 已生成 .env 模板，请填写后重启: ' + hotwavePaths().envFile,
    );
  }

  const model = buildModel();
  const apiKeyInfo = resolveApiKey(model.provider);
  const apiKey = apiKeyInfo.key;
  const configWarnings = validateRuntimeConfig();
  for (const warning of configWarnings) console.warn('[config] ' + warning);

  const runtime = await buildRuntime({ workspaceDir: WORKSPACE });
  console.log('[runtime] 工具数:', runtime.tools.length, '| 模型:', model.provider + '/' + model.id);

  // 内嵌网关就绪前即可接收 HTTP 请求：状态用 let 占位，未就绪时 handler 明确报错而非抛 TDZ
  const gwClient: GwClient = {
    id: 'runtime-http',
    socket: { send: () => { }, close: () => { }, bufferedAmount: 0 },
    authed: true,
  };
  let gw: Awaited<ReturnType<typeof startGatewayServer>> | null = null;
  /** 最近一次告警纳入统计的时间（/monitor/status 契约字段） */
  let lastIngestAt: number | null = null;

  /** HTTP 入口 -> 网关 handler（同一份实现，避免监控/告警两套逻辑漂移） */
  async function callHandler(method: string, params: unknown) {
    if (!gw) {
      return { ok: false, error: { code: 'UNAVAILABLE', message: '内嵌网关尚未就绪' } } as any;
    }
    const handler = handlers[method];
    if (!handler) {
      return { ok: false, error: { code: 'INVALID_REQUEST', message: 'unknown method: ' + method } } as any;
    }
    try {
      return await handler(params, gwClient, gw.ctx);
    } catch (e) {
      return { ok: false, error: { code: 'UNAVAILABLE', message: String((e as Error)?.message ?? e) } } as any;
    }
  }

  // 内嵌网关所需的 Agent（心跳、chat.send 走它；HTTP chat 直接 runAgent）
  const agent = new KernelAgent({
    registry: runtime.registry,
    model,
    apiKey,
    systemPrompt: () => buildSystemPrompt({ workspaceDir: WORKSPACE, toolNames: runtime.tools }),
    agentId: 'main',
    workspaceDir: WORKSPACE,
    maxTurns: envInt('AGENT_MAX_TURNS', 6, { min: 1 }),
    maxTokens: envInt('AGENT_MAX_TOKENS', 8192, { min: 1 }),
    chatStore: runtime.data.chatStore,
  });

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const method = req.method || 'GET';

    // CSRF：浏览器跨站请求（Origin/Sec-Fetch-Site）直接拒绝；CLI/原生客户端无 Origin
    const origin = checkRequestOrigin(req);
    if (!origin.ok) {
      json(res, 403, { ok: false, message: origin.reason || 'origin not allowed' });
      return;
    }

    // 统一鉴权：公开路径（health/配对页/扫码兑换）放行，其余要求设备密钥/Admin Token/本机直连
    let auth: AuthContext | undefined;
    if (!isPublicPath(method, url.pathname)) {
      auth = authorizeHttp(req, runtime.data.deviceStore);
      if (!auth.ok) {
        json(res, 401, { ok: false, message: auth.reason || 'unauthorized' });
        return;
      }
    }

    if (method === 'GET' && url.pathname === '/health') {
      json(res, 200, {
        ok: true,
        service: 'hotwave-agent-runtime',
        engine: 'kernel',
        singleProcess: true,
        tools: runtime.tools.length,
        uptimeSec: Math.round((Date.now() - STARTED) / 1000),
      });
      return;
    }

    // ---- 控制面 ----
    if (req.method === 'GET' && url.pathname === '/state') {
      json(res, 200, runtimeState.snapshot({
        tools: runtime.tools.length,
        model: model.provider + '/' + model.id,
        heartbeat: agent.heartbeatInfo(),
      }));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/chat/abort') {
      const aborted = runtimeState.abort();
      json(res, 200, { ok: true, aborted, status: runtimeState.status });
      return;
    }

    // ---- 监控：HTTP 入口直接复用网关 handler（同一份 MonitorManager，无第二份状态） ----
    if (req.method === 'GET' && url.pathname === '/monitor/status') {
      // 契约保持瘦客户端既有形状：items=数量、itemsList=列表（客户端按 itemsList 取标的）
      const s = gw ? gw.monitorManager.getStatus() : { running: false, items: 0, alertsToday: 0, uptimeMs: 0, tradingSession: 'morning' };
      const list = gw ? gw.monitorManager.getItems() : [];
      json(res, 200, {
        ...s,
        itemsList: list,
        lastIngestAt,
        engine: gw ? gw.monitorEngine.status() : { enabled: false, intervalMs: 0, polls: 0 },
        recentAlerts: gw ? gw.monitorManager.getAlertHistory(20) : [],
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/monitor/subscribe') {
      const b = await readJson(req);
      const items = Array.isArray(b?.items) ? b.items : [];
      // HTTP 侧的 item 只带 id/symbol/name，补齐 RPC 校验所需字段
      const normalized = items.map((i: any) => ({ ...i, type: i?.type ?? 'stock', interval: i?.interval ?? 5 }));
      const r = await callHandler('monitor.subscribe', { items: normalized });
      json(res, r.ok ? 200 : 400, r.ok ? { ok: true, items: (gw?.monitorManager.getItems() ?? []).length } : { ok: false, error: r.error });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/monitor/unsubscribe') {
      const b = await readJson(req);
      const ids = Array.isArray(b?.itemIds) ? b.itemIds : [];
      const r = await callHandler('monitor.unsubscribe', { itemIds: ids });
      json(res, r.ok ? 200 : 400, r.ok ? { ok: true, items: (gw?.monitorManager.getItems() ?? []).length } : { ok: false, error: r.error });
      return;
    }

    // 瘦客户端上报的交易时段切换
    if (req.method === 'POST' && url.pathname === '/monitor/session') {
      const b = await readJson(req);
      const from = String(b?.from ?? '');
      const to = String(b?.to ?? '');
      if (!to) { json(res, 400, { ok: false, message: 'to required' }); return; }
      const r = await callHandler('monitor.instruct', { instruction: 'session_change', context: { from, to } });
      json(res, r.ok ? 200 : 500, r.ok ? { ok: true, from, to } : { ok: false, error: r.error });
      return;
    }

    // 瘦客户端上报的异动告警（冷却/去重/落最近列表/推 APP/推 IM 全在 handler 里）
    if (req.method === 'POST' && url.pathname === '/monitor/ingest') {
      const b = await readJson(req);
      const a = b?.alert;
      if (!a?.symbol) {
        json(res, 400, { ok: false, message: 'alert.symbol required' });
        return;
      }
      const metrics: Record<string, number> = {};
      if (typeof a.price === 'number') metrics.price = a.price;
      if (typeof a.changePct === 'number') metrics.changePct = a.changePct;
      const r = await callHandler('monitor.instruct', {
        instruction: 'alert',
        context: {
          level: a.severity ?? a.level ?? 'warning',
          symbol: a.symbol,
          type: 'stock',
          item: { id: a.itemId ?? a.symbol, symbol: a.symbol, type: 'stock', interval: 5 },
          metrics,
          message: a.message,
          timestamp: a.triggeredAt ?? Date.now(),
        },
      });
      const raised = r.ok ? Boolean((r.payload as any)?.raised) : false;
      if (raised) lastIngestAt = Date.now();
      json(res, r.ok ? 200 : 500, { ok: true, accepted: raised });
      return;
    }

    // ---- APP / 桌面端客户端 API（/api/*、/pair/redeem） ----
    if (await handleClientApi(req, res, {
      runtime,
      agent,
      getGateway: () => gw,
      callGateway: (m, params) => callHandler(m, params),
      version: VERSION,
    }, auth)) {
      return;
    }

    if (method !== 'POST' || url.pathname !== '/chat/send') {
      json(res, 404, { ok: false, message: 'not found' });
      return;
    }

    let body = '';
    let size = 0;
    let tooLarge = false;
    req.on('data', (c) => {
      size += Buffer.isBuffer(c) ? c.length : Buffer.byteLength(String(c));
      if (size > 32 * 1024 * 1024) {
        tooLarge = true;
        body = '';
        return;
      }
      if (!tooLarge) body += c;
    });
    await new Promise((r) => req.on('end', r));
    if (tooLarge) {
      json(res, 413, { ok: false, message: '消息或附件过大（请求体上限 32 MB）' });
      return;
    }

    let parsed: any = {};
    try { parsed = JSON.parse(body || '{}'); } catch { /* ignore */ }
    let prepared;
    try {
      prepared = await prepareChatInput(parsed?.content ?? parsed?.message, parsed?.attachments);
    } catch (e) {
      const message = e instanceof AttachmentError ? e.message : String((e as Error)?.message ?? e);
      json(res, 400, { ok: false, message });
      return;
    }

    // 不在调用前写 SSE 头：streamChat 内部会写，避免 writeHead 二次调用
    await streamChat(req, res, agent, prepared, 'main');
  });

  // 端口固定：只允许一个实例。占用即失败退出（不递延），
  // 避免出现"两个实例轮流占端口、手机连到旧进程"这类难排查的状态。
  await new Promise<void>((resolve, reject) => {
    const onError = (err: any) => {
      if (err?.code === 'EADDRINUSE') {
        console.error(
          '[runtime] 端口 ' + HOST + ':' + PORT + ' 已被占用，本进程退出（同一时间只允许一个实例）。\n' +
          '  排查占用者：lsof -nP -iTCP:' + PORT + ' -sTCP:LISTEN\n' +
          '  若占用者是 launchd 常驻服务，先停它：\n' +
          '    launchctl bootout gui/$(id -u)/com.hotwave.runtime',
        );
        process.exit(1);
      }
      reject(err);
    };
    server.once('error', onError);
    server.listen(PORT, HOST, () => {
      server.removeListener('error', onError);
      resolve();
    });
  });

  console.log('[runtime] listening http://' + HOST + ':' + PORT + ' (workspace=' + WORKSPACE + ')');

  // ============== 内嵌网关（同进程，复用 8791 的 HTTP 服务）==============
  try {
    gw = await startGatewayServer({
      httpServer: server,
      wsPath: '/ws',
      verifyDevice: (secret: string) => runtime.data.deviceStore.findActiveBySecret(secret),
      onAlertPersist: (alert: unknown) => { runtime.data.monitorAlertStore.record(alert); },
      agent,
      monitor: envBool('MONITOR_ENABLED', true) ? { enabled: true } : undefined,
      heartbeat: envBool('HOTWAVE_HEARTBEAT', true)
        ? {
          enabled: true,
          intervalMs: envInt('HOTWAVE_HEARTBEAT_INTERVAL_MS', 600_000, { min: 60_000 }),
          activeHours: {
            start: envString('HEARTBEAT_START', '09:00'),
            end: envString('HEARTBEAT_END', '15:20'),
          },
        }
        : undefined,
    });
  } catch (e) {
    const err = e as any;
    console.error('[runtime] 内嵌网关启动失败：' + (err?.message ?? err));
    process.exit(1);
  }
  console.log('[runtime] WebSocket ws://' + HOST + ':' + PORT + '/ws（与 HTTP 同端口）');
  console.log('[runtime] 客户端 API http://' + HOST + ':' + PORT + '/api（配对: hotwave pair）');

  // 后台对内置 ddddocr-node 做一次端到端自检（模型 + 原生库），不阻塞运行时启动：
  void ensureOcrRuntime({ quiet: true })
    .then((setup) => {
      if (setup.status === 'ok') {
        console.log('[ocr] 已通过自检（ddddocr-node ' + setup.ddddocr + '），实盘验证码可用');
      } else if (setup.status === 'failed') {
        console.warn('[ocr] OCR 自检失败：' + setup.detail.split('\n')[0]);
      }
    })
    .catch((e) => {
      console.warn('[ocr] OCR 检查异常：' + ((e as Error)?.message ?? e));
    });

  const shutdown = () => {
    try { gw?.close(); } catch { /* ignore */ }
    server.close();
    void runtime.ctx.dispose();
    try { closeDatabase(); } catch { /* ignore */ }
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((e) => {
  if ((e as any)?.name === 'ConfigError') {
    console.error('[runtime] 配置错误：' + (e as Error).message);
  } else {
    console.error('[runtime] 启动失败:', e?.stack || e);
  }
  process.exit(1);
});
