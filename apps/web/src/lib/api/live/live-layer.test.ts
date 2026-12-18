import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Supabase is never configured in these tests: the default token provider returns null
// and no network client is ever created.
vi.mock("@/lib/supabase/config", () => ({
  isSupabaseConfigured: () => false,
  readSupabasePublicConfig: () => null,
  getSupabaseConfig: () => {
    throw new Error("not configured in tests");
  },
}));

import { ApiError } from "@/lib/api/client";
import { extractUserRoleFromJwt, decodeJwtPayload } from "@/lib/supabase/jwt";
import {
  adaptAuthorFromBackend,
  adaptAuthorsToBackendPayload,
  adaptEditorSubmissionViewFromBackend,
  adaptExtractionPayloadFromBackend,
  adaptFileDownloadUrlFromBackend,
  adaptSubmissionDetailFromBackend,
  adaptSubmissionSummaryFromBackend,
  adaptBlindCopyWarningsFromBackend,
  joinAffiliations,
  splitAffiliations,
} from "./adapters";
import { liveFetchJson, parseBackendError, type AuthTokenProvider } from "./http";
import { runAndPollExtraction, liveApiClient } from "./index";
import {
  LIVE_CAPABILITIES,
  isOperationAvailable,
  type CapabilityKey,
} from "@/lib/api/capabilities";

/* ── helpers ─────────────────────────────────────────────────────────────── */

/** Awaits a promise that must reject and returns its error as ApiError. */
async function caught(p: Promise<unknown>): Promise<ApiError> {
  try {
    await p;
  } catch (e) {
    return e as ApiError;
  }
  throw new Error("expected the promise to reject");
}

function b64url(obj: unknown): string {
  return btoa(JSON.stringify(obj)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Builds an unsigned, fake JWT-shaped string (header.payload.signature). */
function fakeJwt(payload: Record<string, unknown>): string {
  return [b64url({ alg: "ES256", typ: "JWT" }), b64url(payload), "fake-signature"].join(".");
}

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(body === undefined ? "" : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

const SUMMARY = {
  id: "11111111-1111-1111-1111-111111111111",
  author_id: "22222222-2222-2222-2222-222222222222",
  status: "submitted",
  manuscript_language: "fr",
  title: { fr: "Titre", en: "Title", de: "ignored" },
  abstract: { fr: "Résumé" },
  keywords: { fr: ["a", "b"] },
  current_round: 2,
  created_at: "2026-11-01T10:00:00Z",
  updated_at: "2026-11-02T10:00:00Z",
};

/* ── JWT role claim ──────────────────────────────────────────────────────── */

describe("extractUserRoleFromJwt (top-level user_role claim only)", () => {
  it("reads the top-level user_role claim", () => {
    for (const role of ["author", "reviewer", "editor", "admin"]) {
      expect(extractUserRoleFromJwt(fakeJwt({ role: "authenticated", user_role: role }))).toBe(role);
    }
  });

  it("never uses role, user_metadata.role or app_metadata", () => {
    const token = fakeJwt({
      role: "admin",
      user_metadata: { role: "admin" },
      app_metadata: { role: "admin", journal_role: "admin" },
    });
    expect(extractUserRoleFromJwt(token)).toBeNull();
  });

  it("returns null for null, unknown or malformed values", () => {
    expect(extractUserRoleFromJwt(fakeJwt({ user_role: null }))).toBeNull();
    expect(extractUserRoleFromJwt(fakeJwt({ user_role: "superuser" }))).toBeNull();
    expect(extractUserRoleFromJwt("not-a-jwt")).toBeNull();
    expect(extractUserRoleFromJwt("a.%%%.c")).toBeNull();
    expect(extractUserRoleFromJwt(undefined)).toBeNull();
    expect(decodeJwtPayload("only-one-part")).toBeNull();
  });
});

/* ── Adapters ────────────────────────────────────────────────────────────── */

describe("live adapters", () => {
  it("round-trips affiliations through the backend '; ' joined string", () => {
    const affs = ["  Université A ", "Lab B", ""];
    const joined = joinAffiliations(affs);
    expect(joined).toBe("Université A; Lab B");
    expect(splitAffiliations(joined)).toEqual(["Université A", "Lab B"]);
    expect(splitAffiliations(null)).toEqual([]);

    // Backend single string form and array form both read back as an array
    expect(adaptAuthorFromBackend({ full_name: "X", affiliation: "A; B" }).affiliations).toEqual([
      "A",
      "B",
    ]);
    expect(adaptAuthorFromBackend({ full_name: "X", affiliations: ["A", "B"] }).affiliations).toEqual([
      "A",
      "B",
    ]);
  });

  it("sends authors with trimmed fields and null for empty optionals", () => {
    const payload = adaptAuthorsToBackendPayload([
      {
        fullName: " Ada ",
        affiliations: ["A", " B "],
        email: " ",
        orcid: undefined,
        isCorresponding: true,
      },
    ]);
    expect(payload).toEqual({
      authors: [
        {
          full_name: "Ada",
          affiliations: ["A", "B"],
          email: null,
          orcid: null,
          is_corresponding: true,
        },
      ],
    });
  });

  it("maps a summary, keeping author_id and dropping unknown locales", () => {
    const s = adaptSubmissionSummaryFromBackend(SUMMARY);
    expect(s.id).toBe(SUMMARY.id);
    expect(s.authorId).toBe(SUMMARY.author_id);
    expect(s.status).toBe("submitted");
    expect(s.manuscriptLanguage).toBe("fr");
    expect(s.title).toEqual({ fr: "Titre", en: "Title" });
    expect(s.currentRound).toBe(2);
  });

  it("uses an empty authorId when the backend masks author_id", () => {
    expect(adaptSubmissionSummaryFromBackend({ ...SUMMARY, author_id: null }).authorId).toBe("");
  });

  it("maps a detail with versions, history and dates", () => {
    const d = adaptSubmissionDetailFromBackend({
      ...SUMMARY,
      extraction_status: "succeeded",
      authors: [{ full_name: "Ada", affiliations: ["A"], is_corresponding: true }],
      versions: [
        {
          round: 2,
          has_manuscript: true,
          has_blind_copy: true,
          blind_copy_verified: false,
          review_note: "Remove names on p.1",
        },
      ],
      status_history: [
        { from_status: null, to_status: "draft", at: "2026-11-01T10:00:00Z" },
        { from_status: "draft", to_status: "submitted", at: "2026-11-02T10:00:00Z" },
      ],
    });
    expect(d.authors[0].fullName).toBe("Ada");
    expect(d.extractionStatus).toBe("succeeded");
    expect(d.versions?.[0].round).toBe(2);
    expect(d.history?.length).toBe(2);
    expect(d.submittedAt).toBe("2026-11-02T10:00:00Z");
  });

  it("builds an editor view from a summary", () => {
    const v = adaptEditorSubmissionViewFromBackend(SUMMARY);
    expect(v.authorId).toBe(SUMMARY.author_id);
    expect(v.daysInCurrentStatus).toBe(-1);
    expect(v.assignmentCount).toBe(0);
  });

  it("maps extraction, warnings and signed URLs", () => {
    const ex = adaptExtractionPayloadFromBackend({
      status: "succeeded",
      title: { en: "T" },
      abstract: {},
      keywords: { en: ["k"] },
      authors: [{ full_name: "Ada", affiliation: "A; B" }],
      notes: "never used",
    });
    expect(ex.status).toBe("succeeded");
    expect(ex.title).toEqual({ en: "T" });
    expect(ex.abstract).toBeUndefined();
    expect(ex.authors?.[0].affiliations).toEqual(["A", "B"]);
    expect(ex).not.toHaveProperty("notes");

    expect(adaptBlindCopyWarningsFromBackend([{ type: "author_name", page: 3 }])).toEqual([
      { type: "author_name", page: 3 },
    ]);
    expect(adaptBlindCopyWarningsFromBackend(null)).toEqual([]);

    expect(adaptFileDownloadUrlFromBackend({ url: "https://x/y", expires_in: 300 })).toEqual({
      url: "https://x/y",
      expiresIn: 300,
    });
  });
});

/* ── HTTP wrapper ────────────────────────────────────────────────────────── */

describe("liveFetchJson", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function provider(tokens: { access: string | null; refreshed: string | null }) {
    const p: AuthTokenProvider = {
      getAccessToken: vi.fn(async () => tokens.access),
      refreshAccessToken: vi.fn(async () => tokens.refreshed),
      onSessionExpired: vi.fn(),
    };
    return p;
  }

  it("sends the Bearer token and JSON body", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { ok: true }));
    const tp = provider({ access: "token-1", refreshed: null });

    const res = await liveFetchJson<{ ok: boolean }>("/submissions", {
      method: "POST",
      body: { a: 1 },
      tokenProvider: tp,
    });

    expect(res).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:8000/submissions");
    expect(init.headers.Authorization).toBe("Bearer token-1");
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(init.body).toBe(JSON.stringify({ a: 1 }));
  });

  it("parses the uniform backend error shape into ApiError", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(403, {
        error: { code: "forbidden", message: "conflict of interest", request_id: "req-1" },
      })
    );
    const err = await caught(liveFetchJson("/x", { tokenProvider: provider({ access: "t", refreshed: null }) }));
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(403);
    expect(err.code).toBe("forbidden");
    expect(err.message).toBe("conflict of interest");
  });

  it("parses FastAPI detail and non-JSON bodies", () => {
    expect(parseBackendError(409, JSON.stringify({ detail: "already running" })).message).toBe(
      "already running"
    );
    const plain = parseBackendError(502, "Bad gateway");
    expect(plain.code).toBe("HTTP_502");
    expect(plain.message).toBe("Bad gateway");
  });

  it("refreshes once on 401 and retries with the new token", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(401, { error: { code: "unauthorized", message: "expired" } }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }));
    const tp = provider({ access: "old", refreshed: "new" });

    const res = await liveFetchJson("/me", { tokenProvider: tp });

    expect(res).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe("Bearer new");
    expect(tp.refreshAccessToken).toHaveBeenCalledTimes(1);
    expect(tp.onSessionExpired).not.toHaveBeenCalled();
  });

  it("fires the expiry handler when the retry is still 401", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(401, { error: { code: "unauthorized", message: "a" } }))
      .mockResolvedValueOnce(jsonResponse(401, { error: { code: "unauthorized", message: "b" } }));
    const tp = provider({ access: "old", refreshed: "new" });

    const err = await caught(liveFetchJson("/me", { tokenProvider: tp }));

    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(401);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(tp.onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it("maps network failures to NETWORK_ERROR", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const err = await caught(liveFetchJson("/x", {
      tokenProvider: provider({ access: null, refreshed: null }),
    }));
    expect(err.code).toBe("NETWORK_ERROR");
  });
});

/* ── Live client: mine=true and extraction polling ───────────────────────── */

describe("liveApiClient", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("listMySubmissions always asks for mine=true", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, [SUMMARY]));
    const rows = await liveApiClient.listMySubmissions({ status: "submitted" });
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.pathname).toBe("/submissions");
    expect(url.searchParams.get("mine")).toBe("true");
    expect(url.searchParams.get("status")).toBe("submitted");
    expect(rows[0].authorId).toBe(SUMMARY.author_id);
  });

  it("editor pipeline list does not send mine", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, [SUMMARY]));
    await liveApiClient.listEditorSubmissions({});
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.searchParams.has("mine")).toBe(false);
  });

  it("polls GET /extraction until succeeded", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(202, { status: "pending" }))
      .mockResolvedValueOnce(jsonResponse(200, { status: "pending" }))
      .mockResolvedValueOnce(jsonResponse(200, { status: "succeeded", title: { en: "T" } }));

    const res = await runAndPollExtraction("sub-1", { pollIntervalMs: 1, maxWaitMs: 1000 });

    expect(res.status).toBe("succeeded");
    expect(fetchMock.mock.calls[0][0]).toContain("/submissions/sub-1/extract");
    expect(fetchMock.mock.calls[0][1].method).toBe("POST");
    expect(fetchMock.mock.calls[1][0]).toContain("/submissions/sub-1/extraction");
  });

  it("treats 409 'already running' as a signal to poll", async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(409, { error: { code: "conflict", message: "An extraction is already running" } })
      )
      .mockResolvedValueOnce(jsonResponse(200, { status: "failed", error: "provider down" }));

    const res = await runAndPollExtraction("sub-1", { pollIntervalMs: 1, maxWaitMs: 1000 });
    expect(res.status).toBe("failed");
    expect(res.error).toBe("provider down");
  });

  it("rethrows other 409s (e.g. not a draft)", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(409, {
        error: { code: "conflict", message: "Extraction is only available for draft submissions." },
      })
    );
    await expect(runAndPollExtraction("sub-1", { pollIntervalMs: 1 })).rejects.toBeInstanceOf(ApiError);
  });

  it("returns pending when the wait budget runs out", async () => {
    fetchMock.mockImplementation(async () => jsonResponse(200, { status: "pending" }));
    const res = await runAndPollExtraction("sub-1", { pollIntervalMs: 5, maxWaitMs: 12 });
    expect(res.status).toBe("pending");
  });

  it("stops polling when aborted", async () => {
    fetchMock.mockImplementation(async () => jsonResponse(200, { status: "pending" }));
    const controller = new AbortController();
    const p = runAndPollExtraction("sub-1", {
      pollIntervalMs: 50,
      maxWaitMs: 10000,
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(), 10);
    const err = await caught(p);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe("ABORTED");
  });

  it("throws NotAvailableYet for operations without a backend", async () => {
    // Only demo-data reset has no live backend (live data is never reset from the browser).
    await expect(liveApiClient.resetDemoData()).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

/* ── Capabilities ────────────────────────────────────────────────────────── */

describe("capabilities", () => {
  const keys = Object.keys(LIVE_CAPABILITIES) as CapabilityKey[];

  it("makes every operation available in mock mode", () => {
    for (const k of keys) expect(isOperationAvailable(k, "mock")).toBe(true);
  });

  it("follows LIVE_CAPABILITIES in live mode", () => {
    for (const k of keys) expect(isOperationAvailable(k, "live")).toBe(LIVE_CAPABILITIES[k]);
  });

  it("matches the full live scope: every backed operation on, demo reset off", () => {
    for (const k of [
      "signIn",
      "register",
      "listMySubmissions",
      "createDraft",
      "uploadManuscript",
      "uploadBlindCopy",
      "runExtraction",
      "submit",
      "verifyBlindCopy",
      "rejectBlindCopy",
      "startReview",
      // Packages 1-4
      "listAssignments",
      "decide",
      "deskReject",
      "addEditorNote",
      "publishIssue",
      "listUsers",
      "getAuditLog",
    ] as CapabilityKey[]) {
      expect(LIVE_CAPABILITIES[k]).toBe(true);
    }
    // No mock data in live mode: demo reset is the one operation without a backend.
    expect(keys.filter((k) => !LIVE_CAPABILITIES[k])).toEqual(["resetDemoData"]);
  });
});
