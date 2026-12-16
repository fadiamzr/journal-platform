import { createServerClient } from "@supabase/ssr";
import type { NextRequest, NextResponse } from "next/server";
import { readSupabasePublicConfig } from "./config";

/**
 * Refreshes Supabase Auth session cookies onto an existing NextResponse
 * (such as the response produced by next-intl middleware).
 */
export async function updateSupabaseSession(
  request: NextRequest,
  response: NextResponse
): Promise<NextResponse> {
  const cfg = readSupabasePublicConfig();
  if (!cfg) {
    return response;
  }

  const currentResponse = response;

  const supabase = createServerClient(cfg.url, cfg.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        cookiesToSet.forEach(({ name, value, options }) => {
          currentResponse.cookies.set(name, value, options);
        });
      },
    },
  });

  // Trigger session refresh if access token is nearing expiry.
  await supabase.auth.getUser();

  return currentResponse;
}
