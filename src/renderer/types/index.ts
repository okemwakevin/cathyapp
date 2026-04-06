// ─── Shared types used by both main and renderer processes ───────────────────

export type Priority = 'Urgent' | 'Important' | 'Normal' | 'Low';
export type TaskStatus = 'pending' | 'in_progress' | 'done' | 'cancelled';
export type SyncStatus = 'idle' | 'syncing' | 'error';
export type ServiceName = 'gmail' | 'slack' | 'calendar';
export type InsightType = 'daily_summary' | 'trend' | 'recommendation' | 'workflow_trigger';

// ─── Data Models ──────────────────────────────────────────────────────────────

export interface Email {
  id: string;
  thread_id: string;
  subject: string;
  sender: string;
  sender_email: string;
  recipients: string[];
  content?: string;
  snippet?: string;
  timestamp: number;
  labels: string[];
  ai_category?: Priority;
  ai_summary?: string;
  ai_action_items: string[];
  ai_priority_score: number;
  is_read: boolean;
  has_attachments: boolean;
  attachment_names: string[];
  created_at?: number;
}

export interface SlackMessage {
  id: string;
  channel_id: string;
  channel_name?: string;
  user_id: string;
  username?: string;
  content: string;
  timestamp: number;
  thread_ts?: string;
  is_thread_reply: boolean;
  ai_category?: Priority;
  ai_summary?: string;
  ai_priority_score: number;
  is_urgent: boolean;
  created_at?: number;
}

export interface Task {
  id: string;
  title: string;
  description?: string;
  source_type: 'email' | 'slack' | 'manual';
  source_id?: string;
  priority: Priority;
  priority_score: number;
  status: TaskStatus;
  deadline?: number;
  tags: string[];
  created_at?: number;
  updated_at?: number;
}

export interface CalendarEvent {
  id: string;
  google_event_id?: string;
  title: string;
  description?: string;
  start_time: number;
  end_time: number;
  location?: string;
  participants: string[];
  meeting_link?: string;
  source_type?: string;
  source_id?: string;
  reminder_sent?: boolean;
  created_at?: number;
}

export interface AiInsight {
  id: string;
  type: InsightType;
  title: string;
  content: string;
  metadata: Record<string, unknown>;
  created_at?: number;
  expires_at?: number;
}

export interface SyncState {
  service: ServiceName;
  last_synced_at?: number;
  last_history_id?: string;
  cursor?: string;
  status: SyncStatus;
  error_message?: string;
  total_synced: number;
}

export interface OperationLog {
  id?: number;
  level: 'info' | 'warn' | 'error';
  category: string;
  message: string;
  metadata?: Record<string, unknown>;
  created_at?: number;
}

// ─── Auth & Config ────────────────────────────────────────────────────────────

export interface AuthStatus {
  claude: boolean;
  gmail: boolean;
  slack: boolean;
  calendar: boolean;
}

export interface AppSettings {
  syncIntervalMinutes: number;
  notificationsEnabled: boolean;
  autoProcessAi: boolean;
  reminderLeadMinutes: number;
}

// ─── IPC Payloads ─────────────────────────────────────────────────────────────

export interface DashboardData {
  emails: Email[];
  slackMessages: SlackMessage[];
  tasks: Task[];
  calendarEvents: CalendarEvent[];
  insights: AiInsight[];
  syncStates: Record<ServiceName, SyncState | null>;
}

export interface SyncResult {
  service: ServiceName;
  success: boolean;
  count: number;
  error?: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  scope?: string;
}

// ─── AI Processing ────────────────────────────────────────────────────────────

export interface AiEmailAnalysis {
  category: Priority;
  summary: string;
  action_items: string[];
  priority_score: number;
  detected_meetings: DetectedMeeting[];
  detected_tasks: string[];
  labels: string[];
}

export interface AiSlackAnalysis {
  category: Priority;
  summary: string;
  is_urgent: boolean;
  priority_score: number;
  action_items: string[];
  detected_meetings: DetectedMeeting[];
}

export interface DetectedMeeting {
  title: string;
  date?: string;
  time?: string;
  participants: string[];
  location?: string;
  meeting_link?: string;
  context: string;
}

export interface DailySummary {
  date: string;
  urgent_count: number;
  task_count: number;
  meeting_count: number;
  top_priorities: string[];
  briefing: string;
  recommendations: string[];
}

// ─── Electron API (exposed to renderer via contextBridge) ─────────────────────

export interface ElectronAPI {
  // Auth
  startGmailAuth: () => Promise<{ success: boolean; error?: string }>;
  startSlackAuth: () => Promise<{ success: boolean; error?: string }>;
  saveClaudeApiKey: (key: string) => Promise<{ success: boolean; error?: string }>;
  getAuthStatus: () => Promise<AuthStatus>;
  revokeAuth: (service: 'gmail' | 'slack' | 'claude') => Promise<void>;

  // Data
  getDashboardData: () => Promise<DashboardData>;
  getEmails: (opts?: { category?: string; limit?: number }) => Promise<Email[]>;
  getSlackMessages: (opts?: { channelId?: string; limit?: number }) => Promise<SlackMessage[]>;
  getTasks: (opts?: { status?: string }) => Promise<Task[]>;
  getCalendarEvents: () => Promise<CalendarEvent[]>;
  getInsights: () => Promise<AiInsight[]>;
  getLogs: (opts?: { limit?: number; level?: string }) => Promise<OperationLog[]>;
  updateTaskStatus: (id: string, status: TaskStatus) => Promise<void>;

  // Sync
  triggerSync: (service?: ServiceName) => Promise<SyncResult[]>;
  getSyncStates: () => Promise<Record<ServiceName, SyncState | null>>;

  // Settings
  getSettings: () => Promise<AppSettings>;
  saveSettings: (settings: AppSettings) => Promise<void>;

  // Events (renderer subscribes)
  onSyncProgress: (cb: (data: { service: ServiceName; status: SyncStatus; message: string }) => void) => () => void;
  onNewInsight: (cb: (insight: AiInsight) => void) => () => void;
  onNotification: (cb: (data: { title: string; body: string }) => void) => () => void;
  onDataUpdated: (cb: (data: Partial<DashboardData>) => void) => () => void;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}
