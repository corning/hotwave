#!/usr/bin/env node
/**
 * hotwave CLI（npm 全局安装后的入口，对应 package.json bin）
 *
 *   hotwave init      初始化 ~/.hotwave（目录 + 工作区模板 + .env 模板），幂等
 *   hotwave start     启动运行时（HTTP :8791，内含网关 /ws + 客户端 API + 心跳）
 *   hotwave pair      生成扫码配对票据（二维码），同一时刻只允许一部手机
 *   hotwave unpair    解除手机配对（换机 / 丢失设备时使用）
 *   hotwave devices   查看已配对设备
 *   hotwave export    备份本地数据库
 *   hotwave paths     打印路径解析结果（排障用）
 *   hotwave doctor    自检：Node 版本 / 目录 / 配置项 / 端口占用 / 配对
 *   hotwave --version 版本号
 *
 * 数据目录与安装目录解耦：一切运行数据在 HOTWAVE_HOME（默认 ~/.hotwave）。
 */

import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  ensureHotwaveHome,
  describePaths,
  hotwavePaths,
  resolveWorkspaceDir,
  packageRoot,
} from './common/paths.js';
import { ensureOcrRuntime, ocrInfo, ocrSelftest, resolvePython } from './common/ocr.js';
import { currentRuntimeLock } from './common/instance-lock.js';
import { openDatabase, backupDatabase, databaseFile } from './data/db.js';
import { DeviceStore } from './data/stores.js';
import { envInt, envString } from './common/config.js';

const require = createRequire(import.meta.url);

function pkgVersion(): string {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'));
    return String(pkg.version ?? '0.0.0');
  } catch {
    return '0.0.0';
  }
}

function printPaths(): void {
  const rows = describePaths();
  const w = Math.max(...rows.map((r) => r.name.length));
  for (const r of rows) {
    console.log('  ' + r.name.padEnd(w) + '  ' + (r.exists ? '✓ ' : '✗ ') + r.path);
  }
  console.log('  ' + 'workdir'.padEnd(w) + '  ' + process.cwd());
}

function portFree(port: number, host = '127.0.0.1'): Promise<boolean> {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => srv.close(() => resolve(true)));
    srv.listen(port, host);
  });
}

async function cmdInit(argv: string[]): Promise<void> {
  const noOcr = argv.includes('--no-ocr');
  const init = ensureHotwaveHome({ quiet: false });
  console.log('[init] home      ' + init.home);
  console.log('[init] workspace ' + init.workspace);
  if (init.created.length) console.log('[init] 新建目录  ' + init.created.join(', '));
  if (!init.envCreated) console.log('[init] 配置已存在，未覆盖: ' + hotwavePaths().envFile);

  // OCR（ddddocr 只有 Python 实现）：自检 + 按需建 venv 安装，无需常驻服务
  console.log('[init] OCR 运行时（仅实盘登录验证码需要，进程内调用）');
  const setup = await ensureOcrRuntime({ install: !noOcr });
  if (setup.status === 'ok' || setup.status === 'installed') {
    console.log('[init] OCR ' + (setup.status === 'ok' ? '已就绪' : '已安装') + '  python=' + setup.python +
      '  ddddocr=' + setup.ddddocr);
    if (setup.status === 'installed' && setup.detail) {
      console.log('[init] 注意：' + setup.detail + '；稍后运行 hotwave doctor 复核识别自测');
    }
  } else if (setup.status === 'skipped') {
    console.log('[init] OCR 跳过：' + setup.detail);
    console.log('[init] 需要实盘登录打码时运行: hotwave init   （或设置 HOTWAVE_PYTHON 指向已装 ddddocr 的 python）');
  } else {
    console.error('[init] OCR 未就绪（不影响行情/模拟盘）：');
    console.error('       ' + setup.detail.split('\n').join('\n       '));
  }

  console.log('[init] 下一步：编辑 ' + hotwavePaths().envFile + ' 填写 API Key，然后 hotwave start');
}

async function cmdDoctor(): Promise<void> {
  // 读配置后再自检，否则 doctor 看到的 process.env 与真实运行不一致
  await import('./common/env.js');
  console.log('hotwave ' + pkgVersion() + '  node ' + process.version);
  console.log('[paths]');
  printPaths();
  console.log('[ports]');
  for (const port of [8791]) {
    const ok = await portFree(port);
    console.log('  ' + port + '  ' + (ok ? '✓ 空闲' : '✗ 已被占用（启动会失败，需先停旧实例）'));
  }
  const envFile = hotwavePaths().envFile;
  const envExists = fs.existsSync(envFile);
  console.log('[instance]');
  const lock = currentRuntimeLock();
  if (lock.alive && lock.info) {
    console.log('  ✓ 运行中  pid=' + lock.info.pid + '  http=:' + lock.info.port + '  ws=/ws');
    console.log('           workspace ' + lock.info.workspace);
  } else if (lock.info) {
    console.log('  · 未运行（残留锁 pid=' + lock.info.pid + ' 已退出，下次启动会自动接管）');
  } else {
    console.log('  · 未运行（无实例锁；单实例策略下第二个进程会被拒绝）');
  }
  console.log('[data]');
  try {
    openDatabase();
    const dbFile = databaseFile();
    const size = fs.statSync(dbFile).size;
    const store = new DeviceStore();
    const active = store.activeMobile();
    console.log('  ' + dbFile + '  ✓ ' + (size / 1024).toFixed(0) + ' KB');
    console.log('  配对     ' + (active ? '✓ ' + (active.name || active.device_id) + '（' + active.platform + '）' : '· 未配对（运行 hotwave pair）'));
  } catch (e) {
    console.log('  ✗ 数据库不可用：' + (e as Error).message);
  }
  console.log('[env]');
  console.log('  ' + envFile + '  ' + (envExists ? '✓' : '✗ 缺失，运行 hotwave init'));
  const hasKey = Boolean(envString('ANTHROPIC_API_KEY') || envString('OPENAI_API_KEY'));
  console.log('  API Key  ' + (hasKey ? '✓' : '✗ 未设置（ANTHROPIC_API_KEY 或 OPENAI_API_KEY）'));
  console.log('  model    ' + (envString('HOTWAVE_MODEL') || '(未设置)'));
  console.log('[ocr]');
  console.log('  模式      进程内 python worker（无端口、无常驻服务）');
  const py = resolvePython();
  console.log('  python    ' + (py ? py.cmd + '  (' + py.source + ')' : '未找到'));
  try {
    const info = await ocrInfo();
    console.log('  ddddocr   ' + info.ddddocr + '   pillow ' + info.pillow);
    const st = await ocrSelftest();
    console.log('  识别自测  ' + (st.match ? '✓ ' + st.code + ' / ' + st.elapsed + 's' : '✗ 期望 ' + st.expect + ' 实得 ' + st.code));
  } catch (e) {
    console.log('  ✗         ' + (e as Error).message.split('\n')[0]);
    console.log('            修复: hotwave init   （或 --no-ocr 跳过）');
  }
}

async function cmdStart(): Promise<void> {
  // 先建目录再加载配置：首次运行时 .env 由 init 生成，用户填完重启即生效
  ensureHotwaveHome({ quiet: true });
  await import('./common/env.js');
  await import('./runtime/server.js');
}

// ============== 扫码配对 ==============

async function cmdPair(argv: string[]): Promise<void> {
  const noQr = argv.includes('--no-qr');
  const port = envInt('AGENT_RUNTIME_PORT', 8791, { min: 1, max: 65535 });
  const token = envString('HOTWAVE_GW_TOKEN') || envString('AGENT_RUNTIME_TOKEN');
  let pairUrl = '';
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/pair/ticket`, {
      method: 'POST',
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      signal: AbortSignal.timeout(5000),
    });
    const body: any = await res.json().catch(() => null);
    if (!res.ok) throw new Error(body?.error || body?.message || ('HTTP ' + res.status));
    pairUrl = String(body?.payload?.url ?? '');
    if (!pairUrl) throw new Error('运行时未返回配对地址');
  } catch (e) {
    const msg = (e as Error).message;
    console.error('[pair] 无法签发配对票据：' + msg);
    if (/fetch failed|ECONNREFUSED|HTTP 5\d\d|timeout/i.test(msg)) {
      console.error('       请先启动运行时：hotwave start');
    }
    process.exitCode = 1;
    return;
  }

  console.log('');
  if (!noQr) {
    try {
      const QR = await import('qrcode');
      console.log(await QR.toString(pairUrl, { type: 'terminal', small: true, errorCorrectionLevel: 'M' }));
    } catch {
      console.log('（二维码渲染失败，请直接使用下面的链接）');
    }
  }
  console.log('  配对地址：' + pairUrl);
  console.log('  有效期  ：2 分钟，单次使用');
  console.log('');
  console.log('手机 APP 扫码后即完成绑定（无需账号登录）。');
  console.log('同一实例只允许一部手机；换机请先执行 hotwave unpair。');
  console.log('');
}

function cmdUnpair(): void {
  openDatabase();
  const store = new DeviceStore();
  const revoked = store.revokeActiveMobile();
  if (!revoked) {
    console.log('[unpair] 当前没有已配对的手机');
    return;
  }
  console.log('[unpair] 已解除配对：' + (revoked.name || revoked.device_id) + '（' + revoked.device_id + '）');
  console.log('[unpair] 该设备密钥立即失效；重新配对请执行 hotwave pair');
}

function cmdDevices(): void {
  openDatabase();
  const store = new DeviceStore();
  const rows = store.list(true);
  if (!rows.length) {
    console.log('[devices] 尚未配对任何设备');
    return;
  }
  console.log('[devices] 角色     状态     设备 ID              名称            最近连接');
  for (const d of rows) {
    const state = d.revoked_at ? '已解绑' : '已配对';
    console.log(
      '          ' + d.role.padEnd(9) + '  ' + state.padEnd(8) + '  ' + (d.device_id || '').padEnd(22) + '  ' +
        (d.name || '').padEnd(14) + '  ' + (d.last_seen_at || '-'),
    );
  }
}

function cmdExport(argv: string[]): void {
  openDatabase();
  const target = argv[0] || path.join(
    hotwavePaths().data,
    'backup-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '.db',
  );
  const file = backupDatabase(target);
  console.log('[export] 数据库已备份: ' + file);
  console.log('[export] 工作区与登录态未包含；如需完整迁移，请一并复制 ' + hotwavePaths().workspace);
}

const argv = process.argv.slice(2);
const cmd = argv[0] || 'help';

switch (cmd) {
  case 'init':
    await cmdInit(argv.slice(1));
    break;
  case 'start':
    await cmdStart();
    break;
  case 'paths':
    printPaths();
    break;
  case 'doctor':
    await cmdDoctor();
    break;
  case 'pair':
    await cmdPair(argv.slice(1));
    break;
  case 'unpair':
    cmdUnpair();
    break;
  case 'devices':
    cmdDevices();
    break;
  case 'export':
    cmdExport(argv.slice(1));
    break;
  case '-v':
  case '--version':
  case 'version':
    console.log(pkgVersion());
    break;
  case 'help':
  case '--help':
  case '-h':
  default:
    console.log(
      [
        'hotwave ' + pkgVersion(),
        '',
        '用法: hotwave <command>',
        '',
        '  init      初始化 ~/.hotwave（工作区模板 + .env + OCR 依赖），幂等',
        '            可选 --no-ocr 跳过 ddddocr 安装',
        '  start     启动运行时（HTTP :8791，内含网关 /ws 与客户端 API）',
        '  pair      生成扫码配对二维码（同一实例只允许一部手机）',
        '            可选 --no-qr 只打印链接',
        '  unpair    解除手机配对（换机 / 设备丢失）',
        '  devices   查看已配对设备',
        '  export    备份本地数据库（可选目标路径）',
        '  paths     打印路径解析结果',
        '  doctor    自检（Node / 目录 / 配置 / 端口 / 配对）',
        '',
        '环境变量: HOTWAVE_HOME   覆盖数据目录（默认 ~/.hotwave）',
        '          AGENT_WORKSPACE 覆盖工作区（默认 HOTWAVE_HOME/workspace）',
        '          HOTWAVE_PYTHON  覆盖 OCR 用的 python（默认 ~/.hotwave/venv）',
        '          HOTWAVE_PIP_INDEX 覆盖 pip 源（默认清华镜像）',
      ].join('\n'),
    );
    if (cmd !== 'help' && cmd !== '--help' && cmd !== '-h') process.exitCode = 1;
}
