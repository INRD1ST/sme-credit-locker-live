import { createClient } from '@supabase/supabase-js';

/**
 * Accept the project URL with or without a trailing slash or a pasted `/rest/v1/` suffix.
 * Supabase-js expects the bare project origin (https://<ref>.supabase.co).
 */
function normalizeSupabaseUrl(value?: string): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    const path = parsed.pathname.replace(/\/+$/, '').replace(/\/rest\/v1$/i, '').replace(/\/+$/, '');
    return `${parsed.origin}${path === '/' ? '' : path}`;
  } catch {
    return '';
  }
}

const rawUrl = normalizeSupabaseUrl(import.meta.env.VITE_SUPABASE_URL as string | undefined);
const rawKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

/**
 * Never throw at module-evaluation time: a missing env var on a hosting provider
 * (Vercel/Netlify) must render an actionable setup screen instead of a blank white page.
 */
export const SUPABASE_CONFIGURED = Boolean(rawUrl && rawKey);
export const SUPABASE_CONFIG_MISSING_KEYS: string[] = [
  ...(!rawUrl ? ['VITE_SUPABASE_URL'] : []),
  ...(!rawKey ? ['VITE_SUPABASE_ANON_KEY'] : []),
];
export const SUPABASE_CONFIG_MESSAGE =
  'Missing Supabase configuration. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local (or your hosting provider environment variables) and rebuild/redeploy.';

// Safe placeholders keep the module importable when unconfigured; the UI shows a setup screen before any network call.
const supabaseUrl = rawUrl || 'https://placeholder.supabase.co';
const supabaseAnonKey = rawKey || 'placeholder-anon-key';

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export const SUPABASE_URL = supabaseUrl;
export const SUPABASE_ANON_KEY = supabaseAnonKey;
