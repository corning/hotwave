<template>
  <div class="view">
    <div class="view-scroll">
      <div class="view-inner">
        <div class="view-head">
          <div>
            <h1>手机绑定</h1>
            <p>下载手机 APP、通过 Tailscale 连接，并生成一次性配对二维码。</p>
          </div>
        </div>

        <div class="pairing-sections">
        <div class="help-modal-body">
                <section class="help-section">
                  <div class="help-section-head">
                    <span class="help-step">1</span>
                    <h3>下载手机 APP</h3>
                  </div>
                  <p class="help-desc">使用手机相机或浏览器扫描对应二维码下载安装包；iOS 暂未提供安装包。</p>
                  <div class="help-download-grid">
                    <div v-for="d in downloads" :key="d.title" class="help-download-card">
                      <img
                        v-if="d.qr"
                        :src="d.qr"
                        :alt="`${d.title} 下载二维码`"
                        class="help-download-qr"
                      />
                      <div class="help-download-info">
                        <div class="help-download-title">{{ d.title }}</div>
                        <div class="help-download-note">{{ d.note }}</div>
                        <a class="btn small" :href="d.url" target="_blank" rel="noreferrer">直接下载</a>
                      </div>
                    </div>
                  </div>
                  <p class="help-hint">
                    全部版本见
                    <a href="https://github.com/corning/hotwave/releases" target="_blank" rel="noreferrer">
                      GitHub Releases
                    </a>。
                  </p>
                </section>

                <section class="help-section">
                  <div class="help-section-head">
                    <span class="help-step">2</span>
                    <h3>安装 Tailscale 并配对</h3>
                  </div>
                  <ol class="help-steps">
                    <li>
                      在主机和手机上安装 Tailscale 并登录同一账号：
                      <a href="https://tailscale.com/download" target="_blank" rel="noreferrer">tailscale.com/download</a>。
                    </li>
                    <li>
                      在主机终端把运行时暴露到 Tailscale：
                      <code>tailscale serve --bg --https=443 http://127.0.0.1:8791</code>
                    </li>
                    <li>
                      在主机 <code>~/.hotwave/.env</code> 中设置
                      <code>HOTWAVE_PUBLIC_URL=https://&lt;主机名&gt;.tailnet.ts.net</code>，然后执行
                      <code>hotwave restart</code>。
                    </li>
                    <li>
                      在下方生成配对二维码，用手机 APP 扫码完成绑定（同一实例只允许一部手机；换机前先在主机执行
                      <code>hotwave unpair</code>）。
                    </li>
                  </ol>
                </section>

                <section class="help-section">
                  <div class="help-section-head">
                    <span class="help-step">3</span>
                    <h3>生成配对二维码</h3>
                  </div>
                  <p class="help-desc">配对码 2 分钟内有效、仅可使用一次；生成后请尽快用手机 APP 扫码。</p>
                  <div class="pair-qr-actions">
                    <button class="btn primary" :disabled="generating" @click="generateTicket">
                      <AppIcon name="plus" :size="14" />
                      {{ generating ? '生成中…' : ticket ? '重新生成' : '生成配对二维码' }}
                    </button>
                    <span v-if="ticket" class="tag" :class="expired ? 'danger' : 'success'">
                      {{ expired ? '已过期，请重新生成' : `有效期剩余 ${countdownText}` }}
                    </span>
                    <span v-if="pairStatus?.paired" class="tag accent">
                      已绑定：{{ pairStatus.device?.name || '手机' }}
                    </span>
                    <button
                      v-if="pairStatus?.paired"
                      class="btn small"
                      :disabled="unpairing || generating"
                      @click="confirmUnpair = true"
                    >
                      <AppIcon name="x" :size="12" />解绑手机
                    </button>
                  </div>
                  <div
                    v-if="pairStatus?.paired && confirmUnpair"
                    class="alert"
                    style="margin-top: 10px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap"
                  >
                    <span>确认解除当前手机绑定？解绑后该设备密钥立即失效。</span>
                    <button class="btn small" :disabled="unpairing" @click="unpairPhone">
                      {{ unpairing ? '解绑中…' : '确认解绑' }}
                    </button>
                    <button class="btn ghost small" :disabled="unpairing" @click="confirmUnpair = false">
                      取消
                    </button>
                  </div>
                  <div v-if="ticketError" class="alert error" style="margin-top: 10px">{{ ticketError }}</div>
                  <div v-if="ticket" class="pair-qr-box" :class="{ expired }">
                    <img :src="ticketQr" alt="配对二维码" class="pair-qr-image" />
                    <div class="pair-qr-info">
                      <div class="help-download-title">用手机 APP 扫描二维码</div>
                      <div class="pair-qr-url">{{ ticket.url }}</div>
                      <div class="help-hint">过期时间：{{ expiresText }}</div>
                      <div class="help-hint">有效期 2 分钟，仅可使用一次；过期后请重新生成。</div>
                    </div>
                  </div>
                  <div v-if="!ticket && !ticketError" class="help-hint" style="margin-top: 10px">
                    需要主机运行时在线；如果已经绑定过手机，可点击上方「解绑手机」后再生成配对码。
                  </div>
                </section>
              </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import QRCode from 'qrcode';
import AppIcon from '../components/AppIcon.vue';
import { callRaw } from '../lib/api';
import { errorText } from '../lib/format';
import { toast } from '../lib/store';

interface DownloadItem {
  title: string;
  note: string;
  url: string;
  qr: string;
}

const RELEASE_TAG = 'v0.2.11';
const DOWNLOADS = [
  {
    title: 'Android APK',
    note: 'HotWave 1.0.2 · 约 33 MB',
    url: `https://github.com/corning/hotwave/releases/download/${RELEASE_TAG}/HotWave-1.0.2-android.apk`,
  },
  {
    title: 'HarmonyOS HAP',
    note: 'HotWave 1.0.2 · 约 21 MB',
    url: `https://github.com/corning/hotwave/releases/download/${RELEASE_TAG}/HotWave-1.0.2-harmonyos.hap`,
  },
];

const downloads = ref<DownloadItem[]>([]);
const ticket = ref<{ url: string; expiresAt: number } | null>(null);
const ticketQr = ref('');
const generating = ref(false);
const ticketError = ref('');
const now = ref(Date.now());
const pairStatus = ref<any | null>(null);
const unpairing = ref(false);
const confirmUnpair = ref(false);
let countdownTimer: ReturnType<typeof setInterval> | null = null;

const remainingMs = computed(() =>
  ticket.value ? Math.max(0, ticket.value.expiresAt - now.value) : 0,
);
const expired = computed(() => !!ticket.value && remainingMs.value <= 0);
const countdownText = computed(() => {
  const total = Math.ceil(remainingMs.value / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
});
const expiresText = computed(() =>
  ticket.value ? new Date(ticket.value.expiresAt).toLocaleTimeString('zh-CN', { hour12: false }) : '',
);

function stopCountdown() {
  if (countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }
}

function startCountdown() {
  stopCountdown();
  countdownTimer = setInterval(() => {
    now.value = Date.now();
    if (expired.value) stopCountdown();
  }, 1000);
}

async function loadDownloads() {
  if (downloads.value.length) return;
  const items: DownloadItem[] = [];
  for (const d of DOWNLOADS) {
    let qr = '';
    try {
      qr = await QRCode.toDataURL(d.url, {
        width: 240,
        margin: 1,
        errorCorrectionLevel: 'M',
        color: { dark: '#111111', light: '#ffffff' },
      });
    } catch {
      /* 二维码生成失败时仍展示链接 */
    }
    items.push({ ...d, qr });
  }
  downloads.value = items;
}

async function refreshPairStatus() {
  try {
    const r = await callRaw('GET', '/api/pair/status');
    if (r && r.ok === true) pairStatus.value = r.payload;
  } catch {
    /* ignore */
  }
}

async function generateTicket() {
  if (generating.value) return;
  generating.value = true;
  ticketError.value = '';
  try {
    const r = await callRaw('POST', '/api/pair/ticket', { body: {} });
    if (!r || r.ok !== true || !r.payload?.url) {
      ticketError.value = String(r?.error || '生成配对码失败');
      ticket.value = null;
      ticketQr.value = '';
      return;
    }
    const expiresAt = Number(r.payload.expiresAt) || Date.now() + 120_000;
    ticket.value = { url: String(r.payload.url), expiresAt };
    ticketQr.value = await QRCode.toDataURL(ticket.value.url, {
      width: 320,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#111111', light: '#ffffff' },
    });
    now.value = Date.now();
    startCountdown();
    await refreshPairStatus();
  } catch (e) {
    ticketError.value = errorText(e);
  } finally {
    generating.value = false;
  }
}

async function unpairPhone() {
  if (unpairing.value) return;
  unpairing.value = true;
  try {
    const r = await callRaw('POST', '/api/pair/unpair', { body: {} });
    if (r && r.ok === true) {
      ticket.value = null;
      ticketQr.value = '';
      ticketError.value = '';
      stopCountdown();
      confirmUnpair.value = false;
      await refreshPairStatus();
      toast('已解除手机绑定', 'success');
    } else {
      toast(String(r?.error || '解绑手机失败'), 'error');
    }
  } catch (e) {
    toast(errorText(e), 'error');
  } finally {
    unpairing.value = false;
  }
}

onMounted(() => {
  void loadDownloads();
  void refreshPairStatus();
});

onBeforeUnmount(stopCountdown);
</script>
