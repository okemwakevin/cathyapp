import path from 'path';
import { app } from 'electron';
import Database from 'better-sqlite3';
import { CREATE_TABLES_SQL } from './schema';
import type {
  Email, SlackMessage, Task, CalendarEvent, AiInsight, SyncState, OperationLog
} from '../../renderer/types';

let _db: Database.Database | null = null;

function getDbPath(): string {
  const userData = app.getPath('userData');
  return path.join(userData, 'cathyapp.db');
}

export function getDb(): Database.Database {
  if (!_db) {
    _db = new Database(getDbPath());
    _db.pragma('journal_mode = WAL');
    _db.pragma('foreign_keys = ON');
    _db.exec(CREATE_TABLES_SQL);
  }
  return _db;
}

export function closeDb(): void {
  if (_db) {
    _db.close();
    _db = null;
  }
}

// ─── Emails ───────────────────────────────────────────────────────────────────

export function upsertEmail(email: Email): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO emails (
      id, thread_id, subject, sender, sender_email, recipients, content,
      snippet, timestamp, labels, ai_category, ai_summary, ai_action_items,
      ai_priority_score, is_read, has_attachments, attachment_names
    ) VALUES (
      @id, @thread_id, @subject, @sender, @sender_email, @recipients, @content,
      @snippet, @timestamp, @labels, @ai_category, @ai_summary, @ai_action_items,
      @ai_priority_score, @is_read, @has_attachments, @attachment_names
    )
    ON CONFLICT(id) DO UPDATE SET
      ai_category = excluded.ai_category,
      ai_summary = excluded.ai_summary,
      ai_action_items = excluded.ai_action_items,
      ai_priority_score = excluded.ai_priority_score,
      labels = excluded.labels,
      is_read = excluded.is_read
  `).run({
    ...email,
    recipients: JSON.stringify(email.recipients ?? []),
    labels: JSON.stringify(email.labels ?? []),
    ai_action_items: JSON.stringify(email.ai_action_items ?? []),
    attachment_names: JSON.stringify(email.attachment_names ?? []),
    is_read: email.is_read ? 1 : 0,
    has_attachments: email.has_attachments ? 1 : 0,
  });
}

export function getEmails(opts: {
  limit?: number;
  offset?: number;
  category?: string;
  since?: number;
} = {}): Email[] {
  const db = getDb();
  const { limit = 50, offset = 0, category, since } = opts;
  let sql = 'SELECT * FROM emails WHERE 1=1';
  const params: Record<string, unknown> = { limit, offset };
  if (category) { sql += ' AND ai_category = @category'; params.category = category; }
  if (since) { sql += ' AND timestamp >= @since'; params.since = since; }
  sql += ' ORDER BY timestamp DESC LIMIT @limit OFFSET @offset';

  const rows = db.prepare(sql).all(params) as Record<string, unknown>[];
  return rows.map(parseEmail);
}

export function getEmailById(id: string): Email | null {
  const row = getDb().prepare('SELECT * FROM emails WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? parseEmail(row) : null;
}

function parseEmail(row: Record<string, unknown>): Email {
  return {
    ...(row as unknown as Email),
    recipients: safeParseJSON(row.recipients as string, []),
    labels: safeParseJSON(row.labels as string, []),
    ai_action_items: safeParseJSON(row.ai_action_items as string, []),
    attachment_names: safeParseJSON(row.attachment_names as string, []),
    is_read: Boolean(row.is_read),
    has_attachments: Boolean(row.has_attachments),
  };
}

// ─── Slack Messages ───────────────────────────────────────────────────────────

export function upsertSlackMessage(msg: SlackMessage): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO slack_messages (
      id, channel_id, channel_name, user_id, username, content,
      timestamp, thread_ts, is_thread_reply, ai_category, ai_summary,
      ai_priority_score, is_urgent
    ) VALUES (
      @id, @channel_id, @channel_name, @user_id, @username, @content,
      @timestamp, @thread_ts, @is_thread_reply, @ai_category, @ai_summary,
      @ai_priority_score, @is_urgent
    )
    ON CONFLICT(id) DO UPDATE SET
      ai_category = excluded.ai_category,
      ai_summary = excluded.ai_summary,
      ai_priority_score = excluded.ai_priority_score,
      is_urgent = excluded.is_urgent
  `).run({
    ...msg,
    is_thread_reply: msg.is_thread_reply ? 1 : 0,
    is_urgent: msg.is_urgent ? 1 : 0,
  });
}

export function getSlackMessages(opts: {
  limit?: number;
  offset?: number;
  channelId?: string;
  urgentOnly?: boolean;
} = {}): SlackMessage[] {
  const db = getDb();
  const { limit = 50, offset = 0, channelId, urgentOnly } = opts;
  let sql = 'SELECT * FROM slack_messages WHERE 1=1';
  const params: Record<string, unknown> = { limit, offset };
  if (channelId) { sql += ' AND channel_id = @channelId'; params.channelId = channelId; }
  if (urgentOnly) { sql += ' AND is_urgent = 1'; }
  sql += ' ORDER BY timestamp DESC LIMIT @limit OFFSET @offset';

  const rows = db.prepare(sql).all(params) as Record<string, unknown>[];
  return rows.map(row => ({
    ...(row as unknown as SlackMessage),
    is_thread_reply: Boolean(row.is_thread_reply),
    is_urgent: Boolean(row.is_urgent),
  }));
}

// ─── Tasks ────────────────────────────────────────────────────────────────────

export function upsertTask(task: Task): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO tasks (
      id, title, description, source_type, source_id, priority,
      priority_score, status, deadline, tags
    ) VALUES (
      @id, @title, @description, @source_type, @source_id, @priority,
      @priority_score, @status, @deadline, @tags
    )
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      description = excluded.description,
      priority = excluded.priority,
      priority_score = excluded.priority_score,
      status = excluded.status,
      deadline = excluded.deadline,
      tags = excluded.tags,
      updated_at = strftime('%s','now') * 1000
  `).run({ ...task, tags: JSON.stringify(task.tags ?? []) });
}

export function getTasks(opts: {
  limit?: number;
  status?: string;
  priority?: string;
} = {}): Task[] {
  const db = getDb();
  const { limit = 100, status, priority } = opts;
  let sql = 'SELECT * FROM tasks WHERE 1=1';
  const params: Record<string, unknown> = { limit };
  if (status) { sql += ' AND status = @status'; params.status = status; }
  if (priority) { sql += ' AND priority = @priority'; params.priority = priority; }
  sql += ' ORDER BY priority_score DESC, deadline ASC NULLS LAST LIMIT @limit';

  const rows = db.prepare(sql).all(params) as Record<string, unknown>[];
  return rows.map(row => ({
    ...(row as unknown as Task),
    tags: safeParseJSON(row.tags as string, []),
  }));
}

export function updateTaskStatus(id: string, status: Task['status']): void {
  getDb().prepare(
    `UPDATE tasks SET status = ?, updated_at = strftime('%s','now') * 1000 WHERE id = ?`
  ).run(status, id);
}

// ─── Calendar Events ──────────────────────────────────────────────────────────

export function upsertCalendarEvent(event: CalendarEvent): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO calendar_events (
      id, google_event_id, title, description, start_time, end_time,
      location, participants, meeting_link, source_type, source_id
    ) VALUES (
      @id, @google_event_id, @title, @description, @start_time, @end_time,
      @location, @participants, @meeting_link, @source_type, @source_id
    )
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      description = excluded.description,
      start_time = excluded.start_time,
      end_time = excluded.end_time,
      participants = excluded.participants,
      meeting_link = excluded.meeting_link,
      google_event_id = excluded.google_event_id
  `).run({
    ...event,
    participants: JSON.stringify(event.participants ?? []),
  });
}

export function getUpcomingEvents(withinMs = 7 * 24 * 60 * 60 * 1000): CalendarEvent[] {
  const now = Date.now();
  const until = now + withinMs;
  const rows = getDb().prepare(
    'SELECT * FROM calendar_events WHERE start_time >= ? AND start_time <= ? ORDER BY start_time ASC'
  ).all(now, until) as Record<string, unknown>[];
  return rows.map(row => ({
    ...(row as unknown as CalendarEvent),
    participants: safeParseJSON(row.participants as string, []),
  }));
}

export function getEventsNeedingReminder(): CalendarEvent[] {
  const now = Date.now();
  const thirtyMin = 30 * 60 * 1000;
  const rows = getDb().prepare(
    `SELECT * FROM calendar_events
     WHERE start_time BETWEEN ? AND ?
       AND reminder_sent = 0
     ORDER BY start_time ASC`
  ).all(now, now + thirtyMin) as Record<string, unknown>[];
  return rows.map(row => ({
    ...(row as unknown as CalendarEvent),
    participants: safeParseJSON(row.participants as string, []),
  }));
}

export function markReminderSent(id: string): void {
  getDb().prepare('UPDATE calendar_events SET reminder_sent = 1 WHERE id = ?').run(id);
}

// ─── AI Insights ──────────────────────────────────────────────────────────────

export function insertInsight(insight: Omit<AiInsight, 'created_at'>): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO ai_insights (id, type, title, content, metadata, expires_at)
    VALUES (@id, @type, @title, @content, @metadata, @expires_at)
  `).run({
    ...insight,
    metadata: JSON.stringify(insight.metadata ?? {}),
  });
}

export function getInsights(limit = 20): AiInsight[] {
  const now = Date.now();
  const rows = getDb().prepare(
    `SELECT * FROM ai_insights
     WHERE expires_at IS NULL OR expires_at > ?
     ORDER BY created_at DESC LIMIT ?`
  ).all(now, limit) as Record<string, unknown>[];
  return rows.map(row => ({
    ...(row as unknown as AiInsight),
    metadata: safeParseJSON(row.metadata as string, {}),
  }));
}

export function pruneExpiredInsights(): void {
  getDb().prepare('DELETE FROM ai_insights WHERE expires_at IS NOT NULL AND expires_at < ?')
    .run(Date.now());
}

// ─── Sync State ───────────────────────────────────────────────────────────────

export function getSyncState(service: string): SyncState | null {
  const row = getDb().prepare('SELECT * FROM sync_state WHERE service = ?').get(service) as SyncState | undefined;
  return row ?? null;
}

export function updateSyncState(service: string, update: Partial<SyncState>): void {
  const db = getDb();
  const existing = getSyncState(service);
  if (existing) {
    const sets = Object.keys(update).map(k => `${k} = @${k}`).join(', ');
    db.prepare(`UPDATE sync_state SET ${sets} WHERE service = @service`)
      .run({ ...update, service });
  } else {
    db.prepare(`INSERT INTO sync_state (service, last_synced_at, last_history_id, cursor, status)
                VALUES (@service, @last_synced_at, @last_history_id, @cursor, @status)`)
      .run({
        service,
        last_synced_at: null,
        last_history_id: null,
        cursor: null,
        status: 'idle',
        ...update,
      });
  }
}

// ─── Config ───────────────────────────────────────────────────────────────────

export function getConfig(key: string): string | null {
  const row = getDb().prepare('SELECT value FROM app_config WHERE key = ?').get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

export function setConfig(key: string, value: string): void {
  getDb().prepare(`
    INSERT INTO app_config (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = strftime('%s','now') * 1000
  `).run(key, value);
}

// ─── Logs ─────────────────────────────────────────────────────────────────────

export function appendLog(log: Omit<OperationLog, 'id' | 'created_at'>): void {
  getDb().prepare(`
    INSERT INTO operation_logs (level, category, message, metadata)
    VALUES (@level, @category, @message, @metadata)
  `).run({ ...log, metadata: JSON.stringify(log.metadata ?? {}) });
}

export function getLogs(opts: { limit?: number; level?: string; category?: string } = {}): OperationLog[] {
  const { limit = 200, level, category } = opts;
  let sql = 'SELECT * FROM operation_logs WHERE 1=1';
  const params: Record<string, unknown> = { limit };
  if (level) { sql += ' AND level = @level'; params.level = level; }
  if (category) { sql += ' AND category = @category'; params.category = category; }
  sql += ' ORDER BY created_at DESC LIMIT @limit';

  const rows = getDb().prepare(sql).all(params) as Record<string, unknown>[];
  return rows.map(row => ({
    ...(row as unknown as OperationLog),
    metadata: safeParseJSON(row.metadata as string, {}),
  }));
}

export function pruneOldLogs(olderThanMs = 7 * 24 * 60 * 60 * 1000): void {
  getDb().prepare('DELETE FROM operation_logs WHERE created_at < ?')
    .run(Date.now() - olderThanMs);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function safeParseJSON<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try { return JSON.parse(value) as T; } catch { return fallback; }
}
