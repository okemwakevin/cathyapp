import React from 'react';
import type { Priority } from '../../types';

interface Props {
  priority: Priority;
  size?: 'sm' | 'md';
}

const CONFIG: Record<Priority, { label: string; className: string }> = {
  Urgent: { label: '🔴 Urgent', className: 'badge-urgent' },
  Important: { label: '🟠 Important', className: 'badge-important' },
  Normal: { label: '🔵 Normal', className: 'badge-normal' },
  Low: { label: '⚪ Low', className: 'badge-low' },
};

export function PriorityBadge({ priority, size = 'sm' }: Props) {
  const { label, className } = CONFIG[priority] ?? CONFIG.Normal;
  return (
    <span className={`badge ${className} badge-${size}`}>
      {label}
    </span>
  );
}
