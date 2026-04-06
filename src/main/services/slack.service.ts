/**
 * Slack service — fetches messages from all accessible channels and DMs,
 * applies AI analysis, and stores results.
 */
import { WebClient } from '@slack/web-api';
import type { ConversationsHistoryResponse, UsersInfoResponse } from '@slack/web-api';
import { getTokens } from '../auth/token-store';
import { upsertSlackMessage, updateSyncState, getSyncState, appendLog } from '../database/db';
import { analyzeSlackMessage } from './claude.service';
import type { SlackMessage, SyncResult } from '../../renderer/types';

const MESSAGES_PER_CHANNEL = 50;
const MAX_CHANNELS = 20;

// ─── User name cache ──────────────────────────────────────────────────────────

const userCache = new Map<string, string>();

async function getUserName(client: WebClient, userId: string): Promise<string> {
  if (userCache.has(userId)) return userCache.get(userId)!;
  try {
    const info = await client.users.info({ user: userId }) as UsersInfoResponse;
    const name = info.user?.real_name ?? info.user?.name ?? userId;
    userCache.set(userId, name);
    return name;
  } catch {
    return userId;
  }
}

// ─── Sync function ────────────────────────────────────────────────────────────

export async function syncSlack(
  onProgress?: (count: number) => void
): Promise<SyncResult> {
  const tokens = getTokens('slack');
  if (!tokens) {
    return { service: 'slack', success: false, count: 0, error: 'Not authenticated with Slack' };
  }

  updateSyncState('slack', { status: 'syncing' });

  try {
    const client = new WebClient(tokens.accessToken);
    const syncState = getSyncState('slack');
    const oldestTs = syncState?.last_synced_at
      ? String(syncState.last_synced_at / 1000)
      : String(Date.now() / 1000 - 7 * 24 * 60 * 60); // last 7 days on first sync

    let processedCount = 0;

    // Fetch all conversation types: public channels, private channels, DMs
    const convResp = await client.conversations.list({
      types: 'public_channel,private_channel,im,mpim',
      exclude_archived: true,
      limit: MAX_CHANNELS,
    });

    const conversations = convResp.channels ?? [];

    for (const conv of conversations) {
      if (!conv.id) continue;
      const channelName = conv.name ?? (conv.is_im ? 'DM' : conv.id);

      try {
        let cursor: string | undefined;
        let pageCount = 0;

        do {
          const histResp = await client.conversations.history({
            channel: conv.id,
            oldest: oldestTs,
            limit: MESSAGES_PER_CHANNEL,
            cursor,
          }) as ConversationsHistoryResponse;

          const messages = histResp.messages ?? [];
          cursor = histResp.response_metadata?.next_cursor ?? undefined;
          pageCount++;

          for (const rawMsg of messages) {
            if (!rawMsg.ts || !rawMsg.user || rawMsg.subtype) continue;
            if (rawMsg.bot_id) continue; // Skip bot messages

            const username = await getUserName(client, rawMsg.user);
            const timestamp = Math.round(parseFloat(rawMsg.ts) * 1000);

            const msg: SlackMessage = {
              id: `${conv.id}_${rawMsg.ts}`,
              channel_id: conv.id,
              channel_name: channelName,
              user_id: rawMsg.user,
              username,
              content: rawMsg.text ?? '',
              timestamp,
              thread_ts: rawMsg.thread_ts,
              is_thread_reply: rawMsg.thread_ts !== rawMsg.ts,
              ai_priority_score: 0.5,
              is_urgent: false,
            };

            // Run AI analysis on messages longer than 20 chars
            if (msg.content.length > 20) {
              const analysis = await analyzeSlackMessage(msg);
              if (analysis) {
                msg.ai_category = analysis.category;
                msg.ai_summary = analysis.summary;
                msg.ai_priority_score = analysis.priority_score;
                msg.is_urgent = analysis.is_urgent;
              }
            }

            upsertSlackMessage(msg);
            processedCount++;
            onProgress?.(processedCount);
          }

          // Avoid rate limiting
          if (cursor) await new Promise(r => setTimeout(r, 200));
        } while (cursor && pageCount < 3);

      } catch (channelErr) {
        // Not all channels are accessible — skip and continue
        appendLog({
          level: 'warn', category: 'sync',
          message: `Slack: skipped channel ${channelName}: ${String(channelErr)}`
        });
      }
    }

    updateSyncState('slack', {
      status: 'idle',
      last_synced_at: Date.now(),
      total_synced: (syncState?.total_synced ?? 0) + processedCount,
      error_message: undefined,
    });

    appendLog({
      level: 'info', category: 'sync',
      message: `Slack sync completed: ${processedCount} messages processed`
    });

    return { service: 'slack', success: true, count: processedCount };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    updateSyncState('slack', { status: 'error', error_message: message });
    appendLog({ level: 'error', category: 'sync', message: `Slack sync failed: ${message}` });
    return { service: 'slack', success: false, count: 0, error: message };
  }
}
