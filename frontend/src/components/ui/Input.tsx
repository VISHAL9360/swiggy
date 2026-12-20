import React, { useId } from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
}

export function Input({
  label,
  helperText,
  error,
  id,
  className = '',
  ...rest
}: InputProps) {
  const autoId = useId();
  const fieldId = id || autoId;
  const errId = `${fieldId}-err`;

  return (
    <div className="w-full">
      {label && (
        <label
          htmlFor={fieldId}
          className="block text-[13px] font-semibold text-swiggy-text-primary mb-1.5"
        >
          {label}
        </label>
      )}
      <input
        id={fieldId}
        aria-invalid={!!error}
        aria-describedby={error ? errId : undefined}
        className={`h-12 w-full rounded-input border bg-swiggy-white px-3.5 text-[14px] text-swiggy-text-primary placeholder:text-swiggy-text-muted focus:outline-none ${
          error
            ? 'border-swiggy-red focus:border-swiggy-red'
            : 'border-swiggy-border focus:border-swiggy-text-primary'
        } disabled:bg-swiggy-bg-grey disabled:text-swiggy-text-muted ${className}`}
        {...rest}
      />
      {error ? (
        <p id={errId} className="mt-1 text-[12px] font-medium text-swiggy-red">
          {error}
        </p>
      ) : helperText ? (
        <p className="mt-1 text-[12px] text-swiggy-text-secondary">{helperText}</p>
      ) : null}
    </div>
  );
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  helperText?: string;
  error?: string;
}

export function Select({
  label,
  helperText,
  error,
  id,
  className = '',
  children,
  ...rest
}: SelectProps) {
  const autoId = useId();
  const fieldId = id || autoId;

  return (
    <div className="w-full">
      {label && (
        <label
          htmlFor={fieldId}
          className="block text-[13px] font-semibold text-swiggy-text-primary mb-1.5"
        >
          {label}
        </label>
      )}
      <select
        id={fieldId}
        aria-invalid={!!error}
        className={`h-12 w-full rounded-input border bg-swiggy-white px-3.5 text-[14px] text-swiggy-text-primary focus:outline-none ${
          error
            ? 'border-swiggy-red focus:border-swiggy-red'
            : 'border-swiggy-border focus:border-swiggy-text-primary'
        } ${className}`}
        {...rest}
      >
        {children}
      </select>
      {error ? (
        <p className="mt-1 text-[12px] font-medium text-swiggy-red">{error}</p>
      ) : helperText ? (
        <p className="mt-1 text-[12px] text-swiggy-text-secondary">{helperText}</p>
      ) : null}
    </div>
  );
}
