/**
 * KernelAgent —— 让旧网关的 handlers 跑在新内核上
 *
 * 只实现 gateway/handlers.ts 与 gateway/server.ts 实际用到的 Agent 子集：
 *   run / abort / state / subscribe / getHistory / listSessions / reset / clearSession
 *   getHeartbeat
 *
 * 事件形状对齐 MiniAgentEvent（agent_start / message_delta / message_end / tool_* / agent_end），
 * 因此 server.ts 的 chat 广播逻辑无需改动。
 */

import fs from 'node:fs';
import path from 'node:path';
import { runAgent } from '../kernel/agent-loop.js';
import { compactMessages } from '../kernel/compact.js';
import { summarizeConversation } from '../kernel/summarize.js';
import type { ToolRegistry } from '../kernel/tools.js';
import { runtimeState } from './state.js';
import { resolveWorkspaceDir } from '../common/paths.js';
import { beijingParts, inBeijingTimeWindow, isAshareTradingDay } from '../common/market-time.js';
import { parseStoredAttachments, storedImageBlocks } from './attachments.js';

type Listener = (event: any) => void;

export type SystemPromptSource = string | (() => string | Promise<string>);

export type KernelAgentOptions = {
  registry: ToolRegistry;
  model: any;
  apiKey: string;
  /** 固定提示或每次 run 动态构建（注入工作区文档/时间/工具清单） */
  systemPrompt: SystemPromptSource;
  agentId?: string;
  maxTurns?: number;
  maxTokens?: number;
  /** 工作区（默认 AGENT_WORKSPACE / ~/.hotwave/workspace） */
  workspaceDir?: string;
  /** 上下文裁剪/压缩参数 */
  compaction?: {
    maxChars?: number;
    keepMessages?: number;
    keepChars?: number;
  };
  /** 对话历史落库（不传则仅内存；心跳会话不落库） */
  chatStore?: {
    history(
      agentId: string,
      limit?: number,
    ): Array<{
      role: 'user' | 'assistant';
      content: string;
      context?: string | null;
      attachments?: string | null;
      created_at: string;
    }>;
    append(
      agentId: string,
      role: 'user' | 'assistant',
      content: string,
      runId?: string,
      errorMessage?: string,
      extra?: { context?: string; attachments?: string },
    ): void;
    clear(agentId: string): number;
  };
};

export class KernelAgent {
  readonly agentId: string;
  private listeners = new Set<Listener>();
  private history = new Map<string, any[]>();
  /** 每个 session 的早期对话摘要（重启丢失；必要时会重新生成） */
  private summaries = new Map<string, string>();
  private heartbeatStub = {
    updateConfig: (cfg: any) => { Object.assign(this.hbConfig, cfg ?? {}); },
    stop: () => this.stopHeartbeat(),
    start: () => undefined,
    /** 网关在时段切换点会调用它立即触发一次 */
    requestNow: (reason: string) => { void this.triggerHeartbeat(reason || 'session_change'); },
  };

  /** 工作区（心跳文档与状态文件都落在这里，与进程 cwd 无关） */
  private readonly wsDir: string;

  constructor(private opts: KernelAgentOptions) {
    this.agentId = opts.agentId ?? 'main';
    this.wsDir = opts.workspaceDir ?? resolveWorkspaceDir();
  }

  private async resolveSystemPrompt(): Promise<string> {
    const source = this.opts.systemPrompt;
    return typeof source === 'function' ? await source() : source;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(event: any, onEvent?: (e: any) => void): void {
    if (onEvent) {
      try { onEvent(event); } catch { /* ignore */ }
    }
    for (const fn of this.listeners) {
      try { fn(event); } catch { /* ignore */ }
    }
  }

  async run(
    sessionKey: string,
    userMessage: string,
    opts?: {
      runId?: string;
      timeoutMs?: number;
      maxToolTurns?: number;
      onEvent?: (event: any) => void;
      /** 模型可见的用户消息 content 块（含图片）；缺省用 userMessage 文本 */
      userContent?: any[];
      /** 模型可见文本（含文档抽取内容），落库 context 用于重启后回放 */
      context?: string;
      /** 落库 attachments 列 JSON */
      attachments?: string;
    },
  ): Promise<any> {
    const hasImages = Array.isArray(opts?.userContent) && opts.userContent.some((b: any) => b?.type === 'image');
    if (hasImages && !(Array.isArray(this.opts.model?.input) && this.opts.model.input.includes('image'))) {
      throw new Error(
        `当前模型「${this.opts.model?.id ?? 'unknown'}」未启用图片输入。` +
          '若端点支持视觉，请在 ~/.hotwave/.env 设置 HOTWAVE_MODEL_VISION=on 后重启运行时；' +
          '或改用支持视觉的模型。文档（PDF / Word / 文本）附件不受影响。',
      );
    }
    const runId = opts?.runId ?? ('run-' + Date.now());
    // 双通道：心跳用自己的 lane，不占用也不中断对话；对话反过来也不会中断心跳
    const isHeartbeatLane = sessionKey.startsWith('_heartbeat');
    const controller = isHeartbeatLane ? runtimeState.beginHeartbeat() : runtimeState.begin();
    const systemPrompt = await this.resolveSystemPrompt();

    // 上下文裁剪/压缩：超预算时把较早消息摘要进 system prompt，最近消息原样保留
    const compacted = await compactMessages(this.historyFor(sessionKey, isHeartbeatLane), {
      maxChars: this.opts.compaction?.maxChars ?? 60_000,
      keepMessages: this.opts.compaction?.keepMessages ?? 10,
      keepChars: this.opts.compaction?.keepChars ?? 28_000,
      previousSummary: this.summaries.get(sessionKey),
      summarize: (transcript) =>
        summarizeConversation({
          model: this.opts.model,
          apiKey: this.opts.apiKey,
          transcript,
          signal: controller.signal,
        }),
    });
    if (compacted.compacted) {
      this.history.set(sessionKey, compacted.messages);
      this.summaries.set(sessionKey, compacted.summary);
      console.log(`[context] ${sessionKey} 压缩 ${compacted.removed} 条早期消息，摘要 ${compacted.summary.length} 字`);
    }
    const promptWithSummary = compacted.summary
      ? `${systemPrompt}\n\n## 历史对话摘要（系统压缩）\n${compacted.summary}`
      : systemPrompt;
    const messages = [
      ...compacted.messages,
      { role: 'user', content: opts?.userContent ?? [{ type: 'text', text: userMessage }], timestamp: Date.now() },
    ];

    if (!isHeartbeatLane && this.opts.chatStore) {
      try {
        this.opts.chatStore.append(this.agentId, 'user', userMessage, runId, undefined, {
          context: opts?.context ?? userMessage,
          attachments: opts?.attachments,
        });
      } catch {
        /* ignore */
      }
    }

    this.emit({ type: 'agent_start', runId, sessionKey, agentId: this.agentId, model: this.opts.model.id }, opts?.onEvent);

    let timedOut = false;
    const timeoutTimer = opts?.timeoutMs && opts.timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          try { controller.abort(); } catch { /* ignore */ }
        }, opts.timeoutMs)
      : null;

    let text = '';
    try {
      const result = await runAgent({
        model: this.opts.model,
        apiKey: this.opts.apiKey,
        systemPrompt: promptWithSummary,
        registry: this.opts.registry,
        messages,
        maxTurns: this.opts.maxTurns ?? 6,
        ...(opts?.maxToolTurns ? { maxToolTurns: opts.maxToolTurns } : {}),
        maxTokens: this.opts.maxTokens,
        signal: controller.signal,
        onEvent: (e) => {
          if (e.type === 'delta') {
            text += e.text;
            this.emit({ type: 'message_delta', runId, sessionKey, delta: e.text }, opts?.onEvent);
          } else if (e.type === 'reasoning') {
            this.emit({ type: 'reasoning_delta', runId, sessionKey, delta: e.text }, opts?.onEvent);
          } else if (e.type === 'tool_start') {
            this.emit({ type: 'tool_execution_start', runId, sessionKey, toolCallId: e.id, toolName: e.name, args: e.args }, opts?.onEvent);
          } else if (e.type === 'tool_end') {
            this.emit({ type: 'tool_execution_end', runId, sessionKey, toolCallId: e.id, toolName: e.name, result: e.preview, isError: !e.ok }, opts?.onEvent);
          } else if (e.type === 'final') {
            this.emit({ type: 'message_end', runId, sessionKey, text: e.text, message: { role: 'assistant', content: [{ type: 'text', text: e.text }], timestamp: Date.now() } }, opts?.onEvent);
          }
        },
      });

      if (timedOut) throw new Error(`LLM 运行超时（${opts?.timeoutMs}ms）`);

      this.history.set(sessionKey, result.messages);
      if (!isHeartbeatLane && this.opts.chatStore && result.text) {
        try { this.opts.chatStore.append(this.agentId, 'assistant', result.text, runId); } catch { /* ignore */ }
      }
      if (isHeartbeatLane) runtimeState.endHeartbeat(controller);
      else runtimeState.end(controller);
      this.emit({ type: 'agent_end', runId, sessionKey, messages: result.messages, turns: result.turns, toolCalls: result.toolCallCount }, opts?.onEvent);

      return {
        runId,
        text: result.text,
        messages: result.messages,
        turns: result.turns,
        toolCalls: result.toolCallCount,
        usage: result.usage,
      };
    } catch (e) {
      const message = (e as Error).message;
      if (isHeartbeatLane) runtimeState.endHeartbeat(controller, message);
      else runtimeState.end(controller, message);
      this.emit({ type: 'agent_error', runId, sessionKey, error: message }, opts?.onEvent);
      throw e;
    } finally {
      if (timeoutTimer) clearTimeout(timeoutTimer);
    }
  }

  abort(_runId?: string): void {
    runtimeState.abort();
  }

  state(_sessionKey?: string): any {
    return runtimeState.snapshot({ tools: this.opts.registry.list().length, model: this.opts.model.id });
  }

  /** 历史：内存优先，缺失时从本地库回灌（心跳会话仅内存） */
  private historyFor(sessionKey: string, heartbeat = sessionKey.startsWith('_heartbeat')): any[] {
    const cached = this.history.get(sessionKey);
    if (cached) return cached;
    if (heartbeat || !this.opts.chatStore) return [];
    try {
      const rows = this.opts.chatStore.history(this.agentId, 100);
      const messages = rows.map((r) => {
        const attachments = parseStoredAttachments(r.attachments);
        const content: any[] = [{ type: 'text', text: r.context || r.content }];
        if (attachments.length) content.push(...storedImageBlocks(r.attachments));
        return {
          role: r.role,
          content,
          timestamp: Date.parse(r.created_at + ' UTC') || Date.now(),
        };
      });
      this.history.set(sessionKey, messages);
      return messages;
    } catch {
      return [];
    }
  }

  getHistory(sessionKey: string): any[] {
    return this.historyFor(sessionKey);
  }

  async listSessions(): Promise<string[]> {
    return [...this.history.keys()];
  }

  async reset(sessionKey: string): Promise<void> {
    this.history.delete(sessionKey);
    this.summaries.delete(sessionKey);
    if (!sessionKey.startsWith('_heartbeat')) {
      try { this.opts.chatStore?.clear(this.agentId); } catch { /* ignore */ }
    }
  }

  async clearSession(sessionKey: string): Promise<void> {
    await this.reset(sessionKey);
  }

  // ============== 心跳（主动唤醒） ==============
  // 旧 heartbeat.ts 已删除。契约保持不变：
  //   updateConfig()/startHeartbeat(cb)/stop()/requestNow(reason)
  // 本类只负责"何时触发"与"读 HEARTBEAT.md"；LLM 分析、落库、路由 IM 全在回调里。
  //
  // 可观测性（为什么某轮没跑）：
  //   - 每次触发/跳过都带时间戳落日志，并把原因留在 heartbeatInfo()
  //   - 上次成功触发的时刻持久化到 .heartbeat-state.json：进程重启后按"上次+间隔"续算，
  //     不会因为频繁重启把下一次永远推到"再过 10 分钟"（这是"心跳只跑一次"的真凶之一）
  private hbConfig: { enabled: boolean; intervalMs: number; activeHours: { start: string; end: string } } = {
    enabled: false,
    intervalMs: 10 * 60 * 1000,
    activeHours: { start: '09:00', end: '16:00' },
  };
  private hbTimer: ReturnType<typeof setTimeout> | null = null;
  private hbCb: ((content: string, reason: string) => Promise<any>) | null = null;
  private hbNextTickAt: number | null = null;
  private hbLastTriggerAt: number | null = null;
  private hbLastTriggerReason: string | null = null;
  private hbLastSkipReason: string | null = null;
  private hbLastRunAt: number | null = null;
  private hbLastRunMs: number | null = null;
  private hbLastHasText: boolean | null = null;
  private hbLastError: string | null = null;

  /** 读取工作区 HEARTBEAT.md（路径可用 AGENT_HEARTBEAT_FILE 覆盖） */
  private readHeartbeatDoc(): string {
    try {
      const candidates = [
        process.env.AGENT_HEARTBEAT_FILE,
        path.join(this.wsDir, 'HEARTBEAT.md'),
      ].filter(Boolean) as string[];
      for (const file of candidates) {
        if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
      }
      return '';
    } catch {
      return '';
    }
  }

  private inActiveHours(): boolean {
    return inBeijingTimeWindow(this.hbConfig.activeHours.start, this.hbConfig.activeHours.end);
  }

  /** 状态文件：记录上次成功触发时间，重启后按"上次+间隔"续算 */
  private hbStatePath(): string {
    if (process.env.AGENT_HEARTBEAT_STATE) return process.env.AGENT_HEARTBEAT_STATE;
    return path.join(this.wsDir, '.heartbeat-state.json');
  }

  private loadPersistedRunAt(): number | null {
    try {
      const raw = fs.readFileSync(this.hbStatePath(), 'utf8');
      const v = JSON.parse(raw);
      const ts = Number(v?.lastRunAt);
      return Number.isFinite(ts) && ts > 0 ? ts : null;
    } catch {
      return null;
    }
  }

  private persistRunAt(ts: number): void {
    try {
      const p = this.hbStatePath();
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, JSON.stringify({ lastRunAt: ts, updatedAt: new Date().toISOString() }));
    } catch {
      /* best-effort */
    }
  }

  /** 心跳运行态快照（供 /state 与手机状态卡展示：下次何时、上次为何跳过） */
  heartbeatInfo() {
    const lane = runtimeState.hbSnapshot();
    return {
      running: lane.running,
      laneStartedAt: lane.startedAt,
      laneLastRunMs: lane.lastRunMs,
      laneLastError: lane.lastError,
      enabled: this.hbConfig.enabled,
      intervalMs: this.hbConfig.intervalMs,
      activeHours: this.hbConfig.activeHours,
      timerActive: this.hbTimer !== null,
      nextTickAt: this.hbNextTickAt,
      inActiveHours: this.inActiveHours(),
      lastTriggerAt: this.hbLastTriggerAt,
      lastTriggerReason: this.hbLastTriggerReason,
      lastSkipReason: this.hbLastSkipReason,
      lastRunAt: this.hbLastRunAt,
      lastRunMs: this.hbLastRunMs,
      lastHasText: this.hbLastHasText,
      lastError: this.hbLastError,
    };
  }

  /** 触发一次心跳回调（不在这里跑 LLM）。session_change 不受活跃时段限制。 */
  async triggerHeartbeat(reason = 'interval'): Promise<void> {
    this.hbLastTriggerAt = Date.now();
    this.hbLastTriggerReason = reason;
    this.hbLastSkipReason = null;
    const stamp = new Date().toLocaleString('zh-CN', { hour12: false });
    console.log('[' + stamp + '] [heartbeat] trigger reason=' + reason + ' cb=' + (this.hbCb ? 'set' : 'null'));

    if (!this.hbCb) {
      this.hbLastSkipReason = '未注册回调';
      return;
    }
    if (reason !== 'session_change' && !this.inActiveHours()) {
      this.hbLastSkipReason = '非活跃时段 ' + this.hbConfig.activeHours.start + '-' + this.hbConfig.activeHours.end + '（北京时间）';
      console.log('[' + stamp + '] [heartbeat] 跳过：' + this.hbLastSkipReason);
      return;
    }
    // 非交易日（周末/法定节假日）不跑心跳，避免空烧 token 与节假日误判
    if (reason !== 'session_change' && !isAshareTradingDay()) {
      this.hbLastSkipReason = '非 A 股交易日 ' + beijingParts().date;
      console.log('[' + stamp + '] [heartbeat] 跳过：' + this.hbLastSkipReason);
      return;
    }
    // 独立 lane：只挡"上一轮心跳还在跑"，不再因为用户在聊天就让路
    if (runtimeState.hbStatus !== 'idle') {
      this.hbLastSkipReason = '上一轮心跳仍在执行';
      console.log('[' + stamp + '] [heartbeat] 跳过：' + this.hbLastSkipReason);
      return;
    }

    const t0 = Date.now();
    try {
      const r: any = await this.hbCb(this.readHeartbeatDoc(), reason);
      this.hbLastRunMs = Date.now() - t0;
      this.hbLastRunAt = Date.now();
      this.hbLastError = null;
      this.hbLastHasText = typeof r?.text === 'string' ? Boolean(r.text.trim()) : null;
      this.persistRunAt(this.hbLastRunAt);
      console.log('[' + stamp + '] [heartbeat] 完成 ' + this.hbLastRunMs + 'ms, 有文本=' + this.hbLastHasText);
    } catch (e) {
      this.hbLastRunMs = Date.now() - t0;
      this.hbLastError = (e as Error).message;
      console.warn('[' + stamp + '] [heartbeat] 回调失败：' + this.hbLastError);
    }
  }

  async startHeartbeat(cb: (content: string, reason: string) => Promise<any>, _reason = 'interval'): Promise<void> {
    this.hbCb = cb;
    if (!this.hbConfig.enabled) {
      console.log('[heartbeat] 未启用（updateConfig 未开启）');
      return;
    }
    this.stopHeartbeat();

    // 续算：上次成功触发时刻（内存优先，其次磁盘）→ 剩余时间；否则从整间隔开始
    const persisted = this.loadPersistedRunAt();
    const base = Math.max(this.hbLastRunAt ?? 0, persisted ?? 0);
    const interval = this.hbConfig.intervalMs;
    let delay = interval;
    if (base > 0) {
      const elapsed = Date.now() - base;
      // 距上次不足一个间隔 → 只等剩余时间；已逾期 → 60s 后补跑（下限 60s，避免崩溃重启时立刻打满 LLM）
      delay = elapsed < interval ? Math.max(60_000, interval - elapsed) : 60_000;
    }
    this.hbLastRunAt = base > 0 ? base : null;

    console.log(
      '[heartbeat] 已启用：每 ' + (interval / 60000).toFixed(1) + ' 分钟（' +
        this.hbConfig.activeHours.start + '-' + this.hbConfig.activeHours.end + '）；' +
        (base > 0
          ? '上次触发 ' + new Date(base).toLocaleString('zh-CN', { hour12: false }) + '，首次补跑在 ' + Math.round(delay / 1000) + 's 后'
          : '首次触发在 ' + Math.round(delay / 1000) + 's 后'),
    );
    this.scheduleTick(delay);
  }

  /** setTimeout 链式调度（避免 setInterval 与长任务重叠；每轮结束后重排下一轮） */
  private scheduleTick(delayMs: number): void {
    this.hbNextTickAt = Date.now() + delayMs;
    this.hbTimer = setTimeout(() => {
      this.hbTimer = null;
      void this.triggerHeartbeat('interval');
      // 无论触发被跳过还是失败，下一轮照常排期（问题不会自我放大）
      this.scheduleTick(this.hbConfig.intervalMs);
    }, delayMs);
  }

  stopHeartbeat(): void {
    if (this.hbTimer) clearTimeout(this.hbTimer);
    this.hbTimer = null;
    this.hbNextTickAt = null;
  }

  getHeartbeat(): any {
    return this.heartbeatStub;
  }



}
