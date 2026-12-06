import React from 'react';

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'primary' | 'neutral';

interface StatusBadgeProps {
  tone?: StatusTone;
  children: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}

const TONE_CLASS: Record<StatusTone, string> = {
  success: 'badge-success border border-emerald-500/20',
  warning: 'badge-warning border border-amber-500/20',
  danger: 'badge-danger border border-red-500/20',
  info: 'badge-info border border-violet-500/20',
  primary: 'badge-primary border border-primary/20',
  neutral: 'badge-neutral border border-border',
};

export function StatusBadge({ tone = 'neutral', children, icon, className = '' }: StatusBadgeProps) {
  return (
    <span className={`badge ${TONE_CLASS[tone]} ${className}`}>
      {icon}
      {children}
    </span>
  );
}
