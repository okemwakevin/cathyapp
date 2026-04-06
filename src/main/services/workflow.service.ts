/**
 * Workflow engine — rule-based + AI-enhanced automated workflows.
 * Processes triggers from email/Slack events and executes configured actions.
 */
import { createEventFromDetection } from './calendar.service';
import {
  upsertTask, insertInsight, appendLog, getConfig
} from '../database/db';
import type { Email, SlackMessage, DetectedMeeting } from '../../renderer/types';

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

// ─── Workflow trigger types ───────────────────────────────────────────────────

interface WorkflowContext {
  emails: Email[];
  slackMessages: SlackMessage[];
  newEmails: Email[];
  newSlackMessages: SlackMessage[];
}

// ─── Rule: meeting request → calendar event ───────────────────────────────────

export async function processEmailWorkflows(emails: Email[]): Promise<void> {
  for (const email of emails) {
    await Promise.allSettled([
      workflowMeetingDetection(email),
      workflowUrgentFlag(email),
      workflowTaskCreation(email),
    ]);
  }
}

export async function processSlackWorkflows(messages: SlackMessage[]): Promise<void> {
  for (const msg of messages) {
    await Promise.allSettled([
      workflowSlackUrgent(msg),
      workflowSlackMeetingDetection(msg),
    ]);
  }
}

// ─── Individual workflow rules ────────────────────────────────────────────────

async function workflowMeetingDetection(email: Email): Promise<void> {
  // Already processed by AI — check if any meetings were detected in the email content
  const content = `${email.subject ?? ''} ${email.content ?? email.snippet ?? ''}`.toLowerCase();
  const meetingKeywords = [
    'meeting', 'call', 'conference', 'zoom', 'teams', 'meet', 'sync',
    'discuss', 'appointment', 'schedule', 'invite', 'webinar'
  ];

  const hasMeetingKeyword = meetingKeywords.some(k => content.includes(k));
  if (!hasMeetingKeyword) return;

  // Extract action items from email and look for meeting info
  if (email.ai_action_items?.length) {
    for (const item of email.ai_action_items) {
      if (item.toLowerCase().includes('meeting') || item.toLowerCase().includes('call')) {
        // Try to create a task if not already done
        const taskId = `task_email_meeting_${email.id}`;
        upsertTask({
          id: taskId,
          title: item.substring(0, 100),
          description: `From email: ${email.subject}\nFrom: ${email.sender}`,
          source_type: 'email',
          source_id: email.id,
          priority: email.ai_category ?? 'Normal',
          priority_score: email.ai_priority_score ?? 0.5,
          status: 'pending',
          tags: ['meeting', 'auto-created'],
        });
        break;
      }
    }
  }
}

async function workflowUrgentFlag(email: Email): Promise<void> {
  if (email.ai_category !== 'Urgent') return;

  // Create a high-priority task for urgent emails
  const existingTaskId = `task_urgent_${email.id}`;
  upsertTask({
    id: existingTaskId,
    title: `URGENT: Respond to "${email.subject}"`,
    description: `Urgent email from ${email.sender}\n\nSummary: ${email.ai_summary ?? email.snippet ?? ''}`,
    source_type: 'email',
    source_id: email.id,
    priority: 'Urgent',
    priority_score: email.ai_priority_score ?? 0.9,
    status: 'pending',
    tags: ['urgent', 'email', 'auto-created'],
  });

  appendLog({
    level: 'info', category: 'workflow',
    message: `Urgent email workflow triggered for: ${email.subject}`,
    metadata: { email_id: email.id, sender: email.sender }
  });
}

async function workflowTaskCreation(email: Email): Promise<void> {
  if (!email.ai_action_items || email.ai_action_items.length === 0) return;

  for (let i = 0; i < Math.min(email.ai_action_items.length, 3); i++) {
    const item = email.ai_action_items[i];
    if (!item || item.length < 10) continue;

    upsertTask({
      id: `task_email_action_${email.id}_${i}`,
      title: item.substring(0, 120),
      description: `Action item from email: ${email.subject}\nFrom: ${email.sender}`,
      source_type: 'email',
      source_id: email.id,
      priority: email.ai_category ?? 'Normal',
      priority_score: Math.max(0.3, (email.ai_priority_score ?? 0.5) - 0.1),
      status: 'pending',
      tags: ['action-item', 'email'],
    });
  }
}

async function workflowSlackUrgent(msg: SlackMessage): Promise<void> {
  if (!msg.is_urgent) return;

  upsertTask({
    id: `task_slack_urgent_${msg.id}`,
    title: `Urgent Slack: ${msg.content.substring(0, 80)}`,
    description: `Urgent message in #${msg.channel_name ?? msg.channel_id} from ${msg.username ?? msg.user_id}`,
    source_type: 'slack',
    source_id: msg.id,
    priority: 'Urgent',
    priority_score: 0.9,
    status: 'pending',
    tags: ['urgent', 'slack', 'auto-created'],
  });

  appendLog({
    level: 'info', category: 'workflow',
    message: `Urgent Slack workflow triggered`,
    metadata: { msg_id: msg.id, channel: msg.channel_name }
  });
}

async function workflowSlackMeetingDetection(msg: SlackMessage): Promise<void> {
  const content = msg.content.toLowerCase();
  const meetingPatterns = [
    /(?:let's|can we|schedule a?|have a?) (?:quick )?(?:meeting|call|sync|catch[-\s]?up)/i,
    /(?:zoom|teams|meet\.google|google meet)/i,
    /(?:tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+at\s+\d+/i,
    /\d{1,2}(?::\d{2})?\s*(?:am|pm)\s+(?:meeting|call|sync)/i,
  ];

  const hasMeeting = meetingPatterns.some(p => p.test(msg.content));
  if (!hasMeeting) return;

  upsertTask({
    id: `task_slack_meeting_${msg.id}`,
    title: `Meeting mentioned: ${msg.content.substring(0, 80)}`,
    description: `In #${msg.channel_name ?? msg.channel_id} by ${msg.username}`,
    source_type: 'slack',
    source_id: msg.id,
    priority: 'Normal',
    priority_score: 0.6,
    status: 'pending',
    tags: ['meeting', 'slack', 'auto-created'],
  });
}

// ─── Deadline escalation workflow ─────────────────────────────────────────────

export function escalateApproachingDeadlines(tasks: import('../../renderer/types').Task[]): void {
  const oneDayMs = 24 * 60 * 60 * 1000;
  const now = Date.now();

  for (const task of tasks) {
    if (!task.deadline || task.status === 'done' || task.status === 'cancelled') continue;
    if (task.priority === 'Urgent') continue; // Already escalated

    const timeLeft = task.deadline - now;
    if (timeLeft > 0 && timeLeft < oneDayMs) {
      upsertTask({
        ...task,
        priority: 'Urgent',
        priority_score: Math.min(1.0, task.priority_score + 0.3),
        tags: [...task.tags, 'deadline-approaching'],
      });

      appendLog({
        level: 'warn', category: 'workflow',
        message: `Task escalated due to approaching deadline: ${task.title}`,
        metadata: { task_id: task.id, deadline: task.deadline }
      });
    }
  }
}

// ─── Create calendar events from detected meetings ────────────────────────────

export async function processMeetingDetections(
  meetings: DetectedMeeting[],
  sourceType: 'email' | 'slack',
  sourceId: string
): Promise<void> {
  for (const meeting of meetings) {
    try {
      await createEventFromDetection(meeting, sourceType, sourceId);
    } catch (err) {
      appendLog({
        level: 'error', category: 'workflow',
        message: `Failed to create calendar event for meeting: ${meeting.title}`,
        metadata: { error: String(err) }
      });
    }
  }
}

// ─── Generate workflow insight ─────────────────────────────────────────────────

export function generateWorkflowSummaryInsight(
  emailsProcessed: number,
  tasksCreated: number,
  eventsCreated: number
): void {
  if (tasksCreated === 0 && eventsCreated === 0) return;

  insertInsight({
    id: `workflow_${Date.now()}`,
    type: 'workflow_trigger',
    title: 'Automated Workflows Completed',
    content: `Processed ${emailsProcessed} emails. ` +
      `Auto-created ${tasksCreated} tasks and ${eventsCreated} calendar events.`,
    metadata: { emails_processed: emailsProcessed, tasks_created: tasksCreated, events_created: eventsCreated },
    expires_at: Date.now() + 24 * 60 * 60 * 1000, // Expires in 24 hours
  });
}
