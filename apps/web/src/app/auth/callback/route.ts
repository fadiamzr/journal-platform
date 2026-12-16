import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { routing, type AppLocale } from "@/i18n/routing";

function sanitizeLocale(raw?: unknown): AppLocale {
  if (typeof raw === "string" && routing.locales.includes(raw as AppLocale)) {
    return raw as AppLocale;
  }
  return routing.defaultLocale;
}

function sanitizeNextPath(raw: string | null): string | null {
  if (!raw) return null;
  // Prevent open redirects; only allow relative paths starting with single slash.
  // Backslashes are rejected too: URL parsing treats "/\\host" like "//host".
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return null;
  return raw;
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const tokenHash = requestUrl.searchParams.get("token_hash");
  const type = requestUrl.searchParams.get("type") as EmailOtpType | null;
  const nextParam = sanitizeNextPath(requestUrl.searchParams.get("next"));
  const localeParam = requestUrl.searchParams.get("locale");

  if (!isSupabaseConfigured()) {
    const fallbackLocale = sanitizeLocale(localeParam);
    return NextResponse.redirect(
      new URL(`/${fallbackLocale}/login?error=setup`, requestUrl.origin)
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    let userMetadataLocale: unknown;

    if (code) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        const fallbackLocale = sanitizeLocale(localeParam);
        return NextResponse.redirect(
          new URL(`/${fallbackLocale}/login?error=callback`, requestUrl.origin)
        );
      }
      userMetadataLocale = data.user?.user_metadata?.preferred_locale;
    } else if (tokenHash && type) {
      const { data, error } = await supabase.auth.verifyOtp({
        type,
        token_hash: tokenHash,
      });
      if (error) {
        const fallbackLocale = sanitizeLocale(localeParam);
        return NextResponse.redirect(
          new URL(`/${fallbackLocale}/login?error=callback`, requestUrl.origin)
        );
      }
      userMetadataLocale = data.user?.user_metadata?.preferred_locale;
    } else {
      const fallbackLocale = sanitizeLocale(localeParam);
      return NextResponse.redirect(
        new URL(`/${fallbackLocale}/login?error=callback`, requestUrl.origin)
      );
    }

    const locale = sanitizeLocale(localeParam ?? userMetadataLocale);

    if (type === "recovery") {
      return NextResponse.redirect(
        new URL(`/${locale}/reset-password`, requestUrl.origin)
      );
    }

    if (nextParam) {
      const hasLocalePrefix = routing.locales.some(
        (loc) => nextParam === `/${loc}` || nextParam.startsWith(`/${loc}/`)
      );
      const target = hasLocalePrefix ? nextParam : `/${locale}${nextParam}`;
      return NextResponse.redirect(new URL(target, requestUrl.origin));
    }

    return NextResponse.redirect(new URL(`/${locale}/portal`, requestUrl.origin));
  } catch {
    const fallbackLocale = sanitizeLocale(localeParam);
    return NextResponse.redirect(
      new URL(`/${fallbackLocale}/login?error=callback`, requestUrl.origin)
    );
  }
}
