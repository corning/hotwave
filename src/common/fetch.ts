/**
 * 带 IPv4 / IPv6 自动回退的 fetch。
 *
 * 东财 push2 等域名在不同网络环境下地址族可达性会变化：
 * - 有的网络 IPv6 节点在 TLS 握手阶段断开 Node 连接（bug-290），此前因此在模块加载时
 *   全局强制 IPv4（dns.setDefaultResultOrder('ipv4first') + autoSelectFamily=false）；
 * - 也有的网络 IPv4 连接会被对端直接关闭，此时全局强制 IPv4 就变成 "fetch failed"。
 *
 * 这里不改全局 DNS 顺序，而是给 IPv4 / IPv6 各建一个 undici Agent，先按上次成功的地址族
 * 请求，失败且调用方未取消时再换另一个地址族重试一次，并记住成功的地址族。
 */

import { Agent, fetch as undiciFetch } from 'undici';

const agents = {
  4: new Agent({ connect: { family: 4 } }),
  6: new Agent({ connect: { family: 6 } }),
} as const;

// 保持原来 IPv4 优先的默认行为；当前网络若 IPv4 不通，第一次失败后会自动切到 IPv6 并记住
let preferredFamily: 4 | 6 = 4;

export async function fetchWithFamilyFallback(
  input: string | URL,
  init: RequestInit = {},
): Promise<Response> {
  const first = preferredFamily;
  try {
    return (await undiciFetch(input, { ...init, dispatcher: agents[first] } as any)) as unknown as Response;
  } catch (error) {
    if (init.signal?.aborted) throw error;
    const second = first === 4 ? 6 : 4;
    try {
      const response = await undiciFetch(input, { ...init, dispatcher: agents[second] } as any);
      preferredFamily = second;
      console.warn(`[net] IPv${first} 请求失败，已切换 IPv${second} 重试成功`);
      return response as unknown as Response;
    } catch {
      throw error;
    }
  }
}
