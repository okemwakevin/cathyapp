import React from 'react';
import type { SyncStatus } from '../../types';

interface Props {
  status: SyncStatus;
  label?: string;
}

const COLORS: Record<SyncStatus, string> = {
  idle: '#22c55e',
  syncing: '#f59e0b',
  error: '#ef4444',
};

const LABELS: Record<SyncStatus, string> = {
  idle: 'Connected',
  syncing: 'Syncing…',
  error: 'Error',
};

export function StatusIndicator({ status, label }: Props) {
  return (
    <span className="status-indicator">
      <span
        className={`status-dot ${status === 'syncing' ? 'status-dot--pulse' : ''}`}
        style={{ background: COLORS[status] }}
      />
      <span className="status-label">{label ?? LABELS[status]}</span>
    </span>
  );
}
