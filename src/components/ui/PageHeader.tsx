import React from 'react';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  accentClass?: string;
  actions?: React.ReactNode;
}

export function PageHeader({
  title,
  subtitle,
  icon,
  accentClass = 'bg-primary/10 text-primary border-primary/20',
  actions,
}: PageHeaderProps) {
  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border/60 pb-5">
      <div className="flex items-start sm:items-center gap-3.5 min-w-0">
        <div
          className={`w-11 h-11 rounded-2xl flex items-center justify-center border shrink-0 shadow-2xs ${accentClass}`}
        >
          {icon}
        </div>
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-black text-foreground tracking-tight truncate">
            {title}
          </h1>
          {subtitle && (
            <p className="text-muted-foreground font-medium text-xs sm:text-sm mt-0.5 line-clamp-2">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {actions && (
        <div className="flex items-center gap-2 flex-wrap justify-start md:justify-end shrink-0">
          {actions}
        </div>
      )}
    </div>
  );
}
