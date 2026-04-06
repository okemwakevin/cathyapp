import React, { useState } from 'react';
import { useSlackMessages } from '../../hooks/useEmails';
import { PriorityBadge } from '../common/PriorityBadge';
import type { SlackMessage } from '../../types';

export function SlackPanel() {
  const { messages, stats } = useSlackMessages();
  const [channelFilter, setChannelFilter] = useState<string>('all');
  const [urgentOnly, setUrgentOnly] = useState(false);

  const channels = ['all', ...new Set(messages.map(m => m.channel_name ?? m.channel_id))];

  const filtered = messages.filter(m => {
    if (channelFilter !== 'all' && m.channel_name !== channelFilter && m.channel_id !== channelFilter) return false;
    if (urgentOnly && !m.is_urgent) return false;
    return true;
  });

  const groupedByChannel = filtered.reduce<Record<string, SlackMessage[]>>((acc, msg) => {
    const key = msg.channel_name ?? msg.channel_id;
    if (!acc[key]) acc[key] = [];
    acc[key].push(msg);
    return acc;
  }, {});

  return (
    <div className="panel slack-panel">
      <div className="panel-stats">
        <div className="panel-stat">
          <span className="panel-stat-value">{stats.total}</span>
          <span className="panel-stat-label">Messages</span>
        </div>
        <div className="panel-stat">
          <span className="panel-stat-value" style={{ color: 'var(--danger)' }}>{stats.urgent}</span>
          <span className="panel-stat-label">Urgent</span>
        </div>
        <div className="panel-stat">
          <span className="panel-stat-value">{stats.channels}</span>
          <span className="panel-stat-label">Channels</span>
        </div>
      </div>

      <div className="slack-filters">
        <div className="channel-tabs">
          {channels.slice(0, 8).map(ch => (
            <button
              key={ch}
              className={`channel-tab ${channelFilter === ch ? 'channel-tab--active' : ''}`}
              onClick={() => setChannelFilter(ch)}
            >
              {ch === 'all' ? 'All' : `#${ch}`}
            </button>
          ))}
        </div>
        <label className="urgent-toggle">
          <input
            type="checkbox"
            checked={urgentOnly}
            onChange={e => setUrgentOnly(e.target.checked)}
          />
          <span>Urgent only</span>
        </label>
      </div>

      <div className="slack-content">
        {filtered.length === 0 ? (
          <div className="empty-state">No messages{urgentOnly ? ' (urgent only)' : ''}</div>
        ) : channelFilter === 'all' ? (
          Object.entries(groupedByChannel).map(([channel, msgs]) => (
            <div key={channel} className="channel-group">
              <div className="channel-header">
                <span className="channel-name">#{channel}</span>
                <span className="channel-count">{msgs.length} messages</span>
              </div>
              <div className="message-list">
                {msgs.slice(0, 10).map(msg => (
                  <MessageCard key={msg.id} msg={msg} />
                ))}
                {msgs.length > 10 && (
                  <div className="more-messages">+{msgs.length - 10} more messages</div>
                )}
              </div>
            </div>
          ))
        ) : (
          <div className="message-list">
            {filtered.map(msg => <MessageCard key={msg.id} msg={msg} />)}
          </div>
        )}
      </div>
    </div>
  );
}

function MessageCard({ msg }: { msg: SlackMessage }) {
  const [expanded, setExpanded] = useState(false);
  const isLong = msg.content.length > 200;

  return (
    <div className={`message-card ${msg.is_urgent ? 'message-card--urgent' : ''}`}>
      <div className="message-card-header">
        <span className="message-username">{msg.username ?? msg.user_id}</span>
        <span className="message-time">
          {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </span>
        {msg.is_urgent && <span className="urgent-badge">🚨 Urgent</span>}
      </div>

      {msg.ai_summary && (
        <div className="message-ai-summary">🤖 {msg.ai_summary}</div>
      )}

      <div className={`message-content ${!expanded && isLong ? 'message-content--truncated' : ''}`}>
        {msg.content}
      </div>
      {isLong && (
        <button className="expand-btn" onClick={() => setExpanded(v => !v)}>
          {expanded ? 'Show less ▲' : 'Show more ▼'}
        </button>
      )}

      {msg.ai_category && msg.ai_category !== 'Normal' && (
        <div className="message-footer">
          <PriorityBadge priority={msg.ai_category} />
        </div>
      )}
    </div>
  );
}
