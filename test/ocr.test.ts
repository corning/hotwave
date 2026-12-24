import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureOcrRuntime, ocrInfo, ocrPredict, ocrSelftest, ocrStatusSummary } from '../src/common/ocr.js';
import { CaptchaFormatError, isValidCaptchaCode, normalizeCaptchaCode } from '../src/common/utils.js';
import { decodeDigitsOnly } from '../src/trader/captcha/worker.mjs';

test('OCR 使用内置 ddddocr-node', async () => {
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
  const code = await ocrPredict(String(st.image_base64));
  assert.equal(code, '3982');
});

test('ocrPredict digitsOnly 用数字候选集解码', async () => {
  const st = await ocrSelftest();
  const code = await ocrPredict(String(st.image_base64), { digitsOnly: true });
  assert.equal(code, '3982');
});

test('数字受限解码：默认会选到字母的 logits 会改选最可能的数字', () => {
  // charset: 0=blank, 1-10=0-9, 11=a, 12=z；4 个时间步，模拟“z 的分数比数字 2 略高”
  const charset = ' 0123456789az';
  const C = charset.length;
  const dims = [4, 1, C];
  const cpuData = new Float32Array(4 * C);
  cpuData[0 * C + 12] = 5; // 字母 z 分数最高
  cpuData[0 * C + 3] = 4; // 数字 2 次之（charset 下标 3 → '2'）
  cpuData[1 * C + 12] = 5;
  cpuData[1 * C + 3] = 4;
  cpuData[2 * C + 0] = 10; // blank
  cpuData[3 * C + 11] = 5; // 字母 a
  cpuData[3 * C + 5] = 4; // 数字 4（charset 下标 5 → '4'）

  // 默认 argmax 会得到 "za"；限制到数字 + blank 后应得到 "24"
  assert.equal(decodeDigitsOnly(cpuData, dims, charset), '24');
});

test('验证码校验：只接受 4 位纯数字', () => {
  assert.equal(isValidCaptchaCode('3982'), true);
  assert.equal(isValidCaptchaCode(' 39 82\n'), true);
  assert.equal(normalizeCaptchaCode(' 39 82\n'), '3982');
  assert.equal(isValidCaptchaCode('243o'), false);
  assert.equal(isValidCaptchaCode('02C2'), false);
  assert.equal(isValidCaptchaCode('447'), false);
  assert.equal(isValidCaptchaCode(''), false);
  const err = new CaptchaFormatError('243o');
  assert.equal(err.name, 'CaptchaFormatError');
  assert.equal(err.raw, '243o');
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
