import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import os from 'node:os';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverEntry = path.resolve(__dirname, '../dist/index.js');
const PORT = 4099;
const BASE = `http://localhost:${PORT}/api`;
const TEST_DB = path.join(os.tmpdir(), `connectors-test-${Date.now()}.db`);

let proc;

test.before(async () => {
  proc = spawn(process.execPath, [serverEntry], {
    env: { ...process.env, PORT: String(PORT), CONNECTORS_DB_PATH: TEST_DB },
    stdio: 'pipe',
  });

  // Wait until /api/health responds
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`${BASE}/health`);
      if (r.ok) return;
    } catch {
      await new Promise((res) => setTimeout(res, 150));
    }
  }
  throw new Error('Server failed to start for tests');
});

test.after(() => {
  if (proc) proc.kill();
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.unlinkSync(`${TEST_DB}${suffix}`);
    } catch {
      // ignore cleanup errors
    }
  }
});

test('Health check & Demo auth + Chat + Teams + Meetings + AI', async () => {
  const health = await fetch(`${BASE}/health`).then((r) => r.json());
  assert.equal(health.status, 'ok');
  assert.equal(health.product, 'Connectors');

  // Demo login
  const demo = await fetch(`${BASE}/auth/demo`, { method: 'POST' }).then((r) => r.json());
  assert.ok(demo.token);
  assert.equal(demo.user.email, 'alex@connectors.io');

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${demo.token}`,
  };

  // Conversations & Send/Edit/React/Pin
  const convRes = await fetch(`${BASE}/chat/conversations`, { headers }).then((r) => r.json());
  assert.ok(convRes.conversations.length >= 3);
  const convId = convRes.conversations[0].id;

  const sent = await fetch(`${BASE}/chat/conversations/${convId}/messages`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ content: 'Automated test message from Connectors suite' }),
  }).then((r) => r.json());
  assert.equal(sent.message.content, 'Automated test message from Connectors suite');

  const reacted = await fetch(`${BASE}/chat/messages/${sent.message.id}/react`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ emoji: '🚀' }),
  }).then((r) => r.json());
  assert.ok(reacted.message.reactions['🚀'].includes(demo.user.id));

  // Teams & Channels
  const teams = await fetch(`${BASE}/teams`, { headers }).then((r) => r.json());
  assert.ok(teams.teams.length >= 2);

  // Meetings
  const mtg = await fetch(`${BASE}/meetings`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ title: 'Test Sync', instant: true }),
  }).then((r) => r.json());
  assert.ok(mtg.meeting_code.startsWith('conn-'));

  // AI Rewrite & Summarize
  const rw = await fetch(`${BASE}/ai/rewrite`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ text: 'hey team let us ship this', tone: 'professional' }),
  }).then((r) => r.json());
  assert.ok(typeof rw.rewritten === 'string' && rw.rewritten.toLowerCase().includes('ship this'));

  const sum = await fetch(`${BASE}/ai/summarize`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ conversationId: convId }),
  }).then((r) => r.json());
  assert.ok(sum.messageCount >= 1);
});
