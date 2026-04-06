import React from 'react';
import { useApp } from '../../contexts/AppContext';

type ActivePanel = 'summary' | 'tasks' | 'emails' | 'slack' | 'calendar' | 'insights' | 'settings';

interface Props {
  active: ActivePanel;
  onNavigate: (panel: ActivePanel) => void;
}

const NAV_ITEMS: Array<{ id: ActivePanel; icon: string; label: string; badge?: string }> = [
  { id: 'summary', icon: '🏠', label: 'Dashboard' },
  { id: 'tasks', icon: '✅', label: 'Tasks' },
  { id: 'emails', icon: '📧', label: 'Emails' },
  { id: 'slack', icon: '💬', label: 'Slack' },
  { id: 'calendar', icon: '📅', label: 'Calendar' },
  { id: 'insights', icon: '💡', label: 'AI Insights' },
  { id: 'settings', icon: '⚙️', label: 'Settings' },
];

export function Sidebar({ active, onNavigate }: Props) {
  const { dashboardData, isSyncing, triggerSync, authStatus } = useApp();

  const urgentCount =
    (dashboardData?.emails.filter(e => e.ai_category === 'Urgent').length ?? 0) +
    (dashboardData?.slackMessages.filter(m => m.is_urgent).length ?? 0);
  const taskCount = dashboardData?.tasks.filter(t => t.status === 'pending').length ?? 0;

  const badgeMap: Partial<Record<ActivePanel, number>> = {
    tasks: taskCount,
    emails: dashboardData?.emails.filter(e => !e.is_read).length ?? 0,
    summary: urgentCount,
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-logo">
        <span className="sidebar-logo-icon">🤖</span>
        <span className="sidebar-logo-text">CathyApp</span>
      </div>

      <nav className="sidebar-nav">
        {NAV_ITEMS.map(item => {
          const count = badgeMap[item.id];
          return (
            <button
              key={item.id}
              className={`sidebar-nav-item ${active === item.id ? 'sidebar-nav-item--active' : ''}`}
              onClick={() => onNavigate(item.id)}
            >
              <span className="sidebar-nav-icon">{item.icon}</span>
              <span className="sidebar-nav-label">{item.label}</span>
              {count !== undefined && count > 0 && (
                <span className="sidebar-badge">{count > 99 ? '99+' : count}</span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="sidebar-footer">
        <button
          className={`sync-btn ${isSyncing ? 'sync-btn--active' : ''}`}
          onClick={() => triggerSync()}
          disabled={isSyncing}
        >
          <span className={`sync-icon ${isSyncing ? 'spin' : ''}`}>🔄</span>
          <span>{isSyncing ? 'Syncing…' : 'Sync Now'}</span>
        </button>

        <div className="auth-indicators">
          <span className={`auth-dot ${authStatus.gmail ? 'auth-dot--on' : 'auth-dot--off'}`} title="Gmail" />
          <span className={`auth-dot ${authStatus.slack ? 'auth-dot--on' : 'auth-dot--off'}`} title="Slack" />
          <span className={`auth-dot ${authStatus.claude ? 'auth-dot--on' : 'auth-dot--off'}`} title="Claude AI" />
        </div>
      </div>
    </aside>
  );
}
