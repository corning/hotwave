import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

test('数据库迁移：旧库 chat_messages 自动补 context/attachments 列，聊天存储可读写附件信息', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'hotwave-attach-store-'));
  process.env.HOTWAVE_HOME = home;
  const file = path.join(home, 'data', 'hotwave.db');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const legacy = new Database(file);
  legacy.exec(`
    CREATE TABLE chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agent_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
      content TEXT NOT NULL DEFAULT '',
      error_message TEXT,
      run_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    PRAGMA user_version = 1;
  `);
  legacy.close();

  const db = await import('../src/data/db.js');
  const { ChatStore } = await import('../src/data/stores.js');
  db.openDatabase(file);
  const columns = (db.getDatabase().prepare('PRAGMA table_info(chat_messages)').all() as Array<{ name: string }>).map(
    (c) => c.name,
  );
  assert.ok(columns.includes('context'));
  assert.ok(columns.includes('attachments'));

  const store = new ChatStore();
  const attachments = JSON.stringify([{ name: 'a.pdf', mimeType: 'application/pdf', kind: 'pdf', size: 10 }]);
  store.append('main', 'user', '总结一下', 'run-attach', undefined, {
    context: '总结一下\n\n【附件：a.pdf（PDF）】\n内容',
    attachments,
  });
  store.append('main', 'assistant', '好的', 'run-attach');
  const rows = store.history('main', 10);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].content, '总结一下');
  assert.match(rows[0].context ?? '', /【附件：a\.pdf（PDF）】/);
  assert.equal(rows[0].attachments, attachments);
  assert.equal(rows[1].context, null);
  db.closeDatabase();
});
