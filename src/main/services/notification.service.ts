/**
 * Notification service — desktop notifications for meetings, urgent items,
 * and system events using Electron's Notification API.
 */
import { Notification, BrowserWindow } from 'electron';
import {
  getEventsNeedingReminder, markReminderSent, appendLog
} from '../database/db';
import type { CalendarEvent, Email, SlackMessage } from '../../renderer/types';

let mainWindow: BrowserWindow | null = null;

export function setMainWindow(win: BrowserWindow): void {
  mainWindow = win;
}

function sendToRenderer(channel: string, data: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, data);
  }
}

// ─── Desktop notification ─────────────────────────────────────────────────────

export function showDesktopNotification(
  title: string,
  body: string,
  onClick?: () => void
): void {
  if (!Notification.isSupported()) return;

  const notification = new Notification({
    title,
    body,
    silent: false,
  });

  if (onClick) notification.on('click', onClick);
  notification.show();

  // Also send to renderer for in-app alerts
  sendToRenderer('notification', { title, body });

  appendLog({
    level: 'info', category: 'notification',
    message: `Notification shown: ${title}`
  });
}

// ─── Meeting reminders ─────────────────────────────────────────────────────────

export function checkAndSendMeetingReminders(): void {
  const eventsNeedingReminder = getEventsNeedingReminder();

  for (const event of eventsNeedingReminder) {
    const minutesUntil = Math.round((event.start_time - Date.now()) / 60000);
    const timeStr = new Date(event.start_time).toLocaleTimeString([], {
      hour: '2-digit', minute: '2-digit'
    });

    showDesktopNotification(
      `⏰ Meeting in ${minutesUntil} minutes`,
      `${event.title} at ${timeStr}${event.location ? ` — ${event.location}` : ''}`,
      () => {
        if (mainWindow) mainWindow.show();
      }
    );

    markReminderSent(event.id);
  }
}

// ─── Urgent item notifications ────────────────────────────────────────────────

export function notifyUrgentEmail(email: Email): void {
  showDesktopNotification(
    `🚨 Urgent Email`,
    `From: ${email.sender}\n${email.subject}`,
    () => { if (mainWindow) mainWindow.show(); }
  );
}

export function notifyUrgentSlack(msg: SlackMessage): void {
  showDesktopNotification(
    `🔴 Urgent Slack Message`,
    `${msg.username ?? 'Someone'} in #${msg.channel_name ?? msg.channel_id}: ${msg.content.substring(0, 100)}`,
    () => { if (mainWindow) mainWindow.show(); }
  );
}

// ─── Sync complete notification ───────────────────────────────────────────────

export function notifySyncComplete(
  emailCount: number,
  slackCount: number,
  taskCount: number
): void {
  if (emailCount === 0 && slackCount === 0) return;

  const parts: string[] = [];
  if (emailCount > 0) parts.push(`${emailCount} emails`);
  if (slackCount > 0) parts.push(`${slackCount} Slack messages`);
  if (taskCount > 0) parts.push(`${taskCount} tasks created`);

  showDesktopNotification(
    '✅ Sync Complete',
    `Processed: ${parts.join(', ')}`
  );
}

// ─── App event notifications ──────────────────────────────────────────────────

export function notifyAuthRequired(service: string): void {
  showDesktopNotification(
    '🔐 Re-authentication Required',
    `Your ${service} session has expired. Please re-authenticate.`,
    () => { if (mainWindow) mainWindow.show(); }
  );
}
