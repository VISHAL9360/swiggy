import React from 'react';

export type CardTone = 'white' | 'tint' | 'grey';

export function Card({
  children,
  tone = 'white',
  padding = 'md',
  className = '',
}: {
  children: React.ReactNode;
  tone?: CardTone;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const toneCls =
    tone === 'tint'
      ? 'bg-swiggy-orange-tint border-swiggy-orange-soft'
      : tone === 'grey'
      ? 'bg-swiggy-bg-grey border-swiggy-border'
      : 'bg-swiggy-white border-swiggy-border shadow-swiggy-card';

  const padCls =
    padding === 'none'
      ? ''
      : padding === 'sm'
      ? 'p-4'
      : padding === 'lg'
      ? 'p-6'
      : 'p-5';

  return (
    <div className={`rounded-card border ${toneCls} ${padCls} ${className}`}>
      {children}
    </div>
  );
}
