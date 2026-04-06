/**
 * Google Calendar service — creates events detected from emails/messages,
 * fetches upcoming events, and manages reminders.
 */
import { google } from 'googleapis';
import { getGoogleOAuthClient } from '../auth/oauth';
import {
  upsertCalendarEvent, getUpcomingEvents, getSyncState,
  updateSyncState, appendLog
} from '../database/db';
import type { CalendarEvent, DetectedMeeting, SyncResult } from '../../renderer/types';

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

// ─── Create calendar event from AI detection ──────────────────────────────────

export async function createEventFromDetection(
  meeting: DetectedMeeting,
  sourceType: 'email' | 'slack',
  sourceId: string
): Promise<CalendarEvent | null> {
  const authClient = await getGoogleOAuthClient();
  if (!authClient) {
    appendLog({ level: 'warn', category: 'calendar', message: 'Cannot create event: not authenticated with Google' });
    return null;
  }

  // Parse date/time — use tomorrow if no date found
  let startMs: number;
  let endMs: number;

  if (meeting.date) {
    const dateStr = meeting.date;
    const timeStr = meeting.time ?? '09:00';
    const [hours, mins] = timeStr.split(':').map(Number);
    const date = new Date(dateStr);
    date.setHours(hours, mins, 0, 0);
    startMs = date.getTime();
  } else {
    // Default: tomorrow at 9 AM
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(9, 0, 0, 0);
    startMs = tomorrow.getTime();
  }

  endMs = startMs + 60 * 60 * 1000; // Default 1 hour duration

  const localEvent: CalendarEvent = {
    id: generateId(),
    title: meeting.title,
    description: meeting.context,
    start_time: startMs,
    end_time: endMs,
    location: meeting.location ?? undefined,
    participants: meeting.participants,
    meeting_link: meeting.meeting_link ?? undefined,
    source_type: sourceType,
    source_id: sourceId,
  };

  try {
    const calendar = google.calendar({ version: 'v3', auth: authClient });

    const googleEvent = await calendar.events.insert({
      calendarId: 'primary',
      requestBody: {
        summary: meeting.title,
        description: `${meeting.context}\n\nAuto-created by CathyApp from ${sourceType}`,
        start: { dateTime: new Date(startMs).toISOString() },
        end: { dateTime: new Date(endMs).toISOString() },
        location: meeting.location ?? undefined,
        attendees: meeting.participants.map(email => ({ email })),
        reminders: {
          useDefault: false,
          overrides: [
            { method: 'popup', minutes: 30 },
            { method: 'email', minutes: 60 },
          ],
        },
        ...(meeting.meeting_link ? {
          conferenceData: undefined,
          description: `${meeting.context}\n\nMeeting link: ${meeting.meeting_link}`,
        } : {}),
      },
    });

    localEvent.google_event_id = googleEvent.data.id ?? undefined;
    upsertCalendarEvent(localEvent);

    appendLog({
      level: 'info', category: 'calendar',
      message: `Created calendar event: ${meeting.title}`,
      metadata: { event_id: localEvent.id, google_event_id: localEvent.google_event_id }
    });

    return localEvent;
  } catch (err) {
    // Store locally even if Google Calendar fails
    upsertCalendarEvent(localEvent);
    const message = err instanceof Error ? err.message : String(err);
    appendLog({
      level: 'warn', category: 'calendar',
      message: `Event stored locally but Google Calendar sync failed: ${message}`
    });
    return localEvent;
  }
}

// ─── Sync upcoming events ─────────────────────────────────────────────────────

export async function syncCalendar(): Promise<SyncResult> {
  const authClient = await getGoogleOAuthClient();
  if (!authClient) {
    return { service: 'calendar', success: false, count: 0, error: 'Not authenticated with Google' };
  }

  updateSyncState('calendar', { status: 'syncing' });

  try {
    const calendar = google.calendar({ version: 'v3', auth: authClient });

    const now = new Date().toISOString();
    const twoWeeksLater = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();

    const eventsResp = await calendar.events.list({
      calendarId: 'primary',
      timeMin: now,
      timeMax: twoWeeksLater,
      maxResults: 100,
      singleEvents: true,
      orderBy: 'startTime',
    });

    const events = eventsResp.data.items ?? [];
    let count = 0;

    for (const gEvent of events) {
      if (!gEvent.id || !gEvent.summary) continue;

      const startTs = gEvent.start?.dateTime
        ? new Date(gEvent.start.dateTime).getTime()
        : gEvent.start?.date
          ? new Date(gEvent.start.date).getTime()
          : null;
      const endTs = gEvent.end?.dateTime
        ? new Date(gEvent.end.dateTime).getTime()
        : gEvent.end?.date
          ? new Date(gEvent.end.date).getTime()
          : null;

      if (!startTs || !endTs) continue;

      const attendeeEmails = (gEvent.attendees ?? [])
        .filter(a => a.email)
        .map(a => a.email!);

      const localEvent: CalendarEvent = {
        id: `gcal_${gEvent.id}`,
        google_event_id: gEvent.id,
        title: gEvent.summary,
        description: gEvent.description ?? undefined,
        start_time: startTs,
        end_time: endTs,
        location: gEvent.location ?? undefined,
        participants: attendeeEmails,
        meeting_link: gEvent.hangoutLink ?? extractMeetingLink(gEvent.description ?? ''),
        source_type: 'manual',
      };

      upsertCalendarEvent(localEvent);
      count++;
    }

    const syncState = getSyncState('calendar');
    updateSyncState('calendar', {
      status: 'idle',
      last_synced_at: Date.now(),
      total_synced: (syncState?.total_synced ?? 0) + count,
      error_message: undefined,
    });

    appendLog({
      level: 'info', category: 'sync',
      message: `Calendar sync: ${count} events synced`
    });

    return { service: 'calendar', success: true, count };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    updateSyncState('calendar', { status: 'error', error_message: message });
    appendLog({ level: 'error', category: 'sync', message: `Calendar sync failed: ${message}` });
    return { service: 'calendar', success: false, count: 0, error: message };
  }
}

export function getLocalUpcomingEvents(): CalendarEvent[] {
  return getUpcomingEvents();
}

function extractMeetingLink(text: string): string | undefined {
  const patterns = [
    /https:\/\/meet\.google\.com\/[a-z0-9-]+/,
    /https:\/\/zoom\.us\/j\/[0-9]+[^\s]*/,
    /https:\/\/teams\.microsoft\.com\/[^\s]*/,
    /https:\/\/[^\s]*\.zoom\.us\/j\/[^\s]*/,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return match[0];
  }
  return undefined;
}
