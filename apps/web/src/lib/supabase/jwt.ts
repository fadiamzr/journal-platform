import type { Role } from "@/lib/domain/types";

const VALID_ROLES = new Set<Role>(["author", "reviewer", "editor", "admin"]);

function decodeBase64Url(segment: string): string {
  const padded = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  const normalized = padded + "=".repeat(padLen);

  if (typeof atob === "function") {
    const binary = atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  return Buffer.from(normalized, "base64").toString("utf-8");
}

/**
 * Decodes JWT payload claims safely in browser, Edge, or Node without logging tokens.
 * Note: Signature verification is enforced by Supabase Auth and the FastAPI backend.
 * The frontend reads `user_role` strictly to route UI navigation.
 */
export function decodeJwtPayload(accessToken: string): Record<string, unknown> | null {
  try {
    const parts = accessToken.split(".");
    if (parts.length < 2) return null;
    const json = decodeBase64Url(parts[1]);
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * Extracts the top-level `user_role` claim injected by the Postgres auth hook.
 * Never inspects `role` (which stays "authenticated"), `user_metadata.role`, or `app_metadata`.
 */
export function extractUserRoleFromJwt(accessToken: string | undefined | null): Role | null {
  if (!accessToken) return null;
  const payload = decodeJwtPayload(accessToken);
  if (!payload) return null;

  const rawRole = payload.user_role;
  if (typeof rawRole === "string" && VALID_ROLES.has(rawRole as Role)) {
    return rawRole as Role;
  }

  return null;
}
