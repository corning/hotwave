import test from 'node:test';
import assert from 'node:assert/strict';
import { compactMessages, estimateMessagesChars } from '../src/kernel/compact.js';

function user(text: string) {
  return { role: 'user', content: [{ type: 'text', text }], timestamp: 1 };
}
function assistant(text: string) {
  return { role: 'assistant', content: [{ type: 'text', text }], timestamp: 2 };
}
function toolResult(text: string) {
  return { role: 'toolResult', toolCallId: 't1', toolName: 'x', content: [{ type: 'text', text }] };
}

test('未超预算不压缩', async () => {
  const messages = [user('hi'), assistant('hello')];
  const res = await compactMessages(messages, { maxChars: 1000, keepMessages: 2 });
  assert.equal(res.compacted, false);
  assert.equal(res.messages.length, 2);
});

test('超预算时保留最近消息并生成 LLM 摘要', async () => {
  const messages: any[] = [];
  for (let i = 0; i < 30; i++) {
    messages.push(user(`问题 ${i} `.repeat(40)));
    messages.push(assistant(`回答 ${i} `.repeat(40)));
  }
  const res = await compactMessages(messages, {
    maxChars: 3000,
    keepMessages: 4,
    keepChars: 2000,
    summarize: async () => '用户关注 A 股；已确认止损 -5%。',
  });
  assert.equal(res.compacted, true);
  assert.ok(res.removed > 0);
  assert.match(res.summary, /止损/);
  assert.ok(res.messages.length <= 6);
  assert.ok(estimateMessagesChars(res.messages) < 3000);
});

test('摘要失败时降级为确定性摘要，不抛错', async () => {
  const messages: any[] = [];
  for (let i = 0; i < 30; i++) {
    messages.push(user(`问题 ${i} `.repeat(40)));
    messages.push(assistant(`回答 ${i} `.repeat(40)));
  }
  const res = await compactMessages(messages, {
    maxChars: 3000,
    keepMessages: 2,
    summarize: async () => { throw new Error('LLM down'); },
  });
  assert.equal(res.compacted, true);
  assert.match(res.summary, /已压缩/);
});

test('保留区不以孤立的 toolResult 开头', async () => {
  const messages: any[] = [
    user('看行情 '.repeat(300)), assistant('调用工具'), toolResult('K线数据 '.repeat(600)), user('继续'), assistant('结论'), user('再问'), assistant('再答'),
  ];
  const res = await compactMessages(messages, { maxChars: 2000, keepMessages: 2, keepChars: 1000 });
  assert.equal(res.compacted, true);
  const first = res.messages[0];
  assert.notEqual(first.role, 'toolResult');
});
