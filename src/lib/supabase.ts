import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(url && anonKey);

/**
 * The app runs fully on a local persisted store by default.
 * When VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are provided,
 * the client becomes available for auth and data sync adapters.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url as string, anonKey as string, {
      auth: { persistSession: true, autoRefreshToken: true }
    })
  : null;

export async function signInWithEmail(email: string, password: string) {
  if (!supabase) throw new Error('SUPABASE_NOT_CONFIGURED');
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signOutRemote() {
  if (supabase) await supabase.auth.signOut();
}
