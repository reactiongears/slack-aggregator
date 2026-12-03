import Database from "better-sqlite3";
import path from "path";

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;

  const dbPath = process.env.SA_DB_PATH || path.join(process.cwd(), "data", "cache.db");
  db = new Database(dbPath);

  // Enable WAL mode for better concurrent read performance
  db.pragma("journal_mode = WAL");

  db.exec(`
    CREATE TABLE IF NOT EXISTS channels (
      workspace_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      name TEXT,
      type TEXT,
      last_read TEXT,
      latest_ts TEXT,
      user_id TEXT,
      updated_at INTEGER,
      PRIMARY KEY (workspace_id, channel_id)
    );

    CREATE TABLE IF NOT EXISTS users (
      workspace_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      display_name TEXT,
      real_name TEXT,
      avatar_url TEXT,
      updated_at INTEGER,
      PRIMARY KEY (workspace_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      team_id TEXT NOT NULL,
      team_name TEXT,
      team_domain TEXT,
      icon_url TEXT,
      my_user_id TEXT,
      updated_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS auto_replies (
      id TEXT PRIMARY KEY,
      scope TEXT NOT NULL CHECK(scope IN ('global', 'workspace', 'channel', 'dm', 'user')),
      workspace_id TEXT,
      channel_id TEXT,
      channel_name TEXT,
      user_id TEXT,
      user_name TEXT,
      reply_text TEXT NOT NULL,
      start_time INTEGER NOT NULL,
      end_time INTEGER NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auto_reply_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rule_id TEXT NOT NULL,
      workspace_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      message_ts TEXT NOT NULL,
      replied_at INTEGER NOT NULL,
      UNIQUE(rule_id, workspace_id, channel_id, message_ts)
    );

    CREATE TABLE IF NOT EXISTS scheduled_messages (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      channel_name TEXT,
      text TEXT NOT NULL,
      schedule_type TEXT NOT NULL CHECK(schedule_type IN ('once', 'daily', 'days_of_week')),
      time TEXT NOT NULL,
      days_of_week TEXT,
      next_run INTEGER NOT NULL,
      end_time INTEGER,
      enabled INTEGER NOT NULL DEFAULT 1,
      last_sent INTEGER,
      last_error TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  return db;
}
