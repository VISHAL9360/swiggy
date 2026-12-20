import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'add';
export type ButtonSize = 'md' | 'sm';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className = '',
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  const sizeCls =
    size === 'sm'
      ? 'h-9 px-3.5 text-[13px] rounded-btn'
      : 'h-12 px-5 text-[15px] rounded-btn';

  let variantCls = '';
  if (disabled) {
    variantCls =
      'bg-swiggy-border text-swiggy-text-muted border border-swiggy-border cursor-not-allowed';
  } else if (variant === 'primary') {
    variantCls =
      'bg-swiggy-orange text-swiggy-white border border-swiggy-orange hover:bg-swiggy-orange-hover active:bg-swiggy-orange-hover';
  } else if (variant === 'secondary') {
    variantCls =
      'bg-swiggy-white text-swiggy-orange border border-swiggy-orange hover:bg-swiggy-orange-tint';
  } else if (variant === 'danger') {
    variantCls =
      'bg-swiggy-red text-swiggy-white border border-swiggy-red hover:opacity-95';
  } else if (variant === 'add') {
    variantCls =
      'bg-swiggy-white text-swiggy-green border border-swiggy-border shadow-swiggy-card hover:bg-swiggy-bg-grey uppercase tracking-wide';
  } else {
    variantCls =
      'bg-transparent text-swiggy-text-body border border-swiggy-border hover:bg-swiggy-bg-grey';
  }

  return (
    <button
      type={type}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 font-bold leading-none ${sizeCls} ${variantCls} ${
        fullWidth ? 'w-full' : ''
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
