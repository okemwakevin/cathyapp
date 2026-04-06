import React, { useState } from 'react';
import { useApp } from '../../contexts/AppContext';
import { AuthSetup } from '../auth/AuthSetup';

export function SettingsPanel() {
  const { authStatus, settings, saveSettings, refreshAuth, triggerSync } = useApp();
  const [localSettings, setLocalSettings] = useState(settings);
  const [saved, setSaved] = useState(false);
  const [view, setView] = useState<'general' | 'connections' | 'logs'>('general');
  const [logs, setLogs] = useState<Array<{ level: string; category: string; message: string; created_at?: number }>>([]);

  const handleSave = async () => {
    await saveSettings(localSettings);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleLoadLogs = async () => {
    const data = await window.electronAPI.getLogs({ limit: 100 });
    setLogs(data);
  };

  const handleRevoke = async (service: 'gmail' | 'slack' | 'claude') => {
    await window.electronAPI.revokeAuth(service);
    await refreshAuth();
  };

  return (
    <div className="panel settings-panel">
      <div className="settings-tabs">
        {['general', 'connections', 'logs'].map(t => (
          <button
            key={t}
            className={`filter-tab ${view === t ? 'filter-tab--active' : ''}`}
            onClick={() => {
              setView(t as typeof view);
              if (t === 'logs') handleLoadLogs();
            }}
          >
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {view === 'general' && (
        <div className="settings-section">
          <h3>General Settings</h3>

          <div className="setting-group">
            <label className="setting-label">
              Sync Interval
              <span className="setting-hint">How often to fetch new emails and messages</span>
            </label>
            <select
              className="setting-select"
              value={localSettings.syncIntervalMinutes}
              onChange={e => setLocalSettings(prev => ({ ...prev, syncIntervalMinutes: parseInt(e.target.value) }))}
            >
              <option value="5">Every 5 minutes</option>
              <option value="10">Every 10 minutes</option>
              <option value="15">Every 15 minutes</option>
              <option value="30">Every 30 minutes</option>
              <option value="60">Every hour</option>
            </select>
          </div>

          <div className="setting-group">
            <label className="setting-label">
              Desktop Notifications
              <span className="setting-hint">Show system notifications for urgent items</span>
            </label>
            <label className="toggle">
              <input
                type="checkbox"
                checked={localSettings.notificationsEnabled}
                onChange={e => setLocalSettings(prev => ({ ...prev, notificationsEnabled: e.target.checked }))}
              />
              <span className="toggle-track" />
            </label>
          </div>

          <div className="setting-group">
            <label className="setting-label">
              Auto AI Processing
              <span className="setting-hint">Automatically analyze new emails and messages with Claude</span>
            </label>
            <label className="toggle">
              <input
                type="checkbox"
                checked={localSettings.autoProcessAi}
                onChange={e => setLocalSettings(prev => ({ ...prev, autoProcessAi: e.target.checked }))}
              />
              <span className="toggle-track" />
            </label>
          </div>

          <div className="setting-group">
            <label className="setting-label">
              Meeting Reminder Lead Time
              <span className="setting-hint">How many minutes before a meeting to send a reminder</span>
            </label>
            <select
              className="setting-select"
              value={localSettings.reminderLeadMinutes}
              onChange={e => setLocalSettings(prev => ({ ...prev, reminderLeadMinutes: parseInt(e.target.value) }))}
            >
              <option value="10">10 minutes</option>
              <option value="15">15 minutes</option>
              <option value="30">30 minutes</option>
              <option value="60">1 hour</option>
            </select>
          </div>

          <button className="btn btn-primary" onClick={handleSave}>
            {saved ? '✅ Saved!' : 'Save Settings'}
          </button>
        </div>
      )}

      {view === 'connections' && (
        <div className="settings-section">
          <h3>Service Connections</h3>
          <div className="connection-list">
            <div className={`connection-item ${authStatus.claude ? 'connection-item--active' : ''}`}>
              <div className="connection-info">
                <span className="connection-icon">🧠</span>
                <div>
                  <div className="connection-name">Claude AI</div>
                  <div className="connection-status">
                    {authStatus.claude ? '✅ Connected' : '❌ Not connected'}
                  </div>
                </div>
              </div>
              {authStatus.claude && (
                <button className="btn btn-danger-sm" onClick={() => handleRevoke('claude')}>
                  Disconnect
                </button>
              )}
            </div>

            <div className={`connection-item ${authStatus.gmail ? 'connection-item--active' : ''}`}>
              <div className="connection-info">
                <span className="connection-icon">📧</span>
                <div>
                  <div className="connection-name">Gmail & Google Calendar</div>
                  <div className="connection-status">
                    {authStatus.gmail ? '✅ Connected' : '❌ Not connected'}
                  </div>
                </div>
              </div>
              <div className="connection-actions">
                {authStatus.gmail ? (
                  <>
                    <button className="btn btn-secondary-sm" onClick={() => triggerSync('gmail')}>
                      Sync Now
                    </button>
                    <button className="btn btn-danger-sm" onClick={() => handleRevoke('gmail')}>
                      Disconnect
                    </button>
                  </>
                ) : (
                  <button className="btn btn-primary-sm" onClick={() => window.electronAPI.startGmailAuth()}>
                    Connect
                  </button>
                )}
              </div>
            </div>

            <div className={`connection-item ${authStatus.slack ? 'connection-item--active' : ''}`}>
              <div className="connection-info">
                <span className="connection-icon">💬</span>
                <div>
                  <div className="connection-name">Slack</div>
                  <div className="connection-status">
                    {authStatus.slack ? '✅ Connected' : '❌ Not connected'}
                  </div>
                </div>
              </div>
              <div className="connection-actions">
                {authStatus.slack ? (
                  <>
                    <button className="btn btn-secondary-sm" onClick={() => triggerSync('slack')}>
                      Sync Now
                    </button>
                    <button className="btn btn-danger-sm" onClick={() => handleRevoke('slack')}>
                      Disconnect
                    </button>
                  </>
                ) : (
                  <button className="btn btn-primary-sm" onClick={() => window.electronAPI.startSlackAuth()}>
                    Connect
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {view === 'logs' && (
        <div className="settings-section">
          <div className="logs-header">
            <h3>Operation Logs</h3>
            <button className="btn btn-secondary-sm" onClick={handleLoadLogs}>Refresh</button>
          </div>
          <div className="logs-list">
            {logs.length === 0 ? (
              <div className="empty-state">No logs yet</div>
            ) : (
              logs.map((log, i) => (
                <div key={i} className={`log-entry log-entry--${log.level}`}>
                  <span className="log-time">
                    {log.created_at ? new Date(log.created_at).toLocaleTimeString() : ''}
                  </span>
                  <span className="log-level">{log.level.toUpperCase()}</span>
                  <span className="log-category">[{log.category}]</span>
                  <span className="log-message">{log.message}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
