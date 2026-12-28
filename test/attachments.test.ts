import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ATTACHMENT_LIMITS,
  AttachmentError,
  parseStoredAttachments,
  prepareChatInput,
  storedImageBlocks,
} from '../src/runtime/attachments.js';

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const fixtureBase64 = (name: string) => fs.readFileSync(path.join(fixtures, name)).toString('base64');
const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lM9cAAAAAElFTkSuQmCC';

test('附件：txt / PDF / Word(docx/doc) 在本地抽取文字并拼入模型上下文', async () => {
  for (const [file, kind] of [
    ['sample.txt', 'text'],
    ['sample.pdf', 'pdf'],
    ['sample.docx', 'docx'],
    ['sample.doc', 'doc'],
  ] as const) {
    const result = await prepareChatInput('', [{ name: file, data: fixtureBase64(file) }]);
    assert.equal(result.attachments.length, 1);
    assert.equal(result.attachments[0].kind, kind);
    assert.match(result.attachments[0].text ?? '', /HotWave attachment test/);
    assert.match(result.modelText, /Second line: 1234567890/);
    assert.equal(result.modelContent.length, 1);
    assert.equal(result.modelContent[0].type, 'text');
    assert.match(result.text, new RegExp(`\\[.*\\] ${file.replace('.', '\\.')}`));
    const stored = JSON.parse(result.attachmentsJson);
    assert.equal(stored[0].dataUrl, undefined);
  }
});

test('附件：图片生成 image 内容块并保存 data URL 供历史回放', async () => {
  const result = await prepareChatInput('看看这张图', [
    { name: 'dot.png', mimeType: 'image/png', data: `data:image/png;base64,${PNG_1X1}` },
  ]);
  assert.equal(result.attachments[0].kind, 'image');
  assert.equal(result.attachments[0].mimeType, 'image/png');
  assert.equal(result.attachments[0].text, undefined);
  assert.equal(result.modelContent.length, 2);
  assert.deepEqual(result.modelContent[1], { type: 'image', data: PNG_1X1, mimeType: 'image/png' });
  assert.match(result.modelText, /用户附带了 1 张图片：dot\.png/);
  assert.equal(result.text, '看看这张图');

  const stored = parseStoredAttachments(result.attachmentsJson);
  assert.equal(stored.length, 1);
  assert.equal(stored[0].dataUrl, `data:image/png;base64,${PNG_1X1}`);
  const blocks = storedImageBlocks(result.attachmentsJson);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].data, PNG_1X1);
  assert.equal(blocks[0].mimeType, 'image/png');
});

test('附件：只有附件没有文字时生成可展示的摘要', async () => {
  const result = await prepareChatInput('', [{ name: 'note.txt', data: Buffer.from('hello').toString('base64') }]);
  assert.equal(result.text, '[文本] note.txt');
  assert.match(result.modelText, /hello/);
});

test('附件：拒绝空内容、不支持的类型与非法 base64', async () => {
  await assert.rejects(() => prepareChatInput('', []), (e: unknown) => {
    assert.ok(e instanceof AttachmentError);
    assert.match((e as Error).message, /content required/);
    return true;
  });
  await assert.rejects(
    () => prepareChatInput('hi', [{ name: 'virus.exe', data: Buffer.from('MZ').toString('base64') }]),
    /不支持的文件类型/,
  );
  await assert.rejects(() => prepareChatInput('hi', [{ name: 'a.txt', data: '!!!not-base64!!!' }]), /base64/);
  await assert.rejects(() => prepareChatInput('hi', [{ name: 'a.txt' }]), /缺少内容/);
});

test('附件：数量超过上限时拒绝', async () => {
  const attachments = Array.from({ length: ATTACHMENT_LIMITS.maxCount + 1 }, (_, i) => ({
    name: `note-${i}.txt`,
    data: Buffer.from('x').toString('base64'),
  }));
  await assert.rejects(() => prepareChatInput('', attachments), /最多发送/);
});

test('附件：超长文档按字符预算截断并注明', async () => {
  const longText = 'a'.repeat(ATTACHMENT_LIMITS.maxCharsPerDoc + 200);
  const result = await prepareChatInput('', [
    { name: 'long.txt', data: Buffer.from(longText).toString('base64') },
  ]);
  const text = result.attachments[0].text ?? '';
  assert.ok(text.includes('已截断'));
  assert.ok(text.length < longText.length);
  assert.ok(text.startsWith('a'.repeat(100)));
});

test('附件：历史 attachments 解析容错并清理文件名', () => {
  assert.deepEqual(parseStoredAttachments(''), []);
  assert.deepEqual(parseStoredAttachments('not-json'), []);
  assert.deepEqual(parseStoredAttachments([{ kind: 'unknown', name: 'x' }]), []);
  const parsed = parseStoredAttachments([
    {
      name: '../evil.png',
      mimeType: 'image/png',
      kind: 'image',
      size: '12',
      dataUrl: `data:image/png;base64,${PNG_1X1}`,
    },
    { name: 'doc.pdf', mimeType: 'application/pdf', kind: 'pdf', size: 5, dataUrl: 'data:image/png;base64,AA==' },
  ]);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].name, 'evil.png');
  assert.equal(parsed[0].size, 12);
  assert.equal(parsed[1].dataUrl, undefined);
});
