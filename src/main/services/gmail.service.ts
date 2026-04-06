/**
 * Gmail service — fetches emails using the Gmail API with incremental sync,
 * applies AI analysis, and stores results in the local database.
 */
import { google } from 'googleapis';
import type { gmail_v1 } from 'googleapis';
import { getGoogleOAuthClient } from '../auth/oauth';
import {
  upsertEmail, updateSyncState, getSyncState, appendLog
} from '../database/db';
import { analyzeEmail } from './claude.service';
import type { Email, SyncResult } from '../../renderer/types';

const BATCH_SIZE = 20;       // emails per sync pass
const MAX_RESULTS = 100;     // max emails to fetch

// ─── Email parsing helpers ────────────────────────────────────────────────────

function decodeBase64(encoded: string): string {
  const clean = encoded.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(clean, 'base64').toString('utf8');
}

function extractBody(payload: gmail_v1.Schema$MessagePart | undefined): string {
  if (!payload) return '';

  if (payload.body?.data) return decodeBase64(payload.body.data);

  if (payload.parts) {
    // Prefer text/plain, fall back to text/html
    const textPart = payload.parts.find(p => p.mimeType === 'text/plain');
    if (textPart?.body?.data) return decodeBase64(textPart.body.data);

    const htmlPart = payload.parts.find(p => p.mimeType === 'text/html');
    if (htmlPart?.body?.data) {
      // Strip HTML tags for plain-text storage
      return decodeBase64(htmlPart.body.data).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    }

    // Recurse into multipart
    for (const part of payload.parts) {
      const body = extractBody(part);
      if (body) return body;
    }
  }
  return '';
}

function parseEmail(msg: gmail_v1.Schema$Message): Email | null {
  if (!msg.id || !msg.payload) return null;

  const headers = msg.payload.headers ?? [];
  const getHeader = (name: string) =>
    headers.find(h => h.name?.toLowerCase() === name.toLowerCase())?.value ?? '';

  const from = getHeader('From');
  // Parse "Name <email>" format
  const emailMatch = from.match(/<([^>]+)>/) ?? from.match(/(\S+@\S+)/);
  const senderEmail = emailMatch?.[1] ?? from;
  const senderName = from.includes('<') ? from.split('<')[0].trim().replace(/"/g, '') : from;

  const to = getHeader('To');
  const recipients = to ? to.split(',').map(s => s.trim()).filter(Boolean) : [];

  const attachments: string[] = [];
  const gatherAttachments = (part: gmail_v1.Schema$MessagePart) => {
    if (part.filename && part.filename.length > 0) attachments.push(part.filename);
    if (part.parts) part.parts.forEach(gatherAttachments);
  };
  gatherAttachments(msg.payload);

  const timestamp = msg.internalDate ? parseInt(msg.internalDate) : Date.now();

  return {
    id: msg.id,
    thread_id: msg.threadId ?? msg.id,
    subject: getHeader('Subject') || '(no subject)',
    sender: senderName || senderEmail,
    sender_email: senderEmail,
    recipients,
    content: extractBody(msg.payload),
    snippet: msg.snippet ?? undefined,
    timestamp,
    labels: msg.labelIds ?? [],
    ai_action_items: [],
    ai_priority_score: 0.5,
    is_read: !(msg.labelIds ?? []).includes('UNREAD'),
    has_attachments: attachments.length > 0,
    attachment_names: attachments,
  };
}

// ─── Sync function ────────────────────────────────────────────────────────────

export async function syncGmail(
  onProgress?: (count: number, total: number) => void
): Promise<SyncResult> {
  const authClient = await getGoogleOAuthClient();
  if (!authClient) {
    return { service: 'gmail', success: false, count: 0, error: 'Not authenticated with Google' };
  }

  updateSyncState('gmail', { status: 'syncing' });

  try {
    const gmail = google.gmail({ version: 'v1', auth: authClient });
    const syncState = getSyncState('gmail');
    let processedCount = 0;

    // Use history-based incremental sync if we have a history ID
    if (syncState?.last_history_id) {
      processedCount = await incrementalSync(gmail, syncState.last_history_id, onProgress);
    } else {
      processedCount = await fullSync(gmail, onProgress);
    }

    // Update history ID for next sync
    const historyResp = await gmail.users.getProfile({ userId: 'me' });
    const historyId = historyResp.data.historyId ?? undefined;

    updateSyncState('gmail', {
      status: 'idle',
      last_synced_at: Date.now(),
      last_history_id: historyId,
      total_synced: (syncState?.total_synced ?? 0) + processedCount,
      error_message: undefined,
    });

    appendLog({
      level: 'info', category: 'sync',
      message: `Gmail sync completed: ${processedCount} emails processed`
    });

    return { service: 'gmail', success: true, count: processedCount };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    updateSyncState('gmail', { status: 'error', error_message: message });
    appendLog({ level: 'error', category: 'sync', message: `Gmail sync failed: ${message}` });
    return { service: 'gmail', success: false, count: 0, error: message };
  }
}

async function fullSync(
  gmail: gmail_v1.Gmail,
  onProgress?: (count: number, total: number) => void
): Promise<number> {
  let processedCount = 0;
  let pageToken: string | undefined;

  do {
    const listResp = await gmail.users.messages.list({
      userId: 'me',
      maxResults: MAX_RESULTS,
      pageToken,
      q: 'in:inbox OR in:sent',
    });

    const messages = listResp.data.messages ?? [];
    pageToken = listResp.data.nextPageToken ?? undefined;

    // Fetch full message data in batches
    const batches = chunk(messages, BATCH_SIZE);
    for (const batch of batches) {
      await Promise.all(
        batch.map(async (msgRef) => {
          if (!msgRef.id) return;
          try {
            const fullMsg = await gmail.users.messages.get({
              userId: 'me',
              id: msgRef.id,
              format: 'full',
            });
            const email = parseEmail(fullMsg.data);
            if (!email) return;

            // Run AI analysis
            const analysis = await analyzeEmail(email);
            if (analysis) {
              email.ai_category = analysis.category;
              email.ai_summary = analysis.summary;
              email.ai_action_items = analysis.action_items;
              email.ai_priority_score = analysis.priority_score;
            }

            upsertEmail(email);
            processedCount++;
            onProgress?.(processedCount, messages.length);
          } catch {
            // Skip individual failures
          }
        })
      );
    }
  } while (pageToken && processedCount < MAX_RESULTS);

  return processedCount;
}

async function incrementalSync(
  gmail: gmail_v1.Gmail,
  historyId: string,
  onProgress?: (count: number, total: number) => void
): Promise<number> {
  let processedCount = 0;

  try {
    const historyResp = await gmail.users.history.list({
      userId: 'me',
      startHistoryId: historyId,
      historyTypes: ['messageAdded'],
    });

    const history = historyResp.data.history ?? [];
    const newMessageIds = new Set<string>();

    for (const item of history) {
      for (const added of item.messagesAdded ?? []) {
        if (added.message?.id) newMessageIds.add(added.message.id);
      }
    }

    const ids = Array.from(newMessageIds);
    for (let i = 0; i < ids.length; i += BATCH_SIZE) {
      const batch = ids.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map(async (id) => {
          try {
            const fullMsg = await gmail.users.messages.get({
              userId: 'me', id, format: 'full',
            });
            const email = parseEmail(fullMsg.data);
            if (!email) return;

            const analysis = await analyzeEmail(email);
            if (analysis) {
              email.ai_category = analysis.category;
              email.ai_summary = analysis.summary;
              email.ai_action_items = analysis.action_items;
              email.ai_priority_score = analysis.priority_score;
            }

            upsertEmail(email);
            processedCount++;
            onProgress?.(processedCount, ids.length);
          } catch { /* skip */ }
        })
      );
    }
  } catch (err) {
    // If history is too old, fall back to full sync
    if (String(err).includes('404') || String(err).includes('invalid')) {
      appendLog({ level: 'warn', category: 'sync', message: 'Gmail history expired, performing full sync' });
      return fullSync(gmail, onProgress);
    }
    throw err;
  }

  return processedCount;
}

function chunk<T>(arr: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < arr.length; i += size) result.push(arr.slice(i, i + size));
  return result;
}
