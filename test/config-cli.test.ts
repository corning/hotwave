import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findConfigSpec, maskValue, validateConfigValue } from '../src/common/config-registry.js';
import { readEnvFile, setEnvValues, unsetEnvValues } from '../src/common/env-file.js';

test('配置项校验：enum / bool / int / number / hhmm / list', () => {
  const trade = findConfigSpec('TRADE_MODE')!;
  assert.deepEqual(validateConfigValue(trade, 'LIVE'), { ok: true, value: 'live' });
  assert.equal(validateConfigValue(trade, 'bogus').ok, false);

  const live = findConfigSpec('LIVE_TRADE_ENABLED')!;
  assert.deepEqual(validateConfigValue(live, '1'), { ok: true, value: 'true' });
  assert.deepEqual(validateConfigValue(live, 'no'), { ok: true, value: 'false' });
  assert.equal(validateConfigValue(live, 'maybe').ok, false);

  const port = findConfigSpec('AGENT_RUNTIME_PORT')!;
  assert.deepEqual(validateConfigValue(port, '8791'), { ok: true, value: '8791' });
  assert.equal(validateConfigValue(port, '70000').ok, false);

  const ratio = findConfigSpec('MAX_POSITION_RATIO')!;
  assert.equal(validateConfigValue(ratio, '1.5').ok, false);

  const start = findConfigSpec('HEARTBEAT_START')!;
  assert.deepEqual(validateConfigValue(start, '9:00'), { ok: true, value: '09:00' });
  assert.equal(validateConfigValue(start, '25:00').ok, false);

  const list = findConfigSpec('MONITOR_INDEX_LIST')!;
  assert.deepEqual(validateConfigValue(list, 'a, b,a'), { ok: true, value: 'a,b' });
});

test('敏感值打码，不会泄漏完整内容', () => {
  assert.equal(maskValue('abcdefghijklmnop'), 'abc****op');
  assert.equal(maskValue('short'), '****');
  assert.equal(maskValue(''), '');
});

test('set 原位改写注释行并保留其它注释；unset 只注释目标行', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hotwave-env-'));
  const file = path.join(dir, '.env');
  fs.writeFileSync(
    file,
    ['# demo', '# 模型', '# HOTWAVE_MODEL=', 'HOTWAVE_PROVIDER=anthropic', '', '# 交易', 'TRADE_MODE=paper', ''].join('\n'),
  );

  setEnvValues({ HOTWAVE_MODEL: 'deepseek-chat', TRADE_MODE: 'live' }, file);
  const afterSet = fs.readFileSync(file, 'utf8');
  assert.match(afterSet, /# demo/);
  assert.match(afterSet, /# 模型/);
  assert.match(afterSet, /HOTWAVE_MODEL=deepseek-chat/);
  assert.doesNotMatch(afterSet, /# HOTWAVE_MODEL=/);
  assert.match(afterSet, /HOTWAVE_PROVIDER=anthropic/);
  assert.match(afterSet, /TRADE_MODE=live/);

  const state = readEnvFile(file);
  assert.equal(state.values.TRADE_MODE, 'live');
  assert.equal(state.values.HOTWAVE_MODEL, 'deepseek-chat');

  unsetEnvValues(['HOTWAVE_MODEL'], file);
  const afterUnset = fs.readFileSync(file, 'utf8');
  assert.match(afterUnset, /# HOTWAVE_MODEL=deepseek-chat/);
  assert.equal(readEnvFile(file).values.HOTWAVE_MODEL, undefined);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('含空格/引号的值写入后可被正确读回', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hotwave-env-'));
  const file = path.join(dir, '.env');
  fs.writeFileSync(file, 'TRADE_MODE=paper\n');
  setEnvValues({ AGENT_SYSTEM_PROMPT: '你是一名 A 股分析师 "优先风控"' }, file);
  assert.equal(readEnvFile(file).values.AGENT_SYSTEM_PROMPT, '你是一名 A 股分析师 "优先风控"');
  fs.rmSync(dir, { recursive: true, force: true });
});
