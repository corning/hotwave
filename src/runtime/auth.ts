/**
 * 运行时鉴权（HTTP + WebSocket 唯一实现）
 *
 * 三条信任路径：
 *   1. 设备密钥（扫码配对后获得，主机只存 SHA-256）
 *   2. 管理员 Token（HOTWAVE_GW_TOKEN / AGENT_RUNTIME_TOKEN）
 *   3. 真正的本机回环请求（非反向代理、Host 为 localhost/127.0.0.1）
 *
 * 关键安全修复：
 * - 反向代理（Tailscale serve 等）会把源地址变成 127.0.0.1，并且通常带
 *   X-Forwarded-* / Tailscale-User-* 头。本模块要求"回环 + 无代理头 + Host 为本机"
 *   三者同时成立才免鉴权，避免远程请求被当成 CLI。
 * - 不再使用"有 token 就全局拦截所有路径"的旧逻辑：那样会把 /api/health、
 *   配对和设备密钥一起挡掉。
 */

import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { DeviceRow, DeviceStore } from '../data/stores.js';

const PROXY_HEADERS = [
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-real-ip',
  'forwarded',
  'cf-connecting-ip',
  'tailscale-user-login',
  'tailscale-user-name',
  'tailscale-user-profile-pic',
];

const LOCAL_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export type AuthVia = 'device' | 'admin' | 'loopback';

export type AuthContext =
  | { ok: true; via: AuthVia; device?: DeviceRow }
  | { ok: false; reason: string };

/** 管理员 Token：两个环境变量都接受，兼容旧部署 */
export function adminTokens(): string[] {
  return [process.env.HOTWAVE_GW_TOKEN, process.env.AGENT_RUNTIME_TOKEN]
    .map((v) => (v || '').trim())
    .filter(Boolean);
}

/** 防时序攻击的字符串比较 */
export function safeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  } catch {
    return false;
  }
}

export function isAdminToken(token?: string | null): boolean {
  const value = String(token ?? '').trim();
  if (!value) return false;
  return adminTokens().some((expected) => safeEqual(value, expected));
}

export function bearer(req: IncomingMessage): string {
  const h = String(req.headers.authorization || '');
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
}

function headerValues(req: IncomingMessage, name: string): string[] {
  const raw = req.headers[name];
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.flatMap((v) => String(v).split(',')).map((v) => v.trim()).filter(Boolean);
  return String(raw).split(',').map((v) => v.trim()).filter(Boolean);
}

/** 是否存在代理/转发头（存在即视为非直连本机） */
export function hasProxyHeaders(req: IncomingMessage): boolean {
  return PROXY_HEADERS.some((name) => headerValues(req, name).length > 0);
}

function hostnameOf(hostHeader: string): string {
  const raw = String(hostHeader || '').trim();
  if (!raw) return '';
  try {
    return new URL(`http://${raw}`).hostname.toLowerCase();
  } catch {
    return raw.replace(/:\d+$/, '').toLowerCase();
  }
}

/**
 * 是否真正的本机直连：
 * - 源地址回环
 * - 没有代理转发头
 * - Host 头是本机地址（Tailscale serve 会保留原始 Host）
 */
export function isDirectLoopback(req: IncomingMessage): boolean {
  if (hasProxyHeaders(req)) return false;
  const ip = req.socket.remoteAddress || '';
  const loopback = ip === '127.0.0.1' || ip === '::1' || ip.startsWith('::ffff:127.0.0.1');
  if (!loopback) return false;
  const host = hostnameOf(String(req.headers.host || ''));
  return !host || LOCAL_HOSTNAMES.has(host);
}

/** HTTP 请求鉴权：Bearer 设备/管理员优先，其次真正的本机回环 */
export function authorizeHttp(req: IncomingMessage, deviceStore: DeviceStore): AuthContext {
  const token = bearer(req);
  if (token) {
    if (isAdminToken(token)) return { ok: true, via: 'admin' };
    const device = deviceStore.findActiveBySecret(token);
    if (device) {
      try { deviceStore.touch(device.device_id); } catch { /* ignore */ }
      return { ok: true, via: 'device', device };
    }
    return { ok: false, reason: 'unauthorized：设备密钥或管理员 Token 无效' };
  }
  if (isDirectLoopback(req)) return { ok: true, via: 'loopback' };
  return { ok: false, reason: 'unauthorized：请先扫码配对，或携带 Bearer 设备密钥/管理员 Token' };
}

/** 公开路径（无需鉴权）：健康检查、配对页、扫码兑换 */
export function isPublicPath(method: string, pathname: string): boolean {
  if (method === 'GET' && (pathname === '/health' || pathname === '/api/health')) return true;
  if (method === 'GET' && (pathname === '/pair' || pathname === '/pair/')) return true;
  if (method === 'POST' && (pathname === '/api/pair/redeem' || pathname === '/pair/redeem')) return true;
  return false;
}

function sameHostname(a: string, b: string): boolean {
  if (a === b) return true;
  const local = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
  return local.has(a) && local.has(b);
}

/**
 * 校验 Origin / Sec-Fetch-Site，防浏览器跨站请求（CSRF）。
 * CLI / 原生客户端通常没有 Origin，直接放行。
 */
export function checkOrigin(originHeader: string | undefined, hostHeader: string | undefined, publicUrl?: string): boolean {
  const origin = String(originHeader || '').trim();
  if (!origin) return true;
  if (origin === 'null') return false;
  let originHost = '';
  try {
    const u = new URL(origin);
    originHost = u.host.toLowerCase();
  } catch {
    return false;
  }
  const host = String(hostHeader || '').trim().toLowerCase();
  if (host && originHost === host) return true;
  const [ohost, oport] = [originHost.replace(/:\d+$/, ''), (originHost.match(/:(\d+)$/) || [])[1] || ''];
  const [hhost, hport] = [host.replace(/:\d+$/, ''), (host.match(/:(\d+)$/) || [])[1] || ''];
  if (sameHostname(ohost, hhost) && oport === hport) return true;
  if (publicUrl) {
    try {
      const pub = new URL(publicUrl);
      if (pub.host.toLowerCase() === originHost) return true;
    } catch { /* ignore */ }
  }
  return false;
}

export function checkRequestOrigin(req: IncomingMessage): { ok: boolean; reason?: string } {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return { ok: true };
  const secSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (secSite === 'cross-site') return { ok: false, reason: 'cross-site request rejected' };
  if (checkOrigin(String(req.headers.origin || ''), String(req.headers.host || ''), process.env.HOTWAVE_PUBLIC_URL)) {
    return { ok: true };
  }
  return { ok: false, reason: 'origin not allowed' };
}
