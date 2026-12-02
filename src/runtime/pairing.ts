/**
 * 扫码配对（Tailscale 场景）
 *
 * - 一次性票据（120s TTL、单次使用）
 * - 同一时刻只允许一个手机设备；重新配对必须先 unpair
 * - 设备密钥只存哈希，APP 持有明文
 */

import crypto from 'node:crypto';
import os from 'node:os';
import { hashSecret, type DeviceStore, type DeviceRow } from '../data/stores.js';
import { envInt, envString } from '../common/config.js';

const TICKET_TTL_MS = 120_000;
const MAX_FAILURES = 5;
const FAILURE_WINDOW_MS = 10 * 60_000;

type Ticket = { ticket: string; createdAt: number; expiresAt: number };

const tickets = new Map<string, Ticket>();
let failures: number[] = [];

export type PairResult = {
  deviceId: string;
  deviceSecret: string;
  name: string;
  role: 'mobile';
};

export type PairStatus = {
  paired: boolean;
  device?: { deviceId: string; name: string; platform: string; createdAt: string; lastSeenAt: string | null };
};

function lanAddress(): string {
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const n of list ?? []) {
      if (n.family === 'IPv4' && !n.internal) return n.address;
    }
  }
  return '127.0.0.1';
}

/** 配对页地址：优先 HOTWAVE_PUBLIC_URL（Tailscale 域名），否则回退局域网地址 */
export function pairBaseUrl(): string {
  const explicit = envString('HOTWAVE_PUBLIC_URL').replace(/\/+$/, '');
  if (explicit) return explicit;
  const port = envInt('AGENT_RUNTIME_PORT', 8791, { min: 1, max: 65535 });
  return `http://${lanAddress()}:${port}`;
}

export function createTicket(): { ticket: string; url: string; expiresAt: number } {
  const now = Date.now();
  for (const [k, v] of tickets) if (v.expiresAt <= now) tickets.delete(k);
  const ticket = crypto.randomBytes(24).toString('base64url');
  const entry: Ticket = { ticket, createdAt: now, expiresAt: now + TICKET_TTL_MS };
  tickets.set(ticket, entry);
  return { ticket, url: `${pairBaseUrl()}/pair#t=${ticket}`, expiresAt: entry.expiresAt };
}

function recentFailureTooMany(): boolean {
  const now = Date.now();
  failures = failures.filter((t) => now - t < FAILURE_WINDOW_MS);
  return failures.length >= MAX_FAILURES;
}

export function redeem(
  deviceStore: DeviceStore,
  input: { ticket?: string; deviceName?: string; platform?: string },
): PairResult {
  if (recentFailureTooMany()) throw new Error('配对失败次数过多，请 10 分钟后再试');

  const ticket = String(input.ticket || '').trim();
  const entry = tickets.get(ticket);
  if (!entry || entry.expiresAt <= Date.now()) {
    failures.push(Date.now());
    throw new Error('配对票据无效或已过期，请在主机上重新执行 hotwave pair');
  }

  if (deviceStore.hasActiveMobile()) {
    const active = deviceStore.activeMobile();
    throw new Error(`已配对手机「${active?.name || active?.device_id}」，请先在主机执行 hotwave unpair 解除绑定`);
  }

  tickets.delete(ticket);
  const secret = crypto.randomBytes(32).toString('base64url');
  const name = String(input.deviceName || '手机').slice(0, 40);
  const platform = String(input.platform || 'unknown').slice(0, 20);

  // 事务性：唯一索引兜底，冲突时抛错
  const device = deviceStore.createMobile(name, platform, hashSecret(secret));
  return { deviceId: device.device_id, deviceSecret: secret, name: device.name, role: 'mobile' };
}

export function unpair(deviceStore: DeviceStore): DeviceRow | undefined {
  const revoked = deviceStore.revokeActiveMobile();
  tickets.clear();
  return revoked;
}

export function status(deviceStore: DeviceStore): PairStatus {
  const active = deviceStore.activeMobile();
  if (!active) return { paired: false };
  return {
    paired: true,
    device: {
      deviceId: active.device_id,
      name: active.name,
      platform: active.platform,
      createdAt: active.created_at,
      lastSeenAt: active.last_seen_at,
    },
  };
}
