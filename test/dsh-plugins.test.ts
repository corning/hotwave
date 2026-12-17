import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// 测试隔离：所有路径断言必须在设置 HOTWAVE_HOME 后动态 import 模块（paths 有缓存但按 home 失效）
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'hotwave-dsh-plugins-'));
process.env.HOTWAVE_HOME = home;
delete process.env.DSH_PLUGINS;
delete process.env.DSH_PLUGIN_CONFIG;

const mod = await import('../src/common/dsh-plugins.js');
const { hotwavePaths, ensureHotwaveHome } = await import('../src/common/paths.js');

const managedDir = path.join(home, 'plugins');
const configFile = path.join(home, 'config', 'dsh-plugins.json');

function writeFakePlugin(name: string, pkg: Record<string, unknown>, files: Record<string, string> = {}) {
  mod.ensurePluginsDir();
  const dir = path.join(managedDir, 'node_modules', ...name.split('/'));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name, version: '1.0.0', ...pkg }, null, 2));
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), content);
  }
  const pkgFile = path.join(managedDir, 'package.json');
  const current = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
  current.dependencies = { ...(current.dependencies ?? {}), [name]: '1.0.0' };
  fs.writeFileSync(pkgFile, JSON.stringify(current, null, 2));
}

test('受管理插件目录位于 HOTWAVE_HOME/plugins', () => {
  process.env.HOTWAVE_HOME = home;
  ensureHotwaveHome({ quiet: true });
  mod.ensurePluginsDir();
  assert.equal(hotwavePaths().plugins, managedDir);
  assert.equal(mod.dshPluginsDir(), managedDir);
  assert.ok(fs.existsSync(managedDir));
});

test('版本范围判断支持常见写法', () => {
  assert.equal(mod.satisfiesVersion('0.2.3', '^0.2.2'), true);
  assert.equal(mod.satisfiesVersion('0.2.2-rc.1', '^0.2.2'), false);
  assert.equal(mod.satisfiesVersion('0.2.2-rc.1', '0.2.2-rc.1'), true);
  assert.equal(mod.satisfiesVersion('0.3.0-rc.2', '0.2.2-rc.1'), false);
  assert.equal(mod.satisfiesVersion('4.1.0', '^4.1.0'), true);
  assert.equal(mod.satisfiesVersion('4.1.0', '~4.2.0'), false);
  assert.equal(mod.satisfiesVersion('3.19.0', '>=3.10.0'), true);
  assert.equal(mod.satisfiesVersion('1.2.3', '1.x'), true);
});

test('包名解析支持包名、版本后缀、scope 与本地目录', () => {
  assert.equal(mod.packageNameFromInput('dsh-tool-web@0.3.0'), 'dsh-tool-web');
  assert.equal(mod.packageNameFromInput('@deepseek-ai/dsh-tool-web@0.3.0'), '@deepseek-ai/dsh-tool-web');
  assert.equal(mod.packageNameFromInput('@scope/pkg'), '@scope/pkg');
  const localDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hotwave-local-pkg-'));
  fs.writeFileSync(path.join(localDir, 'package.json'), JSON.stringify({ name: 'local-plugin' }));
  assert.equal(mod.packageNameFromInput(localDir), 'local-plugin');
  assert.equal(mod.packageNameFromInput('./not-exists-dir'), null);
});

test('清单文件读写保留 enabled 与 config', () => {
  fs.mkdirSync(path.dirname(configFile), { recursive: true });
  fs.writeFileSync(
    configFile,
    JSON.stringify([
      { package: 'pkg-a', enabled: true, config: { x: 1 } },
      { package: 'pkg-b', enabled: false },
    ]),
  );
  const all = mod.readDshPluginSpecs({ includeDisabled: true });
  assert.equal(all.length, 2);
  assert.equal(all[1].enabled, false);
  const enabled = mod.readDshPluginSpecs();
  assert.deepEqual(enabled.map((s: any) => s.package), ['pkg-a']);
  assert.deepEqual(enabled[0].config, { x: 1 });

  mod.setDshPluginEnabled('pkg-b', true);
  assert.deepEqual(
    mod.readDshPluginSpecs().map((s: any) => s.package),
    ['pkg-a', 'pkg-b'],
  );
});

test('解析受管理目录中的插件入口，识别 Bundle 与不兼容 peer 依赖', () => {
  fs.mkdirSync(path.dirname(configFile), { recursive: true });
  fs.writeFileSync(configFile, '[]');
  writeFakePlugin(
    'hotwave-test-ok',
    { main: 'index.js', peerDependencies: { '@deepseek-ai/dsh-tools': '0.2.2-rc.1' } },
    { 'index.js': 'export function apply() {}\n' },
  );
  writeFakePlugin(
    'hotwave-test-bundle',
    {
      main: 'index.js',
      dsh: { bundle: { patch: './cordis.patch.yml' } },
      peerDependencies: { '@deepseek-ai/dsh-tools': '0.3.0-rc.2', '@deepseek-ai/dsh-web': '0.3.0-rc.2' },
    },
    { 'index.js': 'export function apply() {}\n', 'cordis.patch.yml': '- insert: []\n' },
  );

  const ok = mod.inspectDshPlugin('hotwave-test-ok');
  assert.equal(ok.installed, true);
  assert.equal(ok.source, 'managed');
  assert.ok(ok.entry?.endsWith(path.join('hotwave-test-ok', 'index.js')));
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.warnings, []);

  const bundle = mod.inspectDshPlugin('hotwave-test-bundle');
  assert.equal(bundle.bundlePatch, './cordis.patch.yml');
  assert.ok(bundle.warnings.some((w: string) => w.includes('dsh.bundle.patch')));
  assert.ok(bundle.warnings.some((w: string) => w.includes('0.3.0-rc.2')));
  assert.ok(bundle.warnings.some((w: string) => w.includes('@deepseek-ai/dsh-web')));

  const missing = mod.inspectDshPlugin('no-such-plugin');
  assert.equal(missing.installed, false);
  assert.ok(missing.errors.some((e: string) => e.includes('未安装')));

  const rows = mod.listDshPlugins();
  assert.ok(rows.some((r: any) => r.package === 'hotwave-test-ok' && r.installed && r.enabled === false));
});

test('DSH_PLUGINS 环境变量优先于配置文件', () => {
  process.env.DSH_PLUGINS = 'env-a, env-b';
  assert.deepEqual(
    mod.readDshPluginSpecs().map((s: any) => s.package),
    ['env-a', 'env-b'],
  );
  delete process.env.DSH_PLUGINS;
});
