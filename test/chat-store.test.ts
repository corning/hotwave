import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

test('聊天 user/assistant 同一 runId 都能落库', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'hotwave-unit-'));
  process.env.HOTWAVE_HOME = home;
  const db = await import('../src/data/db.js');
  const { ChatStore } = await import('../src/data/stores.js');
  db.openDatabase();
  const store = new ChatStore();
  store.append('main', 'user', '你好', 'run-1');
  store.append('main', 'assistant', '你好，我是热浪', 'run-1');
  const rows = store.history('main', 10);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].role, 'user');
  assert.equal(rows[1].role, 'assistant');

  const page = store.historyPage({ agentId: 'main', limit: 2 });
  assert.equal(page.length, 2);
  assert.equal(page[0].content, '你好');
  assert.equal(page[1].content, '你好，我是热浪');
  db.closeDatabase();
});
