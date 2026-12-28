/**
 * 对话附件：图片 / PDF / Word / 纯文本。
 *
 * 处理策略：
 *  - 图片：作为多模态 image 块交给支持视觉的模型（模型声明 input 含 image 时）。
 *  - PDF / Word / 文本：在运行时本地抽取文字，拼进用户消息的文本块；
 *    对任何模型都可用，不依赖模型是否支持文件输入。
 *  - 落库：display 文本进 chat_messages.content；含文档摘录的模型上下文进 context；
 *    图片以 data URL 存入 attachments（用于历史展示与重启后的上下文回放）。
 */
import path from 'node:path';

export type AttachmentKind = 'image' | 'pdf' | 'docx' | 'doc' | 'text';

export type PreparedAttachment = {
  name: string;
  mimeType: string;
  kind: AttachmentKind;
  /** 原始文件字节数 */
  size: number;
  /** 图片 base64（不含 data URL 前缀） */
  data?: string;
  /** 图片 data URL（用于历史展示与上下文回放） */
  dataUrl?: string;
  /** 文档抽取出的文本（已截断） */
  text?: string;
};

export type StoredAttachment = {
  name: string;
  mimeType: string;
  kind: AttachmentKind;
  size: number;
  dataUrl?: string;
};

export type PreparedChatInput = {
  /** 用于展示与落库 content 的文本（无文字时回退为附件摘要） */
  text: string;
  /** 模型可见的文本（含文档抽取内容） */
  modelText: string;
  /** pi-ai 用户消息 content 块 */
  modelContent: Array<{ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string }>;
  /** 落库 attachments 列的 JSON 字符串 */
  attachmentsJson: string;
  attachments: PreparedAttachment[];
};

export const ATTACHMENT_LIMITS = {
  maxCount: 5,
  maxImageBytes: 5 * 1024 * 1024,
  maxFileBytes: 15 * 1024 * 1024,
  maxTotalBytes: 20 * 1024 * 1024,
  maxCharsPerDoc: 30_000,
  maxCharsTotal: 60_000,
} as const;

export class AttachmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AttachmentError';
  }
}

const EXT_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.doc': 'application/msword',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.markdown': 'text/markdown',
  '.csv': 'text/csv',
  '.tsv': 'text/tab-separated-values',
  '.json': 'application/json',
  '.log': 'text/plain',
  '.xml': 'application/xml',
  '.yml': 'application/yaml',
  '.yaml': 'application/yaml',
  '.html': 'text/html',
  '.htm': 'text/html',
  '.ini': 'text/plain',
  '.cfg': 'text/plain',
  '.conf': 'text/plain',
  '.sql': 'text/plain',
};

const MIME_KIND: Array<[RegExp, AttachmentKind]> = [
  [/^image\/(png|jpeg|jpg|webp|gif)$/, 'image'],
  [/^application\/pdf$/, 'pdf'],
  [/^application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document$/, 'docx'],
  [/^application\/msword$/, 'doc'],
  [/^(text\/|application\/(json|xml|yaml|x-yaml|javascript|x-sh))/i, 'text'],
];

export const KIND_LABEL: Record<AttachmentKind, string> = {
  image: '图片',
  pdf: 'PDF',
  docx: 'Word',
  doc: 'Word',
  text: '文本',
};

function normalizeMime(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .split(';')[0]
    .trim();
}

function kindFromMime(mime: string): AttachmentKind | null {
  for (const [re, kind] of MIME_KIND) {
    if (re.test(mime)) return kind;
  }
  return null;
}

function kindFromName(name: string): { kind: AttachmentKind; mime: string } | null {
  const ext = path.extname(name).toLowerCase();
  const mime = EXT_MIME[ext];
  if (!mime) return null;
  const kind = kindFromMime(mime);
  return kind ? { kind, mime } : null;
}

function sanitizeName(value: unknown): string {
  const raw = String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  const base = path.basename(raw || 'attachment').slice(0, 120);
  return base || 'attachment';
}

function normalizeBase64(input: string): string {
  const s = input.replace(/\s+/g, '');
  if (!s) throw new AttachmentError('附件内容为空');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(s)) throw new AttachmentError('附件内容不是有效的 base64');
  const rem = s.length % 4;
  if (rem === 1) throw new AttachmentError('附件内容不是有效的 base64');
  return rem === 0 ? s : s + '='.repeat(4 - rem);
}

function parseDataUrl(data: string): { mime: string; base64: string } {
  const match = /^data:([^;,]+)?((?:;[^,;]*)*),(.*)$/s.exec(data);
  if (!match) return { mime: '', base64: data };
  const params = match[2] || '';
  if (!/;base64(?:;|$)/i.test(params)) {
    throw new AttachmentError('附件 data URL 必须使用 base64 编码');
  }
  return { mime: normalizeMime(match[1]), base64: match[3] };
}

type RawAttachment = {
  name?: unknown;
  filename?: unknown;
  mimeType?: unknown;
  type?: unknown;
  data?: unknown;
};

function normalizeOne(raw: unknown): { name: string; mimeType: string; kind: AttachmentKind; buffer: Buffer } {
  if (!raw || typeof raw !== 'object') throw new AttachmentError('附件格式错误');
  const item = raw as RawAttachment;
  const name = sanitizeName(item.name ?? item.filename);
  const rawData = typeof item.data === 'string' ? item.data.trim() : '';
  if (!rawData) throw new AttachmentError(`附件「${name}」缺少内容`);

  let dataMime = '';
  let base64 = rawData;
  if (rawData.startsWith('data:')) {
    const parsed = parseDataUrl(rawData);
    dataMime = parsed.mime;
    base64 = parsed.base64;
  }
  base64 = normalizeBase64(base64);

  const declared = normalizeMime(item.mimeType ?? item.type);
  const byName = kindFromName(name);
  const declaredKind = kindFromMime(declared);
  const mimeType =
    dataMime || (declaredKind ? declared : '') || byName?.mime || declared || 'application/octet-stream';
  const kind = kindFromMime(dataMime) ?? declaredKind ?? byName?.kind ?? null;
  if (!kind) {
    throw new AttachmentError(`不支持的文件类型：${name}（支持图片、PDF、Word、txt/md/csv/json 等文本）`);
  }

  const estimated = Math.floor((base64.length * 3) / 4);
  const limit = kind === 'image' ? ATTACHMENT_LIMITS.maxImageBytes : ATTACHMENT_LIMITS.maxFileBytes;
  if (estimated > limit) {
    throw new AttachmentError(
      `附件「${name}」过大：${(estimated / 1024 / 1024).toFixed(1)} MB，上限 ${(limit / 1024 / 1024).toFixed(0)} MB`,
    );
  }
  const buffer = Buffer.from(base64, 'base64');
  if (!buffer.length) throw new AttachmentError(`附件「${name}」内容为空`);
  if (buffer.length > limit) {
    throw new AttachmentError(
      `附件「${name}」过大：${(buffer.length / 1024 / 1024).toFixed(1)} MB，上限 ${(limit / 1024 / 1024).toFixed(0)} MB`,
    );
  }
  return { name, mimeType, kind, buffer };
}

function decodeTextBuffer(buffer: Buffer): string {
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(buffer.subarray(2));
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    const le = Buffer.from(buffer.subarray(2));
    le.swap16();
    return new TextDecoder('utf-16le').decode(le);
  }
  return new TextDecoder('utf-8').decode(buffer);
}

function stripHtml(text: string): string {
  return text
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function normalizeExtractedText(text: string): string {
  return String(text ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function extractDocumentText(kind: AttachmentKind, buffer: Buffer, mimeType: string): Promise<string> {
  switch (kind) {
    case 'text': {
      const raw = decodeTextBuffer(buffer);
      return normalizeExtractedText(mimeType === 'text/html' ? stripHtml(raw) : raw);
    }
    case 'pdf': {
      const { extractText, getDocumentProxy } = await import('unpdf');
      const pdf = await getDocumentProxy(new Uint8Array(buffer));
      const result = await extractText(pdf, { mergePages: true });
      const text = Array.isArray(result.text) ? result.text.join('\n') : result.text;
      return normalizeExtractedText(text);
    }
    case 'docx': {
      const mammoth = (await import('mammoth')).default;
      const result = await mammoth.extractRawText({ buffer });
      return normalizeExtractedText(result.value);
    }
    case 'doc': {
      const WordExtractor = (await import('word-extractor')).default;
      const extractor = new WordExtractor();
      const doc = await extractor.extract(buffer);
      return normalizeExtractedText(doc.getBody());
    }
    default:
      return '';
  }
}

function truncate(text: string, limit: number): string {
  if (text.length <= limit) return text;
  if (limit <= 0) return '（附件文本总量已达上限，未展开）';
  return text.slice(0, limit) + `\n…（内容过长，已截断，仅保留前 ${limit} 个字符）`;
}

function buildModelText(text: string, attachments: PreparedAttachment[]): string {
  const parts: string[] = [];
  if (text) parts.push(text);
  for (const att of attachments) {
    if (att.kind === 'image' || !att.text) continue;
    parts.push(`【附件：${att.name}（${KIND_LABEL[att.kind]}）】\n${att.text}`);
  }
  const images = attachments.filter((a) => a.kind === 'image');
  if (images.length) {
    parts.push(`（用户附带了 ${images.length} 张图片：${images.map((a) => a.name).join('、')}）`);
  }
  return parts.join('\n\n');
}

function fallbackDisplayText(attachments: PreparedAttachment[]): string {
  return attachments.map((a) => `[${KIND_LABEL[a.kind]}] ${a.name}`).join('\n');
}

/** 解析并准备一次对话的用户输入（文本 + 附件）。附件非法时抛出 AttachmentError。 */
export async function prepareChatInput(rawText: unknown, rawAttachments: unknown): Promise<PreparedChatInput> {
  const text = String(rawText ?? '').trim();
  const list = Array.isArray(rawAttachments) ? rawAttachments : [];
  if (list.length > ATTACHMENT_LIMITS.maxCount) {
    throw new AttachmentError(`一次最多发送 ${ATTACHMENT_LIMITS.maxCount} 个附件`);
  }

  const attachments: PreparedAttachment[] = [];
  let totalBytes = 0;
  let usedChars = 0;
  for (const raw of list) {
    const item = normalizeOne(raw);
    totalBytes += item.buffer.length;
    if (totalBytes > ATTACHMENT_LIMITS.maxTotalBytes) {
      throw new AttachmentError(
        `附件总大小超过上限 ${(ATTACHMENT_LIMITS.maxTotalBytes / 1024 / 1024).toFixed(0)} MB`,
      );
    }
    if (item.kind === 'image') {
      const base64 = item.buffer.toString('base64');
      const mime = item.mimeType || 'image/png';
      attachments.push({
        name: item.name,
        mimeType: mime,
        kind: item.kind,
        size: item.buffer.length,
        data: base64,
        dataUrl: `data:${mime};base64,${base64}`,
      });
      continue;
    }

    let extracted: string;
    try {
      extracted = await extractDocumentText(item.kind, item.buffer, item.mimeType);
    } catch (e: any) {
      const detail = String(e?.message ?? e).split('\n')[0].slice(0, 120);
      throw new AttachmentError(`解析附件「${item.name}」失败：${detail}`);
    }
    if (!extracted) {
      extracted =
        item.kind === 'pdf'
          ? '（未能从该 PDF 提取到文本，可能是扫描件；可截图后以图片发送）'
          : '（未能从该文件提取到文本）';
    }
    const remaining = Math.max(0, ATTACHMENT_LIMITS.maxCharsTotal - usedChars);
    const limit = Math.min(ATTACHMENT_LIMITS.maxCharsPerDoc, remaining);
    const clipped = truncate(extracted, limit);
    usedChars += Math.min(extracted.length, limit);
    attachments.push({
      name: item.name,
      mimeType: item.mimeType,
      kind: item.kind,
      size: item.buffer.length,
      text: clipped,
    });
  }

  if (!text && !attachments.length) throw new AttachmentError('content required');

  const modelText = buildModelText(text, attachments);
  const modelContent: PreparedChatInput['modelContent'] = [{ type: 'text', text: modelText }];
  for (const att of attachments) {
    if (att.kind === 'image' && att.data) {
      modelContent.push({ type: 'image', data: att.data, mimeType: att.mimeType });
    }
  }
  const stored: StoredAttachment[] = attachments.map((att) => ({
    name: att.name,
    mimeType: att.mimeType,
    kind: att.kind,
    size: att.size,
    ...(att.kind === 'image' && att.dataUrl ? { dataUrl: att.dataUrl } : {}),
  }));

  return {
    text: text || fallbackDisplayText(attachments),
    modelText,
    modelContent,
    attachmentsJson: JSON.stringify(stored),
    attachments,
  };
}

/** 解析 chat_messages.attachments 列；非法或为空时返回 []。 */
export function parseStoredAttachments(value: unknown): StoredAttachment[] {
  let data: unknown = value;
  if (typeof value === 'string') {
    if (!value.trim()) return [];
    try {
      data = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(data)) return [];
  const out: StoredAttachment[] = [];
  for (const raw of data) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const kind = String(item.kind ?? '');
    if (!['image', 'pdf', 'docx', 'doc', 'text'].includes(kind)) continue;
    const dataUrl = typeof item.dataUrl === 'string' && item.dataUrl.startsWith('data:image/') ? item.dataUrl : undefined;
    out.push({
      name: sanitizeName(item.name),
      mimeType: normalizeMime(item.mimeType) || 'application/octet-stream',
      kind: kind as AttachmentKind,
      size: Number.isFinite(Number(item.size)) ? Number(item.size) : 0,
      ...(kind === 'image' && dataUrl ? { dataUrl } : {}),
    });
  }
  return out;
}

/** 把落库的图片附件还原为 pi-ai image 块（重启后回放历史用）。 */
export function storedImageBlocks(value: unknown): Array<{ type: 'image'; data: string; mimeType: string }> {
  const blocks: Array<{ type: 'image'; data: string; mimeType: string }> = [];
  for (const att of parseStoredAttachments(value)) {
    if (att.kind !== 'image' || !att.dataUrl) continue;
    const match = /^data:([^;,]+);base64,(.*)$/s.exec(att.dataUrl);
    if (!match) continue;
    blocks.push({ type: 'image', data: match[2], mimeType: match[1] });
  }
  return blocks;
}
