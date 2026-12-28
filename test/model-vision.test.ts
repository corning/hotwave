import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveVisionInput } from '../src/runtime/model.js';

test('图片输入能力：内置模型表命中时按模型能力判断', () => {
  assert.equal(resolveVisionInput('anthropic', 'claude-3-5-haiku-20241022', 'auto'), true);
  assert.equal(resolveVisionInput('openai', 'deepseek-chat', 'auto'), false);
});

test('图片输入能力：自定义模型默认不支持，可用 on/off 强制', () => {
  assert.equal(resolveVisionInput('anthropic', 'deepseek-v4.1-flash-1214', 'auto'), false);
  assert.equal(resolveVisionInput('anthropic', 'deepseek-v4.1-flash-1214', 'on'), true);
  assert.equal(resolveVisionInput('anthropic', 'claude-3-5-haiku-20241022', 'off'), false);
});
