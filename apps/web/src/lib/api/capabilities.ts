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
  // Public Site & Discovery (stays on mock catalog in Package 0)
  listIssues: false,
  getIssue: false,
  listArticles: false,
  getArticle: false,
  searchArticles: false,

  // Authentication & Session (Supabase Auth + GET /me)
  signIn: true,
  signOut: true,
  getSession: true,
  register: true,
  requestPasswordReset: true,
  resetPassword: true,
  updateProfile: false,
  changePassword: false,
  getNotifications: false,
  markNotificationAsRead: false,
  markAllNotificationsAsRead: false,

  // Author Portal & Submission Lifecycle
  listMySubmissions: true,
  createDraft: true,
  saveDraft: true, // Maps to PUT /submissions/{id}/metadata & PUT /submissions/{id}/authors
  deleteDraft: false,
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
  getFeedback: false,
  resubmitRevision: true, // Uses POST /submissions/{id}/submit with response_to_reviewers

  // Reviewer Workspace (Package 1 — not in backend yet)
  listAssignments: false,
  getAssignment: false,
  respondToInvitation: false,
  requestDueDateExtension: false,
  reportConflict: false,
  getReview: false,
  saveReviewDraft: false,
  submitReview: false,

  // Editor Dashboard & Pipeline
  getEditorDashboardStats: false,
  getAttentionList: false,
  getEditorActivity: false,
  listPipeline: true, // Uses GET /submissions (all for editor/admin)
  listEditorSubmissions: true, // Uses GET /submissions with client-side derived summary
  getSubmissionAdmin: true, // Uses GET /submissions/{id}
  verifyBlindCopy: true,
  rejectBlindCopy: true,
  deskReject: false,
  startReview: true,
  listReviewerCandidates: false,
  assignReviewer: false,
  sendReminder: false,
  extendDeadline: false,
  removeAssignment: false,
  getReviews: false,
  getEditorReviews: false,
  decide: false,
  addEditorNote: false,
  getEditorNotes: false,
  deleteEditorNote: false,

  // Issues & Publishing (Package 3 — not in backend yet)
  listIssuesAdmin: false,
  createIssue: false,
  addToIssue: false,
  removeFromIssue: false,
  reorderIssue: false,
  publishIssue: false,
  getPublishChecklist: false,
  updateArticleMetadata: false,

  // Admin Operations (Package 4 — not in backend yet)
  getAdminStats: false,
  listUsers: false,
  setUserRole: false,
  inviteUser: false,
  deactivateUser: false,
  reactivateUser: false,
  getUserActivity: false,
  getSettings: false,
  updateSettings: false,
  getAuditLog: false,
  getEmailTemplates: false,
  updateEmailTemplate: false,
  resetDemoData: false,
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
