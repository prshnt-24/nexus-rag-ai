import { createClient } from "@supabase/supabase-js";
import { ENV } from "./env.ts";

const authOptions = {
  auth: {
    autoRefreshToken: false,
    detectSessionInUrl: false,
    persistSession: false,
  },
};

export const supabaseAdmin = ENV.SUPABASE.URL && ENV.SUPABASE.SERVICE_ROLE_KEY
  ? createClient(ENV.SUPABASE.URL, ENV.SUPABASE.SERVICE_ROLE_KEY, authOptions)
  : null;

export function createSupabaseAuthClient() {
  if (!ENV.SUPABASE.URL || !ENV.SUPABASE.ANON_KEY) {
    throw new Error("Supabase Auth is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY.");
  }
  return createClient(ENV.SUPABASE.URL, ENV.SUPABASE.ANON_KEY, authOptions);
}

export function requireSupabaseAuth() {
  if (!supabaseAdmin) {
    throw new Error("Supabase Auth is not configured. Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY.");
  }
  return { admin: supabaseAdmin };
}

export function isSupabaseAuthConfigured(): boolean {
  return Boolean(ENV.SUPABASE.URL && ENV.SUPABASE.ANON_KEY && supabaseAdmin);
}
