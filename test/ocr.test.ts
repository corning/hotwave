import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureOcrRuntime, ocrInfo, ocrPredict, ocrSelftest, ocrStatusSummary } from '../src/common/ocr.js';

test('OCR 使用内置 ddddocr-node，不需要 Python', async () => {
  const info = await ocrInfo();
  assert.equal(info.ok, true);
  assert.equal(info.backend, 'node');
  assert.equal(info.ddddocr, '2.3.0');
});

test('OCR 识别自检通过', async () => {
  const st = await ocrSelftest();
  assert.equal(st.ok, true);
  assert.equal(st.expect, '3982');
  assert.equal(st.code, '3982');
  assert.equal(st.match, true);
});

test('ocrPredict 接受 base64 图片并识别验证码', async () => {
  const st = await ocrSelftest();
  const code = await ocrPredict(String(st.image_base64), { expectedLength: 4 });
  assert.equal(code, '3982');
});

test('ensureOcrRuntime 与状态汇总返回 node 后端', async () => {
  const setup = await ensureOcrRuntime({ quiet: true });
  assert.equal(setup.status, 'ok');
  assert.equal(setup.backend, 'node');
  const summary = await ocrStatusSummary();
  assert.equal(summary.ready, true);
  assert.equal(summary.backend, 'node');
  assert.equal(summary.ddddocr, '2.3.0');
  assert.equal(summary.install.state, 'ready');
});
