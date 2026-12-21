import { createClient, SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const SUPABASE_ANON_KEY =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

export const isSupabaseAuthConfigured =
  Boolean(SUPABASE_URL && SUPABASE_ANON_KEY) &&
  SUPABASE_URL.startsWith('http') &&
  !SUPABASE_URL.includes('<project-ref>') &&
  !SUPABASE_ANON_KEY.includes('<anon-key>');

let _authClient: SupabaseClient | null = null;

/**
 * Lazy-loaded dedicated Supabase Auth client used strictly for Google OAuth
 * and Phone SMS OTP verification. Exchanges verified tokens for BreakBite JWTs
 * via POST /api/v1/auth/supabase/exchange.
 */
export function getSupabaseAuthClient(): SupabaseClient | null {
  if (!isSupabaseAuthConfigured) return null;
  if (!_authClient) {
    _authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: false,
        detectSessionInUrl: true,
        storageKey: 'breakbite_sb_auth',
      },
    });
  }
  return _authClient;
}
