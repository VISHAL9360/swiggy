import React from 'react';

export type BadgeTone = 'green' | 'red' | 'yellow' | 'orange' | 'grey' | 'solid-green';

const TONE_MAP: Record<BadgeTone, string> = {
  green: 'bg-swiggy-green-tint text-swiggy-green-dark border-swiggy-green-border',
  'solid-green': 'bg-swiggy-green text-swiggy-white border-swiggy-green',
  red: 'bg-swiggy-red-tint text-swiggy-red-dark border-swiggy-red-border',
  yellow: 'bg-swiggy-yellow-tint text-swiggy-yellow-dark border-swiggy-yellow-border',
  orange: 'bg-swiggy-orange-tint text-swiggy-orange-hover border-swiggy-orange-soft',
  grey: 'bg-swiggy-bg-grey text-swiggy-text-secondary border-swiggy-border',
};

export function Badge({
  children,
  tone = 'grey',
  dot,
  className = '',
  title,
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
  dot?: boolean;
  className?: string;
  title?: string;
}) {
  const dotColor =
    tone === 'green'
      ? 'bg-swiggy-green'
      : tone === 'red'
      ? 'bg-swiggy-red'
      : tone === 'yellow'
      ? 'bg-swiggy-yellow'
      : tone === 'orange'
      ? 'bg-swiggy-orange'
      : tone === 'solid-green'
      ? 'bg-swiggy-white'
      : 'bg-swiggy-text-secondary';

  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wide uppercase ${TONE_MAP[tone]} ${className}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />}
      {children}
    </span>
  );
}

const STATUS_TONE: Record<string, BadgeTone> = {
  HELD: 'orange',
  PLACED: 'orange',
  ACKED: 'orange',
  PREPARING: 'orange',
  READY: 'green',
  STAGED: 'green',
  COLLECTED: 'solid-green',
  FAILED: 'red',
  REFUNDED: 'grey',
  UNKNOWN: 'yellow',
  OPEN: 'green',
  CLOSING: 'yellow',
  CLOSED: 'grey',
  DELAYED: 'yellow',
  AUTO_CLOSED: 'red',
  RESOLVED: 'green',
  ACKNOWLEDGED: 'yellow',
};

export function StatusPill({ status }: { status: string }) {
  const tone = STATUS_TONE[status] || 'grey';
  return <Badge tone={tone}>{status.replace(/_/g, ' ')}</Badge>;
}
