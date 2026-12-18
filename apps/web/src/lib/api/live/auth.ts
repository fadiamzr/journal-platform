import type {
  Locale,
  NotificationPreferences,
  Role,
  User,
  UserProfileUpdate,
} from "@/lib/domain/types";
import { ApiError, type SignInCredentials } from "@/lib/api/client";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseConfigured, SupabaseConfigError } from "@/lib/supabase/config";
import { extractUserRoleFromJwt } from "@/lib/supabase/jwt";
import { liveFetchJson } from "./http";
import type { Session, User as SupabaseUser } from "@supabase/supabase-js";

export interface BackendMeResponse {
  user_id: string;
  email: string | null;
  user_role: Role | null;
  profile: {
    id?: string;
    role?: Role | null;
    preferred_locale?: Locale;
    full_name?: string;
    affiliation?: string | null;
    orcid?: string | null;
    notification_preferences?: NotificationPreferences | null;
    is_active?: boolean;
  } | null;
}

function normalizeLocale(raw: unknown): Locale {
  if (raw === "en" || raw === "fr" || raw === "ar") return raw;
  return "en";
}

function mapAuthError(err: { message?: string; code?: string; status?: number }): ApiError {
  const rawMsg = (err.message || "").toLowerCase();
  const rawCode = (err.code || "").toLowerCase();

  if (
    rawCode === "email_not_confirmed" ||
    rawMsg.includes("email not confirmed")
  ) {
    return new ApiError(
      err.message || "Email not confirmed",
      401,
      "EMAIL_NOT_CONFIRMED"
    );
  }

  if (
    rawCode === "invalid_credentials" ||
    rawMsg.includes("invalid login credentials")
  ) {
    return new ApiError(
      err.message || "Invalid login credentials",
      401,
      "INVALID_CREDENTIALS"
    );
  }

  return new ApiError(
    err.message || "Authentication failed",
    err.status || 400,
    (err.code || "AUTH_ERROR").toUpperCase()
  );
}

export function buildUserFromSessionAndMe(
  sbUser: SupabaseUser,
  accessToken: string | undefined,
  me: BackendMeResponse | null
): User {
  const jwtRole = extractUserRoleFromJwt(accessToken);
  const role: Role | null = me?.user_role ?? jwtRole ?? null;

  const meta = (sbUser.user_metadata || {}) as Record<string, unknown>;
  const profile = me?.profile;

  const email = me?.email || sbUser.email || "";
  const fullName =
    profile?.full_name ||
    (typeof meta.full_name === "string" ? meta.full_name : "") ||
    email.split("@")[0] ||
    "User";

  const preferredLocale = normalizeLocale(
    profile?.preferred_locale ?? meta.preferred_locale
  );

  const affiliation =
    profile?.affiliation ??
    (typeof meta.affiliation === "string" ? meta.affiliation : undefined) ??
    undefined;

  const orcid = profile?.orcid ?? undefined;

  return {
    id: me?.user_id || sbUser.id,
    email,
    role,
    fullName,
    preferredLocale,
    affiliation: affiliation || undefined,
    orcid: orcid || undefined,
    notificationPreferences: profile?.notification_preferences ?? undefined,
    emailConfirmed: Boolean(sbUser.email_confirmed_at),
  };
}

/** PATCH /me/profile (own row; name, affiliation, ORCID, locale, preferences). */
export async function updateOwnProfile(payload: UserProfileUpdate): Promise<User> {
  const body: Record<string, unknown> = {};
  if (payload.fullName !== undefined) body.full_name = payload.fullName;
  if (payload.affiliation !== undefined) body.affiliation = payload.affiliation;
  if (payload.orcid !== undefined) body.orcid = payload.orcid;
  if (payload.preferredLocale !== undefined) body.preferred_locale = payload.preferredLocale;
  if (payload.notificationPreferences !== undefined) {
    body.notification_preferences = payload.notificationPreferences;
  }
  const me = await liveFetchJson<BackendMeResponse>("/me/profile", { method: "PATCH", body });
  const supabase = createSupabaseBrowserClient();
  const { data } = await supabase.auth.getSession();
  if (!data.session?.user) {
    throw new ApiError("Not signed in", 401, "UNAUTHORIZED");
  }
  return buildUserFromSessionAndMe(data.session.user, data.session.access_token, me);
}

/**
 * Re-checks the current password with Supabase Auth, then sets the new one.
 * No backend proxy: passwords only ever go to Supabase Auth.
 */
export async function changeOwnPassword(payload: {
  currentPassword?: string;
  newPassword?: string;
}): Promise<void> {
  const supabase = createSupabaseBrowserClient();
  const { data } = await supabase.auth.getSession();
  const email = data.session?.user?.email;
  if (!email) throw new ApiError("Not signed in", 401, "UNAUTHORIZED");
  if (!payload.newPassword || payload.newPassword.length < 8) {
    throw new ApiError("Password too short", 422, "WEAK_PASSWORD");
  }
  const check = await supabase.auth.signInWithPassword({
    email,
    password: payload.currentPassword ?? "",
  });
  if (check.error) {
    throw new ApiError("Current password is incorrect", 401, "INVALID_CREDENTIALS");
  }
  const { error } = await supabase.auth.updateUser({ password: payload.newPassword });
  if (error) throw mapAuthError(error);
}

export async function fetchSessionWithMe(existingSession?: Session | null): Promise<User | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const supabase = createSupabaseBrowserClient();
  let session = existingSession ?? null;

  if (!session) {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) {
      return null;
    }
    session = data.session;
  }

  if (!session.user) {
    return null;
  }

  let me: BackendMeResponse | null = null;
  try {
    me = await liveFetchJson<BackendMeResponse>("/me");
  } catch (err) {
    // If /me fails with 401 after refresh retry, session is invalid
    if (err instanceof ApiError && err.status === 401) {
      return null;
    }
    // Otherwise degrade gracefully using verified Supabase session + top-level user_role claim
    me = null;
  }

  return buildUserFromSessionAndMe(session.user, session.access_token, me);
}

export const liveAuthMethods = {
  async signIn(credentials: SignInCredentials): Promise<User> {
    if (!isSupabaseConfigured()) {
      throw new SupabaseConfigError();
    }
    if (!credentials.email || !credentials.password) {
      throw new ApiError("Email and password are required.", 400, "MISSING_CREDENTIALS");
    }

    const supabase = createSupabaseBrowserClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: credentials.email.trim(),
      password: credentials.password,
    });

    if (error) {
      throw mapAuthError(error);
    }
    if (!data.session || !data.user) {
      throw new ApiError("Authentication failed.", 401, "AUTH_ERROR");
    }

    const user = await fetchSessionWithMe(data.session);
    if (!user) {
      throw new ApiError("Unable to load authenticated profile.", 401, "SESSION_ERROR");
    }
    return user;
  },

  async signOut(): Promise<void> {
    if (!isSupabaseConfigured()) return;
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
  },

  async getSession(): Promise<User | null> {
    return fetchSessionWithMe();
  },

  async getCurrentUser(): Promise<User | null> {
    return fetchSessionWithMe();
  },

  async register(payload: {
    fullName: string;
    email: string;
    password?: string;
    preferredLocale?: Locale;
    affiliation?: string;
  }): Promise<User> {
    if (!isSupabaseConfigured()) {
      throw new SupabaseConfigError();
    }
    if (!payload.password) {
      throw new ApiError("Password is required.", 400, "PASSWORD_REQUIRED");
    }

    const supabase = createSupabaseBrowserClient();
    const origin =
      typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
    const locale = payload.preferredLocale || "en";

    const { data, error } = await supabase.auth.signUp({
      email: payload.email.trim(),
      password: payload.password,
      options: {
        emailRedirectTo: `${origin}/auth/callback?locale=${locale}`,
        data: {
          full_name: payload.fullName.trim(),
          preferred_locale: locale,
          affiliation: payload.affiliation?.trim() || undefined,
        },
      },
    });

    if (error) {
      throw mapAuthError(error);
    }

    if (!data.user) {
      throw new ApiError("Registration failed.", 400, "REGISTRATION_FAILED");
    }

    // When email confirmation is ON, session is null until user clicks the link
    if (!data.session) {
      return {
        id: data.user.id,
        fullName: payload.fullName.trim(),
        email: payload.email.trim(),
        role: null,
        preferredLocale: locale,
        affiliation: payload.affiliation?.trim() || undefined,
        emailConfirmed: false,
      };
    }

    const hydrated = await fetchSessionWithMe(data.session);
    return (
      hydrated ?? {
        ...buildUserFromSessionAndMe(data.user, data.session.access_token, null),
        emailConfirmed: true,
      }
    );
  },

  async requestPasswordReset(email: string): Promise<void> {
    if (!isSupabaseConfigured()) {
      throw new SupabaseConfigError();
    }
    const supabase = createSupabaseBrowserClient();
    const origin =
      typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";

    const firstSegment =
      typeof window !== "undefined"
        ? window.location.pathname.split("/").filter(Boolean)[0]
        : undefined;
    const locale =
      firstSegment === "fr" || firstSegment === "ar" ? firstSegment : "en";

    // PKCE recovery links arrive as ?code=... without a type, so tell the callback
    // explicitly that this is a recovery, so it lands on /reset-password (not /portal).
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${origin}/auth/callback?type=recovery&locale=${locale}`,
    });

    if (error) {
      throw mapAuthError(error);
    }
  },

  async resetPassword(newPassword: string): Promise<void> {
    if (!isSupabaseConfigured()) {
      throw new SupabaseConfigError();
    }
    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase.auth.updateUser({ password: newPassword });

    if (error) {
      throw mapAuthError(error);
    }
  },
};
