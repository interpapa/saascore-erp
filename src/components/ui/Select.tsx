import React, { SelectHTMLAttributes, forwardRef } from 'react';

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, error, className = '', children, ...props }, ref) => {
    return (
      <div className="flex flex-col gap-1.5 w-full">
        {label && (
          <label className="text-[13px] font-semibold text-slate-700 dark:text-slate-300 tracking-tight">
            {label}
          </label>
        )}
        <select
          ref={ref}
          className={`
            w-full min-h-[42px] bg-card dark:bg-black/20 border border-border text-foreground text-sm rounded-xl
            px-3.5 py-2.5 focus:ring-2 focus:ring-primary/20 focus:border-primary focus:outline-none
            transition-all duration-200 shadow-xs
            ${error ? 'border-danger focus:ring-danger/20 focus:border-danger' : ''}
            ${className}
          `}
          {...props}
        >
          {children}
        </select>
        {error && <span className="text-xs font-medium text-danger">{error}</span>}
      </div>
    );
  }
);

Select.displayName = 'Select';
