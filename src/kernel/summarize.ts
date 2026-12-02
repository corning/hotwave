/**
 * 对话摘要（供 compact 使用）
 *
 * 直接复用 pi-ai 的 streamSimple，不经过工具/Agent Loop，避免递归。
 * 摘要失败由调用方降级处理。
 */

import { streamSimple } from '@mariozechner/pi-ai';

export type SummarizeOptions = {
  model: any;
  apiKey: string;
  transcript: string;
  maxTokens?: number;
  signal?: AbortSignal;
};

export async function summarizeConversation(opts: SummarizeOptions): Promise<string> {
  const systemPrompt =
    '你是对话压缩器。把给定的早期对话压缩为中文摘要，保留：用户的偏好与约束、已确认的决策、' +
    '关键行情/价格/时间、未完成的事项、风险提示。不要编造，不要输出与摘要无关的寒暄。控制在 800 字以内。';

  const stream: any = streamSimple(
    opts.model,
    {
      systemPrompt,
      messages: [{ role: 'user', content: [{ type: 'text', text: opts.transcript }], timestamp: Date.now() }],
    },
    { apiKey: opts.apiKey, maxTokens: opts.maxTokens ?? 1200, ...(opts.signal ? { signal: opts.signal } : {}) } as any,
  );

  let text = '';
  for await (const raw of stream) {
    const event: any = raw;
    if (event?.type === 'text_delta') text += event.delta ?? '';
    else if (event?.type === 'error') {
      throw new Error(event.error?.errorMessage ?? event.error?.message ?? 'summary stream error');
    }
  }
  const finalMessage: any = await stream.result().catch(() => null);
  if (!text && finalMessage?.content) {
    text = finalMessage.content
      .filter((b: any) => b?.type === 'text')
      .map((b: any) => b.text)
      .join('');
  }
  return text.trim();
}
