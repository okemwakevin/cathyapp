import React, { useState } from 'react';
import { useApp } from '../../contexts/AppContext';
import { StatusIndicator } from '../common/StatusIndicator';

interface Props {
  title: string;
}

export function Header({ title }: Props) {
  const { syncProgress, notifications, dismissNotification, isSyncing } = useApp();
  const [showNotifications, setShowNotifications] = useState(false);

  const overallStatus =
    Object.values(syncProgress).some(p => p.status === 'error') ? 'error' :
    isSyncing ? 'syncing' : 'idle';

  return (
    <header className="header">
      <h1 className="header-title">{title}</h1>

      <div className="header-right">
        <StatusIndicator status={overallStatus} label={
          overallStatus === 'syncing'
            ? Object.values(syncProgress).find(p => p.status === 'syncing')?.message ?? 'Syncing…'
            : undefined
        } />

        <div className="notifications-wrapper">
          <button
            className="notif-btn"
            onClick={() => setShowNotifications(v => !v)}
          >
            🔔
            {notifications.length > 0 && (
              <span className="notif-count">{notifications.length}</span>
            )}
          </button>

          {showNotifications && (
            <div className="notif-dropdown">
              <div className="notif-dropdown-header">
                <span>Notifications</span>
                <button onClick={() => setShowNotifications(false)}>✕</button>
              </div>
              {notifications.length === 0 ? (
                <div className="notif-empty">No notifications</div>
              ) : (
                <ul className="notif-list">
                  {notifications.map(n => (
                    <li key={n.id} className="notif-item">
                      <div className="notif-item-header">
                        <strong>{n.title}</strong>
                        <button
                          className="notif-dismiss"
                          onClick={() => dismissNotification(n.id)}
                        >✕</button>
                      </div>
                      <p className="notif-body">{n.body}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
