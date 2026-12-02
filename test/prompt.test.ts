import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { buildSystemPrompt } from '../src/runtime/prompt.js';

test('系统提示注入工作区文档，并在缺少 STRATEGY.md 时禁止自动交易', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hotwave-prompt-'));
  fs.writeFileSync(path.join(dir, 'AGENTS.md'), 'AGENTS-RULE-42');
  fs.writeFileSync(path.join(dir, 'MEMORY.md'), 'MEMORY-USER-PREF');
  const prompt = buildSystemPrompt({ workspaceDir: dir, toolNames: ['memory_search', 'trader_buy'] });
  assert.match(prompt, /AGENTS-RULE-42/);
  assert.match(prompt, /MEMORY-USER-PREF/);
  assert.match(prompt, /STRATEGY\.md/);
  assert.match(prompt, /禁止自动下单/);
  assert.match(prompt, /北京时间/);
  assert.match(prompt, /memory_search/);
});

test('存在 STRATEGY.md 时注入策略文本', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hotwave-prompt-'));
  fs.writeFileSync(path.join(dir, 'STRATEGY.md'), 'BUY-WHEN-MA20');
  const prompt = buildSystemPrompt({ workspaceDir: dir });
  assert.match(prompt, /BUY-WHEN-MA20/);
  assert.match(prompt, /只有心跳\/盘中决策 lane/);
});
