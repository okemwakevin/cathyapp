/**
 * Claude AI service — handles all AI processing: summarization, classification,
 * task extraction, meeting detection, and daily briefings.
 * Uses claude-opus-4-6 with adaptive thinking for complex reasoning.
 */
import Anthropic from '@anthropic-ai/sdk';
import { getApiKey } from '../auth/token-store';
import { appendLog } from '../database/db';
import type {
  AiEmailAnalysis, AiSlackAnalysis, DetectedMeeting,
  DailySummary, Email, SlackMessage, Task, CalendarEvent
} from '../../renderer/types';

let _client: Anthropic | null = null;

function getClient(): Anthropic {
  const apiKey = getApiKey('anthropic') ?? process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('Anthropic API key not configured');
  if (!_client) _client = new Anthropic({ apiKey });
  return _client;
}

// Reset client when API key changes
export function resetClient(): void {
  _client = null;
}

// ─── Retry helper with exponential backoff ────────────────────────────────────

async function withRetry<T>(fn: () => Promise<T>, retries = 3): Promise<T> {
  let lastError: Error | undefined;
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt < retries - 1) {
        const delay = Math.pow(2, attempt) * 1000 + Math.random() * 500;
        await new Promise(r => setTimeout(r, delay));
      }
    }
  }
  throw lastError;
}

// ─── Prompt templates ─────────────────────────────────────────────────────────

const EMAIL_ANALYSIS_PROMPT = `You are an intelligent email assistant. Analyze the following email and return a JSON object.

Email Details:
Subject: {subject}
From: {sender} <{sender_email}>
Date: {date}
Content:
{content}

Return ONLY valid JSON (no markdown, no explanation) with this exact structure:
{
  "category": "Urgent|Important|Normal|Low",
  "summary": "2-3 sentence summary of the email",
  "action_items": ["action 1", "action 2"],
  "priority_score": 0.0-1.0,
  "detected_meetings": [
    {
      "title": "meeting title",
      "date": "YYYY-MM-DD or null",
      "time": "HH:MM or null",
      "participants": ["email1", "email2"],
      "location": "location or null",
      "meeting_link": "url or null",
      "context": "brief context"
    }
  ],
  "detected_tasks": ["task description"],
  "labels": ["Finance|Meetings|Projects|Personal|HR|Legal|Marketing|Tech"]
}

Priority scoring:
- Urgent (0.9-1.0): Deadlines today/tomorrow, emergencies, legal/financial matters
- Important (0.7-0.89): Action required within a week, key stakeholders
- Normal (0.4-0.69): FYI, standard business communication
- Low (0.0-0.39): Newsletters, automated notifications, low priority FYI`;

const SLACK_ANALYSIS_PROMPT = `You are an intelligent workspace assistant. Analyze the following Slack message and return a JSON object.

Channel: #{channel}
User: {username}
Time: {date}
Message:
{content}

Return ONLY valid JSON (no markdown, no explanation):
{
  "category": "Urgent|Important|Normal|Low",
  "summary": "1-2 sentence summary",
  "is_urgent": true|false,
  "priority_score": 0.0-1.0,
  "action_items": ["action 1"],
  "detected_meetings": [
    {
      "title": "meeting title",
      "date": "YYYY-MM-DD or null",
      "time": "HH:MM or null",
      "participants": [],
      "location": null,
      "meeting_link": "url or null",
      "context": "brief context"
    }
  ]
}

Mark as urgent if: production incident, immediate help needed, time-critical decision, security issue.`;

const DAILY_BRIEFING_PROMPT = `You are an intelligent personal assistant. Generate a concise daily briefing based on the following data.

Date: {date}
Urgent Emails: {urgent_email_count}
Important Emails: {important_email_count}
Urgent Slack Messages: {urgent_slack_count}
Pending Tasks: {task_count}
Overdue Tasks: {overdue_count}
Upcoming Meetings Today: {meeting_count}

Top Priority Items:
{top_items}

Return ONLY valid JSON:
{
  "date": "YYYY-MM-DD",
  "urgent_count": number,
  "task_count": number,
  "meeting_count": number,
  "top_priorities": ["priority 1", "priority 2", "priority 3"],
  "briefing": "2-3 paragraph natural language briefing covering: what needs attention today, key meetings, and overall workload summary",
  "recommendations": ["recommendation 1", "recommendation 2", "recommendation 3"]
}`;

// ─── AI Analysis Functions ────────────────────────────────────────────────────

export async function analyzeEmail(email: Email): Promise<AiEmailAnalysis | null> {
  try {
    const prompt = EMAIL_ANALYSIS_PROMPT
      .replace('{subject}', email.subject ?? '(no subject)')
      .replace('{sender}', email.sender)
      .replace('{sender_email}', email.sender_email)
      .replace('{date}', new Date(email.timestamp).toISOString())
      .replace('{content}', (email.content ?? email.snippet ?? '').substring(0, 4000));

    const result = await withRetry(() =>
      getClient().messages.create({
        model: 'claude-opus-4-6',
        max_tokens: 2048,
        thinking: { type: 'adaptive' },
        messages: [{ role: 'user', content: prompt }],
      })
    );

    const text = result.content.find(b => b.type === 'text')?.text ?? '';
    const analysis = JSON.parse(text) as AiEmailAnalysis;

    appendLog({
      level: 'info', category: 'ai',
      message: `Email analyzed: ${email.id} → ${analysis.category}`,
      metadata: { email_id: email.id, category: analysis.category, score: analysis.priority_score }
    });

    return analysis;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    appendLog({ level: 'error', category: 'ai', message: `Email analysis failed: ${message}`, metadata: { email_id: email.id } });
    return null;
  }
}

export async function analyzeSlackMessage(msg: SlackMessage): Promise<AiSlackAnalysis | null> {
  try {
    const prompt = SLACK_ANALYSIS_PROMPT
      .replace('{channel}', msg.channel_name ?? msg.channel_id)
      .replace('{username}', msg.username ?? msg.user_id)
      .replace('{date}', new Date(msg.timestamp).toISOString())
      .replace('{content}', msg.content.substring(0, 2000));

    const result = await withRetry(() =>
      getClient().messages.create({
        model: 'claude-opus-4-6',
        max_tokens: 1024,
        messages: [{ role: 'user', content: prompt }],
      })
    );

    const text = result.content.find(b => b.type === 'text')?.text ?? '';
    return JSON.parse(text) as AiSlackAnalysis;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    appendLog({ level: 'error', category: 'ai', message: `Slack analysis failed: ${message}` });
    return null;
  }
}

export async function generateDailySummary(
  emails: Email[],
  slackMessages: SlackMessage[],
  tasks: Task[],
  events: CalendarEvent[]
): Promise<DailySummary | null> {
  try {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const todayEnd = todayStart + 24 * 60 * 60 * 1000;

    const urgentEmails = emails.filter(e => e.ai_category === 'Urgent').length;
    const importantEmails = emails.filter(e => e.ai_category === 'Important').length;
    const urgentSlack = slackMessages.filter(m => m.is_urgent).length;
    const pendingTasks = tasks.filter(t => t.status === 'pending');
    const overdueTasks = pendingTasks.filter(t => t.deadline && t.deadline < Date.now()).length;
    const todayMeetings = events.filter(e => e.start_time >= todayStart && e.start_time < todayEnd).length;

    const topItems = [
      ...emails.filter(e => e.ai_category === 'Urgent').slice(0, 3).map(e =>
        `[Email] ${e.subject} from ${e.sender}`
      ),
      ...tasks.filter(t => t.priority === 'Urgent' || t.priority === 'Important').slice(0, 3).map(t =>
        `[Task] ${t.title} (${t.priority}${t.deadline ? `, due ${new Date(t.deadline).toLocaleDateString()}` : ''})`
      ),
      ...events.filter(e => e.start_time >= todayStart && e.start_time < todayEnd).slice(0, 3).map(e =>
        `[Meeting] ${e.title} at ${new Date(e.start_time).toLocaleTimeString()}`
      ),
    ].join('\n');

    const prompt = DAILY_BRIEFING_PROMPT
      .replace('{date}', now.toISOString().split('T')[0])
      .replace('{urgent_email_count}', String(urgentEmails))
      .replace('{important_email_count}', String(importantEmails))
      .replace('{urgent_slack_count}', String(urgentSlack))
      .replace('{task_count}', String(pendingTasks.length))
      .replace('{overdue_count}', String(overdueTasks))
      .replace('{meeting_count}', String(todayMeetings))
      .replace('{top_items}', topItems || 'No urgent items');

    const result = await withRetry(() =>
      getClient().messages.create({
        model: 'claude-opus-4-6',
        max_tokens: 2048,
        thinking: { type: 'adaptive' },
        output_config: { effort: 'medium' },
        messages: [{ role: 'user', content: prompt }],
      })
    );

    const text = result.content.find(b => b.type === 'text')?.text ?? '';
    const summary = JSON.parse(text) as DailySummary;

    appendLog({ level: 'info', category: 'ai', message: 'Daily summary generated' });
    return summary;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    appendLog({ level: 'error', category: 'ai', message: `Daily summary failed: ${message}` });
    return null;
  }
}

export async function extractTasksFromBatch(
  emails: Email[],
  slackMessages: SlackMessage[]
): Promise<Array<{ title: string; description: string; priority: string; deadline?: string; source_type: 'email' | 'slack'; source_id: string }>> {
  if (emails.length === 0 && slackMessages.length === 0) return [];

  const itemsText = [
    ...emails.slice(0, 10).map(e =>
      `[EMAIL id=${e.id}] Subject: ${e.subject}\nFrom: ${e.sender}\nSummary: ${e.ai_summary ?? e.snippet ?? ''}`
    ),
    ...slackMessages.slice(0, 10).map(m =>
      `[SLACK id=${m.id}] Channel: #${m.channel_name ?? m.channel_id}\nUser: ${m.username}\nMessage: ${m.content.substring(0, 300)}`
    ),
  ].join('\n\n---\n\n');

  const prompt = `Extract actionable tasks from these messages. Return ONLY valid JSON array.

Messages:
${itemsText}

Return format (array of tasks, empty array if none found):
[
  {
    "title": "concise task title",
    "description": "details about what needs to be done",
    "priority": "Urgent|Important|Normal|Low",
    "deadline": "YYYY-MM-DD or null",
    "source_type": "email|slack",
    "source_id": "the id from [EMAIL id=...] or [SLACK id=...]"
  }
]`;

  try {
    const result = await withRetry(() =>
      getClient().messages.create({
        model: 'claude-opus-4-6',
        max_tokens: 2048,
        thinking: { type: 'adaptive' },
        messages: [{ role: 'user', content: prompt }],
      })
    );

    const text = result.content.find(b => b.type === 'text')?.text ?? '[]';
    return JSON.parse(text) as Array<{
      title: string; description: string; priority: string;
      deadline?: string; source_type: 'email' | 'slack'; source_id: string;
    }>;
  } catch {
    return [];
  }
}

export async function detectMeetingsFromText(text: string, contextDate: Date): Promise<DetectedMeeting[]> {
  const prompt = `Extract meeting/event information from this text. Return ONLY valid JSON array.

Current date for reference: ${contextDate.toISOString()}

Text:
${text.substring(0, 3000)}

Return format:
[
  {
    "title": "meeting title",
    "date": "YYYY-MM-DD or null",
    "time": "HH:MM 24h format or null",
    "participants": ["email1@example.com"],
    "location": "room/address or null",
    "meeting_link": "https://... or null",
    "context": "brief context about the meeting"
  }
]`;

  try {
    const result = await withRetry(() =>
      getClient().messages.create({
        model: 'claude-opus-4-6',
        max_tokens: 1024,
        messages: [{ role: 'user', content: prompt }],
      })
    );

    const text2 = result.content.find(b => b.type === 'text')?.text ?? '[]';
    return JSON.parse(text2) as DetectedMeeting[];
  } catch {
    return [];
  }
}

export async function generateTrendInsight(
  emails: Email[], slackMessages: SlackMessage[], tasks: Task[]
): Promise<{ title: string; content: string } | null> {
  const stats = {
    emailsByCategory: emails.reduce<Record<string, number>>((acc, e) => {
      if (e.ai_category) acc[e.ai_category] = (acc[e.ai_category] ?? 0) + 1;
      return acc;
    }, {}),
    urgentSenders: [...new Set(emails.filter(e => e.ai_category === 'Urgent').map(e => e.sender))].slice(0, 5),
    completedTasks: tasks.filter(t => t.status === 'done').length,
    overdueTasks: tasks.filter(t => t.status === 'pending' && t.deadline && t.deadline < Date.now()).length,
    mostActiveChannels: slackMessages.reduce<Record<string, number>>((acc, m) => {
      const ch = m.channel_name ?? m.channel_id;
      acc[ch] = (acc[ch] ?? 0) + 1;
      return acc;
    }, {}),
  };

  const prompt = `Generate a brief trend insight based on these communication statistics from the past week.

Stats:
${JSON.stringify(stats, null, 2)}

Return ONLY valid JSON:
{
  "title": "concise insight title (max 10 words)",
  "content": "2-3 paragraph insight about patterns, bottlenecks, and actionable recommendations"
}`;

  try {
    const result = await getClient().messages.create({
      model: 'claude-opus-4-6',
      max_tokens: 1024,
      messages: [{ role: 'user', content: prompt }],
    });

    const text = result.content.find(b => b.type === 'text')?.text ?? '';
    return JSON.parse(text) as { title: string; content: string };
  } catch {
    return null;
  }
}
