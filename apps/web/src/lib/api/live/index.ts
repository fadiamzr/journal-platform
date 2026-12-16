import {
  ApiClient,
  ApiError,
  NotAvailableYetError,
  type UploadFileOptions,
  type SubmitOptions,
} from "@/lib/api/client";
import type { ExtractionResult, Submission } from "@/lib/domain/types";
import { liveAuthMethods } from "./auth";
import { liveFetchJson, liveUploadMultipart } from "./http";
import {
  adaptAuthorsToBackendPayload,
  adaptBlindCopyWarningsFromBackend,
  adaptEditorSubmissionViewFromBackend,
  adaptExtractionPayloadFromBackend,
  adaptFileDownloadUrlFromBackend,
  adaptMetadataToBackendPayload,
  adaptSubmissionDetailFromBackend,
  adaptSubmissionSummaryFromBackend,
  type BackendAuthor,
  type BackendExtractionResponse,
  type BackendFileDownloadResponse,
  type BackendFileUploadResponse,
  type BackendSubmissionDetail,
  type BackendSubmissionSummary,
} from "./adapters";

function notAvailable(operationName: string): never {
  throw new NotAvailableYetError(operationName);
}

const DEFAULT_EXTRACTION_POLL_INTERVAL_MS = 3000;
const DEFAULT_EXTRACTION_MAX_WAIT_MS = 150000;

export interface PollExtractionOptions {
  pollIntervalMs?: number;
  maxWaitMs?: number;
  signal?: AbortSignal;
}

function waitMs(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ApiError("Polling aborted", 0, "ABORTED"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new ApiError("Polling aborted", 0, "ABORTED"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Triggers POST /submissions/{id}/extract and polls GET /submissions/{id}/extraction
 * with gentle intervals (3s, up to ~150s) until succeeded or failed.
 * Handles 409 ("already running") by continuing straight to polling.
 */
export async function runAndPollExtraction(
  submissionId: string,
  options: PollExtractionOptions = {}
): Promise<ExtractionResult> {
  const pollIntervalMs =
    options.pollIntervalMs ?? DEFAULT_EXTRACTION_POLL_INTERVAL_MS;
  const maxWaitMs = options.maxWaitMs ?? DEFAULT_EXTRACTION_MAX_WAIT_MS;

  try {
    await liveFetchJson<{ status: string }>(`/submissions/${submissionId}/extract`, {
      method: "POST",
      signal: options.signal,
    });
  } catch (err) {
    // If extraction is already running (409), proceed directly to polling
    if (err instanceof ApiError && err.status === 409) {
      const msg = err.message.toLowerCase();
      if (!msg.includes("already running") && !msg.includes("pending")) {
        throw err;
      }
    } else {
      throw err;
    }
  }

  const startTime = Date.now();
  while (Date.now() - startTime <= maxWaitMs) {
    const raw = await liveFetchJson<BackendExtractionResponse>(
      `/submissions/${submissionId}/extraction`,
      { signal: options.signal }
    );
    const adapted = adaptExtractionPayloadFromBackend(raw);
    if (adapted.status === "succeeded" || adapted.status === "failed") {
      return adapted;
    }
    if (Date.now() - startTime + pollIntervalMs > maxWaitMs) {
      break;
    }
    await waitMs(pollIntervalMs, options.signal);
  }

  return {
    status: "pending",
  };
}

async function fetchSubmissionDetailOrThrow(submissionId: string): Promise<Submission> {
  const raw = await liveFetchJson<BackendSubmissionDetail>(
    `/submissions/${submissionId}`
  );
  return adaptSubmissionDetailFromBackend(raw);
}

/**
 * Complete live ApiClient implementing ONLY the endpoints supported by Package 0.
 * Any unsupported operation throws NotAvailableYetError.
 */
export const liveApiClient: ApiClient = {
  // ── Public Site Operations (unsupported on live client; public pages use publicCatalogApi) ──
  listIssues: async () => notAvailable("listIssues"),
  getIssue: async () => notAvailable("getIssue"),
  listArticles: async () => notAvailable("listArticles"),
  getArticle: async () => notAvailable("getArticle"),
  searchArticles: async () => notAvailable("searchArticles"),

  // ── Auth & Session (Supabase Auth + GET /me) ─────────────────────────────────
  signIn: liveAuthMethods.signIn,
  signOut: liveAuthMethods.signOut,
  getSession: liveAuthMethods.getSession,
  getCurrentUser: liveAuthMethods.getCurrentUser,
  register: liveAuthMethods.register,
  requestPasswordReset: liveAuthMethods.requestPasswordReset,
  resetPassword: liveAuthMethods.resetPassword,
  updateProfile: async () => notAvailable("updateProfile"),
  changePassword: async () => notAvailable("changePassword"),
  getNotifications: async () => notAvailable("getNotifications"),
  markNotificationAsRead: async () => notAvailable("markNotificationAsRead"),
  markAllNotificationsAsRead: async () => notAvailable("markAllNotificationsAsRead"),

  // ── Author Portal Operations ─────────────────────────────────────────────────
  async listMySubmissions(filters) {
    const params = new URLSearchParams();
    // Always scope to the caller's own submissions, even for editors/admins.
    params.set("mine", "true");
    if (filters?.status && filters.status !== "all") {
      params.set("status", filters.status);
    }
    if (filters?.limit !== undefined) {
      params.set("limit", String(filters.limit));
    }
    if (filters?.offset !== undefined) {
      params.set("offset", String(filters.offset));
    }
    const rows = await liveFetchJson<BackendSubmissionSummary[]>(
      `/submissions?${params.toString()}`
    );
    return rows.map(adaptSubmissionSummaryFromBackend);
  },

  async createDraft(payload) {
    const created = await liveFetchJson<BackendSubmissionSummary>("/submissions", {
      method: "POST",
      body: { manuscript_language: payload.manuscriptLanguage || "en" },
    });
    return adaptSubmissionSummaryFromBackend(created);
  },

  async saveDraft(submissionId, payload) {
    const hasMetadataChanges =
      payload.title !== undefined ||
      payload.abstract !== undefined ||
      payload.keywords !== undefined ||
      payload.manuscriptLanguage !== undefined;

    if (hasMetadataChanges) {
      const metaBody = adaptMetadataToBackendPayload({
        title: payload.title,
        abstract: payload.abstract,
        keywords: payload.keywords,
        manuscriptLanguage: payload.manuscriptLanguage,
      });
      if (Object.keys(metaBody).length > 0) {
        await liveFetchJson<BackendSubmissionSummary>(
          `/submissions/${submissionId}/metadata`,
          {
            method: "PUT",
            body: metaBody,
          }
        );
      }
    }

    if (payload.authors !== undefined) {
      const validAuthors = payload.authors.filter((a) => a.fullName.trim().length > 0);
      if (validAuthors.length > 0) {
        await liveFetchJson<BackendAuthor[]>(
          `/submissions/${submissionId}/authors`,
          {
            method: "PUT",
            body: adaptAuthorsToBackendPayload(validAuthors),
          }
        );
      }
    }

    // UI-only fields (declarations, coverLetter, suggestedReviewers, excludedReviewers)
    // have no backend columns yet and stay client-side.
    return fetchSubmissionDetailOrThrow(submissionId);
  },

  deleteDraft: async () => notAvailable("deleteDraft"),

  async getSubmission(id) {
    try {
      return await fetchSubmissionDetailOrThrow(id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        return null;
      }
      throw err;
    }
  },

  async uploadManuscript(submissionId, file, options?: UploadFileOptions) {
    if (!(file instanceof File)) {
      throw new ApiError("A valid File object is required for live upload.", 422, "INVALID_FILE");
    }
    await liveUploadMultipart<BackendFileUploadResponse>(
      `/submissions/${submissionId}/manuscript`,
      file,
      options
    );
    return fetchSubmissionDetailOrThrow(submissionId);
  },

  async uploadBlindCopy(submissionId, file, options?: UploadFileOptions) {
    if (!(file instanceof File)) {
      throw new ApiError("A valid File object is required for live upload.", 422, "INVALID_FILE");
    }
    const uploadRes = await liveUploadMultipart<BackendFileUploadResponse>(
      `/submissions/${submissionId}/blind-copy`,
      file,
      options
    );
    const detail = await fetchSubmissionDetailOrThrow(submissionId);
    detail.blindCopyWarnings = adaptBlindCopyWarningsFromBackend(uploadRes.warnings);
    return detail;
  },

  async replaceBlindCopy(submissionId, file, options?: UploadFileOptions) {
    return this.uploadBlindCopy(submissionId, file, options);
  },

  async getFileUrl(submissionId, kind, round) {
    const qs = round !== undefined ? `?round=${encodeURIComponent(round)}` : "";
    const res = await liveFetchJson<BackendFileDownloadResponse>(
      `/submissions/${submissionId}/files/${kind}${qs}`
    );
    return adaptFileDownloadUrlFromBackend(res);
  },

  async runExtraction(submissionId) {
    return runAndPollExtraction(submissionId);
  },

  async getExtraction(submissionId) {
    const raw = await liveFetchJson<BackendExtractionResponse>(
      `/submissions/${submissionId}/extraction`
    );
    return adaptExtractionPayloadFromBackend(raw);
  },

  async updateMetadata(submissionId, metadata) {
    const body = adaptMetadataToBackendPayload(metadata);
    await liveFetchJson<BackendSubmissionSummary>(
      `/submissions/${submissionId}/metadata`,
      {
        method: "PUT",
        body,
      }
    );
    return fetchSubmissionDetailOrThrow(submissionId);
  },

  async updateAuthors(submissionId, authors) {
    await liveFetchJson<BackendAuthor[]>(`/submissions/${submissionId}/authors`, {
      method: "PUT",
      body: adaptAuthorsToBackendPayload(authors),
    });
    return fetchSubmissionDetailOrThrow(submissionId);
  },

  async submit(submissionId, options?: SubmitOptions) {
    const body =
      options?.responseToReviewers !== undefined
        ? { response_to_reviewers: options.responseToReviewers }
        : undefined;
    await liveFetchJson<{ id: string; status: string; round: number }>(
      `/submissions/${submissionId}/submit`,
      {
        method: "POST",
        body,
      }
    );
    return fetchSubmissionDetailOrThrow(submissionId);
  },

  getFeedback: async () => notAvailable("getFeedback"),

  async resubmitRevision(submissionId, responseToReviewers) {
    await liveFetchJson<{ id: string; status: string; round: number }>(
      `/submissions/${submissionId}/submit`,
      {
        method: "POST",
        body: { response_to_reviewers: responseToReviewers },
      }
    );
    return fetchSubmissionDetailOrThrow(submissionId);
  },

  // ── Reviewer Workspace Operations (Package 1 — not available yet) ────────────
  listAssignments: async () => notAvailable("listAssignments"),
  getAssignment: async () => notAvailable("getAssignment"),
  respondToInvitation: async () => notAvailable("respondToInvitation"),
  requestDueDateExtension: async () => notAvailable("requestDueDateExtension"),
  reportConflict: async () => notAvailable("reportConflict"),
  getReview: async () => notAvailable("getReview"),
  saveReviewDraft: async () => notAvailable("saveReviewDraft"),
  submitReview: async () => notAvailable("submitReview"),

  // ── Editor Portal Operations ─────────────────────────────────────────────────
  getEditorDashboardStats: async () => notAvailable("getEditorDashboardStats"),
  getAttentionList: async () => notAvailable("getAttentionList"),
  getEditorActivity: async () => notAvailable("getEditorActivity"),

  async listPipeline() {
    const rows = await liveFetchJson<BackendSubmissionSummary[]>(
      "/submissions?limit=100"
    );
    return rows.map(adaptSubmissionSummaryFromBackend);
  },

  async listEditorSubmissions(filters) {
    const params = new URLSearchParams();
    params.set("limit", "100");
    if (filters?.status && filters.status !== "all") {
      params.set("status", filters.status);
    }
    const rows = await liveFetchJson<BackendSubmissionSummary[]>(
      `/submissions?${params.toString()}`
    );
    let views = rows.map(adaptEditorSubmissionViewFromBackend);

    if (filters?.search && filters.search.trim().length > 0) {
      const q = filters.search.trim().toLowerCase();
      views = views.filter((s) => {
        const titleMatch = Object.values(s.title).some((t) =>
          t?.toLowerCase().includes(q)
        );
        const idMatch = s.id.toLowerCase().includes(q);
        return titleMatch || idMatch;
      });
    }

    return views;
  },

  async getSubmissionAdmin(id) {
    return this.getSubmission(id);
  },

  async verifyBlindCopy(submissionId) {
    await liveFetchJson<{ id: string; status: string; round: number }>(
      `/submissions/${submissionId}/blind-copy/verify`,
      { method: "POST" }
    );
    return fetchSubmissionDetailOrThrow(submissionId);
  },

  async rejectBlindCopy(submissionId, _round, note) {
    await liveFetchJson<{ id: string; status: string; round: number; note: string }>(
      `/submissions/${submissionId}/blind-copy/reject`,
      {
        method: "POST",
        body: { note },
      }
    );
    return fetchSubmissionDetailOrThrow(submissionId);
  },

  deskReject: async () => notAvailable("deskReject"),

  async startReview(submissionId) {
    await liveFetchJson<{ id: string; status: string }>(
      `/submissions/${submissionId}/start-review`,
      { method: "POST" }
    );
    return fetchSubmissionDetailOrThrow(submissionId);
  },

  listReviewerCandidates: async () => notAvailable("listReviewerCandidates"),
  assignReviewer: async () => notAvailable("assignReviewer"),
  sendReminder: async () => notAvailable("sendReminder"),
  extendDeadline: async () => notAvailable("extendDeadline"),
  removeAssignment: async () => notAvailable("removeAssignment"),
  getReviews: async () => notAvailable("getReviews"),
  getEditorReviews: async () => notAvailable("getEditorReviews"),
  decide: async () => notAvailable("decide"),
  addEditorNote: async () => notAvailable("addEditorNote"),
  getEditorNotes: async () => notAvailable("getEditorNotes"),
  deleteEditorNote: async () => notAvailable("deleteEditorNote"),

  // ── Issues & Publishing (Package 3 — not available yet) ──────────────────────
  listIssuesAdmin: async () => notAvailable("listIssuesAdmin"),
  createIssue: async () => notAvailable("createIssue"),
  addToIssue: async () => notAvailable("addToIssue"),
  removeFromIssue: async () => notAvailable("removeFromIssue"),
  reorderIssue: async () => notAvailable("reorderIssue"),
  publishIssue: async () => notAvailable("publishIssue"),
  getPublishChecklist: async () => notAvailable("getPublishChecklist"),
  updateArticleMetadata: async () => notAvailable("updateArticleMetadata"),

  // ── Admin Operations (Package 4 — not available yet) ─────────────────────────
  getAdminStats: async () => notAvailable("getAdminStats"),
  listUsers: async () => notAvailable("listUsers"),
  setUserRole: async () => notAvailable("setUserRole"),
  inviteUser: async () => notAvailable("inviteUser"),
  deactivateUser: async () => notAvailable("deactivateUser"),
  reactivateUser: async () => notAvailable("reactivateUser"),
  getUserActivity: async () => notAvailable("getUserActivity"),
  getSettings: async () => notAvailable("getSettings"),
  updateSettings: async () => notAvailable("updateSettings"),
  getAuditLog: async () => notAvailable("getAuditLog"),
  getEmailTemplates: async () => notAvailable("getEmailTemplates"),
  updateEmailTemplate: async () => notAvailable("updateEmailTemplate"),
  resetDemoData: async () => notAvailable("resetDemoData"),
};
