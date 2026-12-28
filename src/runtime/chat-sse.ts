/**
 * 对话 SSE（HTTP /chat/send 与 /api/chat/send 共用）
 *
 * 直接走 KernelAgent.run：历史、落库、双通道状态都由 Agent 统一处理，
 * 事件映射为 APP/桌面端已约定的 SSE 帧（delta / reasoning_delta / thinking / thinking_done / final / done）。
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import { frame, doneFrame, heartbeatFrame } from '../kernel/sse.js';
import { runtimeState } from './state.js';
import type { PreparedChatInput } from './attachments.js';

export type ChatAgent = {
  run(sessionKey: string, message: string, opts?: any): Promise<{ text: string; turns: number; toolCalls: number; runId: string }>;
};

export async function streamChat(
  req: IncomingMessage,
  res: ServerResponse,
  agent: ChatAgent,
  content: string | PreparedChatInput,
  sessionKey = 'main',
): Promise<void> {
  if (!res.headersSent) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
  }

  const hb = setInterval(() => { try { res.write(heartbeatFrame()); } catch { /* ignore */ } }, 15_000);
  const messageId = Date.now();
  const t0 = Date.now();
  let closed = false;
  let finished = false;
  res.on('close', () => {
    closed = true;
    // 只有本次 run 尚未结束（客户端中途断开）才中断；正常结束时 close 事件可能晚于下一次 run
    if (!finished) runtimeState.abort();
  });

  const write = (line: string) => {
    if (!line || closed) return;
    try { res.write(line); } catch { /* client gone */ }
  };

  let errorSent = false;
  try {
    const displayText = typeof content === 'string' ? content : content.text;
    const attachmentOpts =
      typeof content === 'string'
        ? {}
        : {
            userContent: content.modelContent,
            context: content.modelText,
            attachments: content.attachmentsJson,
          };
    const result = await agent.run(sessionKey, displayText, {
      ...attachmentOpts,
      onEvent: (e: any) => {
        switch (e.type) {
          case 'message_delta':
            write(frame('delta', { content: e.delta }));
            break;
          case 'reasoning_delta':
            write(frame('reasoning_delta', { text: e.delta }));
            break;
          case 'tool_execution_start':
            write(frame('thinking', { tool: e.toolName }));
            break;
          case 'tool_execution_end':
            write(frame('thinking_done', { tool: e.toolName, isError: !!e.isError }));
            break;
          case 'agent_error':
            errorSent = true;
            write(frame('error', { message: e.error }));
            write(doneFrame(messageId));
            break;
          default:
            break;
        }
      },
    });
    if (!closed && !errorSent) {
      write(frame('final', { content: result.text }));
      write(doneFrame(messageId));
    }
    console.log('[runtime] chat 完成 ' + (Date.now() - t0) + 'ms turns=' + result.turns + ' tools=' + result.toolCalls + ' len=' + result.text.length);
  } catch (e) {
    const message = (e as Error).message;
    console.error('[runtime] chat 失败:', message);
    if (!errorSent) {
      write(frame('error', { message }));
      write(doneFrame(messageId));
    }
  } finally {
    finished = true;
    clearInterval(hb);
    try { res.end(); } catch { /* ignore */ }
  }
}
