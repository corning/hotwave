/**
 * 运行时装配（组合根）
 *
 * 只负责按 inject 顺序把插件装进 Context，具体实现都在 ./plugins/*：
 *   finance-tools.ts  9 个只读金融工具
 *   trade-tools.ts    10 个交易工具（dry-run 护栏，写锁在 TradeRouter）
 *   exec-tools.ts     6 个 hotwave 自有命令/文件工具
 *   memory-tools.ts   3 个长期记忆工具
 *   ocr.ts            1 个验证码识别工具
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { Context } from '../kernel/plugin.js';
import { ToolRegistry } from '../kernel/tools.js';
import { createFinancePlugin } from './plugins/finance-tools.js';
import { createTradePlugin } from './plugins/trade-tools.js';
import { createExecPlugin } from './plugins/exec-tools.js';
import { createMemoryPlugin } from './plugins/memory-tools.js';
import { createOcrPlugin } from './plugins/ocr.js';
import { createNotifierPlugin } from './plugins/channels.js';
import { createChannelRuntimePlugin } from './plugins/channels-runtime.js';
import { createDshCompatPlugin } from './plugins/dsh-compat.js';

import { ensureMarketDataProvider } from '../data/market.js';
import { openDatabase, closeDatabase, backupDatabase } from '../data/db.js';
import { TradeStore, HeartbeatStore, MonitorAlertStore, WatchlistStore, ChatStore, DeviceStore, SettingsStore } from '../data/stores.js';
import { MemoryManager } from '../capabilities/memory.js';
import { financeTools } from '../tools/finance.js';
import { traderTools } from '../tools/trader.js';
import { builtinTools } from '../tools/builtin.js';

export type RuntimeData = {
  tradeStore: TradeStore;
  heartbeatStore: HeartbeatStore;
  monitorAlertStore: MonitorAlertStore;
  watchlistStore: WatchlistStore;
  chatStore: ChatStore;
  deviceStore: DeviceStore;
  settingsStore: SettingsStore;
};

export type Runtime = {
  ctx: Context;
  registry: ToolRegistry;
  tools: string[];
  data: RuntimeData;
  memory: MemoryManager;
};

/**
 * 把工作区里已有的 MEMORY.md 与 memory/*.md 灌入记忆索引。
 * 这样模型在第一次 memory_search 时就能命中既有交易记忆，而不是空索引。
 */
async function seedMemory(memory: MemoryManager, workspaceDir: string): Promise<void> {
  await memory.load();
  try {
    const rootMemory = path.join(workspaceDir, 'MEMORY.md');
    const content = await fs.readFile(rootMemory, 'utf8');
    if (content.trim()) await memory.add(content, 'memory', rootMemory);
  } catch { /* 无 MEMORY.md */ }

  try {
    const dir = path.join(workspaceDir, 'memory');
    const files = await fs.readdir(dir);
    for (const file of files) {
      if (!file.endsWith('.md')) continue;
      const full = path.join(dir, file);
      const content = await fs.readFile(full, 'utf8');
      if (content.trim()) await memory.add(content, 'memory', full);
    }
  } catch { /* 无 memory 目录 */ }
}

export async function buildRuntime(opts: { workspaceDir: string }): Promise<Runtime> {
  // 本地库 + 行情数据源（direct 默认，零外部服务）
  openDatabase();
  await ensureMarketDataProvider();

  const data: RuntimeData = {
    tradeStore: new TradeStore(),
    heartbeatStore: new HeartbeatStore(),
    monitorAlertStore: new MonitorAlertStore(),
    watchlistStore: new WatchlistStore(),
    chatStore: new ChatStore(),
    deviceStore: new DeviceStore(),
    settingsStore: new SettingsStore(),
  };

  const ctx = new Context();
  const registry = new ToolRegistry();
  ctx.provide('tools', registry);
  ctx.provide('tradeStore', data.tradeStore);
  ctx.provide('heartbeatStore', data.heartbeatStore);
  ctx.provide('monitorAlertStore', data.monitorAlertStore);
  ctx.provide('watchlistStore', data.watchlistStore);
  ctx.provide('chatStore', data.chatStore);
  ctx.provide('deviceStore', data.deviceStore);
  ctx.provide('settingsStore', data.settingsStore);
  ctx.provide('database', { backup: backupDatabase, close: closeDatabase });

  const memory = new MemoryManager(path.join(opts.workspaceDir, 'memory'));
  await seedMemory(memory, opts.workspaceDir);
  ctx.provide('memory', memory);

  // 通知路由配置：所有权在此插件，RPC 层消费它
  await ctx.plugin(createNotifierPlugin());

  // IM 渠道（可选，默认关）
  await ctx.plugin(createChannelRuntimePlugin());

  // DSH 插件兼容层（可选，默认关）
  await ctx.plugin(createDshCompatPlugin());

  const financeOut: any[] = [];
  const tradeOut: any[] = [];
  const execOut: any[] = [];
  const memoryOut: any[] = [];

  await ctx.plugin(createFinancePlugin(financeTools as any[], financeOut));
  await ctx.plugin(createTradePlugin(traderTools as any[], tradeOut));
  await ctx.plugin(createExecPlugin(builtinTools as any[], execOut, opts.workspaceDir));
  await ctx.plugin(createMemoryPlugin(memory, opts.workspaceDir, memoryOut));

  // OCR：内置 ddddocr-node（按需 spawn src/trader/captcha/worker.mjs Node 工作进程，无端口/无常驻服务）+ ocr_captcha 工具
  const ocrOut: any[] = [];
  await ctx.plugin(createOcrPlugin(ocrOut));

  return {
    ctx,
    registry,
    tools: registry.list().map((d) => d.name),
    data,
    memory,
  };
}
