import { createBrowserClient } from '@supabase/ssr';

export function getSupabasePublicConfig() {
  const metaEnv =
    typeof import.meta !== 'undefined'
      ? (import.meta as unknown as { env?: Record<string, string | undefined> })
          .env
      : undefined;

  const supabaseUrl = (
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    metaEnv?.VITE_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  ).trim();

  const supabaseKey = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    metaEnv?.VITE_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  const isConfigured =
    Boolean(supabaseUrl) &&
    Boolean(supabaseKey) &&
    supabaseUrl.startsWith('https://') &&
    !supabaseUrl.includes('your-project-ref');

  return { supabaseUrl, supabaseKey, isConfigured };
}

export const createClient = () => {
  const { supabaseUrl, supabaseKey } = getSupabasePublicConfig();
  return createBrowserClient(supabaseUrl, supabaseKey);
};
