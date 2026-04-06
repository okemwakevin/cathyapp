import React, { useState } from 'react';
import { useApp } from '../../contexts/AppContext';
import type { InsightType } from '../../types';

const TYPE_CONFIG: Record<InsightType, { icon: string; label: string; color: string }> = {
  daily_summary: { icon: '📋', label: 'Daily Summary', color: 'var(--accent)' },
  trend: { icon: '📈', label: 'Trend', color: 'var(--purple)' },
  recommendation: { icon: '💡', label: 'Recommendation', color: 'var(--warning)' },
  workflow_trigger: { icon: '⚡', label: 'Workflow', color: 'var(--info)' },
};

export function InsightsPanel() {
  const { dashboardData } = useApp();
  const insights = dashboardData?.insights ?? [];
  const [typeFilter, setTypeFilter] = useState<InsightType | 'all'>('all');
  const [expanded, setExpanded] = useState<string | null>(null);

  const filtered = typeFilter === 'all'
    ? insights
    : insights.filter(i => i.type === typeFilter);

  const types: Array<{ value: InsightType | 'all'; label: string; icon: string }> = [
    { value: 'all', label: 'All', icon: '🌟' },
    { value: 'daily_summary', label: 'Daily', icon: '📋' },
    { value: 'trend', label: 'Trends', icon: '📈' },
    { value: 'recommendation', label: 'Tips', icon: '💡' },
    { value: 'workflow_trigger', label: 'Workflows', icon: '⚡' },
  ];

  return (
    <div className="panel insights-panel">
      <div className="panel-stats">
        <div className="panel-stat">
          <span className="panel-stat-value">{insights.length}</span>
          <span className="panel-stat-label">Total Insights</span>
        </div>
        <div className="panel-stat">
          <span className="panel-stat-value">
            {insights.filter(i => i.type === 'trend').length}
          </span>
          <span className="panel-stat-label">Trends</span>
        </div>
        <div className="panel-stat">
          <span className="panel-stat-value">
            {insights.filter(i => i.type === 'workflow_trigger').length}
          </span>
          <span className="panel-stat-label">Workflows</span>
        </div>
      </div>

      <div className="filter-tabs">
        {types.map(t => (
          <button
            key={t.value}
            className={`filter-tab ${typeFilter === t.value ? 'filter-tab--active' : ''}`}
            onClick={() => setTypeFilter(t.value)}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      <div className="insights-list">
        {filtered.length === 0 ? (
          <div className="empty-state">
            <p>No insights yet. Insights are generated after syncing your data.</p>
          </div>
        ) : (
          filtered.map(insight => {
            const cfg = TYPE_CONFIG[insight.type] ?? TYPE_CONFIG.recommendation;
            const isExpanded = expanded === insight.id;
            const recommendations = (insight.metadata as any)?.recommendations as string[] | undefined;
            const topPriorities = (insight.metadata as any)?.top_priorities as string[] | undefined;
            const stats = (insight.metadata as any)?.stats as Record<string, number> | undefined;

            return (
              <div key={insight.id} className="insight-card">
                <div className="insight-card-header" onClick={() => setExpanded(isExpanded ? null : insight.id)}>
                  <div className="insight-type-badge" style={{ background: cfg.color + '22', color: cfg.color }}>
                    {cfg.icon} {cfg.label}
                  </div>
                  <h4 className="insight-title">{insight.title}</h4>
                  <div className="insight-meta">
                    {insight.created_at && (
                      <span className="insight-date">
                        {new Date(insight.created_at).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    )}
                    <span className="expand-chevron">{isExpanded ? '▲' : '▼'}</span>
                  </div>
                </div>

                <div className={`insight-card-body ${isExpanded ? 'insight-card-body--expanded' : ''}`}>
                  <p className="insight-content">{insight.content}</p>

                  {stats && (
                    <div className="insight-stats">
                      {Object.entries(stats).map(([key, val]) => (
                        <div key={key} className="insight-stat">
                          <span className="insight-stat-value">{val}</span>
                          <span className="insight-stat-label">{key.replace(/_/g, ' ')}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {topPriorities && topPriorities.length > 0 && (
                    <div className="insight-priorities">
                      <strong>Top Priorities:</strong>
                      <ol>{topPriorities.map((p, i) => <li key={i}>{p}</li>)}</ol>
                    </div>
                  )}

                  {recommendations && recommendations.length > 0 && (
                    <div className="insight-recommendations">
                      <strong>Recommendations:</strong>
                      <ul>{recommendations.map((r, i) => <li key={i}>💡 {r}</li>)}</ul>
                    </div>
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
