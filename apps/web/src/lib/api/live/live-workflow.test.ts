import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Supabase is never configured here: no token, no network client.
vi.mock("@/lib/supabase/config", () => ({
  isSupabaseConfigured: () => false,
  readSupabasePublicConfig: () => null,
  getSupabaseConfig: () => {
    throw new Error("not configured in tests");
  },
}));

import { liveApiClient } from "./index";
import {
  adaptAuditEntry,
  adaptEditorSubmission,
  adaptFeedback,
  adaptReviewerAssignment,
  partialScoresToBackend,
  settingsToBackend,
} from "./adapters-workflow";

function jsonResponse(status: number, body?: unknown) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function call(i = 0): { url: URL; method: string; body: unknown; auth?: string } {
  const [url, init] = fetchMock.mock.calls[i];
  return {
    url: new URL(url),
    method: init.method,
    body: init.body ? JSON.parse(init.body) : undefined,
    auth: init.headers?.Authorization,
  };
}

const REVIEWER_ROW = {
  assignment_id: "a1",
  submission_id: "s1",
  round: 2,
  assignment_status: "accepted",
  due_at: "2027-01-10T00:00:00Z",
  manuscript_language: "fr",
  title: { fr: "Titre" },
  abstract: { fr: "Résumé" },
  keywords: { fr: ["x"] },
  blind_copy_available: true,
};

describe("reviewer workspace (live)", () => {
  it("lists assignments and keeps the projection blind", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, [REVIEWER_ROW]));
    const rows = await liveApiClient.listAssignments();
    expect(call().url.pathname).toBe("/reviewer/assignments");
    expect(rows[0]).toMatchObject({ assignmentId: "a1", round: 2, blindCopyVerified: true });
    const keys = Object.keys(rows[0]);
    for (const forbidden of ["authorId", "authors", "anonymizedPath", "manuscriptPath"]) {
      expect(keys).not.toContain(forbidden);
    }
  });

  it("responds to an invitation with the decline reason", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { id: "a1", submission_id: "s1", round: 1, status: "declined" })
    );
    const out = await liveApiClient.respondToInvitation("a1", false, "  busy ");
    const c = call();
    expect(c.url.pathname).toBe("/reviewer/assignments/a1/respond");
    expect(c.method).toBe("POST");
    expect(c.body).toEqual({ accept: false, decline_reason: "busy" });
    expect(out.status).toBe("declined");
  });

  it("saves a draft with only the filled-in scores", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { assignment_id: "a1", scores: { clarity: 4 }, is_draft: true })
    );
    await liveApiClient.saveReviewDraft("a1", {
      scores: { clarity: 4, originality: 0 } as never,
      commentsToAuthor: "ok",
    });
    const c = call();
    expect(c.method).toBe("PUT");
    expect(c.url.pathname).toBe("/reviewer/assignments/a1/review/draft");
    expect((c.body as { scores: unknown }).scores).toEqual({ clarity: 4 });
  });

  it("returns null for an empty review draft", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { assignment_id: "a1", scores: {}, is_draft: true })
    );
    expect(await liveApiClient.getReview("a1")).toBeNull();
  });

  it("returns null when the assignment is not the caller's (404)", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(404, { error: { code: "not_found", message: "not found" } })
    );
    expect(await liveApiClient.getAssignment("zz")).toBeNull();
  });
});

describe("editor workflow (live)", () => {
  it("assigns a reviewer to the submission", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(201, { id: "a9", submission_id: "s1", round: 1, reviewer_id: "u2", status: "invited" })
    );
    const a = await liveApiClient.assignReviewer("s1", 1, "u2");
    expect(call().url.pathname).toBe("/submissions/s1/assignments");
    expect(call().body).toEqual({ reviewer_id: "u2" });
    expect(a).toMatchObject({ id: "a9", status: "invited", reviewerId: "u2" });
  });

  it("decides and then reloads the submission detail", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, { id: "s1", status: "accepted" }))
      .mockResolvedValueOnce(
        jsonResponse(200, {
          id: "s1",
          author_id: null,
          status: "accepted",
          manuscript_language: "en",
          title: { en: "T" },
          current_round: 1,
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-02T00:00:00Z",
          decision_note: "Well done",
          authors: [],
          versions: [],
          history: [],
        })
      );
    const s = await liveApiClient.decide("s1", "accepted", "Well done");
    expect(call(0).url.pathname).toBe("/submissions/s1/decide");
    expect(call(0).body).toEqual({ decision: "accepted", decision_note: "Well done" });
    expect(call(1).url.pathname).toBe("/submissions/s1");
    expect(s.decisionNote).toBe("Well done");
  });

  it("pipeline uses the enriched editor endpoint", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, []));
    await liveApiClient.listEditorSubmissions({ status: "in_review", search: " ab " });
    const c = call();
    expect(c.url.pathname).toBe("/editor/submissions");
    expect(c.url.searchParams.get("status")).toBe("in_review");
    expect(c.url.searchParams.get("search")).toBe("ab");
  });

  it("maps enrichment counts and the COI flag", () => {
    const v = adaptEditorSubmission({
      id: "s1",
      status: "in_review",
      manuscript_language: "en",
      current_round: 2,
      created_at: "2026-01-01T00:00:00Z",
      has_blind_copy: true,
      blind_copy_verified: true,
      assignment_count: 3,
      completed_review_count: 1,
      pending_review_count: 2,
      days_in_current_status: 5,
      is_overdue: true,
      is_own_submission: true,
    });
    expect(v).toMatchObject({
      currentRound: 2,
      assignmentCount: 3,
      completedReviewCount: 1,
      isOverdue: true,
      isOwnSubmission: true,
    });
    expect(v.versions?.[0]).toMatchObject({ hasBlindCopy: true, blindCopyVerified: true });
  });
});

describe("public catalog (live)", () => {
  it("searches without sending a token", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, []));
    await liveApiClient.searchArticles({ query: " islam ", year: 2026 });
    const c = call();
    expect(c.url.pathname).toBe("/public/articles");
    expect(c.url.searchParams.get("q")).toBe("islam");
    expect(c.url.searchParams.get("year")).toBe("2026");
    expect(c.auth).toBeUndefined();
  });

  it("getIssue returns null for an unknown issue", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(404, { error: { code: "not_found", message: "nope" } })
    );
    expect(await liveApiClient.getIssue("x")).toBeNull();
  });
});

describe("issues & admin (live)", () => {
  it("reorders the table of contents", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(204));
    await liveApiClient.reorderIssue("i1", ["s2", "s1"]);
    const c = call();
    expect(c.method).toBe("PUT");
    expect(c.url.pathname).toBe("/editor/issues/i1/toc/reorder");
    expect(c.body).toEqual({ submission_ids: ["s2", "s1"] });
  });

  it("deactivates a user through the status endpoint", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(204));
    await liveApiClient.deactivateUser("u1");
    expect(call().url.pathname).toBe("/admin/users/u1/status");
    expect(call().body).toEqual({ active: false });
  });

  it("only sends changed settings, in backend names", () => {
    expect(settingsToBackend({ journalName: "J", requiredReviewsPerRound: 3 })).toEqual({
      journal_name: "J",
      required_reviews_per_round: 3,
    });
  });

  it("formats audit details as text", () => {
    const e = adaptAuditEntry({
      id: "1",
      at: "2026-01-01T00:00:00Z",
      actor_name: "Admin",
      action: "user.role_changed",
      details: { from: "author", to: "editor" },
    });
    expect(e.details).toBe("from: author; to: editor");
  });
});

describe("adapters keep double-blind", () => {
  it("reviewer view never carries author fields even if the backend sent them", () => {
    const v = adaptReviewerAssignment({
      ...REVIEWER_ROW,
      // A buggy backend must not leak through the adapter.
      ...({ author_id: "leak", authors: [{ full_name: "Leak" }] } as object),
    } as typeof REVIEWER_ROW);
    expect(JSON.stringify(v)).not.toContain("leak");
    expect(JSON.stringify(v)).not.toContain("Leak");
  });

  it("author feedback uses reviewer labels and no confidential comments", () => {
    const f = adaptFeedback({
      submission_id: "s1",
      current_round: 1,
      status: "revisions_requested",
      reviews: [
        {
          round: 1,
          reviewer_label: "Reviewer 1",
          recommendation: "minor_revisions",
          scores: { clarity: 4 },
          comments_to_author: "Fine",
          ...({ confidential_comments_to_editor: "secret", reviewer_id: "r1" } as object),
        },
      ],
    });
    const json = JSON.stringify(f);
    expect(json).not.toContain("secret");
    expect(json).not.toContain("r1\"");
    expect(f.reviews[0].reviewerLabel).toBe("Reviewer 1");
  });

  it("draft scores drop out-of-range values", () => {
    expect(partialScoresToBackend({ clarity: 6, methodology: 3 } as never)).toEqual({
      methodology: 3,
    });
  });
});
