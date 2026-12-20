import { createClient, SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const SUPABASE_ANON_KEY =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

const isConfigured =
  Boolean(SUPABASE_URL && SUPABASE_ANON_KEY) &&
  SUPABASE_URL.startsWith('http') &&
  !SUPABASE_URL.includes('<project-ref>') &&
  !SUPABASE_ANON_KEY.includes('<anon-key>');

/**
 * Read-only Supabase client using the anon key strictly for Realtime subscriptions
 * on PII-free public tables (order_status_public, slot_capacity_public).
 * Supabase Auth is intentionally disabled — FastAPI owns JWT auth and all writes.
 */
export const supabase: SupabaseClient | null = isConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    })
  : null;

export const isSupabaseRealtimeConfigured = isConfigured;
