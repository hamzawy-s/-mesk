import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../src/shared/database.types';

const authOptions = {
  autoRefreshToken: false,
  persistSession: false,
  detectSessionInUrl: false,
};

function getUrl(): string {
  const url = process.env.SUPABASE_URL?.trim() || process.env.VITE_SUPABASE_URL?.trim();
  if (!url) throw new Error('SUPABASE_URL is not configured.');
  return url;
}

function getPublishableKey(): string {
  const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim() || process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!key) throw new Error('SUPABASE_PUBLISHABLE_KEY is not configured.');
  return key;
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    (process.env.SUPABASE_URL?.trim() || process.env.VITE_SUPABASE_URL?.trim()) &&
      (process.env.SUPABASE_PUBLISHABLE_KEY?.trim() || process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim())
  );
}

export function createServerSupabaseClient(accessToken?: string): SupabaseClient<Database> {
  const key = getPublishableKey();
  return createClient<Database>(getUrl(), key, {
    auth: authOptions,
    ...(accessToken
      ? { global: { headers: { Authorization: `Bearer ${accessToken}` } } }
      : {}),
  });
}

export function createPrivilegedSupabaseClient(): SupabaseClient<Database> {
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!secretKey) throw new Error('SUPABASE_SECRET_KEY is not configured for trusted server operations.');
  return createClient<Database>(getUrl(), secretKey, { auth: authOptions });
}

export async function checkSupabaseConnection(): Promise<void> {
  const { error } = await createServerSupabaseClient().from('categories').select('id', { head: true, count: 'exact' }).limit(1);
  if (error) throw new Error(`Supabase connection check failed (${error.code || 'unknown'}).`);
}
