import { describe, it, expect, vi, beforeEach } from "vitest";

const supabaseFake = vi.hoisted(() => ({
  resetPasswordForEmail: vi.fn(async () => ({ error: null })),
  exchangeCodeForSession: vi.fn(async () => ({
    data: { user: { user_metadata: {} } },
    error: null as unknown,
  })),
  verifyOtp: vi.fn(async () => ({ data: { user: { user_metadata: {} } }, error: null })),
}));

vi.mock("@/lib/supabase/config", () => ({
  isSupabaseConfigured: () => true,
  readSupabasePublicConfig: () => ({ url: "https://example.invalid", publishableKey: "test" }),
  getSupabaseConfig: () => ({ url: "https://example.invalid", publishableKey: "test" }),
  SupabaseConfigError: class extends Error {},
}));

vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({ auth: supabaseFake }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth: supabaseFake }),
}));

import { liveAuthMethods } from "./auth";
import { GET } from "@/app/auth/callback/route";

async function callback(query: string): Promise<string> {
  const res = await GET(new Request(`http://localhost:3000/auth/callback${query}`));
  return res.headers.get("location") || "";
}

beforeEach(() => {
  supabaseFake.resetPasswordForEmail.mockClear();
  supabaseFake.exchangeCodeForSession.mockClear();
  window.history.replaceState({}, "", "/fr/forgot-password");
});

describe("password reset flow", () => {
  it("asks Supabase to come back to the callback as a recovery, with the page locale", async () => {
    await liveAuthMethods.requestPasswordReset("  user@example.org ");
    expect(supabaseFake.resetPasswordForEmail).toHaveBeenCalledWith("user@example.org", {
      redirectTo: `${window.location.origin}/auth/callback?type=recovery&locale=fr`,
    });
  });

  it("callback sends a PKCE recovery code to /reset-password", async () => {
    const loc = await callback("?code=abc&type=recovery&locale=fr");
    expect(supabaseFake.exchangeCodeForSession).toHaveBeenCalledWith("abc");
    expect(new URL(loc).pathname).toBe("/fr/reset-password");
  });

  it("callback sends a normal sign-up confirmation to /portal", async () => {
    const loc = await callback("?code=abc&locale=ar");
    expect(new URL(loc).pathname).toBe("/ar/portal");
  });

  it("callback sends a failed code exchange to login with an error", async () => {
    supabaseFake.exchangeCodeForSession.mockResolvedValueOnce({
      data: { user: { user_metadata: {} } },
      error: new Error("bad code"),
    });
    const loc = new URL(await callback("?code=bad&locale=en"));
    expect(loc.pathname).toBe("/en/login");
    expect(loc.searchParams.get("error")).toBe("callback");
  });
});

describe("callback open-redirect protection", () => {
  it.each(["//evil.example", "/\\evil.example", "https://evil.example"])(
    "ignores next=%s and stays on this origin",
    async (next) => {
      const loc = new URL(await callback(`?code=abc&locale=en&next=${encodeURIComponent(next)}`));
      expect(loc.origin).toBe("http://localhost:3000");
      expect(loc.pathname).toBe("/en/portal");
    }
  );

  it("follows a safe relative next path, adding the locale", async () => {
    const loc = new URL(await callback("?code=abc&locale=fr&next=/author"));
    expect(loc.origin).toBe("http://localhost:3000");
    expect(loc.pathname).toBe("/fr/author");
  });
});
