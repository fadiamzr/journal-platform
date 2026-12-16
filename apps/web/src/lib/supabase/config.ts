/**
 * Supabase public environment configuration.
 * Only NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY are ever read.
 */

export class SupabaseConfigError extends Error {
  constructor() {
    super(
      "Missing Supabase live configuration (NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)."
    );
    this.name = "SupabaseConfigError";
  }
}

export interface SupabasePublicConfig {
  url: string;
  publishableKey: string;
}

export function readSupabasePublicConfig(): SupabasePublicConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || "";

  if (!url || !publishableKey) {
    return null;
  }

  return { url, publishableKey };
}

export function isSupabaseConfigured(): boolean {
  return readSupabasePublicConfig() !== null;
}

export function getSupabaseConfig(): SupabasePublicConfig {
  const cfg = readSupabasePublicConfig();
  if (!cfg) {
    throw new SupabaseConfigError();
  }
  return cfg;
}
