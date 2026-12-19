<template>
  <div class="view">
    <div class="view-scroll">
      <div class="view-inner">
        <div class="view-head">
          <div>
            <h1>设置</h1>
            <p>参考 DeepSeek Harness 的分类设置：桌面端连接、HotWave 运行时与 <code>.env</code> 参数。</p>
          </div>
        </div>

        <div class="settings-layout">
          <nav class="settings-nav">
            <div v-for="g in sectionGroups" :key="g.label" class="settings-nav-group">
              <div class="settings-nav-label">{{ g.label }}</div>
              <button
                v-for="item in g.items"
                :key="item.id"
                class="settings-nav-item"
                :class="{ active: section === item.id }"
                @click="section = item.id"
              >
                <AppIcon :name="item.icon" :size="15" />
                <span>{{ item.label }}</span>
              </button>
            </div>
          </nav>

          <div class="settings-content">
            <!-- ========== 桌面端 ========== -->
            <template v-if="section === 'desktop'">
              <div class="settings-head">
                <div>
                  <h2>桌面端</h2>
                  <p>桌面端自身连接 HotWave 运行时的地址与管理员 Token（覆盖 <code>~/.hotwave/.env</code> 中的对应值）。</p>
                </div>
              </div>

              <div class="card">
                <div class="card-title">运行时连接</div>
                <div class="form-grid">
                  <div class="field">
                    <label>运行时地址</label>
                    <input
                      v-model="baseUrl"
                      class="input"
                      placeholder="http://127.0.0.1:8791"
                      spellcheck="false"
                    />
                    <span class="muted" style="font-size: 12px">
                      默认读取 <code>~/.hotwave/.env</code> 中的监听地址；远程主机（Tailscale）可在此覆盖。
                    </span>
                  </div>
                  <div class="field">
                    <label>管理员 Token（可选）</label>
                    <input
                      v-model="token"
                      class="input"
                      type="password"
                      :placeholder="store.config.hasToken ? '已配置，留空保持不变' : '未配置'"
                      spellcheck="false"
                      autocomplete="off"
                    />
                    <span class="muted" style="font-size: 12px">
                      Token 仅保存在 Rust 侧与 <code>~/.hotwave/desktop.json</code>（0600），不会进入 WebView。
                      留空表示不修改；本机回环连接通常无需手动填写。
                    </span>
                  </div>
                  <div style="display: flex; gap: 8px; align-items: center">
                    <button class="btn primary" :disabled="saving" @click="save">
                      {{ saving ? '保存中…' : '保存并连接' }}
                    </button>
                    <button class="btn" :disabled="testing" @click="testConnection">
                      {{ testing ? '检测中…' : '测试连接' }}
                    </button>
                    <button v-if="store.config.hasToken" class="btn ghost" :disabled="saving" @click="clearToken">
                      清除 Token
                    </button>
                  </div>
                  <div v-if="message" class="alert" :class="{ error: messageIsError }">{{ message }}</div>
                </div>
              </div>

              <div class="card">
                <div class="card-title">HotWave 运行时</div>
                <div class="kv">
                  <div class="k">安装状态</div>
                  <div class="v">
                    <span
                      class="status-dot"
                      :class="store.runtimeEnv ? (store.runtimeEnv.installed ? 'online' : 'offline') : ''"
                      style="display: inline-block; margin-right: 6px"
                    ></span>
                    {{
                      store.runtimeEnv
                        ? store.runtimeEnv.installed
                          ? '已安装'
                          : '未安装'
                        : isTauri
                          ? '未检测'
                          : '浏览器预览'
                    }}
                    <span v-if="store.runtimeInstall.state === 'installing'" class="muted"> · 正在安装…</span>
                  </div>
                  <div class="k">hotwave 命令</div>
                  <div class="v mono">{{ store.runtimeEnv?.cliPath || '未找到' }}</div>
                  <div class="k">数据目录</div>
                  <div class="v mono">
                    {{ store.runtimeEnv?.home || store.config.home }}
                    <span v-if="store.runtimeEnv?.homeExists" class="muted">（存在）</span>
                  </div>
                  <div class="k">当前版本</div>
                  <div class="v mono">{{ store.runtimeEnv?.version ? 'v' + store.runtimeEnv.version : '未知' }}</div>
                  <div class="k">运行中版本</div>
                  <div class="v mono">
                    {{ store.health?.version ? 'v' + store.health.version : '未运行' }}
                    <span v-if="runtimeVersionMismatch" class="tag warn" style="margin-left: 6px">与 CLI 不一致</span>
                  </div>
                  <div class="k">最新版本</div>
                  <div class="v mono">
                    {{ store.runtimeEnv?.latestVersion ? 'v' + store.runtimeEnv.latestVersion : '未知' }}
                    <span v-if="store.runtimeEnv?.updateAvailable" class="tag warn" style="margin-left: 6px">有新版本</span>
                    <span v-else-if="store.runtimeEnv?.installed && store.runtimeEnv?.version" class="tag success" style="margin-left: 6px">已是最新</span>
                  </div>
                  <div class="k">Node.js</div>
                  <div class="v mono">
                    {{ store.runtimeEnv?.nodeVersion || '未找到' }}
                    <span
                      v-if="store.runtimeEnv && store.runtimeEnv.nodeSupported === false"
                      class="tag warn"
                      style="margin-left: 6px"
                    >
                      需要 Node.js 22.12+
                    </span>
                  </div>
                  <div class="k">npm</div>
                  <div class="v mono">{{ store.runtimeEnv?.npmPath || '未找到' }}</div>
                  <div class="k">OCR（实盘验证码）</div>
                  <div class="v">
                    <span
                      class="status-dot"
                      :class="ocrStatus ? (ocrStatus.ready ? 'online' : 'offline') : ''"
                      style="display: inline-block; margin-right: 6px"
                    ></span>
                    {{
                      !store.online
                        ? '运行时未连接'
                        : ocrStatus
                          ? ocrStatus.install?.state === 'checking' || ocrStatus.install?.state === 'installing'
                            ? '正在检测…'
                            : ocrStatus.ready
                              ? '已就绪'
                              : '检测失败'
                          : '未检测'
                    }}
                    <span v-if="ocrStatus?.ddddocr && ocrStatus.ddddocr !== 'missing'" class="muted">
                      · ddddocr-node {{ ocrStatus.ddddocr }}
                    </span>
                    <span v-if="ocrStatus?.node" class="muted mono" style="margin-left: 6px">· Node {{ ocrStatus.node }}</span>
                  </div>
                </div>
                <div v-if="ocrStatus && !ocrStatus.ready" class="muted" style="font-size: 12px; margin-top: 8px">
                  查询实盘账户需要 OCR 识别验证码。OCR 已随 hotwave 内置（ddddocr-node），无需安装 Python；
                  若自检失败，请重新安装或更新 HotWave，或点击下方按钮重新检测。
                </div>
                <div v-if="ocrStatus?.install?.detail" class="muted" style="font-size: 12px; margin-top: 4px">
                  {{ ocrStatus.install.detail }}
                </div>
                <div style="display: flex; gap: 8px; margin-top: 8px">
                  <button
                    class="btn small"
                    :disabled="!store.online || ocrRefreshing"
                    @click="recheckOcr"
                  >
                    {{ ocrRefreshing ? '检测中…' : '检测 OCR' }}
                  </button>
                </div>
                <div style="display: flex; gap: 8px; margin-top: 12px">
                  <button
                    class="btn"
                    :disabled="
                      !isTauri ||
                      store.runtimeInstall.state === 'checking' ||
                      store.runtimeInstall.state === 'installing'
                    "
                    @click="refreshEnv"
                  >
                    {{ store.runtimeInstall.state === 'checking' ? '检测中…' : '检测' }}
                  </button>
                  <button
                    class="btn"
                    :disabled="!isTauri || store.runtimeInstall.state === 'installing'"
                    @click="doRestart"
                  >
                    <AppIcon name="refresh" :size="13" />重启运行时
                  </button>
                  <button
                    v-if="!store.runtimeEnv?.installed || store.runtimeEnv?.updateAvailable"
                    class="btn primary"
                    :disabled="!isTauri || store.runtimeInstall.state === 'installing'"
                    @click="doInstall"
                  >
                    {{
                      store.runtimeInstall.state === 'installing'
                        ? store.runtimeEnv?.updateAvailable
                          ? '更新中…'
                          : '安装中…'
                        : store.runtimeEnv?.updateAvailable
                          ? '更新 HotWave'
                          : '安装 HotWave'
                    }}
                  </button>
                </div>
                <div v-if="runtimeVersionMismatch" class="muted" style="font-size: 12px; margin-top: 8px">
                  正在运行的运行时 v{{ store.health.version }} 与已安装 CLI v{{ store.runtimeEnv.version }} 不一致，
                  点击「重启运行时」或重新打开桌面端即可加载新版本。
                </div>
                <div
                  v-if="store.runtimeEnv && store.runtimeEnv.nodeSupported === false"
                  class="muted"
                  style="font-size: 12px; margin-top: 8px"
                >
                  当前 Node.js {{ store.runtimeEnv.nodeVersion || '' }} 低于 HotWave 要求的 22.12；
                  请安装 Node.js 22 LTS（或使用 nvm use 22）后重新打开桌面端，否则本地运行时无法启动。
                </div>
                <div v-if="store.runtimeInstall.message" class="muted" style="font-size: 12px; margin-top: 8px">
                  {{ store.runtimeInstall.message }}
                </div>
                <div class="muted" style="font-size: 12px; margin-top: 6px">
                  未检测到 HotWave 时自动安装；已安装但不是最新版本时自动更新（<code>npm install -g hotwave@latest --registry=https://registry.npmmirror.com</code>，使用国内 npm 镜像，需要 Node.js 22.12+ 与网络）。Windows 安装器在安装阶段会直接安装/更新到最新版。
                  未配置远程服务器地址（运行时地址为本机回环）且本地运行时未启动时，桌面端启动会自动执行 <code>hotwave start</code> 并连接。
                </div>
              </div>
            </template>

            <!-- ========== 外观 ========== -->
            <template v-else-if="section === 'appearance'">
              <div class="settings-head">
                <div>
                  <h2>外观</h2>
                  <p>主题偏好保存在本地，与 DeepSeek Harness 类似提供浅色 / 深色 / 跟随系统。</p>
                </div>
              </div>
              <div class="card">
                <div class="card-title">主题</div>
                <div class="theme-cards">
                  <button
                    v-for="t in themes"
                    :key="t.id"
                    class="theme-card"
                    :class="{ active: store.theme === t.id }"
                    @click="setTheme(t.id)"
                  >
                    <span class="theme-swatch" :class="t.id">
                      <i></i><i></i>
                    </span>
                    {{ t.label }}
                  </button>
                </div>
              </div>
            </template>

            <!-- ========== .env 分组 ========== -->
            <template v-else-if="currentEnvGroup">
              <div class="settings-head">
                <div>
                  <h2>{{ currentEnvGroup }}</h2>
                  <p>
                    对应 HotWave <code>.env</code> 参数，修改会立即写入
                    <code>{{ envView?.file || (isTauri ? store.config.home + '/.env' : '~/.hotwave/.env') }}</code>；
                    保存后 1.2 秒内无新修改且运行时在线时会自动重启运行时使新配置生效（也可点击「重启运行时」）。
                    敏感项不会回显，留空表示保持不变。
                  </p>
                </div>
                <button
                  class="btn ghost small"
                  :disabled="!isTauri || store.runtimeInstall.state === 'installing'"
                  @click="doRestart"
                >
                  <AppIcon name="refresh" :size="13" />重启运行时
                </button>
                <button class="btn ghost small" @click="reloadEnv">
                  重新读取
                </button>
              </div>

              <div v-if="!isTauri" class="alert">浏览器预览模式只读；请在桌面端中编辑 .env 参数。</div>
              <div v-else-if="envView && !envView.exists" class="alert">
                还没有 .env 文件，首次保存时会自动创建；未设置的项在运行时使用默认值。
              </div>
              <div v-if="store.runtimeInstall.state === 'installing'" class="alert">
                {{ store.runtimeInstall.message }}
              </div>
              <div v-else-if="store.runtimeRestartPending" class="alert">
                {{
                  store.online
                    ? '配置已保存，即将自动重启运行时以生效…'
                    : '配置已保存；运行时当前不可达，点击「重启运行时」启动/重启后生效。'
                }}
              </div>
              <div v-else-if="store.runtimeInstall.state === 'error'" class="alert error">
                {{ store.runtimeInstall.message }}
              </div>

              <div v-for="sub in currentSubgroups" :key="sub.title" class="settings-sub">
                <div v-if="sub.title" class="settings-subhead">{{ sub.title }}</div>
                <div class="settings-card">
                  <div v-for="spec in sub.specs" :key="spec.key" class="settings-row">
                    <div class="settings-row-head">
                      <div>
                        <div class="settings-row-title">{{ spec.doc }}</div>
                        <div class="settings-row-desc">
                          <span class="code-inline">{{ spec.key }}</span>
                          <template v-if="spec.default"> · 默认 {{ spec.default }}</template>
                          <template v-if="spec.enumValues"> · 可选 {{ spec.enumValues.join(' / ') }}</template>
                          <template v-if="spec.min !== undefined || spec.max !== undefined">
                            · 范围 {{ spec.min ?? '-∞' }} ~ {{ spec.max ?? '+∞' }}
                          </template>
                          <span
                            v-if="spec.kind === 'secret' && isSet(spec.key)"
                            class="tag success"
                            style="margin-left: 6px"
                          >已设置</span>
                          <span
                            v-else-if="!isSet(spec.key) && spec.default"
                            class="tag"
                            style="margin-left: 6px"
                          >使用默认</span>
                        </div>
                      </div>
                      <div class="settings-row-control">
                        <span v-if="savingKey === spec.key" class="spinner" style="width: 12px; height: 12px"></span>

                        <button
                          v-if="spec.kind === 'bool'"
                          class="switch"
                          :class="{ on: drafts[spec.key] === 'true' }"
                          :disabled="!isTauri || savingKey === spec.key"
                          :aria-label="spec.doc"
                          @click="toggleBool(spec)"
                        >
                          <span class="knob"></span>
                        </button>

                        <select
                          v-else-if="spec.kind === 'enum'"
                          v-model="drafts[spec.key]"
                          class="input control-input"
                          :disabled="!isTauri || savingKey === spec.key"
                          @change="commit(spec)"
                        >
                          <option v-for="v in spec.enumValues" :key="v" :value="v">{{ v }}</option>
                        </select>

                        <input
                          v-else-if="spec.kind === 'int' || spec.kind === 'number'"
                          v-model="drafts[spec.key]"
                          type="number"
                          class="input control-input num"
                          :min="spec.min"
                          :max="spec.max"
                          :step="spec.kind === 'int' ? 1 : 'any'"
                          :placeholder="placeholderFor(spec)"
                          :disabled="!isTauri || savingKey === spec.key"
                          @change="commit(spec)"
                        />

                        <input
                          v-else
                          v-model="drafts[spec.key]"
                          class="input control-input"
                          :type="spec.kind === 'secret' ? 'password' : 'text'"
                          :placeholder="placeholderFor(spec)"
                          :disabled="!isTauri || savingKey === spec.key"
                          :autocomplete="spec.kind === 'secret' ? 'new-password' : 'off'"
                          spellcheck="false"
                          @change="commit(spec)"
                        />

                        <button
                          v-if="isSet(spec.key)"
                          class="btn ghost small"
                          title="取消设置（注释掉该行，保留可恢复）"
                          :disabled="!isTauri || savingKey === spec.key"
                          @click="unsetKey(spec)"
                        >
                          取消设置
                        </button>
                      </div>
                    </div>
                    <div v-if="errors[spec.key]" class="settings-row-error">{{ errors[spec.key] }}</div>
                  </div>
                </div>
              </div>
            </template>

            <!-- ========== 关于 ========== -->
            <template v-else-if="section === 'about'">
              <div class="settings-head">
                <div>
                  <h2>关于</h2>
                  <p>版本、运行时连接与桌面端信息。</p>
                </div>
              </div>
              <div class="card">
                <div class="card-title">HotWave Desktop</div>
                <div class="kv">
                  <div class="k">运行时状态</div>
                  <div class="v">
                    <span
                      class="status-dot"
                      :class="store.online ? 'online' : 'offline'"
                      style="display: inline-block; margin-right: 6px"
                    ></span>
                    {{ store.online ? '在线' : '未连接' }}
                    <span v-if="store.health?.version" class="muted"> · v{{ store.health.version }}</span>
                  </div>
                  <div class="k">当前地址</div>
                  <div class="v mono">{{ store.config.baseUrl }}</div>
                  <div class="k">HOTWAVE_HOME</div>
                  <div class="v mono">{{ store.config.home }}</div>
                  <div class="k">Token 来源</div>
                  <div class="v">
                    {{
                      store.config.tokenSource === 'env'
                        ? '~/.hotwave/.env'
                        : store.config.tokenSource === 'override'
                          ? '桌面端覆盖配置'
                          : store.config.tokenSource === 'preview'
                            ? '浏览器预览'
                            : '未配置'
                    }}
                  </div>
                  <div class="k">客户端版本</div>
                  <div class="v">HotWave Desktop 0.2.7</div>
                  <div class="k">界面</div>
                  <div class="v">参考 DeepSeek Harness 桌面端设计，Tauri 2 + Vue 3</div>
                </div>
              </div>
            </template>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import AppIcon from '../components/AppIcon.vue';
import { callRaw, isTauri, readHotwaveEnv, saveConfig, writeHotwaveEnv, type HotwaveEnvView } from '../lib/api';
import { CONFIG_SPECS, configGroupOrder, validateConfigValue, type ConfigSpec } from '../lib/hotwaveConfig';
import { errorText } from '../lib/format';
import {
  checkRuntimeInstall,
  installRuntime,
  refreshRuntime,
  localRuntimeVersionMismatch,
  restartRuntime,
  scheduleRuntimeRestart,
  setTheme,
  store,
  syncRuntimeVersionIfNeeded,
  toast,
} from '../lib/store';

const section = ref<string>('desktop');
const runtimeVersionMismatch = computed(() => localRuntimeVersionMismatch());
const ocrStatus = ref<any | null>(null);
const ocrRefreshing = ref(false);
let ocrPollTimer: ReturnType<typeof setInterval> | null = null;
const themes = [
  { id: 'system' as const, label: '跟随系统' },
  { id: 'light' as const, label: '浅色' },
  { id: 'dark' as const, label: '深色' },
];

const groupIcons: Record<string, string> = {
  模型: 'spark',
  运行时: 'monitor',
  Agent: 'chat',
  交易与风控: 'shield',
  监控: 'monitor',
  心跳: 'history',
  'IM 渠道': 'chat',
  'DSH 插件': 'plus',
};

const envGroups = configGroupOrder();
const sectionGroups = computed(() => [
  {
    label: '常规',
    items: [
      { id: 'desktop', label: '桌面端', icon: 'settings' },
      { id: 'appearance', label: '外观', icon: 'sun' },
    ],
  },
  {
    label: 'HotWave .env',
    items: envGroups.map((g) => ({ id: `env:${g}`, label: g, icon: groupIcons[g] || 'settings' })),
  },
  {
    label: '其他',
    items: [{ id: 'about', label: '关于', icon: 'reports' }],
  },
]);

const currentEnvGroup = computed(() =>
  section.value.startsWith('env:') ? section.value.slice('env:'.length) : '',
);

const currentSubgroups = computed(() => {
  const group = currentEnvGroup.value;
  if (!group) return [];
  const specs = CONFIG_SPECS.filter((s) => s.group === group);
  if (group === 'IM 渠道') {
    const defs: Array<{ title: string; match: (key: string) => boolean }> = [
      { title: '通用', match: (k) => k === 'CHANNELS_ENABLED' || k === 'CHANNELS' },
      { title: 'Telegram', match: (k) => k.startsWith('TELEGRAM_') },
      { title: '飞书', match: (k) => k.startsWith('FEISHU_') },
      { title: '钉钉', match: (k) => k.startsWith('DINGTALK_') },
      { title: '微信', match: (k) => k.startsWith('WECHAT_') },
    ];
    const out = defs
      .map((d) => ({ title: d.title, specs: specs.filter((s) => d.match(s.key)) }))
      .filter((x) => x.specs.length);
    const used = new Set(out.flatMap((x) => x.specs.map((s) => s.key)));
    const rest = specs.filter((s) => !used.has(s.key));
    if (rest.length) out.push({ title: '其他', specs: rest });
    return out;
  }
  return [{ title: '', specs }];
});

// ---------------- HotWave .env ----------------

const envView = ref<HotwaveEnvView | null>(null);
const drafts = reactive<Record<string, string>>({});
const errors = reactive<Record<string, string>>({});
const savingKey = ref('');

function applyDefault(spec: ConfigSpec) {
  if (spec.kind === 'bool') {
    drafts[spec.key] = spec.default === 'true' ? 'true' : 'false';
  } else if (spec.kind === 'enum') {
    drafts[spec.key] = spec.default || spec.enumValues?.[0] || '';
  } else {
    drafts[spec.key] = '';
  }
}

function resetDraft(spec: ConfigSpec) {
  const view = envView.value;
  if (spec.kind === 'secret') {
    drafts[spec.key] = '';
    return;
  }
  if (view && view.setKeys.includes(spec.key)) {
    drafts[spec.key] = view.values[spec.key] ?? '';
  } else {
    applyDefault(spec);
  }
}

function fillDrafts() {
  for (const k of Object.keys(drafts)) delete drafts[k];
  for (const k of Object.keys(errors)) delete errors[k];
  for (const spec of CONFIG_SPECS) resetDraft(spec);
}

function isSet(key: string): boolean {
  return !!envView.value?.setKeys.includes(key);
}

function placeholderFor(spec: ConfigSpec): string {
  if (spec.kind === 'secret') {
    return isSet(spec.key) ? '已设置，留空保持不变' : '未设置';
  }
  if (spec.kind === 'list') {
    return spec.default ? `逗号分隔，默认 ${spec.default}` : '逗号分隔';
  }
  if (spec.kind === 'hhmm') {
    return spec.default ? `HH:MM，默认 ${spec.default}` : 'HH:MM';
  }
  return spec.default ? `默认：${spec.default}` : '未设置';
}

async function reloadEnv() {
  if (!isTauri) {
    envView.value = null;
    fillDrafts();
    return;
  }
  try {
    envView.value = await readHotwaveEnv();
    fillDrafts();
  } catch (e) {
    toast(errorText(e), 'error');
  }
}

function toggleBool(spec: ConfigSpec) {
  if (!isTauri || savingKey.value === spec.key) return;
  drafts[spec.key] = drafts[spec.key] === 'true' ? 'false' : 'true';
  void commit(spec);
}

async function commit(spec: ConfigSpec) {
  if (!isTauri) {
    toast('浏览器预览模式不支持写入 .env', 'error');
    resetDraft(spec);
    return;
  }
  if (savingKey.value) return;
  const raw = String(drafts[spec.key] ?? '');
  // 敏感项留空 = 不修改；取消设置请使用「取消设置」按钮
  if (spec.kind === 'secret' && !raw.trim()) return;

  const result = validateConfigValue(spec, raw);
  if (!result.ok) {
    errors[spec.key] = result.error;
    if (spec.kind === 'bool' || spec.kind === 'enum' || spec.kind === 'int' || spec.kind === 'number') {
      resetDraft(spec);
    }
    return;
  }

  delete errors[spec.key];
  savingKey.value = spec.key;
  try {
    await writeHotwaveEnv({ [spec.key]: result.value }, []);
    await reloadEnv();
    scheduleRuntimeRestart();
    toast(`已保存 ${spec.key}`, 'success', 1500);
  } catch (e) {
    errors[spec.key] = errorText(e);
    resetDraft(spec);
  } finally {
    savingKey.value = '';
  }
}

async function unsetKey(spec: ConfigSpec) {
  if (!isTauri || savingKey.value) return;
  savingKey.value = spec.key;
  try {
    await writeHotwaveEnv({}, [spec.key]);
    await reloadEnv();
    scheduleRuntimeRestart();
    toast(`已取消 ${spec.key}`, 'info', 1500);
  } catch (e) {
    errors[spec.key] = errorText(e);
  } finally {
    savingKey.value = '';
  }
}

// ---------------- 桌面端连接 / 运行时 ----------------

const baseUrl = ref('');
const token = ref('');
const saving = ref(false);
const testing = ref(false);
const message = ref('');
const messageIsError = ref(false);

function showMessage(text: string, isError = false) {
  message.value = text;
  messageIsError.value = isError;
}

async function save() {
  saving.value = true;
  message.value = '';
  try {
    if (!isTauri) throw new Error('浏览器预览模式不支持保存配置，请在桌面端中修改');
    store.config = await saveConfig(baseUrl.value.trim(), token.value ? token.value.trim() : null);
    token.value = '';
    await refreshRuntime();
    if (store.online) {
      showMessage('已保存，运行时连接正常');
      toast('连接成功', 'success');
    } else {
      showMessage('已保存，但无法连接运行时，请检查地址与主机是否已启动', true);
    }
  } catch (e) {
    showMessage(errorText(e), true);
  } finally {
    saving.value = false;
  }
}

async function clearToken() {
  saving.value = true;
  message.value = '';
  try {
    if (!isTauri) throw new Error('浏览器预览模式不支持修改配置');
    store.config = await saveConfig(baseUrl.value.trim(), '');
    token.value = '';
    await refreshRuntime();
    showMessage('已清除桌面端保存的 Token');
  } catch (e) {
    showMessage(errorText(e), true);
  } finally {
    saving.value = false;
  }
}

async function testConnection() {
  testing.value = true;
  message.value = '';
  await refreshRuntime();
  testing.value = false;
  if (store.online) {
    showMessage(`连接正常 · 运行时 v${store.health?.version || '?'}`);
  } else {
    showMessage(`无法连接 ${store.config.baseUrl}`, true);
  }
}

async function refreshEnv() {
  await checkRuntimeInstall();
  await refreshRuntime();
  await syncRuntimeVersionIfNeeded();
}

async function doInstall() {
  await installRuntime();
}

async function doRestart() {
  store.runtimeRestartPending = false;
  await restartRuntime();
}

async function loadOcrStatus() {
  if (!store.online) {
    ocrStatus.value = null;
    return;
  }
  ocrRefreshing.value = true;
  try {
    const r = await callRaw('GET', '/api/ocr/status');
    if (r && r.ok === true) ocrStatus.value = r.payload;
    else ocrStatus.value = null;
  } catch {
    ocrStatus.value = null;
  } finally {
    ocrRefreshing.value = false;
  }
}

async function recheckOcr() {
  if (!store.online || ocrRefreshing.value) return;
  ocrRefreshing.value = true;
  try {
    // OCR 已随 hotwave 内置；POST /api/ocr/install 会重新执行一次端到端自检
    const r = await callRaw('POST', '/api/ocr/install', { body: {} });
    if (r && r.ok === true) {
      toast('已开始重新检测 OCR（内置 ddddocr-node）…', 'info', 3000);
      setTimeout(() => void loadOcrStatus(), 1500);
    } else {
      toast(String(r?.error || '启动 OCR 检测失败'), 'error');
    }
  } catch (e) {
    toast(errorText(e), 'error');
  } finally {
    ocrRefreshing.value = false;
  }
}

onMounted(() => {
  baseUrl.value = store.config.baseUrl || 'http://127.0.0.1:8791';
  const sectionParam = new URLSearchParams(window.location.search).get('section');
  if (sectionParam) section.value = sectionParam;
  if (isTauri) void checkRuntimeInstall();
  void reloadEnv();
  void loadOcrStatus();
  ocrPollTimer = setInterval(() => {
    if (store.online) void loadOcrStatus();
  }, 4000);
});

onBeforeUnmount(() => {
  if (ocrPollTimer) clearInterval(ocrPollTimer);
});
</script>
