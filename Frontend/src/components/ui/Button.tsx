import * as React from 'react';
import { cn } from '../../lib/utils.js';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', type = 'button', ...props }, ref) => {
    const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
      primary:
        'bg-[#0b1d3a] text-white hover:bg-[#162d55] shadow-sm disabled:opacity-50',
      secondary:
        'bg-slate-100 text-slate-900 hover:bg-slate-200 disabled:opacity-50',
      outline:
        'border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 disabled:opacity-50',
      ghost:
        'text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50',
      danger:
        'bg-red-600 text-white hover:bg-red-700 shadow-sm disabled:opacity-50',
    };
    const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
      sm: 'h-8 px-3 text-xs rounded-lg',
      md: 'h-10 px-4 text-sm rounded-xl',
      lg: 'h-12 px-6 text-base rounded-xl',
    };

    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center gap-2 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 cursor-pointer disabled:cursor-not-allowed',
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';
