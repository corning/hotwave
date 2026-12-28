#!/usr/bin/env node
/**
 * hotwave CLI（npm 全局安装后的入口，对应 package.json bin）
 *
 *   hotwave init      初始化 ~/.hotwave（目录 + 工作区模板 + .env 模板），幂等
 *   hotwave start     启动运行时（HTTP :8791，内含网关 /ws + 客户端 API + 心跳）
 *   hotwave stop      停止当前运行时
 *   hotwave restart   重启运行时（加载最新 .env 配置）
 *   hotwave pair      生成扫码配对票据（二维码），同一时刻只允许一部手机
 *   hotwave unpair    解除手机配对（换机 / 丢失设备时使用）
 *   hotwave devices   查看已配对设备
 *   hotwave export    备份本地数据库
 *   hotwave chat      与本地运行时对话（支持 --file / --image 附加文件）
 *   hotwave paths     打印路径解析结果（排障用）
 *   hotwave doctor    自检：Node 版本 / 目录 / 配置项 / 端口占用 / 配对
 *   hotwave --version 版本号
 *
 * 数据目录与安装目录解耦：一切运行数据在 HOTWAVE_HOME（默认 ~/.hotwave）。
 */

import fs from 'node:fs';
import net from 'node:net';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  ensureHotwaveHome,
  describePaths,
  hotwavePaths,
  resolveWorkspaceDir,
  packageRoot,
} from './common/paths.js';
import { ensureOcrRuntime, ocrInfo, ocrSelftest, ocrStatusSummary } from './common/ocr.js';
import { currentRuntimeLock, isLaunchdHosted, stopRuntimeInstance } from './common/instance-lock.js';
import { openDatabase, backupDatabase, databaseFile } from './data/db.js';
import { DeviceStore } from './data/stores.js';
import { envInt, envString } from './common/config.js';
import {
  CONFIG_SPECS,
  configGroupOrder,
  findConfigSpec,
  isSecretKey,
  maskValue,
  validateConfigValue,
  type ConfigSpec,
} from './common/config-registry.js';
import { defaultEnvFile, readEnvFile, setEnvValues, unsetEnvValues } from './common/env-file.js';
import {
  dshPluginConfigPath,
  dshPluginsDir,
  inspectDshPlugin,
  installDshPlugin,
  listDshPlugins,
  packageNameFromInput,
  pluginRegistry,
  readDshPluginSpecs,
  setDshPluginEnabled,
  uninstallDshPlugin,
} from './common/dsh-plugins.js';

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

  console.log('[init] OCR 运行时（内置 ddddocr-node，仅实盘登录验证码需要）');
  const setup = await ensureOcrRuntime({ install: !noOcr });
  if (setup.status === 'ok') {
    console.log('[init] OCR 已就绪  backend=node  ddddocr-node=' + setup.ddddocr + '  node=' + setup.node);
  } else if (setup.status === 'skipped') {
    console.log('[init] OCR 跳过：' + setup.detail);
  } else {
    console.error('[init] OCR 自检失败（不影响行情/模拟盘）：');
    console.error('       ' + setup.detail.split('\n').join('\n       '));
    console.error('[init] 可运行 hotwave ocr status 查看详情，或重新安装 hotwave 后再试');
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
  console.log('  Node      ' + process.version);
  try {
    const info = await ocrInfo();
    console.log('  ddddocr   ' + info.ddddocr);
    const st = await ocrSelftest();
    console.log('  识别自测  ' + (st.match ? '✓ ' + st.code + ' / ' + st.elapsed + 's' : '✗ 期望 ' + st.expect + ' 实得 ' + st.code));
  } catch (e) {
    console.log('  ✗         ' + (e as Error).message.split('\n')[0]);
    console.log('            修复: 重新安装 hotwave（npm install -g hotwave@latest）后运行 hotwave ocr selftest');
  }
}

async function cmdOcr(argv: string[]): Promise<void> {
  const sub = argv.find((a) => !a.startsWith('-')) || 'status';
  const json = argv.includes('--json');
  if (sub === 'selftest' || sub === 'test') {
    try {
      const st = await ocrSelftest();
      if (json) {
        console.log(JSON.stringify(st, null, 2));
      } else {
        console.log('识别自测  ' + (st.match ? '✓ ' + st.code + ' / ' + st.expect : '✗ 期望 ' + st.expect + ' 实得 ' + st.code));
      }
      if (!st.match) process.exitCode = 1;
    } catch (e) {
      if (json) console.log(JSON.stringify({ ok: false, error: (e as Error).message }, null, 2));
      else console.error('[ocr] 自检失败：' + (e as Error).message);
      process.exitCode = 1;
    }
    return;
  }
  if (sub === 'install' || sub === 'ensure' || sub === 'check') {
    const setup = await ensureOcrRuntime({ quiet: true, install: true });
    if (json) {
      console.log(JSON.stringify(setup, null, 2));
    } else if (setup.status === 'ok') {
      console.log('[ocr] 已就绪  backend=node  ddddocr-node=' + setup.ddddocr + '  node=' + setup.node +
        '（OCR 已内置，无需安装）');
    } else if (setup.status === 'skipped') {
      console.log('[ocr] 跳过：' + setup.detail);
    } else {
      console.error('[ocr] 自检失败：' + setup.detail);
      process.exitCode = 1;
    }
    return;
  }
  if (sub === 'status' || sub === 'info') {
    // CLI 状态检查执行完整自检，确保“已就绪”不是仅模块存在
    await ensureOcrRuntime({ quiet: true, install: true });
    const summary = await ocrStatusSummary();
    if (json) {
      console.log(JSON.stringify(summary, null, 2));
      return;
    }
    console.log('状态      : ' + (summary.ready ? '已就绪' : '未就绪'));
    console.log('后端      : node（' + summary.source + '）');
    console.log('ddddocr   : ' + summary.ddddocr);
    console.log('Node      : ' + summary.node);
    console.log('检查状态  : ' + summary.install.state + (summary.install.detail ? '  ' + summary.install.detail : ''));
    if (!summary.ready && summary.hint) console.log('提示      : ' + summary.hint.split('\n')[0]);
    return;
  }
  console.log('用法：hotwave ocr [status|selftest|install] [--json]');
  console.log('  status   查看 OCR 状态并执行识别自检，--json 输出结构化结果');
  console.log('  selftest 只运行识别自检');
  console.log('  install  兼容旧命令：检查 OCR 是否可用（ddddocr-node 已内置，无需安装）');
}

async function cmdStart(): Promise<void> {
  // 先建目录再加载配置：首次运行时 .env 由 init 生成，用户填完重启即生效
  ensureHotwaveHome({ quiet: true });
  await import('./common/env.js');
  await import('./runtime/server.js');
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForRuntimeHealth(port: number, host = '127.0.0.1', timeoutMs = 20000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  const targetHost = host === '0.0.0.0' || host === '::' || host === '[::]' ? '127.0.0.1' : host;
  while (Date.now() < deadline) {
    try {
      const res = await fetch('http://' + targetHost + ':' + port + '/api/health', {
        signal: AbortSignal.timeout(1000),
      });
      if (res.ok) return true;
    } catch {
      /* 尚未就绪 */
    }
    await sleepMs(300);
  }
  return false;
}

async function cmdStop(): Promise<void> {
  const res = await stopRuntimeInstance();
  if (!res.wasRunning) {
    console.log('[stop] 运行时未在运行');
    return;
  }
  if (!res.stopped) {
    console.error('[stop] 停止超时（pid=' + res.info?.pid + '），请手动结束该进程后重试');
    process.exitCode = 1;
    return;
  }
  console.log('[stop] 已停止运行时（pid=' + res.info?.pid + '）');
  if (res.hosted) {
    console.log('[stop] 该实例由 launchd 托管，已一并卸载 com.hotwave.runtime；如需常驻请重新加载 launchd 服务');
  }
  console.log('[stop] 重新启动：hotwave start');
}

async function cmdRestart(): Promise<void> {
  const lock = currentRuntimeLock();
  // launchd 托管的实例用 kickstart -k 重启，保留常驻托管关系
  if (lock.alive && lock.info && isLaunchdHosted(lock.info.pid)) {
    const uid = process.getuid?.() ?? 0;
    try {
      execFileSync('launchctl', ['kickstart', '-k', 'gui/' + uid + '/com.hotwave.runtime'], { stdio: 'ignore' });
    } catch (e) {
      console.error('[restart] launchd 重启失败：' + (e as Error).message);
      process.exitCode = 1;
      return;
    }
    const ok = await waitForRuntimeHealth(Number(lock.info.port) || 8791, String(lock.info.host || '127.0.0.1'));
    if (!ok) {
      console.error('[restart] 已触发 launchd 重启，但未在超时时间内通过健康检查，请查看运行时日志');
      process.exitCode = 1;
      return;
    }
    console.log('[restart] 运行时已通过 launchd 重启，最新配置已生效');
    return;
  }

  const res = await stopRuntimeInstance();
  if (res.wasRunning && !res.stopped) {
    console.error('[restart] 旧运行时未能停止（pid=' + res.info?.pid + '），请手动处理后重试');
    process.exitCode = 1;
    return;
  }
  if (res.wasRunning) {
    console.log('[restart] 已停止旧运行时（pid=' + res.info?.pid + '），正在启动新运行时…');
  } else {
    console.log('[restart] 运行时未在运行，直接启动…');
  }
  // 当前 CLI 进程是刚启动的：cmdStart 内加载 .env 即最新配置
  await cmdStart();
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

// ============== 配置（set / get / config / unset） ==============

function describeCurrent(spec: ConfigSpec, value: string): string {
  if (!value) {
    return spec.default !== undefined ? `（未设置，默认 ${spec.default}）` : '（未设置）';
  }
  return isSecretKey(spec.key) ? maskValue(value) : value;
}

function restartHint(): string {
  const lock = currentRuntimeLock();
  if (lock.alive && lock.info) {
    return `当前运行时 pid=${lock.info.pid} 仍在用旧配置；运行 hotwave restart 即可重启并生效（或 hotwave stop 后再 hotwave start）`;
  }
  return '下次启动运行时生效';
}

function cmdConfigList(): void {
  const state = readEnvFile();
  console.log('配置文件: ' + (state.exists ? state.file : state.file + '（尚未创建，运行 hotwave init）'));
  console.log('');
  for (const group of configGroupOrder()) {
    console.log('[' + group + ']');
    for (const spec of CONFIG_SPECS.filter((s) => s.group === group)) {
      const value = describeCurrent(spec, state.values[spec.key] ?? '');
      console.log('  ' + spec.key.padEnd(30) + ' ' + value);
      console.log('  ' + ''.padEnd(30) + ' ' + spec.doc);
    }
    console.log('');
  }
  console.log('设置示例：hotwave set TRADE_MODE=live');
  console.log('查看单项：hotwave get TRADE_MODE（敏感值加 --reveal 显示明文）');
}

function cmdConfigGet(argv: string[]): void {
  const reveal = argv.includes('--reveal');
  const keyArg = argv.find((a) => a !== '--reveal' && !a.startsWith('-'));
  if (!keyArg) {
    cmdConfigList();
    return;
  }
  const spec = findConfigSpec(keyArg);
  if (!spec) {
    console.error('[config] 未知配置项：' + keyArg);
    console.error('         运行 hotwave config 查看全部可配置项');
    process.exitCode = 1;
    return;
  }
  const state = readEnvFile();
  const value = state.values[spec.key] ?? '';
  if (!value) {
    console.log((spec.default !== undefined ? `（未设置，默认 ${spec.default}）` : '（未设置）'));
    return;
  }
  console.log(isSecretKey(spec.key) && !reveal ? maskValue(value) : value);
}

function parseAssignments(args: string[]): { pairs: Array<[string, string]> } | { error: string } {
  const pairs: Array<[string, string]> = [];
  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token.startsWith('-')) continue;
    const eq = token.indexOf('=');
    if (eq > 0) {
      pairs.push([token.slice(0, eq).trim(), token.slice(eq + 1)]);
      continue;
    }
    const next = args[i + 1];
    if (next === undefined || next.startsWith('-')) {
      return { error: '参数格式错误：' + token + '（应写成 KEY=VALUE）' };
    }
    pairs.push([token.trim(), next]);
    i += 1;
  }
  return { pairs };
}

function cmdConfigSet(argv: string[]): void {
  const parsed = parseAssignments(argv);
  if ('error' in parsed) {
    console.error('[set] ' + parsed.error);
    console.error('      用法：hotwave set TRADE_MODE=live');
    process.exitCode = 1;
    return;
  }
  if (parsed.pairs.length === 0) {
    console.error('[set] 缺少参数');
    console.error('      用法：hotwave set TRADE_MODE=live');
    console.error('            hotwave set TRADE_MODE=live LIVE_TRADE_ENABLED=true');
    process.exitCode = 1;
    return;
  }

  const updates: Record<string, string> = {};
  for (const [rawKey, rawValue] of parsed.pairs) {
    const key = rawKey.trim().toUpperCase();
    const spec = findConfigSpec(key);
    if (!spec) {
      console.error('[set] 未知配置项：' + rawKey);
      if (key === 'AGENT_RUNTIME_TOKEN') {
        console.error('      该变量是旧别名，请使用 HOTWAVE_GW_TOKEN');
      } else if (key === 'MONITOR_INTERVAL_MS') {
        console.error('      该变量已合并，请使用 MONITOR_INTERVAL（秒）');
      } else if (key === 'HOTWAVE_GW_PORT' || key === 'HOTWAVE_GW_HOST') {
        console.error('      18789 网关已并入 8791，端口由 AGENT_RUNTIME_PORT 控制');
      } else {
        console.error('      运行 hotwave config 查看全部可配置项（不接受新增未登记的变量）');
      }
      process.exitCode = 1;
      return;
    }
    const result = validateConfigValue(spec, rawValue);
    if (!result.ok) {
      console.error('[set] ' + result.error);
      process.exitCode = 1;
      return;
    }
    updates[spec.key] = result.value;
  }

  const { changed } = setEnvValues(updates, defaultEnvFile());
  const shown = Object.keys(updates).map((k) => {
    const v = updates[k];
    return k + '=' + (isSecretKey(k) ? maskValue(v) : v);
  });
  if (changed.length === 0) {
    console.log('[set] 值未变化：' + shown.join(' '));
  } else {
    console.log('[set] 已写入 ' + changed.length + ' 项：' + shown.join(' '));
  }
  console.log('[set] 文件 ' + defaultEnvFile());
  console.log('[set] ' + restartHint());
}

function cmdConfigUnset(argv: string[]): void {
  const keys = argv.filter((a) => !a.startsWith('-')).map((k) => k.toUpperCase());
  if (keys.length === 0) {
    console.error('[unset] 缺少参数');
    console.error('        用法：hotwave unset HOTWAVE_PUBLIC_URL');
    process.exitCode = 1;
    return;
  }
  const unknown = keys.filter((k) => !findConfigSpec(k));
  if (unknown.length) {
    console.error('[unset] 未知配置项：' + unknown.join(', '));
    process.exitCode = 1;
    return;
  }
  const { changed } = unsetEnvValues(keys, defaultEnvFile());
  if (changed.length === 0) {
    console.log('[unset] 这些项本来就没有设置：' + keys.join(', '));
    return;
  }
  console.log('[unset] 已取消：' + changed.join(', ') + '（行已注释保留，可再次 set 恢复）');
  console.log('[unset] ' + restartHint());
}


// ============== DSH 简单宿主工具插件 ==============

function printPluginWarnings(warnings: string[], errors: string[]): void {
  for (const w of warnings) console.log('  ! ' + w);
  for (const e of errors) console.log('  ✗ ' + e);
}

function cmdPluginList(): void {
  const rows = listDshPlugins();
  console.log('插件目录: ' + dshPluginsDir());
  console.log('清单文件: ' + dshPluginConfigPath());
  console.log('npm 源  : ' + pluginRegistry());
  console.log('');
  if (!rows.length) {
    console.log('尚未安装或配置任何 DSH 插件。');
    console.log('安装：hotwave plugin install <包名或本地目录>');
    return;
  }
  for (const p of rows) {
    const state = !p.installed ? '未安装' : p.enabled ? '已启用' : '已禁用';
    console.log(
      '  ' + p.package.padEnd(36) + '  ' + state.padEnd(6) +
      '  ' + (p.version ? 'v' + p.version : '-') +
      (p.source === 'managed' ? '  (plugins/)' : p.source === 'hotwave' ? '  (内置依赖)' : ''),
    );
    printPluginWarnings(p.warnings, p.errors);
  }
  console.log('');
  console.log('提示：修改后运行 hotwave restart 生效；仅支持导出包入口的简单宿主工具插件（不支持 DSH Bundle 的 cordis.patch.yml 与客户端 UI 插件）。');
}

function cmdPluginInstall(argv: string[]): void {
  const inputs = argv.filter((a) => !a.startsWith('-'));
  if (!inputs.length) {
    console.error('[plugin] 缺少要安装的包名或本地目录');
    console.error('         用法：hotwave plugin install <包名[@版本] | ./本地目录>');
    process.exitCode = 1;
    return;
  }
  let failed = false;
  for (const input of inputs) {
    console.log('[plugin] 安装 ' + input + '（npm 源：' + pluginRegistry() + '）…');
    const result = installDshPlugin(input);
    for (const w of result.warnings) console.log('  ! ' + w);
    for (const e of result.errors) console.log('  ✗ ' + e);
    if (result.ok) {
      console.log('[plugin] 已安装并启用：' + result.packageName + '（重启运行时后生效）');
    } else {
      failed = true;
      console.error('[plugin] 安装失败：' + (result.packageName || input));
    }
  }
  if (failed) process.exitCode = 1;
}

function cmdPluginUninstall(argv: string[]): void {
  const names = argv.filter((a) => !a.startsWith('-')).map((n) => packageNameFromInput(n) || n);
  if (!names.length) {
    console.error('[plugin] 缺少要卸载的包名');
    console.error('         用法：hotwave plugin uninstall <包名>');
    process.exitCode = 1;
    return;
  }
  for (const name of names) {
    const code = uninstallDshPlugin(name);
    if (code === 0) console.log('[plugin] 已卸载：' + name + '（重启运行时后生效）');
    else {
      console.error('[plugin] 卸载失败：' + name);
      process.exitCode = 1;
    }
  }
}

function cmdPluginSetEnabled(argv: string[], enabled: boolean): void {
  const names = argv.filter((a) => !a.startsWith('-'));
  if (!names.length) {
    console.error('[plugin] 缺少包名');
    console.error('         用法：hotwave plugin ' + (enabled ? 'enable' : 'disable') + ' <包名>');
    process.exitCode = 1;
    return;
  }
  for (const name of names) {
    const info = inspectDshPlugin(name);
    if (!info.installed) {
      console.error('[plugin] 未安装：' + name + '，先执行 hotwave plugin install');
      process.exitCode = 1;
      continue;
    }
    setDshPluginEnabled(name, enabled);
    console.log('[plugin] 已' + (enabled ? '启用' : '禁用') + '：' + name + '（重启运行时后生效）');
  }
}

function cmdPluginInfo(argv: string[]): void {
  const name = argv.find((a) => !a.startsWith('-'));
  if (!name) {
    console.error('[plugin] 缺少包名，用法：hotwave plugin info <包名>');
    process.exitCode = 1;
    return;
  }
  const info = inspectDshPlugin(name);
  console.log('包名      : ' + info.package);
  console.log('已安装    : ' + (info.installed ? '是' : '否'));
  console.log('版本      : ' + (info.version || '-'));
  console.log('入口      : ' + (info.entry || '-'));
  console.log('来源      : ' + (info.source === 'managed' ? '~/.hotwave/plugins' : info.source === 'hotwave' ? 'HotWave 内置依赖' : '-'));
  if (info.bundlePatch) console.log('bundle    : ' + info.bundlePatch + '（不会被应用）');
  printPluginWarnings(info.warnings, info.errors);
}

function printPluginHelp(): void {
  console.log(
    [
      'hotwave plugin —— 管理 DSH 简单宿主工具插件',
      '',
      '  hotwave plugin list                 列出插件与兼容性检查结果',
      '  hotwave plugin install <pkg|dir>    安装到一个受管理目录（~/.hotwave/plugins）并启用',
      '  hotwave plugin uninstall <pkg>      卸载插件并移出清单',
      '  hotwave plugin enable <pkg>         启用插件',
      '  hotwave plugin disable <pkg>        禁用插件',
      '  hotwave plugin info <pkg>           查看插件入口与兼容性提示',
      '  hotwave plugin registry             查看当前使用的 npm 源',
      '',
      '仅支持导出包入口、只依赖 tools/systemPrompt 的简单宿主工具插件：',
      '  - 不应用 dsh.bundle.patch / cordis.patch.yml；',
      '  - 不支持 DSH 客户端 UI 插件；',
      '  - 插件注册的工具统一加 dsh_ 前缀；',
      '  - 修改后需 hotwave restart 生效。',
      '',
      '环境变量：HOTWAVE_NPM_REGISTRY 覆盖 npm 源（默认 ' + pluginRegistry() + '）',
    ].join('\n'),
  );
}

/**
 * 与本地运行时对话：支持纯文本、标准输入与 --file/--image 附件。
 * 通过 /api/chat/send 的 SSE 流式输出到终端。
 */
async function cmdChat(args: string[]): Promise<void> {
  const files: string[] = [];
  const parts: string[] = [];
  let baseUrl = '';
  let token = '';
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--file' || arg === '-f' || arg === '--image') {
      const file = args[++i];
      if (!file) {
        console.error('缺少文件路径：' + arg + ' <path>');
        process.exitCode = 1;
        return;
      }
      files.push(file);
    } else if (arg.startsWith('--file=')) {
      files.push(arg.slice('--file='.length));
    } else if (arg === '--url') {
      baseUrl = args[++i] || '';
    } else if (arg === '--token') {
      token = args[++i] || '';
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        [
          '用法: hotwave chat [消息...] [--file <path>]... [--url <url>] [--token <token>]',
          '',
          '  --file, -f <path>  附加文件（可重复）：图片 png/jpg/webp/gif、PDF、Word（doc/docx）、',
          '                     txt/md/csv/json 等文本。--image 为 --file 的别名。',
          '  --url <url>        运行时地址（默认 http://127.0.0.1:8791 或 AGENT_RUNTIME_PORT）',
          '  --token <token>    远程运行时的管理员 Token（本机回环默认免 Token）',
          '',
          '不写消息时从标准输入读取：cat question.txt | hotwave chat --file report.pdf',
        ].join('\n'),
      );
      return;
    } else if (arg.startsWith('-')) {
      console.error('未知参数：' + arg + '（hotwave chat --help 查看用法）');
      process.exitCode = 1;
      return;
    } else {
      parts.push(arg);
    }
  }

  let message = parts.join(' ').trim();
  if (!message && !files.length) {
    if (process.stdin.isTTY) {
      console.error('请输入消息，或使用 --file 附加文件（hotwave chat --help 查看用法）');
      process.exitCode = 1;
      return;
    }
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    message = Buffer.concat(chunks).toString('utf8').trim();
  }
  if (!message && !files.length) {
    console.error('content required');
    process.exitCode = 1;
    return;
  }

  const attachments: Array<{ name: string; data: string }> = [];
  let total = 0;
  for (const file of files) {
    let stat: fs.Stats;
    try {
      stat = fs.statSync(file);
    } catch {
      console.error('文件不存在：' + file);
      process.exitCode = 1;
      return;
    }
    if (!stat.isFile()) {
      console.error('不是文件：' + file);
      process.exitCode = 1;
      return;
    }
    total += stat.size;
    if (stat.size > 15 * 1024 * 1024 || total > 20 * 1024 * 1024) {
      console.error('附件过大：单个上限 15 MB、合计上限 20 MB（' + file + '）');
      process.exitCode = 1;
      return;
    }
    attachments.push({ name: path.basename(file), data: fs.readFileSync(file).toString('base64') });
  }

  // 读取 ~/.hotwave/.env 中的监听地址（不覆盖当前进程的环境变量，命令行优先）
  const fileEnv = readEnvFile(defaultEnvFile()).values;
  const host = process.env.AGENT_RUNTIME_HOST || fileEnv.AGENT_RUNTIME_HOST || '127.0.0.1';
  const port = Number(process.env.AGENT_RUNTIME_PORT || fileEnv.AGENT_RUNTIME_PORT || 8791) || 8791;
  const url = (baseUrl || 'http://' + (host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host) + ':' + port).replace(
    /\/+$/,
    '',
  );
  const authToken =
    token ||
    process.env.HOTWAVE_GW_TOKEN ||
    process.env.AGENT_RUNTIME_TOKEN ||
    fileEnv.HOTWAVE_GW_TOKEN ||
    fileEnv.AGENT_RUNTIME_TOKEN ||
    '';

  let response: Response;
  try {
    response = await fetch(url + '/api/chat/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        ...(authToken ? { Authorization: 'Bearer ' + authToken } : {}),
      },
      body: JSON.stringify({ agentId: 'main', content: message, attachments }),
    });
  } catch (e: any) {
    console.error('无法连接 HotWave 运行时（' + url + '）：' + String(e?.message ?? e));
    console.error('请先运行 hotwave start');
    process.exitCode = 1;
    return;
  }

  const contentType = response.headers.get('content-type') || '';
  if (!response.ok || !contentType.includes('text/event-stream')) {
    const raw = await response.text().catch(() => '');
    let detail = raw;
    try {
      const parsed = JSON.parse(raw);
      detail = String(parsed?.error ?? parsed?.message ?? raw);
    } catch {
      /* keep raw */
    }
    console.error('请求失败（HTTP ' + response.status + '）：' + detail);
    process.exitCode = 1;
    return;
  }
  if (!response.body) {
    console.error('运行时未返回响应流');
    process.exitCode = 1;
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let eventName = '';
  let dataLines: string[] = [];
  let printed = false;
  let sawError = false;
  let done = false;

  const flush = () => {
    if (!eventName || !dataLines.length) {
      eventName = '';
      dataLines = [];
      return;
    }
    let payload: any = {};
    try {
      payload = JSON.parse(dataLines.join('\n'));
    } catch {
      payload = {};
    }
    if (eventName === 'delta') {
      process.stdout.write(String(payload.content ?? ''));
      printed = true;
    } else if (eventName === 'final') {
      if (!printed) {
        process.stdout.write(String(payload.content ?? ''));
        printed = true;
      }
    } else if (eventName === 'thinking') {
      process.stderr.write('\n[工具] ' + String(payload.tool ?? '') + ' …\n');
    } else if (eventName === 'error') {
      sawError = true;
      process.stderr.write('\n错误：' + String(payload.message ?? '运行出错') + '\n');
      process.exitCode = 1;
    } else if (eventName === 'done') {
      done = true;
    }
    eventName = '';
    dataLines = [];
  };

  while (!done) {
    const { value, done: streamDone } = await reader.read();
    if (streamDone) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).replace(/\r$/, '');
      buffer = buffer.slice(idx + 1);
      if (line === '') flush();
      else if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).replace(/^ /, ''));
    }
  }
  flush();
  if (printed) process.stdout.write('\n');
  if (sawError) process.exitCode = 1;
}

const argv = process.argv.slice(2);

const cmd = argv[0] || 'help';

// Node 版本守卫：必须放在动态加载 runtime/server 之前，否则旧版 Node 会在
// 依赖导入阶段抛出 ERR_REQUIRE_ESM（例如 http-cookie-agent 的 require(ESM)），
// 用户只会看到一长串内部栈而不是可操作的升级提示。
const [nodeMajor, nodeMinor] = process.versions.node.split('.').map(Number);
const nodeSupported = nodeMajor > 22 || (nodeMajor === 22 && nodeMinor >= 12);
const infoCommands = ['version', '--version', '-v', 'help', '--help', '-h'];
if (Number.isFinite(nodeMajor) && !nodeSupported && !infoCommands.includes(cmd)) {
  console.error(
    'hotwave 需要 Node.js 22.12 或更高版本；当前为 ' + process.version + '。\n' +
    '  请安装 Node.js 22 LTS（https://nodejs.org/），或使用 nvm use 22 后重新打开终端/桌面端再试。',
  );
  process.exit(1);
}

switch (cmd) {
  case 'init':
    await cmdInit(argv.slice(1));
    break;
  case 'start':
    await cmdStart();
    break;
  case 'ocr':
    await cmdOcr(argv.slice(1));
    break;
  case 'stop':
    await cmdStop();
    break;
  case 'restart':
    await cmdRestart();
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
  case 'chat':
    await cmdChat(argv.slice(1));
    break;
  case 'plugin':
  case 'plugins': {
    const sub = argv[1] || 'help';
    const rest = argv.slice(2);
    switch (sub) {
      case 'list':
      case 'ls':
        cmdPluginList();
        break;
      case 'install':
      case 'add':
        cmdPluginInstall(rest);
        break;
      case 'uninstall':
      case 'remove':
      case 'rm':
        cmdPluginUninstall(rest);
        break;
      case 'enable':
        cmdPluginSetEnabled(rest, true);
        break;
      case 'disable':
        cmdPluginSetEnabled(rest, false);
        break;
      case 'info':
        cmdPluginInfo(rest);
        break;
      case 'registry':
        console.log(pluginRegistry());
        break;
      case 'help':
      case '--help':
      case '-h':
      default:
        printPluginHelp();
        if (sub !== 'help' && sub !== '--help' && sub !== '-h') process.exitCode = 1;
        break;
    }
    break;
  }
  case 'config':
  case 'env':
    if (argv[1] === 'get' || argv[1] === 'show') cmdConfigGet(argv.slice(2));
    else cmdConfigList();
    break;
  case 'get':
    cmdConfigGet(argv.slice(1));
    break;
  case 'set':
    cmdConfigSet(argv.slice(1));
    break;
  case 'unset':
    cmdConfigUnset(argv.slice(1));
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
        '  init      初始化 ~/.hotwave（工作区模板 + .env + OCR 自检），幂等',
        '            可选 --no-ocr 跳过 OCR 自检',
        '  start     启动运行时（HTTP :8791，内含网关 /ws 与客户端 API）',
        '  pair      生成扫码配对二维码（同一实例只允许一部手机）',
        '            可选 --no-qr 只打印链接',
        '  unpair    解除手机配对（换机 / 设备丢失）',
        '  devices   查看已配对设备',
        '  ocr       检查 OCR（内置 ddddocr-node）：hotwave ocr [status|selftest|install] [--json]',
        '  stop      停止当前运行时',
        '  restart   重启运行时（加载最新 .env 配置）',
        '  set       修改配置，写入 ~/.hotwave/.env（如 hotwave set TRADE_MODE=live）',
        '            支持一次多项：hotwave set TRADE_MODE=live LIVE_TRADE_ENABLED=true',
        '  get       查看单项配置（敏感值打码，--reveal 显示明文）',
        '  unset     取消某项配置（行注释保留，可再次 set 恢复）',
        '  config    列出全部可配置项与当前值',
        '  export    备份本地数据库（可选目标路径）',
        '  chat      与本地运行时对话，支持 --file / --image 附加图片、PDF、Word、txt 等文件',
        '            例：hotwave chat "总结这份报告" --file report.pdf --image chart.png',
        '  plugin    管理 DSH 简单宿主工具插件（list / install / uninstall / enable / disable / info）',
        '  paths     打印路径解析结果',
        '  doctor    自检（Node / 目录 / 配置 / 端口 / 配对）',
        '',
        '环境变量: HOTWAVE_HOME   覆盖数据目录（默认 ~/.hotwave）',
        '          AGENT_WORKSPACE 覆盖工作区（默认 HOTWAVE_HOME/workspace）',
      ].join('\n'),
    );
    if (cmd !== 'help' && cmd !== '--help' && cmd !== '-h') process.exitCode = 1;
}
