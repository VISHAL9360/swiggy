export function formatRs(value: number | string | undefined | null): string {
  const num = Number(value ?? 0);
  if (Number.isInteger(num)) {
    return `₹${num}`;
  }
  return `₹${num.toFixed(2)}`;
}

/**
 * Parses ISO timestamps safely as UTC even when SQLite omits a trailing 'Z' or offset.
 */
export function parseUtcDate(iso: string | undefined | null): Date {
  if (!iso) return new Date(NaN);
  const trimmed = iso.trim();
  const hasTz = /[zZ]$|[+\-]\d{2}:?\d{2}$/.test(trimmed);
  return new Date(hasTz ? trimmed : `${trimmed}Z`);
}

export function formatTimeIST(iso: string | undefined | null): string {
  if (!iso) return '--:--';
  const d = parseUtcDate(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  });
}

export function formatDateTimeIST(iso: string | undefined | null): string {
  if (!iso) return '--';
  const d = parseUtcDate(iso);
  if (Number.isNaN(d.getTime())) return '--';
  return d.toLocaleString('en-IN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  });
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
