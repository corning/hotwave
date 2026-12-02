import test from 'node:test';
import assert from 'node:assert/strict';
import {
  authorizeHttp,
  checkOrigin,
  checkRequestOrigin,
  isAdminToken,
  isDirectLoopback,
  isPublicPath,
} from '../src/runtime/auth.js';

function fakeReq(opts: {
  ip?: string;
  host?: string;
  headers?: Record<string, string>;
} = {}): any {
  return {
    method: 'POST',
    headers: { host: opts.host ?? '127.0.0.1:8791', ...(opts.headers ?? {}) },
    socket: { remoteAddress: opts.ip ?? '127.0.0.1' },
  };
}

const deviceStore = {
  findActiveBySecret(secret: string) {
    return secret === 'valid-device-secret'
      ? { device_id: 'dev_1', role: 'mobile', name: 'phone', secret_hash: 'h' }
      : undefined;
  },
  touch() { /* noop */ },
} as any;

test('本机直连（回环 + 本机 Host + 无代理头）免鉴权', () => {
  const req = fakeReq();
  assert.equal(isDirectLoopback(req), true);
  const auth = authorizeHttp(req, deviceStore);
  assert.equal(auth.ok, true);
  assert.equal((auth as any).via, 'loopback');
});

test('带 X-Forwarded-For 的 Tailscale 反代请求不再被当作本机', () => {
  const req = fakeReq({ headers: { 'x-forwarded-for': '100.64.0.2' } });
  assert.equal(isDirectLoopback(req), false);
  const auth = authorizeHttp(req, deviceStore);
  assert.equal(auth.ok, false);
});

test('Host 为 tailnet 域名时即使源地址回环也要求鉴权', () => {
  const req = fakeReq({ host: 'my-mac.tailnet.ts.net' });
  assert.equal(isDirectLoopback(req), false);
  assert.equal(authorizeHttp(req, deviceStore).ok, false);
});

test('设备密钥与管理员 Token 都能通过 HTTP 鉴权', () => {
  process.env.AGENT_RUNTIME_TOKEN = 'admin-token';
  try {
    const deviceReq = fakeReq({ ip: '100.64.0.2', headers: { authorization: 'Bearer valid-device-secret' } });
    const deviceAuth = authorizeHttp(deviceReq, deviceStore);
    assert.equal(deviceAuth.ok, true);
    assert.equal((deviceAuth as any).via, 'device');

    const adminReq = fakeReq({ ip: '100.64.0.2', headers: { authorization: 'Bearer admin-token' } });
    assert.equal(authorizeHttp(adminReq, deviceStore).ok, true);
    assert.equal(isAdminToken('admin-token'), true);
    assert.equal(isAdminToken('wrong'), false);

    const badReq = fakeReq({ ip: '100.64.0.2', headers: { authorization: 'Bearer nope' } });
    assert.equal(authorizeHttp(badReq, deviceStore).ok, false);
  } finally {
    delete process.env.AGENT_RUNTIME_TOKEN;
  }
});

test('Origin 校验：同源放行，跨站拒绝', () => {
  assert.equal(checkOrigin('http://127.0.0.1:8791', '127.0.0.1:8791'), true);
  assert.equal(checkOrigin('http://localhost:8791', '127.0.0.1:8791'), true);
  assert.equal(checkOrigin('https://evil.example.com', '127.0.0.1:8791'), false);
  assert.equal(checkOrigin(undefined, '127.0.0.1:8791'), true);

  const cross = fakeReq({ headers: { origin: 'https://evil.example.com' } });
  assert.equal(checkRequestOrigin(cross).ok, false);
  const same = fakeReq({ headers: { origin: 'http://127.0.0.1:8791' } });
  assert.equal(checkRequestOrigin(same).ok, true);
});

test('公开路径仅含 health/配对页/扫码兑换', () => {
  assert.equal(isPublicPath('GET', '/health'), true);
  assert.equal(isPublicPath('GET', '/api/health'), true);
  assert.equal(isPublicPath('POST', '/api/pair/redeem'), true);
  assert.equal(isPublicPath('POST', '/api/chat/send'), false);
  assert.equal(isPublicPath('GET', '/api/trades'), false);
});
