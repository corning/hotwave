/**
 * 本地 SQLite 数据库（单用户）
 *
 * 单用户表结构（无 user_id / 绑定 / 后台表）：
 *   trades / execution_logs / heartbeat_reports / monitor_alerts / watchlist / chat_messages
 * 新增：devices（扫码配对设备，同一时刻只允许一个手机）、settings（键值）
 *
 * 位置：~/.hotwave/data/hotwave.db（WAL 模式，权限 600）
 */

import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { hotwavePaths } from '../common/paths.js';

export type DB = Database.Database;

let db: DB | null = null;
let dbFile = '';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS trades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mode TEXT NOT NULL CHECK(mode IN ('paper', 'live')),
  stock_code TEXT NOT NULL,
  stock_name TEXT NOT NULL DEFAULT '',
  bs_type TEXT NOT NULL CHECK(bs_type IN ('buy', 'sell')),
  price REAL NOT NULL,
  amount INTEGER NOT NULL,
  cost REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'filled' CHECK(status IN ('pending', 'filled', 'cancelled', 'rejected')),
  entrust_no TEXT NOT NULL DEFAULT '',
  strategy_tag TEXT NOT NULL DEFAULT '',
  pnl REAL NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_trades_mode ON trades(mode, created_at);
CREATE INDEX IF NOT EXISTS idx_trades_stock ON trades(stock_code, mode, created_at);

CREATE TABLE IF NOT EXISTS execution_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mode TEXT NOT NULL CHECK(mode IN ('paper', 'live')),
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('success', 'failure', 'pending', 'skipped')),
  log_type TEXT NOT NULL DEFAULT 'system' CHECK(log_type IN ('trade', 'risk_control', 'system', 'alert')),
  trade_id INTEGER,
  strategy_tag TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_execution_logs_mode ON execution_logs(mode, created_at);

CREATE TABLE IF NOT EXISTS heartbeat_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT UNIQUE,
  content TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'heartbeat',
  symbol TEXT,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  cost REAL NOT NULL DEFAULT 0,
  trigger_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_heartbeat_reports_created ON heartbeat_reports(created_at);

CREATE TABLE IF NOT EXISTS monitor_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_monitor_alerts_created ON monitor_alerts(created_at DESC);

CREATE TABLE IF NOT EXISTS watchlist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  symbol TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  market TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'stock',
  note TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
  content TEXT NOT NULL DEFAULT '',
  -- 模型可见上下文（含文档附件抽取文本）；为空时回退 content
  context TEXT,
  -- 附件元数据 JSON（图片含 data URL，用于历史展示与重启后回放）
  attachments TEXT,
  error_message TEXT,
  run_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- 同一 run 允许 user + assistant 两条记录：旧索引 (agent_id, run_id) 会让 assistant
-- 插入静默失败，导致重启后只剩用户问题。这里改为含 role 的唯一索引（见迁移 1）。
CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_agent_run_role ON chat_messages(agent_id, run_id, role) WHERE run_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_chat_agent_created ON chat_messages(agent_id, created_at);

CREATE TABLE IF NOT EXISTS devices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK(role IN ('mobile', 'desktop')),
  name TEXT NOT NULL DEFAULT '',
  platform TEXT NOT NULL DEFAULT '',
  secret_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT,
  revoked_at TEXT
);
-- 同一时刻只允许一个未撤销的手机设备
CREATE UNIQUE INDEX IF NOT EXISTS idx_devices_one_mobile
  ON devices(role) WHERE role = 'mobile' AND revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

/** 版本化迁移：JetBrains 风格整数版本，便于以后加字段/改索引 */
type Migration = { version: number; name: string; apply: (database: DB) => void };

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'chat-messages-allow-user-and-assistant-same-run',
    apply(database) {
      database.exec('DROP INDEX IF EXISTS idx_chat_agent_run');
      database.exec(
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_agent_run_role ' +
          'ON chat_messages(agent_id, run_id, role) WHERE run_id IS NOT NULL',
      );
    },
  },
  {
    version: 2,
    name: 'chat-messages-attachments',
    apply(database) {
      const columns = (database.prepare('PRAGMA table_info(chat_messages)').all() as Array<{ name: string }>).map(
        (c) => c.name,
      );
      if (!columns.includes('context')) database.exec('ALTER TABLE chat_messages ADD COLUMN context TEXT');
      if (!columns.includes('attachments')) database.exec('ALTER TABLE chat_messages ADD COLUMN attachments TEXT');
    },
  },
];

function migrate(database: DB): void {
  const current = Number(database.pragma('user_version', { simple: true }) || 0);
  for (const migration of MIGRATIONS) {
    if (migration.version <= current) continue;
    migration.apply(database);
    database.pragma(`user_version = ${migration.version}`);
    console.log(`[db] migration ${migration.version} applied: ${migration.name}`);
  }
}

/** 数据库文件路径（HOTWAVE_HOME/data/hotwave.db） */
export function databaseFile(): string {
  return path.join(hotwavePaths().data, 'hotwave.db');
}

/** 打开（或复用）数据库，首次自动建表 */
export function openDatabase(file = databaseFile()): DB {
  if (db) return db;
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  dbFile = file;
  db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('busy_timeout = 5000');
  db.pragma('foreign_keys = OFF');
  db.exec(SCHEMA);
  migrate(db);
  try {
    fs.chmodSync(file, 0o600);
  } catch {
    /* 非 POSIX 平台忽略 */
  }
  return db;
}

export function getDatabase(): DB {
  return db ?? openDatabase();
}

export function databasePath(): string {
  return dbFile || databaseFile();
}

export function closeDatabase(): void {
  if (!db) return;
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
    db.close();
  } catch {
    /* ignore */
  }
  db = null;
}

/** 生成一致性快照：VACUUM INTO（运行中安全） */
export function backupDatabase(target: string): string {
  const abs = path.resolve(target);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  if (fs.existsSync(abs)) fs.unlinkSync(abs);
  getDatabase().exec(`VACUUM INTO '${abs.replace(/'/g, "''")}'`);
  try {
    fs.chmodSync(abs, 0o600);
  } catch {
    /* ignore */
  }
  return abs;
}
