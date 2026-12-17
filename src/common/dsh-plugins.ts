/**
 * DSH「简单宿主工具插件」管理
 *
 * 仅支持这类插件：包入口导出 Cordis 插件（apply 或服务类），只依赖
 * tools / systemPrompt 等少量服务，通过 tools 注册模型可见工具。
 *
 * 不应用 dsh.bundle.patch / cordis.patch.yml，不支持 DSH 客户端 UI 插件，
 * 也不模拟 DSH 的 session/agent/llm/fs/shell/web 等完整服务。
 *
 * 目录布局：
 *   ~/.hotwave/plugins/            受管理的插件安装目录（npm --prefix）
 *     package.json                 dependencies 记录已安装插件
 *     node_modules/<pkg>/...
 *   ~/.hotwave/config/dsh-plugins.json   启用的插件清单
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { expandHome, hotwavePaths, packageRoot } from './paths.js';

export type DshPluginSpec = { package: string; config?: any; enabled?: boolean };

export const DEFAULT_NPM_REGISTRY = 'https://registry.npmmirror.com';

export type ResolvedPluginModule = {
  modulePath: string;
  packageRoot: string;
  packageJson: any;
  source: 'managed' | 'hotwave';
};

export type PluginInspection = {
  package: string;
  installed: boolean;
  version: string | null;
  /** 入口模块的绝对路径 */
  entry: string | null;
  packageRoot: string | null;
  source: 'managed' | 'hotwave' | null;
  /** package.json 里的 dsh.bundle.patch（仅提示，不会应用） */
  bundlePatch: string | null;
  warnings: string[];
  errors: string[];
};

export type PluginInstallResult = {
  ok: boolean;
  packageName: string | null;
  registry: string;
  warnings: string[];
  errors: string[];
  code: number;
};

export type PluginListItem = {
  package: string;
  enabled: boolean;
  installed: boolean;
  version: string | null;
  entry: string | null;
  source: 'managed' | 'hotwave' | null;
  warnings: string[];
  errors: string[];
};

export function dshPluginsDir(): string {
  return hotwavePaths().plugins;
}

/** 插件清单文件：DSH_PLUGIN_CONFIG 显式指定 > ~/.hotwave/config/dsh-plugins.json */
export function dshPluginConfigPath(): string {
  const configured = (process.env.DSH_PLUGIN_CONFIG || '').trim();
  return configured ? path.resolve(configured) : path.join(hotwavePaths().config, 'dsh-plugins.json');
}

export function pluginRegistry(): string {
  return (process.env.HOTWAVE_NPM_REGISTRY || '').trim() || DEFAULT_NPM_REGISTRY;
}

function readJsonFile(file: string): any | null {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

export function ensurePluginsDir(): string {
  const dir = dshPluginsDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(dir, 0o700);
  } catch {
    /* 非 POSIX 平台忽略 */
  }
  const pkgFile = path.join(dir, 'package.json');
  if (!fs.existsSync(pkgFile)) {
    fs.writeFileSync(
      pkgFile,
      JSON.stringify({ name: 'hotwave-dsh-plugins', private: true, dependencies: {} }, null, 2) + '\n',
      { encoding: 'utf8', mode: 0o600 },
    );
  }
  return dir;
}

/**
 * 插件通常只声明 @deepseek-ai/* 为 peerDependencies，不会自带副本。
 * 这里把 HotWave 内置的 DSH 兼容依赖以符号链接放进插件安装目录的 node_modules，
 * 让插件里的 `import '@deepseek-ai/dsh-tools'` / `cordis` / `schemastery` 解析到与宿主同一份实例。
 */
export function ensureCompatPeerLinks(): void {
  const dir = ensurePluginsDir();
  const sourceModules = path.join(packageRoot, 'node_modules', '@deepseek-ai');
  let entries: string[] = [];
  try {
    entries = fs.readdirSync(sourceModules);
  } catch {
    return;
  }
  const linkDir = path.join(dir, 'node_modules', '@deepseek-ai');
  try {
    fs.mkdirSync(linkDir, { recursive: true });
  } catch {
    return;
  }
  for (const name of entries) {
    if (!name.startsWith('dsh-') && name !== 'cordis' && name !== 'schemastery') continue;
    const target = path.join(sourceModules, name);
    const link = path.join(linkDir, name);
    try {
      if (fs.existsSync(link)) continue;
      fs.symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir');
    } catch {
      /* 已存在或平台不支持符号链接时忽略 */
    }
  }
}

function readManagedPackageJson(): any {
  return readJsonFile(path.join(dshPluginsDir(), 'package.json')) ?? {};
}

export function installedManagedPlugins(): string[] {
  const deps = readManagedPackageJson()?.dependencies;
  return deps && typeof deps === 'object' ? Object.keys(deps) : [];
}

/** 读取插件清单（保留 enabled 状态；坏文件按空清单处理） */
export function readDshPluginConfigFile(file = dshPluginConfigPath()): DshPluginSpec[] {
  const parsed = readJsonFile(file);
  if (!Array.isArray(parsed)) return [];
  const out: DshPluginSpec[] = [];
  for (const entry of parsed) {
    if (!entry || typeof entry.package !== 'string' || !entry.package.trim()) continue;
    out.push({
      package: entry.package.trim(),
      ...(entry.config !== undefined ? { config: entry.config } : {}),
      enabled: entry.enabled !== false,
    });
  }
  return out;
}

export function writeDshPluginConfigFile(specs: DshPluginSpec[], file = dshPluginConfigPath()): void {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const clean = specs.map((s) => ({
    package: s.package,
    ...(s.config !== undefined ? { config: s.config } : {}),
    enabled: s.enabled !== false,
  }));
  fs.writeFileSync(file, JSON.stringify(clean, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    /* 非 POSIX 平台忽略 */
  }
}

function envPluginNames(): string[] {
  return (process.env.DSH_PLUGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * 读取当前生效的插件清单。
 * - DSH_PLUGINS 环境变量存在时优先，且完全忽略配置文件（保持旧行为）；
 * - 默认只返回启用项，includeDisabled=true 时返回全部配置项。
 */
export function readDshPluginSpecs(opts?: {
  includeDisabled?: boolean;
  configFile?: string;
}): DshPluginSpec[] {
  const fromEnv = envPluginNames();
  let specs: DshPluginSpec[];
  if (fromEnv.length > 0) {
    specs = fromEnv.map((pkg) => ({ package: pkg, enabled: true }));
  } else {
    specs = readDshPluginConfigFile(opts?.configFile);
  }
  return opts?.includeDisabled ? specs : specs.filter((s) => s.enabled !== false);
}

function findPackageJson(startDir: string): { root: string; json: any } | null {
  let dir = startDir;
  for (let i = 0; i < 10; i++) {
    const json = readJsonFile(path.join(dir, 'package.json'));
    if (json && typeof json.name === 'string') return { root: dir, json };
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/** 解析插件入口模块：优先受管理插件目录，其次 HotWave 自身 node_modules */
export function resolveDshPluginModule(specPackage: string): ResolvedPluginModule | null {
  const bases: Array<{ base: string; source: 'managed' | 'hotwave' }> = [
    { base: path.join(dshPluginsDir(), 'package.json'), source: 'managed' },
    { base: path.join(packageRoot, 'package.json'), source: 'hotwave' },
  ];
  for (const { base, source } of bases) {
    try {
      const req = createRequire(base);
      const modulePath = req.resolve(specPackage);
      const pkg = findPackageJson(path.dirname(modulePath));
      return {
        modulePath,
        packageRoot: pkg?.root ?? path.dirname(modulePath),
        packageJson: pkg?.json ?? {},
        source,
      };
    } catch {
      /* 继续尝试下一个解析根 */
    }
  }
  return null;
}

function readManagedPackageManifest(specPackage: string): { root: string; json: any } | null {
  const dir = path.join(dshPluginsDir(), 'node_modules', ...specPackage.split('/'));
  const json = readJsonFile(path.join(dir, 'package.json'));
  return json && typeof json.name === 'string' ? { root: dir, json } : null;
}

function readDependencyVersion(name: string): string | null {
  const candidates: string[] = [];
  try {
    candidates.push(createRequire(import.meta.url).resolve(`${name}/package.json`));
  } catch {
    /* 包未导出 package.json 时回退到 node_modules 路径 */
  }
  candidates.push(path.join(packageRoot, 'node_modules', ...name.split('/'), 'package.json'));
  for (const file of candidates) {
    const json = readJsonFile(file);
    if (json?.version) return String(json.version);
  }
  return null;
}

// ============== 轻量 semver 范围判断（避免引入额外依赖） ==============

type SemVer = { major: number; minor: number; patch: number; pre: string[] };

function parseSemver(input: string): SemVer | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/.exec(String(input).trim());
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    pre: m[4] ? m[4].split('.') : [],
  };
}

function compareIdentifier(a: string, b: string): number {
  const an = /^\d+$/.test(a);
  const bn = /^\d+$/.test(b);
  if (an && bn) return Number(a) - Number(b);
  if (an) return -1;
  if (bn) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareSemver(a: SemVer, b: SemVer): number {
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  if (a.patch !== b.patch) return a.patch - b.patch;
  if (a.pre.length === 0 && b.pre.length === 0) return 0;
  if (a.pre.length === 0) return 1;
  if (b.pre.length === 0) return -1;
  const len = Math.max(a.pre.length, b.pre.length);
  for (let i = 0; i < len; i++) {
    if (a.pre[i] === undefined) return -1;
    if (b.pre[i] === undefined) return 1;
    const c = compareIdentifier(a.pre[i], b.pre[i]);
    if (c !== 0) return c;
  }
  return 0;
}

function satisfiesComparator(v: SemVer, comp: string): boolean {
  if (!comp || comp === '*' || comp === 'x' || comp === 'X') return true;
  const m = /^(>=|<=|>|<|=|\^|~)?\s*(.+)$/.exec(comp.trim());
  if (!m) return true;
  const op = m[1] ?? '';
  const rest = m[2].trim();

  // x-range / 部分版本（如 4.x、4.1）
  const parts = rest.split('.');
  if (parts.some((p) => p === 'x' || p === 'X' || p === '*')) {
    const nums = parts.map((p) => (p === 'x' || p === 'X' || p === '*' ? null : Number(p)));
    if (nums[0] != null && v.major !== nums[0]) return false;
    if (nums[1] != null && v.minor !== nums[1]) return false;
    if (nums[2] != null && v.patch !== nums[2]) return false;
    return true;
  }

  const base = parseSemver(rest);
  if (!base) return true;
  const cmp = compareSemver(v, base);
  switch (op) {
    case '>=':
      return cmp >= 0;
    case '<=':
      return cmp <= 0;
    case '>':
      return cmp > 0;
    case '<':
      return cmp < 0;
    case '=':
      return cmp === 0;
    case '^':
      if (cmp < 0) return false;
      if (base.major > 0) return v.major === base.major;
      if (base.minor > 0) return v.major === 0 && v.minor === base.minor;
      return v.major === 0 && v.minor === 0 && v.patch === base.patch;
    case '~':
      if (cmp < 0) return false;
      return v.major === base.major && v.minor === base.minor;
    default:
      return cmp === 0;
  }
}

/** 判断 version 是否满足常见的 semver 范围写法；无法解析的输入按“满足”处理 */
export function satisfiesVersion(version: string, range: string): boolean {
  const v = parseSemver(version);
  if (!v) return true;
  const alternatives = String(range)
    .split('||')
    .map((s) => s.trim())
    .filter(Boolean);
  if (alternatives.length === 0) return true;
  return alternatives.some((part) =>
    part
      .split(/\s+/)
      .filter(Boolean)
      .every((comp) => satisfiesComparator(v, comp)),
  );
}

/** 检查插件包是否适合当前 HotWave 的简单宿主工具插件兼容层 */
export function inspectDshPlugin(specPackage: string): PluginInspection {
  const result: PluginInspection = {
    package: specPackage,
    installed: false,
    version: null,
    entry: null,
    packageRoot: null,
    source: null,
    bundlePatch: null,
    warnings: [],
    errors: [],
  };

  const resolved = resolveDshPluginModule(specPackage);
  if (!resolved) {
    const manifest = readManagedPackageManifest(specPackage);
    if (manifest) {
      result.installed = true;
      result.version = manifest.json.version ?? null;
      result.packageRoot = manifest.root;
      result.source = 'managed';
      const bundle = manifest.json?.dsh?.bundle?.patch;
      if (typeof bundle === 'string' && bundle.trim()) {
        result.bundlePatch = bundle;
        result.errors.push(
          `该插件是 DSH Bundle（dsh.bundle.patch=${bundle}），当前仅支持导出包入口的简单宿主工具插件`,
        );
      } else {
        result.errors.push('插件包缺少可加载的入口（exports/main），当前仅支持简单宿主工具插件');
      }
    } else {
      result.errors.push('未安装或无法解析插件入口：' + specPackage);
    }
    return result;
  }

  result.installed = true;
  result.entry = resolved.modulePath;
  result.packageRoot = resolved.packageRoot;
  result.source = resolved.source;
  const pkg = resolved.packageJson ?? {};
  result.version = typeof pkg.version === 'string' ? pkg.version : null;

  const bundle = pkg?.dsh?.bundle?.patch;
  if (typeof bundle === 'string' && bundle.trim()) {
    result.bundlePatch = bundle;
    result.warnings.push(
      `检测到 dsh.bundle.patch（${bundle}）：当前仅加载包入口 exports，不应用 cordis.patch.yml 中的配置/插件行`,
    );
  }

  const peer = pkg?.peerDependencies ?? {};
  const cordisVersion = readDependencyVersion('@deepseek-ai/cordis');
  const toolsVersion = readDependencyVersion('@deepseek-ai/dsh-tools');
  const checks: Array<[string, string | null]> = [
    ['@deepseek-ai/cordis', cordisVersion],
    ['@deepseek-ai/dsh-tools', toolsVersion],
  ];
  for (const [dep, current] of checks) {
    const range = peer[dep];
    if (range && current && !satisfiesVersion(current, String(range))) {
      result.warnings.push(`peerDependencies ${dep} 要求 ${range}，当前内置 ${current}，可能不兼容`);
    }
  }

  const enginesDsh = pkg?.engines?.dsh;
  if (enginesDsh && toolsVersion && !satisfiesVersion(toolsVersion, String(enginesDsh))) {
    result.warnings.push(`engines.dsh 要求 ${enginesDsh}，当前内置 DSH 工具版本 ${toolsVersion}，可能不兼容`);
  }

  const extraPeers = Object.keys(peer).filter(
    (name) =>
      name.startsWith('@deepseek-ai/') &&
      name !== '@deepseek-ai/cordis' &&
      name !== '@deepseek-ai/dsh-tools',
  );
  if (extraPeers.length) {
    result.warnings.push(
      '插件声明了额外 DSH 依赖：' +
        extraPeers.join(', ') +
        '；简单宿主工具插件通常只需 tools/systemPrompt 服务，若缺少对应服务可能加载失败',
    );
  }

  return result;
}

// ============== 安装 / 卸载 / 启用 / 列表 ==============

function looksLikeLocalPath(input: string): boolean {
  return (
    input.startsWith('.') ||
    input.startsWith('/') ||
    input.startsWith('~') ||
    input.startsWith('file:') ||
    /^[A-Za-z]:[\\/]/.test(input)
  );
}

/** 从 npm 包名或本地目录/包描述中解析包名（不含版本范围） */
export function packageNameFromInput(input: string): string | null {
  const trimmed = String(input || '').trim();
  if (!trimmed) return null;

  if (looksLikeLocalPath(trimmed)) {
    try {
      const p = path.resolve(expandHome(trimmed.replace(/^file:/, '')));
      const stat = fs.statSync(p);
      const dir = stat.isDirectory() ? p : path.dirname(p);
      const pkg = readJsonFile(path.join(dir, 'package.json'));
      return typeof pkg?.name === 'string' ? pkg.name : null;
    } catch {
      return null;
    }
  }

  if (trimmed.startsWith('@')) {
    const slash = trimmed.indexOf('/');
    if (slash < 0) return trimmed;
    const at = trimmed.indexOf('@', slash);
    return at > 0 ? trimmed.slice(0, at) : trimmed;
  }
  const at = trimmed.indexOf('@');
  return at > 0 ? trimmed.slice(0, at) : trimmed;
}

function runNpm(args: string[]): number {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const res = spawnSync(npm, args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (res.error) {
    console.error('[plugin] 无法执行 npm：' + res.error.message);
    return 1;
  }
  return typeof res.status === 'number' ? res.status : 1;
}

function upsertPluginConfig(packageName: string, enabled: boolean): void {
  const specs = readDshPluginConfigFile();
  const existing = specs.find((s) => s.package === packageName);
  if (existing) existing.enabled = enabled;
  else specs.push({ package: packageName, enabled });
  writeDshPluginConfigFile(specs);
}

/** 安装插件到受管理目录，成功后写入清单并启用 */
export function installDshPlugin(input: string): PluginInstallResult {
  const registry = pluginRegistry();
  const dir = ensurePluginsDir();
  ensureCompatPeerLinks();
  // --install-links：本地目录安装时复制进 node_modules，而不是留一个指向外部的符号链接
  const code = runNpm([
    'install',
    '--prefix',
    dir,
    '--install-links',
    '--registry=' + registry,
    '--save',
    input,
  ]);
  if (code !== 0) {
    return {
      ok: false,
      packageName: packageNameFromInput(input),
      registry,
      warnings: [],
      errors: ['npm install 失败'],
      code,
    };
  }

  let packageName = packageNameFromInput(input);
  if (!packageName) {
    const before = new Set<string>();
    const after = installedManagedPlugins();
    packageName = after.find((n) => !before.has(n)) ?? after[after.length - 1] ?? null;
  }
  if (!packageName) {
    return {
      ok: false,
      packageName: null,
      registry,
      warnings: [],
      errors: ['npm install 完成，但无法确定插件包名'],
      code: 0,
    };
  }

  ensureCompatPeerLinks();
  const inspection = inspectDshPlugin(packageName);
  const errors = [...inspection.errors];
  if (errors.length === 0) {
    upsertPluginConfig(packageName, true);
  }
  return {
    ok: errors.length === 0,
    packageName,
    registry,
    warnings: inspection.warnings,
    errors,
    code: 0,
  };
}

export function uninstallDshPlugin(packageName: string): number {
  const dir = ensurePluginsDir();
  const code = runNpm(['uninstall', '--prefix', dir, '--save', packageName]);
  const specs = readDshPluginConfigFile().filter((s) => s.package !== packageName);
  writeDshPluginConfigFile(specs);
  return code;
}

export function setDshPluginEnabled(packageName: string, enabled: boolean): void {
  upsertPluginConfig(packageName, enabled);
}

/** 列出配置项 + 受管理目录中已安装的插件，并附带兼容性检查结果 */
export function listDshPlugins(): PluginListItem[] {
  const envNames = envPluginNames();
  const configSpecs = readDshPluginConfigFile();
  const names = new Set<string>([
    ...configSpecs.map((s) => s.package),
    ...envNames,
    ...installedManagedPlugins(),
  ]);
  return [...names].sort().map((name) => {
    const spec = configSpecs.find((s) => s.package === name);
    const enabled = envNames.length > 0 ? envNames.includes(name) : spec ? spec.enabled !== false : false;
    const info = inspectDshPlugin(name);
    return {
      package: name,
      enabled,
      installed: info.installed,
      version: info.version,
      entry: info.entry,
      source: info.source,
      warnings: info.warnings,
      errors: info.errors,
    };
  });
}
