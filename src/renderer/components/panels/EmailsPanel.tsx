import React, { useState } from 'react';
import { useEmails } from '../../hooks/useEmails';
import { PriorityBadge } from '../common/PriorityBadge';
import type { Email, Priority } from '../../types';

const CATEGORIES: Array<{ value: Priority | 'all'; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'Urgent', label: '🔴 Urgent' },
  { value: 'Important', label: '🟠 Important' },
  { value: 'Normal', label: '🔵 Normal' },
  { value: 'Low', label: '⚪ Low' },
];

function EmailDetail({ email, onClose }: { email: Email; onClose: () => void }) {
  return (
    <div className="email-detail">
      <div className="email-detail-header">
        <button className="back-btn" onClick={onClose}>← Back</button>
        {email.ai_category && <PriorityBadge priority={email.ai_category} />}
      </div>
      <h2 className="email-detail-subject">{email.subject}</h2>
      <div className="email-detail-meta">
        <span>From: <strong>{email.sender}</strong> &lt;{email.sender_email}&gt;</span>
        <span>{new Date(email.timestamp).toLocaleString()}</span>
      </div>
      {email.ai_summary && (
        <div className="email-ai-summary">
          <h4>🤖 AI Summary</h4>
          <p>{email.ai_summary}</p>
        </div>
      )}
      {email.ai_action_items.length > 0 && (
        <div className="email-action-items">
          <h4>📋 Action Items</h4>
          <ul>{email.ai_action_items.map((a, i) => <li key={i}>{a}</li>)}</ul>
        </div>
      )}
      <div className="email-body">
        <h4>Message</h4>
        <pre className="email-content">{email.content ?? email.snippet ?? '(no content)'}</pre>
      </div>
    </div>
  );
}

export function EmailsPanel() {
  const [activeCategory, setActiveCategory] = useState<Priority | 'all'>('all');
  const { emails, stats } = useEmails(activeCategory === 'all' ? undefined : activeCategory);
  const [selected, setSelected] = useState<Email | null>(null);

  if (selected) {
    return <EmailDetail email={selected} onClose={() => setSelected(null)} />;
  }

  return (
    <div className="panel emails-panel">
      <div className="panel-stats">
        <div className="panel-stat">
          <span className="panel-stat-value">{stats.total}</span>
          <span className="panel-stat-label">Total</span>
        </div>
        <div className="panel-stat">
          <span className="panel-stat-value" style={{ color: 'var(--danger)' }}>{stats.urgent}</span>
          <span className="panel-stat-label">Urgent</span>
        </div>
        <div className="panel-stat">
          <span className="panel-stat-value" style={{ color: 'var(--warning)' }}>{stats.important}</span>
          <span className="panel-stat-label">Important</span>
        </div>
        <div className="panel-stat">
          <span className="panel-stat-value">{stats.unread}</span>
          <span className="panel-stat-label">Unread</span>
        </div>
      </div>

      <div className="filter-tabs">
        {CATEGORIES.map(cat => (
          <button
            key={cat.value}
            className={`filter-tab ${activeCategory === cat.value ? 'filter-tab--active' : ''}`}
            onClick={() => setActiveCategory(cat.value)}
          >
            {cat.label}
          </button>
        ))}
      </div>

      <div className="email-list">
        {emails.length === 0 ? (
          <div className="empty-state">No emails in this category</div>
        ) : (
          emails.map(email => (
            <div
              key={email.id}
              className={`email-card ${!email.is_read ? 'email-card--unread' : ''}`}
              onClick={() => setSelected(email)}
            >
              <div className="email-card-left">
                {!email.is_read && <span className="unread-dot" />}
                <div className="email-sender">{email.sender}</div>
              </div>
              <div className="email-card-body">
                <div className="email-subject">{email.subject}</div>
                {email.ai_summary ? (
                  <div className="email-preview ai-preview">🤖 {email.ai_summary}</div>
                ) : (
                  <div className="email-preview">{email.snippet}</div>
                )}
                <div className="email-card-meta">
                  {email.ai_category && <PriorityBadge priority={email.ai_category} />}
                  {email.has_attachments && <span className="attachment-icon">📎</span>}
                  {email.ai_action_items.length > 0 && (
                    <span className="action-count">
                      {email.ai_action_items.length} action{email.ai_action_items.length !== 1 ? 's' : ''}
                    </span>
                  )}
                </div>
              </div>
              <div className="email-timestamp">
                {new Date(email.timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' })}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
