/**
 * `.env` 文件读写（保留注释与分组，只改动目标行）
 *
 * 供 `hotwave set / unset / get / config` 使用；运行时的加载仍在 common/env.ts。
 */

import fs from 'node:fs';
import path from 'node:path';
import { hotwavePaths } from './paths.js';

export type EnvFileState = {
  file: string;
  exists: boolean;
  /** 当前生效的键值（只取未被注释的行） */
  values: Record<string, string>;
  /** 原始行，用于原位改写 */
  lines: string[];
};

function escapeValue(value: string): string {
  if (/^[^\s#"'`]+$/.test(value)) return value;
  return '"' + value.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}

function unquote(value: string): string {
  const v = value.trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
  return v;
}

/** 解析一行；支持 `KEY=V` 与注释掉的 `# KEY=V` */
function parseLine(line: string): { key: string; value: string; commented: boolean } | null {
  const active = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
  if (active) return { key: active[1], value: unquote(active[2].replace(/\s+#.*$/, '')), commented: false };
  const commented = /^\s*#\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
  if (commented) return { key: commented[1], value: unquote(commented[2].replace(/\s+#.*$/, '')), commented: true };
  return null;
}

export function readEnvFile(file = defaultEnvFile()): EnvFileState {
  let content = '';
  let exists = false;
  try {
    content = fs.readFileSync(file, 'utf8');
    exists = true;
  } catch {
    /* 文件不存在 */
  }
  const lines = content.split('\n');
  const values: Record<string, string> = {};
  for (const line of lines) {
    const parsed = parseLine(line);
    if (parsed && !parsed.commented) values[parsed.key] = parsed.value;
  }
  return { file, exists, values, lines };
}

export function defaultEnvFile(): string {
  return hotwavePaths().envFile;
}

function ensureTrailingNewline(lines: string[]): string[] {
  if (lines.length === 0) return [''];
  return lines;
}

/** 写入若干键值；已存在的行原位替换（含被注释的模板行），否则追加 */
export function setEnvValues(updates: Record<string, string>, file = defaultEnvFile()): { changed: string[] } {
  const state = readEnvFile(file);
  const lines = ensureTrailingNewline([...state.lines]);
  const changed: string[] = [];

  for (const [key, value] of Object.entries(updates)) {
    const rendered = `${key}=${escapeValue(value)}`;
    // 先找已生效的行
    let activeIdx = -1;
    let commentedIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      const parsed = parseLine(lines[i]);
      if (!parsed || parsed.key !== key) continue;
      if (parsed.commented) commentedIdx = i;
      else activeIdx = i;
    }
    if (activeIdx >= 0) {
      if (lines[activeIdx] !== rendered) changed.push(key);
      lines[activeIdx] = rendered;
      // 有其他生效行重复时清掉，避免后写覆盖
      continue;
    }
    if (commentedIdx >= 0) {
      lines[commentedIdx] = rendered;
      changed.push(key);
      continue;
    }
    // 追加到末尾（保持一个空行分隔）
    if (lines.length && lines[lines.length - 1] === '') lines[lines.length - 1] = rendered;
    else lines.push(rendered);
    lines.push('');
    changed.push(key);
  }

  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const body = lines.join('\n').replace(/\n{3,}/g, '\n\n');
  fs.writeFileSync(file, body.endsWith('\n') ? body : body + '\n', { encoding: 'utf8', mode: 0o600 });
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    /* 非 POSIX 平台忽略 */
  }
  return { changed };
}

/** 取消某个键：把生效行注释掉（保留在文件里便于恢复） */
export function unsetEnvValues(keys: string[], file = defaultEnvFile()): { changed: string[] } {
  const state = readEnvFile(file);
  const lines = [...state.lines];
  const changed: string[] = [];
  for (const key of keys) {
    for (let i = 0; i < lines.length; i++) {
      const parsed = parseLine(lines[i]);
      if (!parsed || parsed.key !== key || parsed.commented) continue;
      lines[i] = '# ' + lines[i].trim();
      changed.push(key);
      break;
    }
  }
  if (changed.length) {
    fs.writeFileSync(file, lines.join('\n'), { encoding: 'utf8', mode: 0o600 });
    try {
      fs.chmodSync(file, 0o600);
    } catch {
      /* ignore */
    }
  }
  return { changed };
}
