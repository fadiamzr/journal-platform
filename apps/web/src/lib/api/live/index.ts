import {
  ApiClient,
  ApiError,
  NotAvailableYetError,
  type UploadFileOptions,
  type SubmitOptions,
} from "@/lib/api/client";
import type { ExtractionResult, Submission } from "@/lib/domain/types";
import { changeOwnPassword, liveAuthMethods, updateOwnProfile } from "./auth";
import {
  adaptActivity,
  adaptAdminStats,
  adaptAdminUser,
  adaptArticle,
  adaptAssignment,
  adaptAttentionItem,
  adaptAuditEntry,
  adaptCandidate,
  adaptChecklistItem,
  adaptDashboardStats,
  adaptEditorReview,
  adaptEditorSubmission,
  adaptFeedback,
  adaptIssue,
  adaptNote,
  adaptNotification,
  adaptReview,
  adaptReviewerAssignment,
  adaptSettings,
  adaptTemplate,
  adaptUserActivity,
  partialScoresToBackend,
  settingsToBackend,
  type BackendActivity,
  type BackendAdminStats,
  type BackendAdminUser,
  type BackendArticle,
  type BackendAssignment,
  type BackendAttentionItem,
  type BackendAuditEntry,
  type BackendCandidate,
  type BackendChecklistItem,
  type BackendDashboardStats,
  type BackendEditorReview,
  type BackendEditorSubmission,
  type BackendFeedback,
  type BackendIssue,
  type BackendNote,
  type BackendNotification,
  type BackendReview,
  type BackendReviewerAssignment,
  type BackendSettings,
  type BackendTemplate,
  type BackendUserActivity,
} from "./adapters-workflow";
import { liveFetchJson, liveUploadMultipart } from "./http";
import {
  adaptAuthorsToBackendPayload,
  adaptBlindCopyWarningsFromBackend,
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

async function getOrNull<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

function qs(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  }
  const out = sp.toString();
  return out ? `?${out}` : "";
}

async function currentUserId(): Promise<string> {
  const user = await liveAuthMethods.getSession();
  return user?.id ?? "";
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
  // ── Public Site Operations (GET /public/*, no auth) ─────────────────────────
  async listIssues() {
    const rows = await liveFetchJson<BackendIssue[]>("/public/issues", { skipAuth: true });
    return rows.map(adaptIssue);
  },
  async getIssue(id) {
    return getOrNull(async () =>
      adaptIssue(await liveFetchJson<BackendIssue>(`/public/issues/${id}`, { skipAuth: true }))
    );
  },
  async listArticles(filters) {
    const rows = await liveFetchJson<BackendArticle[]>(
      `/public/articles${qs({
        issue_id: filters?.issueId,
        year: filters?.year,
        language: filters?.language,
      })}`,
      { skipAuth: true }
    );
    return rows.map(adaptArticle);
  },
  async getArticle(id) {
    return getOrNull(async () =>
      adaptArticle(await liveFetchJson<BackendArticle>(`/public/articles/${id}`, { skipAuth: true }))
    );
  },
  async searchArticles(params) {
    const rows = await liveFetchJson<BackendArticle[]>(
      `/public/articles${qs({
        q: params.query?.trim(),
        issue_id: params.issueId,
        year: params.year,
        language: params.language,
      })}`,
      { skipAuth: true }
    );
    return rows.map(adaptArticle);
  },

  // ── Auth & Session (Supabase Auth + GET /me) ─────────────────────────────────
  signIn: liveAuthMethods.signIn,
  signOut: liveAuthMethods.signOut,
  getSession: liveAuthMethods.getSession,
  getCurrentUser: liveAuthMethods.getCurrentUser,
  register: liveAuthMethods.register,
  requestPasswordReset: liveAuthMethods.requestPasswordReset,
  resetPassword: liveAuthMethods.resetPassword,
  async updateProfile(_userId, payload) {
    return updateOwnProfile(payload);
  },
  async changePassword(_userId, payload) {
    return changeOwnPassword(payload);
  },
  async getNotifications() {
    const [rows, uid] = await Promise.all([
      liveFetchJson<BackendNotification[]>("/me/notifications"),
      currentUserId(),
    ]);
    return rows.map((r) => adaptNotification(r, uid));
  },
  async markNotificationAsRead(id) {
    await liveFetchJson<void>(`/me/notifications/${id}/read`, { method: "POST" });
  },
  async markAllNotificationsAsRead() {
    await liveFetchJson<void>("/me/notifications/read-all", { method: "POST" });
  },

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

  async deleteDraft(submissionId) {
    await liveFetchJson<void>(`/submissions/${submissionId}`, { method: "DELETE" });
  },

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

  async getFeedback(submissionId) {
    return getOrNull(async () =>
      adaptFeedback(
        await liveFetchJson<BackendFeedback>(`/submissions/${submissionId}/feedback`)
      )
    );
  },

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

  // ── Reviewer Workspace (any user with an assignment) ─────────────────────────
  async listAssignments() {
    const rows = await liveFetchJson<BackendReviewerAssignment[]>("/reviewer/assignments");
    return rows.map(adaptReviewerAssignment);
  },
  async getAssignment(assignmentId) {
    return getOrNull(async () =>
      adaptReviewerAssignment(
        await liveFetchJson<BackendReviewerAssignment>(`/reviewer/assignments/${assignmentId}`)
      )
    );
  },
  async getAssignmentFileUrl(assignmentId) {
    return adaptFileDownloadUrlFromBackend(
      await liveFetchJson<BackendFileDownloadResponse>(
        `/reviewer/assignments/${assignmentId}/file`
      )
    );
  },
  async respondToInvitation(assignmentId, accept, declineReason) {
    const raw = await liveFetchJson<BackendAssignment>(
      `/reviewer/assignments/${assignmentId}/respond`,
      {
        method: "POST",
        body: { accept, decline_reason: declineReason?.trim() || null },
      }
    );
    return adaptAssignment(raw);
  },
  async requestDueDateExtension(assignmentId, payload) {
    const raw = await liveFetchJson<{
      assignment_id: string;
      proposed_date: string;
      reason: string;
      requested_at: string;
    }>(`/reviewer/assignments/${assignmentId}/extend-request`, {
      method: "POST",
      body: {
        proposed_date: new Date(payload.proposedDate).toISOString(),
        reason: payload.reason,
      },
    });
    return {
      assignmentId: raw.assignment_id,
      proposedDate: raw.proposed_date,
      reason: raw.reason,
      requestedAt: raw.requested_at,
    };
  },
  async reportConflict(assignmentId, reason) {
    const raw = await liveFetchJson<{ assignment_id: string; reason: string; reported_at: string }>(
      `/reviewer/assignments/${assignmentId}/report-conflict`,
      { method: "POST", body: { reason } }
    );
    return { assignmentId: raw.assignment_id, reason: raw.reason, reportedAt: raw.reported_at };
  },
  async getReview(assignmentId) {
    const raw = await getOrNull(() =>
      liveFetchJson<BackendReview>(`/reviewer/assignments/${assignmentId}/review`)
    );
    if (!raw) return null;
    const hasContent =
      !raw.is_draft ||
      Boolean(raw.recommendation) ||
      Boolean(raw.comments_to_author) ||
      Object.values(raw.scores ?? {}).some((v) => typeof v === "number");
    return hasContent ? adaptReview(raw) : null;
  },
  async saveReviewDraft(assignmentId, draft) {
    const raw = await liveFetchJson<BackendReview>(
      `/reviewer/assignments/${assignmentId}/review/draft`,
      {
        method: "PUT",
        body: {
          scores: partialScoresToBackend(draft.scores),
          recommendation: draft.recommendation ?? null,
          comments_to_author: draft.commentsToAuthor ?? null,
          confidential_comments_to_editor: draft.confidentialCommentsToEditor ?? null,
        },
      }
    );
    return adaptReview(raw);
  },
  async submitReview(assignmentId, review) {
    const raw = await liveFetchJson<BackendReview>(
      `/reviewer/assignments/${assignmentId}/review`,
      {
        method: "POST",
        body: {
          scores: review.scores,
          recommendation: review.recommendation,
          comments_to_author: review.commentsToAuthor,
          confidential_comments_to_editor: review.confidentialCommentsToEditor,
        },
      }
    );
    return adaptReview(raw);
  },

  // ── Editor Portal Operations ─────────────────────────────────────────────────
  async getEditorDashboardStats() {
    return adaptDashboardStats(
      await liveFetchJson<BackendDashboardStats>("/editor/dashboard/stats")
    );
  },
  async getAttentionList() {
    const rows = await liveFetchJson<BackendAttentionItem[]>("/editor/dashboard/attention");
    return rows.map(adaptAttentionItem);
  },
  async getEditorActivity() {
    const rows = await liveFetchJson<BackendActivity[]>("/editor/activity");
    return rows.map(adaptActivity);
  },

  async listPipeline() {
    const rows = await liveFetchJson<BackendEditorSubmission[]>("/editor/submissions");
    return rows.map(adaptEditorSubmission);
  },

  async listEditorSubmissions(filters) {
    const rows = await liveFetchJson<BackendEditorSubmission[]>(
      `/editor/submissions${qs({
        status: filters?.status && filters.status !== "all" ? filters.status : undefined,
        search: filters?.search?.trim(),
      })}`
    );
    return rows.map(adaptEditorSubmission);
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

  async deskReject(submissionId, reason) {
    await liveFetchJson<{ id: string; status: string }>(
      `/submissions/${submissionId}/desk-reject`,
      { method: "POST", body: { reason } }
    );
    return fetchSubmissionDetailOrThrow(submissionId);
  },

  async startReview(submissionId) {
    await liveFetchJson<{ id: string; status: string }>(
      `/submissions/${submissionId}/start-review`,
      { method: "POST" }
    );
    return fetchSubmissionDetailOrThrow(submissionId);
  },

  async listReviewerCandidates(submissionId) {
    const rows = await liveFetchJson<BackendCandidate[]>(
      `/editor/reviewers/candidates${qs({ submission_id: submissionId })}`
    );
    return rows.map(adaptCandidate);
  },
  async assignReviewer(submissionId, _round, reviewerId) {
    const raw = await liveFetchJson<BackendAssignment>(
      `/submissions/${submissionId}/assignments`,
      { method: "POST", body: { reviewer_id: reviewerId } }
    );
    return adaptAssignment(raw);
  },
  async sendReminder(assignmentId) {
    await liveFetchJson<void>(`/assignments/${assignmentId}/remind`, { method: "POST" });
  },
  async extendDeadline(assignmentId, newDate) {
    const raw = await liveFetchJson<BackendAssignment>(`/assignments/${assignmentId}/due-date`, {
      method: "PUT",
      body: { due_at: new Date(newDate).toISOString() },
    });
    return adaptAssignment(raw);
  },
  async removeAssignment(assignmentId) {
    await liveFetchJson<void>(`/assignments/${assignmentId}`, { method: "DELETE" });
  },
  async getReviews(submissionId, round) {
    const rows = await liveFetchJson<BackendEditorReview[]>(
      `/submissions/${submissionId}/reviews${qs({ round })}`
    );
    return rows.filter((r) => r.submitted_at).map(adaptEditorReview);
  },
  async getEditorReviews(submissionId, round) {
    const rows = await liveFetchJson<BackendEditorReview[]>(
      `/submissions/${submissionId}/reviews${qs({ round })}`
    );
    return rows.map(adaptEditorReview);
  },
  async decide(submissionId, decision, decisionNote) {
    await liveFetchJson<{ id: string; status: string }>(`/submissions/${submissionId}/decide`, {
      method: "POST",
      body: { decision, decision_note: decisionNote },
    });
    return fetchSubmissionDetailOrThrow(submissionId);
  },
  async addEditorNote(submissionId, content) {
    return adaptNote(
      await liveFetchJson<BackendNote>(`/submissions/${submissionId}/notes`, {
        method: "POST",
        body: { content },
      })
    );
  },
  async getEditorNotes(submissionId) {
    const rows = await liveFetchJson<BackendNote[]>(`/submissions/${submissionId}/notes`);
    return rows.map(adaptNote);
  },
  async deleteEditorNote(noteId) {
    await liveFetchJson<void>(`/editor/notes/${noteId}`, { method: "DELETE" });
  },

  // ── Issues & Publishing (editors/admins) ─────────────────────────────────────
  async listIssuesAdmin() {
    const rows = await liveFetchJson<BackendIssue[]>("/editor/issues");
    return rows.map(adaptIssue);
  },
  async createIssue(payload) {
    return adaptIssue(
      await liveFetchJson<BackendIssue>("/editor/issues", {
        method: "POST",
        body: {
          volume: payload.volume,
          number: payload.number,
          year: payload.year,
          title: payload.title ?? null,
        },
      })
    );
  },
  async addToIssue(issueId, submissionId) {
    await liveFetchJson<void>(`/editor/issues/${issueId}/articles`, {
      method: "POST",
      body: { submission_id: submissionId },
    });
  },
  async removeFromIssue(issueId, submissionId) {
    await liveFetchJson<void>(`/editor/issues/${issueId}/articles/${submissionId}`, {
      method: "DELETE",
    });
  },
  async reorderIssue(issueId, orderedArticleIds) {
    await liveFetchJson<void>(`/editor/issues/${issueId}/toc/reorder`, {
      method: "PUT",
      body: { submission_ids: orderedArticleIds },
    });
  },
  async publishIssue(issueId) {
    return adaptIssue(
      await liveFetchJson<BackendIssue>(`/editor/issues/${issueId}/publish`, { method: "POST" })
    );
  },
  async getPublishChecklist(issueId) {
    const rows = await liveFetchJson<BackendChecklistItem[]>(
      `/editor/issues/${issueId}/checklist`
    );
    return rows.map(adaptChecklistItem);
  },
  async updateArticleMetadata(issueId, articleId, metadata) {
    if (metadata.doi !== undefined) {
      await liveFetchJson<void>(`/editor/issues/${issueId}/articles/${articleId}`, {
        method: "PATCH",
        body: { doi: metadata.doi },
      });
    }
  },

  // ── Admin Operations ─────────────────────────────────────────────────────────
  async getAdminStats() {
    return adaptAdminStats(await liveFetchJson<BackendAdminStats>("/admin/stats"));
  },
  async listUsers() {
    const rows = await liveFetchJson<BackendAdminUser[]>("/admin/users");
    return rows.map(adaptAdminUser);
  },
  async setUserRole(userId, role) {
    return adaptAdminUser(
      await liveFetchJson<BackendAdminUser>(`/admin/users/${userId}/role`, {
        method: "PUT",
        body: { role },
      })
    );
  },
  async inviteUser(payload) {
    return adaptAdminUser(
      await liveFetchJson<BackendAdminUser>("/admin/users/invite", {
        method: "POST",
        body: { email: payload.email, full_name: payload.fullName, role: payload.role },
      })
    );
  },
  async deactivateUser(userId) {
    await liveFetchJson<void>(`/admin/users/${userId}/status`, {
      method: "PUT",
      body: { active: false },
    });
  },
  async reactivateUser(userId) {
    await liveFetchJson<void>(`/admin/users/${userId}/status`, {
      method: "PUT",
      body: { active: true },
    });
  },
  async getUserActivity(userId) {
    return adaptUserActivity(
      await liveFetchJson<BackendUserActivity>(`/admin/users/${userId}/activity`)
    );
  },
  async getSettings() {
    return adaptSettings(await liveFetchJson<BackendSettings>("/admin/settings"));
  },
  async updateSettings(settings) {
    return adaptSettings(
      await liveFetchJson<BackendSettings>("/admin/settings", {
        method: "PUT",
        body: settingsToBackend(settings),
      })
    );
  },
  async getAuditLog(filters) {
    const rows = await liveFetchJson<BackendAuditEntry[]>(
      `/admin/audit-log${qs({ actor_id: filters?.actorId, action: filters?.action })}`
    );
    return rows.map(adaptAuditEntry);
  },
  async getEmailTemplates() {
    const rows = await liveFetchJson<BackendTemplate[]>("/admin/email-templates");
    return rows.map(adaptTemplate);
  },
  async updateEmailTemplate(id, payload) {
    return adaptTemplate(
      await liveFetchJson<BackendTemplate>(`/admin/email-templates/${id}`, {
        method: "PUT",
        body: { subject: payload.subject, body: payload.body },
      })
    );
  },
  // Demo data exists only in mock mode; live data is never reset from the browser.
  resetDemoData: async () => notAvailable("resetDemoData"),
};
