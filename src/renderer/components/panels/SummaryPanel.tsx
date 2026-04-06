import React from 'react';
import { useApp } from '../../contexts/AppContext';

export function SummaryPanel() {
  const { dashboardData, isLoadingDashboard, isSyncing, triggerSync, authStatus, syncProgress } = useApp();

  const emails = dashboardData?.emails ?? [];
  const tasks = dashboardData?.tasks ?? [];
  const slackMessages = dashboardData?.slackMessages ?? [];
  const events = dashboardData?.calendarEvents ?? [];
  const insights = dashboardData?.insights ?? [];

  const dailySummary = insights.find(i => i.type === 'daily_summary');

  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date(todayStart.getTime() + 86400000);
  const todayEvents = events.filter(e => e.start_time >= todayStart.getTime() && e.start_time < todayEnd.getTime());
  const nextEvent = events.find(e => e.start_time > Date.now());

  const stats = [
    { icon: '🔴', label: 'Urgent Emails', value: emails.filter(e => e.ai_category === 'Urgent').length, color: 'var(--danger)' },
    { icon: '⚡', label: 'Urgent Slack', value: slackMessages.filter(m => m.is_urgent).length, color: 'var(--danger)' },
    { icon: '✅', label: 'Pending Tasks', value: tasks.filter(t => t.status === 'pending').length, color: 'var(--accent)' },
    { icon: '📅', label: 'Today\'s Meetings', value: todayEvents.length, color: 'var(--purple)' },
    { icon: '📧', label: 'Unread Emails', value: emails.filter(e => !e.is_read).length, color: 'var(--warning)' },
    { icon: '💬', label: 'Slack Messages', value: slackMessages.length, color: 'var(--info)' },
  ];

  if (isLoadingDashboard && !dashboardData) {
    return (
      <div className="panel-loading">
        <div className="loading-spinner" />
        <p>Loading dashboard…</p>
      </div>
    );
  }

  return (
    <div className="summary-panel">
      {/* Stats Grid */}
      <div className="stats-grid">
        {stats.map(stat => (
          <div key={stat.label} className="stat-card">
            <div className="stat-icon">{stat.icon}</div>
            <div className="stat-value" style={{ color: stat.color }}>{stat.value}</div>
            <div className="stat-label">{stat.label}</div>
          </div>
        ))}
      </div>

      <div className="summary-columns">
        {/* Daily Briefing */}
        <div className="summary-section">
          <h3 className="section-title">📋 Daily Briefing</h3>
          {dailySummary ? (
            <div className="briefing-card">
              <h4 className="briefing-title">{dailySummary.title}</h4>
              <p className="briefing-content">{dailySummary.content}</p>
              {(dailySummary.metadata as any)?.recommendations?.length > 0 && (
                <div className="recommendations">
                  <strong>Recommendations:</strong>
                  <ul>
                    {((dailySummary.metadata as any).recommendations as string[]).map((r: string, i: number) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="briefing-empty">
              {authStatus.claude
                ? '⏳ AI briefing is being generated…'
                : '🔑 Connect Claude AI to get daily briefings'}
            </div>
          )}
        </div>

        {/* Upcoming Meetings */}
        <div className="summary-section">
          <h3 className="section-title">📅 Upcoming Meetings</h3>
          {nextEvent ? (
            <div className="upcoming-list">
              {events.slice(0, 5).map(event => {
                const start = new Date(event.start_time);
                const isToday = start >= todayStart && start < todayEnd;
                const isSoon = event.start_time - Date.now() < 30 * 60 * 1000 && event.start_time > Date.now();
                return (
                  <div key={event.id} className={`event-item ${isSoon ? 'event-item--soon' : ''}`}>
                    <div className="event-time">
                      {isToday
                        ? start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        : start.toLocaleDateString([], { month: 'short', day: 'numeric' })}
                    </div>
                    <div className="event-details">
                      <div className="event-title">{event.title}</div>
                      {event.location && <div className="event-location">📍 {event.location}</div>}
                      {event.participants.length > 0 && (
                        <div className="event-participants">
                          👥 {event.participants.slice(0, 3).join(', ')}
                          {event.participants.length > 3 && ` +${event.participants.length - 3}`}
                        </div>
                      )}
                    </div>
                    {isSoon && <span className="event-soon-badge">Soon!</span>}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="empty-state">No upcoming meetings</div>
          )}
        </div>

        {/* Top Priority Tasks */}
        <div className="summary-section">
          <h3 className="section-title">🎯 Top Priorities</h3>
          <div className="priority-tasks">
            {tasks
              .filter(t => t.status === 'pending')
              .slice(0, 5)
              .map(task => (
                <div key={task.id} className="priority-task-item">
                  <span className={`priority-dot priority-dot--${task.priority.toLowerCase()}`} />
                  <div className="priority-task-content">
                    <div className="priority-task-title">{task.title}</div>
                    {task.deadline && (
                      <div className="priority-task-due">
                        Due: {new Date(task.deadline).toLocaleDateString()}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            {tasks.filter(t => t.status === 'pending').length === 0 && (
              <div className="empty-state">🎉 No pending tasks!</div>
            )}
          </div>
        </div>
      </div>

      {/* Sync status bar */}
      {Object.values(syncProgress).some(p => p.status === 'syncing') && (
        <div className="sync-progress-bar">
          {Object.values(syncProgress)
            .filter(p => p.status === 'syncing')
            .map(p => (
              <span key={p.service} className="sync-progress-item">
                <span className="spin">⟳</span> {p.message}
              </span>
            ))}
        </div>
      )}
    </div>
  );
}
