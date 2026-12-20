import React from 'react';
import { Card } from './Card';

export function StatTile({
  label,
  value,
  caption,
  tone = 'default',
  icon,
}: {
  label: string;
  value: React.ReactNode;
  caption?: string;
  tone?: 'default' | 'orange' | 'green' | 'red';
  icon?: React.ReactNode;
}) {
  const valCls =
    tone === 'orange'
      ? 'text-swiggy-orange'
      : tone === 'green'
      ? 'text-swiggy-green'
      : tone === 'red'
      ? 'text-swiggy-red'
      : 'text-swiggy-text-primary';

  return (
    <Card padding="sm" className="flex flex-col justify-between gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-semibold text-swiggy-text-secondary">{label}</span>
        {icon && <span className="text-swiggy-orange">{icon}</span>}
      </div>
      <div className={`text-[28px] font-bold leading-tight tabular-nums ${valCls}`}>{value}</div>
      {caption && <div className="text-[12px] text-swiggy-text-secondary">{caption}</div>}
    </Card>
  );
}
