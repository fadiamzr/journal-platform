/**
 * Single source of truth for API mode detection and live vs mock feature capabilities.
 *
 * IMPORTANT: Access NEXT_PUBLIC_* env vars statically (`process.env.NEXT_PUBLIC_API_MODE`)
 * so Next.js can inline them into browser bundles at build time.
 */

export type ApiMode = "mock" | "live";

export function getApiMode(): ApiMode {
  const raw = process.env.NEXT_PUBLIC_API_MODE?.toLowerCase().trim();
  return raw === "live" ? "live" : "mock";
}

export function isLiveMode(): boolean {
  return getApiMode() === "live";
}

export function isMockMode(): boolean {
  return getApiMode() === "mock";
}

/**
 * Every ApiClient operation and major portal capability mapped to whether
 * it is backed by a live FastAPI / Supabase endpoint today.
 */
export const LIVE_CAPABILITIES = {
  // Public Site & Discovery (GET /public/*)
  listIssues: true,
  getIssue: true,
  listArticles: true,
  getArticle: true,
  searchArticles: true,

  // Authentication & Session (Supabase Auth + GET /me)
  signIn: true,
  signOut: true,
  getSession: true,
  register: true,
  requestPasswordReset: true,
  resetPassword: true,
  updateProfile: true,
  changePassword: true,
  getNotifications: true,
  markNotificationAsRead: true,
  markAllNotificationsAsRead: true,

  // Author Portal & Submission Lifecycle
  listMySubmissions: true,
  createDraft: true,
  saveDraft: true, // Maps to PUT /submissions/{id}/metadata & PUT /submissions/{id}/authors
  deleteDraft: true,
  getSubmission: true,
  uploadManuscript: true,
  uploadBlindCopy: true,
  replaceBlindCopy: true,
  getFileUrl: true,
  runExtraction: true,
  getExtraction: true,
  updateMetadata: true,
  updateAuthors: true,
  submit: true,
  getFeedback: true,
  resubmitRevision: true, // Uses POST /submissions/{id}/submit with response_to_reviewers

  // Reviewer Workspace (/reviewer/*)
  listAssignments: true,
  getAssignment: true,
  respondToInvitation: true,
  requestDueDateExtension: true,
  reportConflict: true,
  getReview: true,
  saveReviewDraft: true,
  submitReview: true,

  // Editor Dashboard & Pipeline
  getEditorDashboardStats: true,
  getAttentionList: true,
  getEditorActivity: true,
  listPipeline: true, // GET /editor/submissions
  listEditorSubmissions: true, // GET /editor/submissions (enriched)
  getSubmissionAdmin: true, // Uses GET /submissions/{id}
  verifyBlindCopy: true,
  rejectBlindCopy: true,
  deskReject: true,
  startReview: true,
  listReviewerCandidates: true,
  assignReviewer: true,
  sendReminder: true,
  extendDeadline: true,
  removeAssignment: true,
  getReviews: true,
  getEditorReviews: true,
  decide: true,
  addEditorNote: true,
  getEditorNotes: true,
  deleteEditorNote: true,

  // Issues & Publishing (/editor/issues/*)
  listIssuesAdmin: true,
  createIssue: true,
  addToIssue: true,
  removeFromIssue: true,
  reorderIssue: true,
  publishIssue: true,
  getPublishChecklist: true,
  updateArticleMetadata: true,

  // Admin Operations (/admin/*)
  getAdminStats: true,
  listUsers: true,
  setUserRole: true,
  inviteUser: true,
  deactivateUser: true,
  reactivateUser: true,
  getUserActivity: true,
  getSettings: true,
  updateSettings: true,
  getAuditLog: true,
  getEmailTemplates: true,
  updateEmailTemplate: true,
  resetDemoData: false, // demo data exists only in mock mode
} as const;

export type CapabilityKey = keyof typeof LIVE_CAPABILITIES;

/**
 * Returns whether the given operation/capability is available in the current mode.
 * In mock mode all operations are available; in live mode only backed operations are true.
 */
export function isOperationAvailable(
  operation: CapabilityKey,
  mode: ApiMode = getApiMode()
): boolean {
  if (mode === "mock") return true;
  return LIVE_CAPABILITIES[operation];
}

export const capabilities = {
  getMode: getApiMode,
  isLive: isLiveMode,
  isMock: isMockMode,
  isAvailable: isOperationAvailable,
  liveMap: LIVE_CAPABILITIES,
};
