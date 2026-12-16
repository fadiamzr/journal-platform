import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";
import { isLiveMode } from "./lib/api/capabilities";
import { isSupabaseConfigured } from "./lib/supabase/config";
import { updateSupabaseSession } from "./lib/supabase/middleware";

const intlMiddleware = createMiddleware(routing);

export default async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Allow auth callback handler without locale prefix negotiation.
  if (pathname.startsWith("/auth/callback")) {
    const response = NextResponse.next();
    if (isLiveMode() && isSupabaseConfigured()) {
      return updateSupabaseSession(request, response);
    }
    return response;
  }

  const response = intlMiddleware(request);

  if (isLiveMode() && isSupabaseConfigured()) {
    return updateSupabaseSession(request, response);
  }

  return response;
}

export const config = {
  matcher: [
    // Match all pathnames except for
    // - … if they start with `/api`, `/_next` or `/_vercel`
    // - … the ones containing a dot (e.g. `favicon.ico`)
    "/((?!api|_next|_vercel|.*\\..*).*)",
  ],
};
