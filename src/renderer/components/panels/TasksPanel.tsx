import React, { useState } from 'react';
import { useTasks } from '../../hooks/useEmails';
import { PriorityBadge } from '../common/PriorityBadge';
import type { Task, TaskStatus } from '../../types';

export function TasksPanel() {
  const { tasks, stats, updateStatus } = useTasks();
  const [filter, setFilter] = useState<'all' | 'pending' | 'in_progress' | 'done'>('pending');
  const [updating, setUpdating] = useState<string | null>(null);

  const filtered = filter === 'all' ? tasks : tasks.filter(t => t.status === filter);

  const handleStatusChange = async (task: Task, status: TaskStatus) => {
    setUpdating(task.id);
    await updateStatus(task.id, status);
    setUpdating(null);
  };

  const formatDeadline = (ts?: number) => {
    if (!ts) return null;
    const d = new Date(ts);
    const now = Date.now();
    const diff = ts - now;
    if (diff < 0) return { text: 'Overdue', color: 'var(--danger)' };
    if (diff < 24 * 60 * 60 * 1000) return { text: 'Due today', color: 'var(--warning)' };
    return { text: d.toLocaleDateString(), color: 'var(--text-muted)' };
  };

  return (
    <div className="panel tasks-panel">
      {/* Stats */}
      <div className="panel-stats">
        <div className="panel-stat">
          <span className="panel-stat-value">{stats.pending}</span>
          <span className="panel-stat-label">Pending</span>
        </div>
        <div className="panel-stat">
          <span className="panel-stat-value" style={{ color: 'var(--danger)' }}>{stats.urgent}</span>
          <span className="panel-stat-label">Urgent</span>
        </div>
        <div className="panel-stat">
          <span className="panel-stat-value" style={{ color: 'var(--danger)' }}>{stats.overdue}</span>
          <span className="panel-stat-label">Overdue</span>
        </div>
        <div className="panel-stat">
          <span className="panel-stat-value">{stats.total}</span>
          <span className="panel-stat-label">Total</span>
        </div>
      </div>

      {/* Filter tabs */}
      <div className="filter-tabs">
        {(['all', 'pending', 'in_progress', 'done'] as const).map(f => (
          <button
            key={f}
            className={`filter-tab ${filter === f ? 'filter-tab--active' : ''}`}
            onClick={() => setFilter(f)}
          >
            {f === 'in_progress' ? 'In Progress' : f.charAt(0).toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>

      {/* Task list */}
      <div className="task-list">
        {filtered.length === 0 ? (
          <div className="empty-state">
            {filter === 'pending' ? '🎉 No pending tasks!' : `No ${filter} tasks`}
          </div>
        ) : (
          filtered.map(task => {
            const deadline = formatDeadline(task.deadline);
            const isOverdue = task.deadline && task.deadline < Date.now() && task.status === 'pending';
            return (
              <div key={task.id} className={`task-card ${isOverdue ? 'task-card--overdue' : ''}`}>
                <div className="task-card-left">
                  <input
                    type="checkbox"
                    className="task-checkbox"
                    checked={task.status === 'done'}
                    disabled={updating === task.id}
                    onChange={e => handleStatusChange(task, e.target.checked ? 'done' : 'pending')}
                  />
                  <div className="task-card-body">
                    <div className={`task-title ${task.status === 'done' ? 'task-title--done' : ''}`}>
                      {task.title}
                    </div>
                    {task.description && (
                      <div className="task-desc">{task.description.substring(0, 120)}</div>
                    )}
                    <div className="task-meta">
                      <PriorityBadge priority={task.priority} />
                      {task.source_type && (
                        <span className="task-source">
                          {task.source_type === 'email' ? '📧' : task.source_type === 'slack' ? '💬' : '✏️'}
                        </span>
                      )}
                      {deadline && (
                        <span className="task-deadline" style={{ color: deadline.color }}>
                          🗓 {deadline.text}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="task-actions">
                  {task.status === 'pending' && (
                    <button
                      className="task-action-btn"
                      onClick={() => handleStatusChange(task, 'in_progress')}
                      disabled={updating === task.id}
                      title="Start"
                    >▶</button>
                  )}
                  {task.status === 'in_progress' && (
                    <button
                      className="task-action-btn task-action-btn--success"
                      onClick={() => handleStatusChange(task, 'done')}
                      disabled={updating === task.id}
                      title="Complete"
                    >✓</button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
