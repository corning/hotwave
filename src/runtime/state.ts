/**
 * 运行时控制面状态（替代旧网关的 agent.state / chat.abort）
 *
 * 双通道（lane）设计：
 *   - chat 通道：用户对话（HTTP /chat/send）。/chat/abort 只作用于它。
 *   - heartbeat 通道：定时心跳/决策。与 chat **并行**运行、互不 abort。
 *
 * 审批已删除：量化交易时间敏感，风险通过 TRADE_MODE / LIVE_TRADE_ENABLED / 风控参数
 * 在启动前前置知悉；运行时不再产生"等待人工确认"的阻塞。
 */

export type RuntimeStatus = 'idle' | 'running';

class RuntimeState {
  // ============== chat 通道 ==============
  status: RuntimeStatus = 'idle';
  startedAt: number | null = null;
  lastError: string | null = null;
  lastRunMs: number | null = null;
  controller: AbortController | null = null;

  // ============== heartbeat 通道（独立 lane） ==============
  hbStatus: RuntimeStatus = 'idle';
  hbStartedAt: number | null = null;
  hbLastRunMs: number | null = null;
  hbLastError: string | null = null;
  hbController: AbortController | null = null;

  /** 开始一次对话 run（只处理 chat 通道；不会中断心跳） */
  begin(): AbortController {
    if (this.status === 'running' && this.controller) {
      // 单会话串行：先中断上一个对话，避免并发破坏状态
      try { this.controller.abort(); } catch { /* ignore */ }
    }
    this.controller = new AbortController();
    this.status = 'running';
    this.startedAt = Date.now();
    this.lastError = null;
    return this.controller;
  }

  end(controller?: AbortController, err?: string): void {
    // 旧 run 的收尾晚于新 run 时，不能把新 run 的状态/控制器清掉
    if (controller && this.controller !== controller) return;
    this.status = 'idle';
    if (this.startedAt) this.lastRunMs = Date.now() - this.startedAt;
    this.startedAt = null;
    this.controller = null;
    if (err) this.lastError = err;
  }

  abort(): boolean {
    if (this.status !== 'running' || !this.controller) return false;
    try { this.controller.abort(); } catch { /* ignore */ }
    return true;
  }

  // ============== heartbeat 通道 ==============

  beginHeartbeat(): AbortController {
    if (this.hbStatus === 'running' && this.hbController) {
      try { this.hbController.abort(); } catch { /* ignore */ }
    }
    this.hbController = new AbortController();
    this.hbStatus = 'running';
    this.hbStartedAt = Date.now();
    this.hbLastError = null;
    return this.hbController;
  }

  endHeartbeat(controller?: AbortController, err?: string): void {
    if (controller && this.hbController !== controller) return;
    this.hbStatus = 'idle';
    if (this.hbStartedAt) this.hbLastRunMs = Date.now() - this.hbStartedAt;
    this.hbStartedAt = null;
    this.hbController = null;
    if (err) this.hbLastError = err;
  }

  abortHeartbeat(): boolean {
    if (this.hbStatus !== 'running' || !this.hbController) return false;
    try { this.hbController.abort(); } catch { /* ignore */ }
    return true;
  }

  /** 心跳通道快照（供 /state.heartbeat 叠加展示） */
  hbSnapshot() {
    return {
      running: this.hbStatus === 'running',
      startedAt: this.hbStartedAt,
      lastRunMs: this.hbLastRunMs,
      lastError: this.hbLastError,
    };
  }

  snapshot(extra: Record<string, unknown> = {}) {
    return {
      status: this.status,
      sessionKey: 'main',
      startedAt: this.startedAt,
      lastRunMs: this.lastRunMs,
      lastError: this.lastError,
      ...extra,
    };
  }
}

export const runtimeState = new RuntimeState();
