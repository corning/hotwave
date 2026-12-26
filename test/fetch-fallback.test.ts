import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import dns from 'node:dns/promises';
import { fetchWithFamilyFallback } from '../src/common/fetch.js';

function listen(host: string, port: number): Promise<http.Server> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end(host);
    });
    server.once('error', reject);
    server.listen(port, host, () => resolve(server));
  });
}

function close(server: http.Server): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}

test('fetchWithFamilyFallback：首选地址族失败后切另一个地址族重试', async (t) => {
  const addrs = await dns.lookup('localhost', { all: true });
  if (!addrs.some((a) => a.family === 4) || !addrs.some((a) => a.family === 6)) {
    t.skip('本机 localhost 未同时解析到 IPv4/IPv6');
    return;
  }

  // 先只开 IPv4：无论当前偏好是什么，成功后都会把偏好记为 IPv4
  const server4 = await listen('127.0.0.1', 0);
  const port = (server4.address() as { port: number }).port;
  let res = await fetchWithFamilyFallback(`http://localhost:${port}/`);
  assert.equal(await res.text(), '127.0.0.1');
  await close(server4);

  // 关掉 IPv4、只留 IPv6：应自动切换地址族并成功
  const server6 = await listen('::1', port);
  try {
    res = await fetchWithFamilyFallback(`http://localhost:${port}/`);
    assert.equal(await res.text(), '::1');
  } finally {
    await close(server6);
  }
});
