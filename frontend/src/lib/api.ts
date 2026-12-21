const ENV_API = (import.meta.env.VITE_API_URL as string | undefined) || '';

export const API_BASE = ENV_API.replace(/\/$/, '');

export function getStoredToken(): string | null {
  return localStorage.getItem('breakbite_token');
}

export function buildWsUrl(path: string): string {
  if (API_BASE) {
    return API_BASE.replace(/^http/, 'ws') + path;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${path}`;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const TRANSIENT_STATUSES = new Set([502, 503, 504]);

function isSafeToRetry(path: string, method: string): boolean {
  const m = method.toUpperCase();
  if (m === 'GET' || m === 'HEAD') return true;
  if (m === 'POST' && (path.startsWith('/api/v1/auth/login') || path.startsWith('/api/v1/auth/otp/status'))) {
    return true;
  }
  return false;
}

async function fetchWithTimeout(url: string, options: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  if (options.signal) {
    options.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const method = (options.method || 'GET').toUpperCase();
  const url = `${API_BASE}${path}`;
  const canRetry = isSafeToRetry(path, method);
  const maxAttempts = canRetry ? 2 : 1;

  let res: Response | null = null;
  let lastNetworkErr: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      res = await fetchWithTimeout(url, { ...options, headers }, 25000);
      if (attempt < maxAttempts && TRANSIENT_STATUSES.has(res.status)) {
        await new Promise((r) => window.setTimeout(r, 1200));
        continue;
      }
      break;
    } catch (err) {
      lastNetworkErr = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => window.setTimeout(r, 1200));
        continue;
      }
    }
  }

  if (!res) {
    const isAbort = lastNetworkErr instanceof DOMException && lastNetworkErr.name === 'AbortError';
    throw new ApiError(
      isAbort
        ? 'Server took too long to respond (waking up). Please retry in a few seconds.'
        : 'Unable to reach the BreakBite server. Check your connection or retry in a few seconds.',
      0,
    );
  }

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body?.detail === 'string') {
        detail = body.detail;
      } else if (Array.isArray(body?.detail)) {
        detail = body.detail.map((d: any) => d.msg || JSON.stringify(d)).join('; ');
      }
    } catch {
      if (TRANSIENT_STATUSES.has(res.status)) {
        detail = 'Server is starting up or temporarily busy. Please try again in a few seconds.';
      }
    }
    throw new ApiError(detail, res.status);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}
