import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../contexts/AppContext';
import type { Email, Priority, TaskStatus } from '../types';

export function useEmails(filterCategory?: Priority) {
  const { dashboardData } = useApp();

  const emails = dashboardData?.emails ?? [];

  const filtered = filterCategory
    ? emails.filter(e => e.ai_category === filterCategory)
    : emails;

  const stats = {
    total: emails.length,
    urgent: emails.filter(e => e.ai_category === 'Urgent').length,
    important: emails.filter(e => e.ai_category === 'Important').length,
    unread: emails.filter(e => !e.is_read).length,
  };

  return { emails: filtered, stats };
}

export function useSlackMessages() {
  const { dashboardData } = useApp();
  const messages = dashboardData?.slackMessages ?? [];

  const stats = {
    total: messages.length,
    urgent: messages.filter(m => m.is_urgent).length,
    channels: [...new Set(messages.map(m => m.channel_name ?? m.channel_id))].length,
  };

  return { messages, stats };
}

export function useTasks() {
  const { dashboardData } = useApp();
  const tasks = dashboardData?.tasks ?? [];

  const updateStatus = useCallback(async (id: string, status: TaskStatus) => {
    await window.electronAPI.updateTaskStatus(id, status);
  }, []);

  const stats = {
    total: tasks.length,
    urgent: tasks.filter(t => t.priority === 'Urgent').length,
    pending: tasks.filter(t => t.status === 'pending').length,
    overdue: tasks.filter(t => t.status === 'pending' && t.deadline && t.deadline < Date.now()).length,
  };

  const pending = tasks.filter(t => t.status === 'pending');
  const inProgress = tasks.filter(t => t.status === 'in_progress');
  const done = tasks.filter(t => t.status === 'done');

  return { tasks, pending, inProgress, done, stats, updateStatus };
}
