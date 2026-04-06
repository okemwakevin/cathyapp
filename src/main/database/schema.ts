// Database schema definitions — all DDL in one place

export const CREATE_TABLES_SQL = `
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  -- ─────────────────────────────────────────────
  -- Emails
  -- ─────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS emails (
    id TEXT PRIMARY KEY,
    thread_id TEXT NOT NULL,
    subject TEXT,
    sender TEXT NOT NULL,
    sender_email TEXT NOT NULL,
    recipients TEXT,                -- JSON array
    content TEXT,
    snippet TEXT,
    timestamp INTEGER NOT NULL,     -- Unix ms
    labels TEXT DEFAULT '[]',       -- JSON array (Gmail labels)
    ai_category TEXT,               -- Urgent|Important|Normal|Low
    ai_summary TEXT,
    ai_action_items TEXT DEFAULT '[]', -- JSON array
    ai_priority_score REAL DEFAULT 0.5,
    is_read INTEGER DEFAULT 0,
    has_attachments INTEGER DEFAULT 0,
    attachment_names TEXT DEFAULT '[]',
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000)
  );

  CREATE INDEX IF NOT EXISTS idx_emails_timestamp ON emails(timestamp DESC);
  CREATE INDEX IF NOT EXISTS idx_emails_category ON emails(ai_category);
  CREATE INDEX IF NOT EXISTS idx_emails_thread ON emails(thread_id);

  -- ─────────────────────────────────────────────
  -- Slack Messages
  -- ─────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS slack_messages (
    id TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL,
    channel_name TEXT,
    user_id TEXT NOT NULL,
    username TEXT,
    content TEXT NOT NULL,
    timestamp INTEGER NOT NULL,
    thread_ts TEXT,
    is_thread_reply INTEGER DEFAULT 0,
    ai_category TEXT,
    ai_summary TEXT,
    ai_priority_score REAL DEFAULT 0.5,
    is_urgent INTEGER DEFAULT 0,
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000)
  );

  CREATE INDEX IF NOT EXISTS idx_slack_timestamp ON slack_messages(timestamp DESC);
  CREATE INDEX IF NOT EXISTS idx_slack_channel ON slack_messages(channel_id);
  CREATE INDEX IF NOT EXISTS idx_slack_urgent ON slack_messages(is_urgent);

  -- ─────────────────────────────────────────────
  -- Tasks (extracted by AI from emails/messages)
  -- ─────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT,
    source_type TEXT NOT NULL,      -- email|slack
    source_id TEXT,
    priority TEXT DEFAULT 'Normal', -- Urgent|High|Normal|Low
    priority_score REAL DEFAULT 0.5,
    status TEXT DEFAULT 'pending',  -- pending|in_progress|done|cancelled
    deadline INTEGER,               -- Unix ms, nullable
    tags TEXT DEFAULT '[]',         -- JSON array
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000),
    updated_at INTEGER DEFAULT (strftime('%s','now') * 1000)
  );

  CREATE INDEX IF NOT EXISTS idx_tasks_priority ON tasks(priority_score DESC);
  CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
  CREATE INDEX IF NOT EXISTS idx_tasks_deadline ON tasks(deadline);

  -- ─────────────────────────────────────────────
  -- Calendar Events
  -- ─────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS calendar_events (
    id TEXT PRIMARY KEY,
    google_event_id TEXT UNIQUE,
    title TEXT NOT NULL,
    description TEXT,
    start_time INTEGER NOT NULL,    -- Unix ms
    end_time INTEGER NOT NULL,
    location TEXT,
    participants TEXT DEFAULT '[]', -- JSON array of email strings
    meeting_link TEXT,
    source_type TEXT,               -- email|slack|manual
    source_id TEXT,
    reminder_sent INTEGER DEFAULT 0,
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000)
  );

  CREATE INDEX IF NOT EXISTS idx_events_start ON calendar_events(start_time);

  -- ─────────────────────────────────────────────
  -- AI Insights / Daily Briefings
  -- ─────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS ai_insights (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,             -- daily_summary|trend|recommendation|workflow_trigger
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    metadata TEXT DEFAULT '{}',     -- JSON object
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000),
    expires_at INTEGER
  );

  CREATE INDEX IF NOT EXISTS idx_insights_created ON ai_insights(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_insights_type ON ai_insights(type);

  -- ─────────────────────────────────────────────
  -- Sync State
  -- ─────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS sync_state (
    service TEXT PRIMARY KEY,       -- gmail|slack|calendar
    last_synced_at INTEGER,
    last_history_id TEXT,           -- Gmail history ID for incremental sync
    cursor TEXT,                    -- Slack cursor for pagination
    status TEXT DEFAULT 'idle',     -- idle|syncing|error
    error_message TEXT,
    total_synced INTEGER DEFAULT 0
  );

  -- ─────────────────────────────────────────────
  -- App Config (stored preferences)
  -- ─────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS app_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at INTEGER DEFAULT (strftime('%s','now') * 1000)
  );

  -- ─────────────────────────────────────────────
  -- Audit / Operation Logs
  -- ─────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS operation_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    level TEXT NOT NULL,            -- info|warn|error
    category TEXT NOT NULL,         -- sync|ai|workflow|auth|notification
    message TEXT NOT NULL,
    metadata TEXT DEFAULT '{}',
    created_at INTEGER DEFAULT (strftime('%s','now') * 1000)
  );

  CREATE INDEX IF NOT EXISTS idx_logs_created ON operation_logs(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_logs_level ON operation_logs(level);
`;
