import * as React from 'react';
import { cn } from '../../lib/utils.js';

type BadgeTone = 'slate' | 'blue' | 'emerald' | 'amber' | 'red' | 'indigo' | 'purple';

const TONE_MAP: Record<BadgeTone, string> = {
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
  blue: 'bg-sky-50 text-sky-700 border-sky-200',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  amber: 'bg-amber-50 text-amber-700 border-amber-200',
  red: 'bg-rose-50 text-rose-700 border-rose-200',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  purple: 'bg-purple-50 text-purple-700 border-purple-200',
};

export function Badge({
  tone = 'slate',
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        TONE_MAP[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function statusBadgeTone(status: string): BadgeTone {
  switch (status) {
    case 'PUBLISHED':
    case 'COMPLETED':
    case 'HIRED':
    case 'EXTRACTED':
    case 'DEMONSTRATED':
    case 'ACTIVE':
      return 'emerald';
    case 'SCREENED':
    case 'SHORTLISTED':
    case 'INTERVIEW':
    case 'PARSING':
    case 'RUNNING':
      return 'indigo';
    case 'OFFER':
    case 'NEW':
    case 'QUEUED':
    case 'PENDING':
      return 'blue';
    case 'PAUSED':
    case 'REVIEW_NEEDED':
    case 'INSUFFICIENT_EVIDENCE':
    case 'NEEDS_OCR_OR_MANUAL_REVIEW':
    case 'PARTIAL':
    case 'UNCLEAR':
    case 'INVITED':
      return 'amber';
    case 'CLOSED':
    case 'REJECTED':
    case 'FAILED':
    case 'CONTRADICTED':
    case 'SUSPENDED':
      return 'red';
    default:
      return 'slate';
  }
}
