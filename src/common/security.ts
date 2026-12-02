/**
 * 运行时启动期安全配置
 *
 * 默认生成管理员 Token，避免"未配置 token 时 WebSocket 任意 token 都能连"的
 * 危险默认值。Token 写入 ~/.hotwave/.env（权限 600），进程内同时生效。
 * 已存在 HOTWAVE_GW_TOKEN 或 AGENT_RUNTIME_TOKEN 时不改动。
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import { hotwavePaths } from './paths.js';

export type EnsureTokenResult = {
  created: boolean;
  /** 是否成功写入 .env（失败时为 false，仅进程内生效） */
  persisted: boolean;
  /** 生成的 token；已经有 token 时为 undefined */
  token?: string;
  envFile: string;
};

function hasAdminToken(): boolean {
  return Boolean((process.env.HOTWAVE_GW_TOKEN || '').trim() || (process.env.AGENT_RUNTIME_TOKEN || '').trim());
}

function appendToken(envFile: string, token: string): boolean {
  try {
    let content = '';
    try { content = fs.readFileSync(envFile, 'utf8'); } catch { /* 不存在则创建 */ }
    if (!content.endsWith('\n')) content += '\n';
    if (!/^\s*HOTWAVE_GW_TOKEN\s*=\s*([^\s#]+)/m.test(content)) {
      content += '\n# 运行时 WebSocket / 管理员请求 Token（首次启动自动生成；请勿提交到 Git）\n';
      content += `HOTWAVE_GW_TOKEN=${token}\n`;
      fs.writeFileSync(envFile, content, { encoding: 'utf8', mode: 0o600 });
      try { fs.chmodSync(envFile, 0o600); } catch { /* ignore */ }
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * 确保存在管理员 Token。调用方应在 env 文件加载之后、启动服务之前调用。
 * 返回 created=true 表示本次生成了新 token。
 */
export function ensureAdminToken(): EnsureTokenResult {
  const envFile = hotwavePaths().envFile;
  if (hasAdminToken()) return { created: false, persisted: true, envFile };

  const token = crypto.randomBytes(32).toString('base64url');
  process.env.HOTWAVE_GW_TOKEN = token;
  return { created: true, persisted: appendToken(envFile, token), token, envFile };
}
