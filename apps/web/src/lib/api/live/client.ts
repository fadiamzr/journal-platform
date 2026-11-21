import { ApiClient, ApiError } from "@/lib/api/client";

function notImplemented(methodName: string): never {
  throw new ApiError(
    `Live API method "${methodName}" is not implemented yet. Set NEXT_PUBLIC_API_MODE=mock to use the fully functional mock backend.`,
    501,
    "NOT_IMPLEMENTED"
  );
}

/**
 * Live Supabase / FastAPI backend client stub.
 * In a future phase (F2/F3), this connects to the real Supabase Auth and FastAPI REST endpoints.
 */
export const liveApiClient: ApiClient = {
  listIssues: async () => notImplemented("listIssues"),
  getIssue: async () => notImplemented("getIssue"),
  listArticles: async () => notImplemented("listArticles"),
  getArticle: async () => notImplemented("getArticle"),
  searchArticles: async () => notImplemented("searchArticles"),

  signIn: async () => notImplemented("signIn"),
  signOut: async () => notImplemented("signOut"),
  getSession: async () => notImplemented("getSession"),
  register: async () => notImplemented("register"),
  updateProfile: async () => notImplemented("updateProfile"),
  changePassword: async () => notImplemented("changePassword"),
  getNotifications: async () => notImplemented("getNotifications"),
  markNotificationAsRead: async () => notImplemented("markNotificationAsRead"),
  markAllNotificationsAsRead: async () => notImplemented("markAllNotificationsAsRead"),

  listMySubmissions: async () => notImplemented("listMySubmissions"),
  createDraft: async () => notImplemented("createDraft"),
  saveDraft: async () => notImplemented("saveDraft"),
  deleteDraft: async () => notImplemented("deleteDraft"),
  getSubmission: async () => notImplemented("getSubmission"),
  uploadManuscript: async () => notImplemented("uploadManuscript"),
  uploadBlindCopy: async () => notImplemented("uploadBlindCopy"),
  replaceBlindCopy: async () => notImplemented("replaceBlindCopy"),
  runExtraction: async () => notImplemented("runExtraction"),
  getExtraction: async () => notImplemented("getExtraction"),
  updateMetadata: async () => notImplemented("updateMetadata"),
  updateAuthors: async () => notImplemented("updateAuthors"),
  submit: async () => notImplemented("submit"),
  getFeedback: async () => notImplemented("getFeedback"),
  resubmitRevision: async () => notImplemented("resubmitRevision"),

  listAssignments: async () => notImplemented("listAssignments"),
  getAssignment: async () => notImplemented("getAssignment"),
  respondToInvitation: async () => notImplemented("respondToInvitation"),
  requestDueDateExtension: async () => notImplemented("requestDueDateExtension"),
  reportConflict: async () => notImplemented("reportConflict"),
  getReview: async () => notImplemented("getReview"),
  saveReviewDraft: async () => notImplemented("saveReviewDraft"),
  submitReview: async () => notImplemented("submitReview"),

  listPipeline: async () => notImplemented("listPipeline"),
  getEditorDashboardStats: async () => notImplemented("getEditorDashboardStats"),
  getAttentionList: async () => notImplemented("getAttentionList"),
  getEditorActivity: async () => notImplemented("getEditorActivity"),
  listEditorSubmissions: async () => notImplemented("listEditorSubmissions"),
  getSubmissionAdmin: async () => notImplemented("getSubmissionAdmin"),
  verifyBlindCopy: async () => notImplemented("verifyBlindCopy"),
  rejectBlindCopy: async () => notImplemented("rejectBlindCopy"),
  deskReject: async () => notImplemented("deskReject"),
  startReview: async () => notImplemented("startReview"),
  listReviewerCandidates: async () => notImplemented("listReviewerCandidates"),
  assignReviewer: async () => notImplemented("assignReviewer"),
  sendReminder: async () => notImplemented("sendReminder"),
  extendDeadline: async () => notImplemented("extendDeadline"),
  removeAssignment: async () => notImplemented("removeAssignment"),
  getReviews: async () => notImplemented("getReviews"),
  getEditorReviews: async () => notImplemented("getEditorReviews"),
  decide: async () => notImplemented("decide"),
  addEditorNote: async () => notImplemented("addEditorNote"),
  getEditorNotes: async () => notImplemented("getEditorNotes"),
  deleteEditorNote: async () => notImplemented("deleteEditorNote"),

  listIssuesAdmin: async () => notImplemented("listIssuesAdmin"),
  createIssue: async () => notImplemented("createIssue"),
  addToIssue: async () => notImplemented("addToIssue"),
  removeFromIssue: async () => notImplemented("removeFromIssue"),
  reorderIssue: async () => notImplemented("reorderIssue"),
  publishIssue: async () => notImplemented("publishIssue"),
  getPublishChecklist: async () => notImplemented("getPublishChecklist"),
  updateArticleMetadata: async () => notImplemented("updateArticleMetadata"),

  getAdminStats: async () => notImplemented("getAdminStats"),
  listUsers: async () => notImplemented("listUsers"),
  setUserRole: async () => notImplemented("setUserRole"),
  inviteUser: async () => notImplemented("inviteUser"),
  deactivateUser: async () => notImplemented("deactivateUser"),
  reactivateUser: async () => notImplemented("reactivateUser"),
  getUserActivity: async () => notImplemented("getUserActivity"),
  getSettings: async () => notImplemented("getSettings"),
  updateSettings: async () => notImplemented("updateSettings"),
  getAuditLog: async () => notImplemented("getAuditLog"),
  getEmailTemplates: async () => notImplemented("getEmailTemplates"),
  updateEmailTemplate: async () => notImplemented("updateEmailTemplate"),
  resetDemoData: async () => notImplemented("resetDemoData"),
};
