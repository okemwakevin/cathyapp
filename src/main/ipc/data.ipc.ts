import { ipcMain } from 'electron';
import {
  getEmails, getSlackMessages, getTasks, getUpcomingEvents,
  getInsights, getLogs, getSyncState, updateTaskStatus
} from '../database/db';
import { getConfig, setConfig } from '../database/db';
import type { DashboardData, AppSettings, ServiceName, TaskStatus } from '../../renderer/types';

export function registerDataHandlers(): void {
  // ── Dashboard (all data in one shot) ──────────────────────────────────
  ipcMain.handle('data:get-dashboard', async (): Promise<DashboardData> => {
    const emails = getEmails({ limit: 100 });
    const slackMessages = getSlackMessages({ limit: 100 });
    const tasks = getTasks({ limit: 100 });
    const calendarEvents = getUpcomingEvents();
    const insights = getInsights(20);

    const services: ServiceName[] = ['gmail', 'slack', 'calendar'];
    const syncStates = Object.fromEntries(
      services.map(s => [s, getSyncState(s)])
    ) as Record<ServiceName, ReturnType<typeof getSyncState>>;

    return { emails, slackMessages, tasks, calendarEvents, insights, syncStates };
  });

  // ── Individual data endpoints ─────────────────────────────────────────
  ipcMain.handle('data:get-emails', async (_event, opts: { category?: string; limit?: number } = {}) => {
    return getEmails({ category: opts.category, limit: opts.limit });
  });

  ipcMain.handle('data:get-slack', async (_event, opts: { channelId?: string; limit?: number } = {}) => {
    return getSlackMessages({ channelId: opts.channelId, limit: opts.limit });
  });

  ipcMain.handle('data:get-tasks', async (_event, opts: { status?: string } = {}) => {
    return getTasks({ status: opts.status });
  });

  ipcMain.handle('data:get-events', async () => {
    return getUpcomingEvents();
  });

  ipcMain.handle('data:get-insights', async () => {
    return getInsights(20);
  });

  ipcMain.handle('data:get-logs', async (_event, opts: { limit?: number; level?: string } = {}) => {
    return getLogs({ limit: opts.limit, level: opts.level });
  });

  ipcMain.handle('data:get-sync-states', async () => {
    const services: ServiceName[] = ['gmail', 'slack', 'calendar'];
    return Object.fromEntries(services.map(s => [s, getSyncState(s)]));
  });

  // ── Task management ────────────────────────────────────────────────────
  ipcMain.handle('data:update-task-status', async (_event, id: string, status: TaskStatus) => {
    updateTaskStatus(id, status);
  });

  // ── Settings ───────────────────────────────────────────────────────────
  ipcMain.handle('settings:get', async (): Promise<AppSettings> => {
    return {
      syncIntervalMinutes: parseInt(getConfig('sync_interval') ?? '15'),
      notificationsEnabled: (getConfig('notifications_enabled') ?? 'true') === 'true',
      autoProcessAi: (getConfig('auto_process_ai') ?? 'true') === 'true',
      reminderLeadMinutes: parseInt(getConfig('reminder_lead_minutes') ?? '30'),
    };
  });

  ipcMain.handle('settings:save', async (_event, settings: AppSettings) => {
    setConfig('sync_interval', String(settings.syncIntervalMinutes));
    setConfig('notifications_enabled', String(settings.notificationsEnabled));
    setConfig('auto_process_ai', String(settings.autoProcessAi));
    setConfig('reminder_lead_minutes', String(settings.reminderLeadMinutes));
  });
}
