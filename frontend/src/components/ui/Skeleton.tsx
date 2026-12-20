import React from 'react';
import { Logo } from './Logo';

export function Skeleton({ className = 'h-4 w-full' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-btn bg-swiggy-bg-grey ${className}`}
      aria-hidden="true"
    />
  );
}

export function LoadingState({ label = 'Loading BreakBite...' }: { label?: string }) {
  return (
    <div
      className="rounded-card border border-swiggy-border bg-swiggy-white p-8 shadow-swiggy-card space-y-5"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center text-center gap-3">
        <Logo size="md" showWordmark={false} spinning />
        <p className="text-[14px] font-semibold text-swiggy-text-secondary">{label}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-card border border-swiggy-border bg-swiggy-bg-grey p-8 text-center">
      {/* Simple orange line illustration */}
      <svg
        width="56"
        height="56"
        viewBox="0 0 56 56"
        fill="none"
        className="mx-auto mb-3 text-swiggy-orange"
        aria-hidden="true"
      >
        <circle cx="28" cy="28" r="22" stroke="currentColor" strokeWidth="2.5" strokeDasharray="4 4" />
        <path
          d="M20 30h16M24 22v4M32 22v4"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
      <h3 className="text-[18px] font-bold text-swiggy-text-primary">{title}</h3>
      <p className="mt-1.5 text-[14px] text-swiggy-text-secondary max-w-md mx-auto">
        {description}
      </p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}
