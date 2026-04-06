/**
 * Background sync scheduler — orchestrates periodic data synchronization,
 * AI processing, workflow execution, and reminders.
 */
import cron from 'node-cron';
import { BrowserWindow } from 'electron';
import { syncGmail } from '../services/gmail.service';
import { syncSlack } from '../services/slack.service';
import { syncCalendar } from '../services/calendar.service';
import {
  generateDailySummary, generateTrendInsight, extractTasksFromBatch
} from '../services/claude.service';
import {
  processEmailWorkflows, processSlackWorkflows,
  escalateApproachingDeadlines, generateWorkflowSummaryInsight
} from '../services/workflow.service';
import {
  checkAndSendMeetingReminders, notifySyncComplete,
  notifyUrgentEmail, notifyUrgentSlack
} from '../services/notification.service';
import {
  getEmails, getSlackMessages, getTasks, getUpcomingEvents,
  insertInsight, pruneExpiredInsights, pruneOldLogs, appendLog
} from '../database/db';
import { hasTokens } from '../auth/token-store';
import { getApiKey } from '../auth/token-store';
import type { ServiceName, SyncResult } from '../../renderer/types';

let mainWindow: BrowserWindow | null = null;
const scheduledJobs: cron.ScheduledTask[] = [];
let isRunning = false;

export function setSchedulerWindow(win: BrowserWindow): void {
  mainWindow = win;
}

function sendToRenderer(channel: string, data: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, data);
  }
}

// ─── Full sync pipeline ───────────────────────────────────────────────────────

export async function runFullSync(services?: ServiceName[]): Promise<SyncResult[]> {
  if (isRunning) {
    appendLog({ level: 'warn', category: 'sync', message: 'Sync already in progress, skipping' });
    return [];
  }

  isRunning = true;
  const results: SyncResult[] = [];
  const syncAll = !services || services.length === 0;

  try {
    sendToRenderer('sync-progress', {
      service: 'gmail', status: 'syncing', message: 'Syncing Gmail...'
    });

    // ── 1. Gmail ──────────────────────────────────────────────────────────
    if ((syncAll || services?.includes('gmail')) && hasTokens('google')) {
      const gmailResult = await syncGmail((count, total) => {
        sendToRenderer('sync-progress', {
          service: 'gmail', status: 'syncing',
          message: `Gmail: ${count}/${total} emails processed`
        });
      });
      results.push(gmailResult);

      if (gmailResult.success) {
        // Process email workflows
        const recentEmails = getEmails({ limit: 50, since: Date.now() - 60 * 60 * 1000 });
        await processEmailWorkflows(recentEmails);

        // Notify for new urgent emails
        for (const email of recentEmails.filter(e => e.ai_category === 'Urgent')) {
          notifyUrgentEmail(email);
        }
      }

      sendToRenderer('sync-progress', {
        service: 'gmail', status: 'idle',
        message: gmailResult.success ? `Gmail: ${gmailResult.count} emails synced` : `Gmail failed: ${gmailResult.error}`
      });
    }

    // ── 2. Slack ──────────────────────────────────────────────────────────
    if ((syncAll || services?.includes('slack')) && hasTokens('slack')) {
      sendToRenderer('sync-progress', {
        service: 'slack', status: 'syncing', message: 'Syncing Slack...'
      });

      const slackResult = await syncSlack((count) => {
        sendToRenderer('sync-progress', {
          service: 'slack', status: 'syncing',
          message: `Slack: ${count} messages processed`
        });
      });
      results.push(slackResult);

      if (slackResult.success) {
        const recentSlack = getSlackMessages({ limit: 50 });
        await processSlackWorkflows(recentSlack);

        for (const msg of recentSlack.filter(m => m.is_urgent)) {
          notifyUrgentSlack(msg);
        }
      }

      sendToRenderer('sync-progress', {
        service: 'slack', status: slackResult.success ? 'idle' : 'error',
        message: slackResult.success ? `Slack: ${slackResult.count} messages synced` : `Slack failed: ${slackResult.error}`
      });
    }

    // ── 3. Calendar ───────────────────────────────────────────────────────
    if ((syncAll || services?.includes('calendar')) && hasTokens('google')) {
      sendToRenderer('sync-progress', {
        service: 'calendar', status: 'syncing', message: 'Syncing Calendar...'
      });

      const calendarResult = await syncCalendar();
      results.push(calendarResult);

      sendToRenderer('sync-progress', {
        service: 'calendar', status: calendarResult.success ? 'idle' : 'error',
        message: calendarResult.success
          ? `Calendar: ${calendarResult.count} events synced`
          : `Calendar failed: ${calendarResult.error}`
      });
    }

    // ── 4. AI Processing pipeline ─────────────────────────────────────────
    if (getApiKey('anthropic') ?? process.env.ANTHROPIC_API_KEY) {
      sendToRenderer('sync-progress', {
        service: 'gmail', status: 'syncing', message: 'Running AI processing...'
      });

      // Extract additional tasks
      const emails = getEmails({ limit: 30, since: Date.now() - 24 * 60 * 60 * 1000 });
      const slackMsgs = getSlackMessages({ limit: 30 });
      const tasks = getTasks({ status: 'pending' });
      const events = getUpcomingEvents();

      const newTasks = await extractTasksFromBatch(emails, slackMsgs);
      let tasksCreated = 0;
      for (const t of newTasks) {
        const { upsertTask } = await import('../database/db');
        upsertTask({
          id: `ai_task_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
          title: t.title,
          description: t.description,
          source_type: t.source_type,
          source_id: t.source_id,
          priority: t.priority as import('../../renderer/types').Priority,
          priority_score: t.priority === 'Urgent' ? 0.9 : t.priority === 'Important' ? 0.7 : 0.5,
          status: 'pending',
          deadline: t.deadline ? new Date(t.deadline).getTime() : undefined,
          tags: ['ai-extracted'],
        });
        tasksCreated++;
      }

      // Escalate approaching deadlines
      escalateApproachingDeadlines(tasks);

      // Generate workflow summary
      generateWorkflowSummaryInsight(emails.length, tasksCreated, 0);

      // Generate daily summary (once per day)
      const today = new Date().toDateString();
      const lastSummaryDay = (await import('../database/db')).getConfig('last_daily_summary');
      if (lastSummaryDay !== today) {
        const summary = await generateDailySummary(emails, slackMsgs, tasks, events);
        if (summary) {
          const tomorrow = new Date();
          tomorrow.setDate(tomorrow.getDate() + 1);
          tomorrow.setHours(0, 0, 0, 0);

          insertInsight({
            id: `daily_${today.replace(/\s/g, '_')}`,
            type: 'daily_summary',
            title: `Daily Briefing — ${today}`,
            content: summary.briefing,
            metadata: {
              top_priorities: summary.top_priorities,
              recommendations: summary.recommendations,
              stats: {
                urgent: summary.urgent_count,
                tasks: summary.task_count,
                meetings: summary.meeting_count,
              },
            },
            expires_at: tomorrow.getTime(),
          });

          const { setConfig } = await import('../database/db');
          setConfig('last_daily_summary', today);

          sendToRenderer('new-insight', {
            id: `daily_${today}`,
            type: 'daily_summary',
            title: `Daily Briefing`,
            content: summary.briefing,
            metadata: {},
          });
        }
      }

      // Generate trend insight (weekly)
      const lastTrendDate = (await import('../database/db')).getConfig('last_trend_insight');
      const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      if (!lastTrendDate || parseInt(lastTrendDate) < weekAgo) {
        const trend = await generateTrendInsight(emails, slackMsgs, tasks);
        if (trend) {
          insertInsight({
            id: `trend_${Date.now()}`,
            type: 'trend',
            title: trend.title,
            content: trend.content,
            metadata: {},
            expires_at: Date.now() + 7 * 24 * 60 * 60 * 1000,
          });
          const { setConfig } = await import('../database/db');
          setConfig('last_trend_insight', String(Date.now()));
        }
      }
    }

    // ── 5. Send sync complete notification ────────────────────────────────
    const totalEmails = results.find(r => r.service === 'gmail')?.count ?? 0;
    const totalSlack = results.find(r => r.service === 'slack')?.count ?? 0;
    notifySyncComplete(totalEmails, totalSlack, 0);

    // ── 6. Notify renderer data updated ───────────────────────────────────
    sendToRenderer('data-updated', {});

    // ── 7. Cleanup ────────────────────────────────────────────────────────
    pruneExpiredInsights();
    pruneOldLogs();

    appendLog({ level: 'info', category: 'sync', message: 'Full sync pipeline completed', metadata: { results } });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    appendLog({ level: 'error', category: 'sync', message: `Sync pipeline error: ${message}` });
  } finally {
    isRunning = false;
  }

  return results;
}

// ─── Scheduler setup ──────────────────────────────────────────────────────────

export function startScheduler(syncIntervalMinutes = 15): void {
  stopScheduler();

  // Main data sync
  const syncJob = cron.schedule(`*/${syncIntervalMinutes} * * * *`, async () => {
    await runFullSync();
  });

  // Meeting reminder check — every minute
  const reminderJob = cron.schedule('* * * * *', () => {
    checkAndSendMeetingReminders();
  });

  // Daily summary at 8 AM
  const dailyJob = cron.schedule('0 8 * * *', async () => {
    const emails = getEmails({ limit: 50 });
    const slack = getSlackMessages({ limit: 50 });
    const tasks = getTasks({ status: 'pending' });
    const events = getUpcomingEvents();
    const summary = await generateDailySummary(emails, slack, tasks, events);
    if (summary) {
      sendToRenderer('new-insight', {
        id: `daily_8am_${Date.now()}`,
        type: 'daily_summary',
        title: 'Good Morning Briefing',
        content: summary.briefing,
        metadata: {},
      });
    }
  });

  scheduledJobs.push(syncJob, reminderJob, dailyJob);
  appendLog({ level: 'info', category: 'sync', message: `Scheduler started (interval: ${syncIntervalMinutes}m)` });
}

export function stopScheduler(): void {
  for (const job of scheduledJobs) {
    job.stop();
  }
  scheduledJobs.length = 0;
}
