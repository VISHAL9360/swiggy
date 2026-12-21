import { useEffect, useState } from 'react';
import { formatCountdown, parseUtcDate } from '../../lib/format';

export function Countdown({
  targetIso,
  initialSeconds,
  totalSeconds = 120,
  onExpire,
  variant = 'bar',
  label,
  className = '',
}: {
  targetIso?: string | null;
  initialSeconds?: number;
  totalSeconds?: number;
  onExpire?: () => void;
  variant?: 'inline' | 'bar' | 'ring';
  label?: string;
  className?: string;
}) {
  const computeRemaining = () => {
    if (targetIso) {
      return Math.max(0, Math.floor((parseUtcDate(targetIso).getTime() - Date.now()) / 1000));
    }
    return Math.max(0, initialSeconds ?? 0);
  };

  const [secondsLeft, setSecondsLeft] = useState<number>(computeRemaining);

  useEffect(() => {
    setSecondsLeft(computeRemaining());
  }, [targetIso, initialSeconds]);

  useEffect(() => {
    if (secondsLeft <= 0) {
      return;
    }
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        const next = targetIso
          ? Math.max(0, Math.floor((parseUtcDate(targetIso).getTime() - Date.now()) / 1000))
          : Math.max(0, prev - 1);
        if (next === 0 && prev > 0) {
          onExpire?.();
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [targetIso, secondsLeft > 0]);

  const pct = totalSeconds > 0 ? Math.min(100, Math.max(0, (secondsLeft / totalSeconds) * 100)) : 0;

  if (variant === 'inline') {
    return (
      <span className={`tabular-nums font-bold text-swiggy-text-primary ${className}`}>
        {formatCountdown(secondsLeft)}
      </span>
    );
  }

  if (variant === 'ring') {
    const r = 24;
    const circ = 2 * Math.PI * r;
    const dashOffset = circ * (1 - pct / 100);
    return (
      <div className={`inline-flex items-center gap-3 ${className}`}>
        <div className="relative h-14 w-14 flex items-center justify-center">
          <svg className="h-14 w-14 -rotate-90" viewBox="0 0 56 56" aria-hidden="true">
            <circle
              cx="28"
              cy="28"
              r={r}
              fill="none"
              stroke="var(--swiggy-orange-soft)"
              strokeWidth="5"
            />
            <circle
              cx="28"
              cy="28"
              r={r}
              fill="none"
              stroke="var(--swiggy-orange)"
              strokeWidth="5"
              strokeDasharray={circ}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
            />
          </svg>
        </div>
        <div>
          {label && (
            <div className="text-[11px] font-bold uppercase tracking-wider text-swiggy-text-secondary">
              {label}
            </div>
          )}
          <div className="text-[28px] font-bold leading-none tabular-nums text-swiggy-text-primary">
            {formatCountdown(secondsLeft)}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <div className="text-[11px] font-bold uppercase tracking-wider text-swiggy-text-secondary">
          {label}
        </div>
      )}
      <div className="text-[28px] font-bold leading-none tabular-nums text-swiggy-text-primary">
        {formatCountdown(secondsLeft)}
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-swiggy-orange-soft">
        <div
          className="h-full rounded-full bg-swiggy-orange"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
