"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "./config";

let browserClient: SupabaseClient | null = null;
let cachedConfigKey: string | null = null;

/**
 * Returns a singleton browser Supabase client configured via @supabase/ssr.
 * Throws SupabaseConfigError if NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is unset.
 */
export function createSupabaseBrowserClient(): SupabaseClient {
  const { url, publishableKey } = getSupabaseConfig();
  const configKey = `${url}::${publishableKey}`;

  if (!browserClient || cachedConfigKey !== configKey) {
    browserClient = createBrowserClient(url, publishableKey);
    cachedConfigKey = configKey;
  }

  return browserClient;
}

/**
 * Test-only helper to clear the cached browser client between runs.
 */
export function resetSupabaseBrowserClientForTests(): void {
  browserClient = null;
  cachedConfigKey = null;
}
