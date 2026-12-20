import React from 'react';

export function Chip({
  children,
  active = false,
  onClick,
  className = '',
}: {
  children: React.ReactNode;
  active?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[12px] font-bold ${
        active
          ? 'border-swiggy-orange bg-swiggy-orange-tint text-swiggy-orange'
          : 'border-swiggy-border bg-swiggy-white text-swiggy-text-body hover:bg-swiggy-bg-grey'
      } ${className}`}
    >
      {children}
    </button>
  );
}
