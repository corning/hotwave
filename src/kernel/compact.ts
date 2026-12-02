/**
 * 对话上下文裁剪 / 压缩
 *
 * 目标：
 * 1. 控制历史消息体积（字符数近似 token），避免长会话/大工具结果把上下文打爆。
 * 2. 不简单丢弃：把较早消息交给 LLM 生成摘要，摘要进入 system prompt，最近消息原样保留。
 * 3. LLM 摘要失败时降级为确定性摘要（保留用户问题/助手结论片段），绝不阻塞主对话。
 *
 * 设计取舍：
 * - 按字符预算而不是固定条数，因为工具结果大小差异极大。
 * - 保留边界不切断 assistant toolCall 与 toolResult 的配对。
 * - 摘要只放在 system prompt，不伪造 user/assistant 消息，避免破坏消息角色序列。
 */

export type CompactMessage = {
  role?: string;
  content?: unknown;
  timestamp?: number;
  [k: string]: unknown;
};

export type CompactOptions = {
  /** 超过该字符数触发压缩 */
  maxChars?: number;
  /** 至少保留最近多少条消息 */
  keepMessages?: number;
  /** 最近消息的字符预算（超出则继续向前丢） */
  keepChars?: number;
  /** 上一次压缩摘要（用于增量摘要） */
  previousSummary?: string;
  /** LLM 摘要；失败/未提供时降级 */
  summarize?: (transcript: string) => Promise<string>;
};

export type CompactResult = {
  messages: CompactMessage[];
  summary: string;
  compacted: boolean;
  removed: number;
};

const DEFAULT_MAX_CHARS = 60_000;
const DEFAULT_KEEP_MESSAGES = 10;
const DEFAULT_KEEP_CHARS = 28_000;
const SUMMARY_TRANSCRIPT_MAX = 24_000;

function contentText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((block) => {
        if (!block || typeof block !== 'object') return '';
        const b = block as Record<string, unknown>;
        if (typeof b.text === 'string') return b.text;
        if (b.type === 'toolCall') {
          const args = b.arguments ?? {};
          let argText = '';
          try { argText = JSON.stringify(args); } catch { argText = '[args]'; }
          return `[调用工具 ${String(b.name ?? '')} ${argText.slice(0, 500)}]`;
        }
        return '';
      })
      .join('\n');
  }
  return '';
}

/** 模型可见文本（用于体积估算与摘要） */
export function messageText(message: CompactMessage): string {
  const text = contentText(message.content);
  if (message.role === 'toolResult') return `[工具结果] ${text}`;
  return text;
}

export function estimateMessagesChars(messages: CompactMessage[]): number {
  return messages.reduce((sum, m) => sum + messageText(m).length + 20, 0);
}

function trimToBudget(messages: CompactMessage[], keepMessages: number, keepChars: number): number {
  let start = Math.max(0, messages.length - keepMessages);
  let chars = estimateMessagesChars(messages.slice(start));
  // 最近消息本身仍超过预算：继续从更早处丢弃（至少留 1 条）
  while (start < messages.length - 1 && chars > keepChars) {
    start += 1;
    chars = estimateMessagesChars(messages.slice(start));
  }
  // 不把 assistant 的 toolCall 与后续 toolResult 切开：若保留区以 toolResult 开头，向前扩一条
  while (start > 0 && messages[start]?.role === 'toolResult') start -= 1;
  return start;
}

function fallbackSummary(older: CompactMessage[]): string {
  const lines: string[] = [];
  let userCount = 0;
  let assistantCount = 0;
  for (const m of older) {
    const text = messageText(m).replace(/\s+/g, ' ').trim();
    if (!text) continue;
    if (m.role === 'user') {
      userCount += 1;
      if (lines.filter((l) => l.startsWith('用户')).length < 6) lines.push(`用户：${text.slice(0, 240)}`);
    } else if (m.role === 'assistant') {
      assistantCount += 1;
      if (lines.filter((l) => l.startsWith('助手')).length < 6) lines.push(`助手：${text.slice(0, 240)}`);
    }
  }
  return `已压缩 ${older.length} 条较早消息（用户 ${userCount} / 助手 ${assistantCount}）。关键片段：\n${lines.join('\n')}`;
}

function transcriptOf(messages: CompactMessage[], previousSummary?: string): string {
  const text = messages
    .map((m) => {
      const role = m.role === 'toolResult' ? '工具' : m.role === 'assistant' ? '助手' : '用户';
      return `${role}: ${messageText(m)}`;
    })
    .join('\n\n');
  const prev = previousSummary?.trim()
    ? `此前已生成的摘要：\n${previousSummary.trim()}\n\n`
    : '';
  return (prev + text).slice(-SUMMARY_TRANSCRIPT_MAX);
}

/**
 * 压缩历史。返回最近消息 + 摘要；未超过阈值时原样返回。
 */
export async function compactMessages(
  messages: CompactMessage[],
  opts: CompactOptions = {},
): Promise<CompactResult> {
  const maxChars = Math.max(1000, opts.maxChars ?? DEFAULT_MAX_CHARS);
  const keepMessages = Math.max(2, opts.keepMessages ?? DEFAULT_KEEP_MESSAGES);
  const keepChars = Math.max(1000, opts.keepChars ?? DEFAULT_KEEP_CHARS);
  const total = estimateMessagesChars(messages);
  if (total <= maxChars) {
    return { messages, summary: opts.previousSummary || '', compacted: false, removed: 0 };
  }

  const start = trimToBudget(messages, keepMessages, keepChars);
  if (start <= 0) {
    return { messages, summary: opts.previousSummary || '', compacted: false, removed: 0 };
  }

  const older = messages.slice(0, start);
  const recent = messages.slice(start);
  let summary = fallbackSummary(older);
  if (opts.summarize) {
    try {
      const generated = (await opts.summarize(transcriptOf(older, opts.previousSummary))).trim();
      if (generated) summary = generated.slice(0, 4000);
    } catch {
      /* 摘要失败：保留确定性摘要，不阻塞主请求 */
    }
  }

  return {
    messages: recent,
    summary,
    compacted: true,
    removed: older.length,
  };
}
