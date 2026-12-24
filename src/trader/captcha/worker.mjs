#!/usr/bin/env node
/**
 * OCR 工作进程（Node + ddddocr-node）：由 hotwave 的 TS 侧按需 spawn，不常驻、不占端口。
 *
 * onnxruntime-node 提供 Windows / macOS / Linux 预编译二进制；用户机器上只需要已有的 Node，
 * 只在实盘登录需要打验证码时触发，因此按需启动一次性进程最简单可靠。
 *
 * 协议（stdin 一行 JSON → stdout 一行 JSON）：
 *   {"op":"predict","image_base64":"<不带 data URL 前缀或带均可>","digits_only":true}
 *   响应 {"ok":true,"op":"predict","code":"3982","elapsed":0.8}
 *        {"ok":false,"error":"...","stage":"import|predict"}
 *
 *   digits_only 只给纯数字验证码用（如东财）：不直接用默认字符集的 argmax，而是把候选
 *   限制为 blank + 0-9 后再解码。默认字符集里 o/i/z/g 等字母形状与数字接近，会把数字
 *   类压下去，导致 4 位结果里夹字母；受限后能选回最可能的数字。不传时保持通用识别。
 *
 *   {"op":"selftest"}        识别内置的 4 位数字验证码样本，返回 expect/code/match
 *   {"op":"info"}            返回 Node / ddddocr-node 版本
 *
 * 退出码：0 成功（以响应里的 ok 字段为准）；非 0 表示进程/加载级失败，
 * TS 侧会读取 stdout 的最后一行 JSON，若没有则回退 stderr 诊断。
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const SELFTEST_EXPECT = '3982';
// 固定的 4 位数字验证码样本（96x34 PNG），用于端到端自检
const SELFTEST_IMAGE_BASE64 = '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';

let ocrInstance = null;
let ocrModule = null;

async function loadModule() {
  if (!ocrModule) {
    ocrModule = await import('ddddocr-node');
  }
  return ocrModule;
}

async function getOcr() {
  if (!ocrInstance) {
    const mod = await loadModule();
    const DdddOcr = mod.DdddOcr ?? mod.default;
    if (typeof DdddOcr !== 'function') {
      throw new Error('ddddocr-node 未导出 DdddOcr');
    }
    ocrInstance = new DdddOcr();
  }
  return ocrInstance;
}

/**
 * CTC 贪心解码，但每个时间步只在 {blank(0)} ∪ 数字类 里取 argmax。
 *
 * 不能用 ocr.setRanges('0123456789') 代替：它只是把字母从“已选出的结果”里过滤掉，
 * 会把该位直接丢掉（4 位变 3 位），不会改选数字。这里必须拿到同一份 logits 重新取 argmax。
 * dims 为 ddddocr 的 [T, 1, C]，class 轴在最后。
 */
export function decodeDigitsOnly(cpuData, dims, charset) {
  const steps = dims[0];
  const classCount = dims[dims.length - 1];
  const candidates = [0];
  for (const ch of '0123456789') {
    const idx = charset.indexOf(ch);
    if (idx > 0) candidates.push(idx);
  }
  if (candidates.length !== 11) throw new Error('ddddocr 字符集缺少数字类，无法做数字受限解码');

  let out = '';
  let last = -1;
  for (let t = 0; t < steps; t++) {
    const base = t * classCount;
    let best = 0;
    let bestScore = -Infinity;
    for (const idx of candidates) {
      const score = cpuData[base + idx];
      if (score > bestScore) {
        bestScore = score;
        best = idx;
      }
    }
    if (best === last) continue;
    last = best;
    if (best !== 0) out += charset[best];
  }
  return out;
}

/** 用 ddddocr-node 的内部推理入口拿 logits，再按数字候选集解码（package.json 已锁 2.3.0） */
async function classifyDigitsOnly(ocr, buf) {
  const inner = ocr && ocr._ocr;
  if (!inner || typeof inner._preProcessImage !== 'function' || typeof inner._run !== 'function') {
    throw new Error('ddddocr-node 内部接口不匹配，数字受限解码不可用（当前锁定版本 2.3.0）');
  }
  const { ort } = await import(new URL('./ort/index.js', import.meta.resolve('ddddocr-node')).href);
  const { floatData, targetHeight, targetWidth } = await inner._preProcessImage(buf);
  const input = new ort.Tensor('float32', floatData, [1, 1, targetHeight, targetWidth]);
  const { cpuData, dims, charset } = await inner._run(input);
  return decodeDigitsOnly(cpuData, dims, charset);
}

/** 读取 ddddocr-node 版本（不依赖其 package.json exports 是否暴露） */
function packageVersion() {
  try {
    const entry = require.resolve('ddddocr-node');
    let dir = path.dirname(entry);
    for (let i = 0; i < 5; i++) {
      const pkgFile = path.join(dir, 'package.json');
      if (fs.existsSync(pkgFile)) {
        const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
        if (pkg.name === 'ddddocr-node') return String(pkg.version || 'unknown');
      }
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  } catch {
    /* resolve 失败时由 info/调用方处理 */
  }
  return 'unknown';
}

function decodeImage(imageBase64) {
  const clean = String(imageBase64 || '').replace(/^data:[^;]+;base64,/, '');
  if (!clean) throw new Error('image_base64 为空');
  const buf = Buffer.from(clean, 'base64');
  if (!buf.length) throw new Error('image_base64 解码后为空');
  return buf;
}

async function handle(req) {
  const op = String(req?.op || '');
  if (op === 'info') {
    // 只验证模块可加载（不加载模型），用于诊断平台/原生依赖问题
    await loadModule();
    return {
      ok: true,
      op: 'info',
      backend: 'node',
      node: process.version,
      ddddocr: packageVersion(),
    };
  }

  if (op === 'selftest') {
    const started = Date.now();
    const ocr = await getOcr();
    const code = String(await ocr.classification(Buffer.from(SELFTEST_IMAGE_BASE64, 'base64')));
    return {
      ok: true,
      op: 'selftest',
      expect: SELFTEST_EXPECT,
      code,
      match: code === SELFTEST_EXPECT,
      image_base64: SELFTEST_IMAGE_BASE64,
      elapsed: Number(((Date.now() - started) / 1000).toFixed(3)),
    };
  }

  if (op === 'predict') {
    const started = Date.now();
    const buf = decodeImage(req.image_base64);
    const ocr = await getOcr();
    // 同一张图的识别结果是确定的，按长度不符反复识别没有意义（只会白跑模型）。
    const code = req.digits_only === true
      ? await classifyDigitsOnly(ocr, buf)
      : String(await ocr.classification(buf));
    return { ok: true, op: 'predict', code, elapsed: Number(((Date.now() - started) / 1000).toFixed(3)) };
  }

  throw new Error('未知 OCR 操作: ' + op);
}

function reply(obj, exitCode = 0) {
  process.stdout.write(JSON.stringify(obj) + '\n', () => {
    process.exit(exitCode);
  });
}

function readStdin() {
  return new Promise((resolve, reject) => {
    let text = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      text += chunk;
    });
    process.stdin.on('end', () => resolve(text));
    process.stdin.on('error', reject);
  });
}

async function main() {
  const raw = (await readStdin()).trim();
  if (!raw) {
    reply({ ok: false, error: '未收到 OCR 请求', stage: 'input' }, 2);
    return;
  }
  let req;
  try {
    req = JSON.parse(raw);
  } catch (e) {
    reply({ ok: false, error: 'OCR 请求不是合法 JSON: ' + (e?.message || e), stage: 'input' }, 2);
    return;
  }
  try {
    const resp = await handle(req);
    reply(resp, 0);
  } catch (e) {
    const stage = req?.op === 'info' ? 'import' : req?.op === 'predict' ? 'predict' : 'run';
    reply({ ok: false, error: e?.message || String(e), stage }, 1);
  }
}

const isMain = Boolean(process.argv[1]) && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isMain) {
  main().catch((e) => {
    reply({ ok: false, error: e?.message || String(e), stage: 'run' }, 1);
  });
}
