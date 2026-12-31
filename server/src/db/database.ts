import { DatabaseSync } from 'node:sqlite';
import { Pool } from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, '../../data');
const uploadsDir = path.resolve(__dirname, '../../uploads');

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

export const dbPath = process.env.CONNECTORS_DB_PATH
  ? path.resolve(process.env.CONNECTORS_DB_PATH)
  : path.join(dataDir, 'connectors.db');
export const uploadRoot = uploadsDir;

const databaseUrl = process.env.DATABASE_URL?.trim();
export const isPostgres = Boolean(databaseUrl);

const pgPool = databaseUrl
  ? new Pool({
      connectionString: databaseUrl,
      ssl: databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1') ? false : { rejectUnauthorized: false },
    })
  : null;

const sqliteDb = !pgPool ? new DatabaseSync(dbPath) : null;
if (sqliteDb) {
  sqliteDb.exec('PRAGMA journal_mode = WAL;');
  sqliteDb.exec('PRAGMA foreign_keys = ON;');
}

function toPgSql(sql: string): string {
  let out = '';
  let idx = 1;
  let inSingleQuote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== '\\') {
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      out += `$${idx++}`;
    } else {
      out += ch;
    }
  }
  if (/^\s*INSERT\s+OR\s+IGNORE\s+INTO\s+/i.test(out)) {
    out = out.replace(/^\s*INSERT\s+OR\s+IGNORE\s+INTO\s+/i, 'INSERT INTO ');
    out = `${out.replace(/;\s*$/, '')} ON CONFLICT DO NOTHING`;
  }
  return out;
}

export const db = {
  async get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined> {
    if (pgPool) {
      const res = await pgPool.query(toPgSql(sql), params);
      return (res.rows[0] as T | undefined) ?? undefined;
    }
    return sqliteDb!.prepare(sql).get(...(params as any[])) as T | undefined;
  },

  async all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]> {
    if (pgPool) {
      const res = await pgPool.query(toPgSql(sql), params);
      return res.rows as T[];
    }
    return sqliteDb!.prepare(sql).all(...(params as any[])) as T[];
  },

  async run(sql: string, ...params: unknown[]): Promise<{ changes: number }> {
    if (pgPool) {
      const res = await pgPool.query(toPgSql(sql), params);
      return { changes: res.rowCount ?? 0 };
    }
    const info = sqliteDb!.prepare(sql).run(...(params as any[]));
    return { changes: Number(info.changes ?? 0) };
  },

  async exec(sql: string): Promise<void> {
    if (pgPool) {
      await pgPool.query(sql);
      return;
    }
    sqliteDb!.exec(sql);
  },
};

export async function initSchema(): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      avatar_color TEXT NOT NULL DEFAULT '#4F46E5',
      avatar_url TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL DEFAULT 'Team Member',
      department TEXT NOT NULL DEFAULT 'General',
      status TEXT NOT NULL DEFAULT 'online',
      custom_status TEXT NOT NULL DEFAULT '',
      theme TEXT NOT NULL DEFAULT 'light',
      notification_prefs TEXT NOT NULL DEFAULT '{"messages":true,"calls":true,"meetings":true,"mentions":true,"files":true,"sound":true,"dnd":false}',
      privacy_prefs TEXT NOT NULL DEFAULT '{"showReadReceipts":true,"showTyping":true,"showLastSeen":true,"allowCallsFrom":"everyone"}',
      public_key TEXT NOT NULL DEFAULT '',
      auth_provider TEXT NOT NULL DEFAULT 'email',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL,
      device_info TEXT NOT NULL DEFAULT 'Web Browser',
      ip_address TEXT NOT NULL DEFAULT '127.0.0.1',
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS contacts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      contact_id TEXT NOT NULL,
      group_name TEXT NOT NULL DEFAULT 'General',
      status TEXT NOT NULL DEFAULT 'accepted',
      requester_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, contact_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (contact_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS blocked_users (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      blocked_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, blocked_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (blocked_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL DEFAULT 'dm',
      name TEXT NOT NULL DEFAULT '',
      avatar_color TEXT NOT NULL DEFAULT '#4F46E5',
      avatar_url TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS conversation_members (
      conversation_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      unread_count INTEGER NOT NULL DEFAULT 0,
      last_read_at TEXT,
      muted INTEGER NOT NULL DEFAULT 0,
      is_favorite INTEGER NOT NULL DEFAULT 0,
      is_hidden INTEGER NOT NULL DEFAULT 0,
      request_status TEXT NOT NULL DEFAULT 'accepted',
      PRIMARY KEY (conversation_id, user_id),
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS teams (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      avatar_color TEXT NOT NULL DEFAULT '#06B6D4',
      is_public INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS team_members (
      team_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      joined_at TEXT NOT NULL,
      PRIMARY KEY (team_id, user_id),
      FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS channels (
      id TEXT PRIMARY KEY,
      team_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL DEFAULT 'public',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS channel_members (
      channel_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      added_at TEXT NOT NULL,
      PRIMARY KEY (channel_id, user_id),
      FOREIGN KEY (channel_id) REFERENCES channels(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT,
      channel_id TEXT,
      thread_parent_id TEXT,
      sender_id TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL DEFAULT 'text',
      attachments TEXT NOT NULL DEFAULT '[]',
      reply_to_id TEXT,
      forwarded_from TEXT,
      reactions TEXT NOT NULL DEFAULT '{}',
      is_pinned INTEGER NOT NULL DEFAULT 0,
      is_edited INTEGER NOT NULL DEFAULT 0,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      read_by TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_messages_chan ON messages(channel_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages(thread_parent_id, created_at);

    CREATE TABLE IF NOT EXISTS meetings (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      host_id TEXT NOT NULL,
      meeting_code TEXT UNIQUE NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      recurrence TEXT NOT NULL DEFAULT 'none',
      status TEXT NOT NULL DEFAULT 'scheduled',
      participants TEXT NOT NULL DEFAULT '[]',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (host_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS calls (
      id TEXT PRIMARY KEY,
      caller_id TEXT NOT NULL,
      participants TEXT NOT NULL DEFAULT '[]',
      type TEXT NOT NULL DEFAULT 'audio',
      is_group INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ended',
      started_at TEXT NOT NULL,
      ended_at TEXT,
      duration_seconds INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS files (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size INTEGER NOT NULL,
      path TEXT NOT NULL,
      uploaded_by TEXT NOT NULL,
      conversation_id TEXT,
      channel_id TEXT,
      permissions TEXT NOT NULL DEFAULT 'team',
      shared_with TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      link TEXT NOT NULL DEFAULT '',
      is_read INTEGER NOT NULL DEFAULT 0,
      metadata TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS meeting_records (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL,
      meeting_code TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      call_type TEXT NOT NULL DEFAULT 'audio',
      is_group INTEGER NOT NULL DEFAULT 0,
      host_id TEXT NOT NULL,
      participants TEXT NOT NULL DEFAULT '[]',
      started_at TEXT NOT NULL,
      ended_at TEXT,
      duration_seconds INTEGER NOT NULL DEFAULT 0,
      overview TEXT NOT NULL DEFAULT '',
      discussion_points TEXT NOT NULL DEFAULT '[]',
      decisions TEXT NOT NULL DEFAULT '[]',
      action_items TEXT NOT NULL DEFAULT '[]',
      pending_questions TEXT NOT NULL DEFAULT '[]',
      next_steps TEXT NOT NULL DEFAULT '[]',
      retention_days INTEGER NOT NULL DEFAULT 90,
      transcription_consent TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS meeting_transcripts (
      id TEXT PRIMARY KEY,
      meeting_record_id TEXT NOT NULL,
      room_id TEXT NOT NULL,
      speaker_id TEXT NOT NULL,
      speaker_name TEXT NOT NULL,
      text_encrypted TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en-US',
      timestamp_ms BIGINT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (meeting_record_id) REFERENCES meeting_records(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_meeting_transcripts_rec ON meeting_transcripts(meeting_record_id, timestamp_ms);

    CREATE TABLE IF NOT EXISTS meeting_tasks (
      id TEXT PRIMARY KEY,
      meeting_record_id TEXT NOT NULL,
      title TEXT NOT NULL,
      assignee_id TEXT NOT NULL DEFAULT '',
      assignee_name TEXT NOT NULL DEFAULT '',
      due_text TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (meeting_record_id) REFERENCES meeting_records(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS meeting_recordings (
      meeting_record_id TEXT PRIMARY KEY,
      mime_type TEXT NOT NULL DEFAULT 'video/webm',
      size BIGINT NOT NULL DEFAULT 0,
      data_base64 TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (meeting_record_id) REFERENCES meeting_records(id) ON DELETE CASCADE
    );
  `);

  const alterCols = [
    "ALTER TABLE users ADD COLUMN public_key TEXT NOT NULL DEFAULT ''",
    'ALTER TABLE conversation_members ADD COLUMN is_favorite INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE conversation_members ADD COLUMN is_hidden INTEGER NOT NULL DEFAULT 0',
    "ALTER TABLE users ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'email'",
    "ALTER TABLE conversation_members ADD COLUMN request_status TEXT NOT NULL DEFAULT 'accepted'",
    "ALTER TABLE users ADD COLUMN avatar_url TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE conversations ADD COLUMN avatar_url TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE meeting_records ADD COLUMN recording_url TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE meeting_records ADD COLUMN recording_mime TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE meeting_records ADD COLUMN recording_size INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE meeting_records ADD COLUMN recording_status TEXT NOT NULL DEFAULT 'none'",
    "ALTER TABLE meeting_records ADD COLUMN transcript_status TEXT NOT NULL DEFAULT 'none'",
    "ALTER TABLE meeting_records ADD COLUMN transcript_edited INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE meeting_transcripts ADD COLUMN is_edited INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE meeting_transcripts ADD COLUMN original_text_encrypted TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE meeting_transcripts ALTER COLUMN timestamp_ms TYPE BIGINT",
    "ALTER TABLE files ADD COLUMN data_base64 TEXT NOT NULL DEFAULT ''",
  ];
  for (const stmt of alterCols) {
    try {
      await db.exec(stmt);
    } catch {
      // column already exists
    }
  }
}
