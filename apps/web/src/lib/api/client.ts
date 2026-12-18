import type {
  ActivityEvent,
  AdminStats,
  Article,
  AuditEntry,
  Author,
  AuthorFeedbackView,
  ChecklistItem,
  ConflictReport,
  DueDateExtensionRequest,
  EditorDashboardStats,
  EditorNote,
  EditorReviewView,
  EditorSubmissionView,
  EmailTemplate,
  ExtractionResult,
  Issue,
  JournalSettings,
  Keywords,
  Locale,
  MultilingualText,
  NeedsAttentionItem,
  Notification,
  Recommendation,
  Review,
  ReviewAssignment,
  ReviewScores,
  ReviewerCandidate,
  ReviewerSubmissionView,
  Role,
  Submission,
  User,
  UserActivity,
  UserProfileUpdate,
} from "@/lib/domain/types";

export type {
  ActivityEvent,
  AdminStats,
  AuditEntry,
  ChecklistItem,
  ConflictReport,
  DueDateExtensionRequest,
  EditorDashboardStats,
  EditorNote,
  EditorReviewView,
  EditorSubmissionView,
  EmailTemplate,
  ExtractionResult,
  JournalSettings,
  NeedsAttentionItem,
  Notification,
  ReviewerCandidate,
  UserActivity,
  UserProfileUpdate,
};

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number = 400,
    public code: string = "BAD_REQUEST",
    public details?: unknown,
    public requestId?: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export class NotAvailableYetError extends ApiError {
  constructor(public operationName: string) {
    super(
      `Operation "${operationName}" is not available yet in live mode.`,
      501,
      "NOT_AVAILABLE_YET"
    );
    this.name = "NotAvailableYetError";
  }
}

export { NotAvailableYetError as NotAvailableYet };

export interface UploadFileOptions {
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

export interface SubmitOptions {
  responseToReviewers?: string;
}

export interface FileDownloadUrlResult {
  url: string;
  expiresIn: number;
}

export interface ArticleFilters {
  language?: Locale;
  year?: number;
  issueId?: string;
}

export interface SearchParams {
  query?: string;
  language?: Locale;
  year?: number;
  issueId?: string;
}

export interface SignInCredentials {
  email?: string;
  password?: string;
  persona?: Role; // Mock preview mode shortcut
}

export interface CreateDraftPayload {
  manuscriptLanguage: Locale;
  title: MultilingualText;
}

export interface ApiClient {
  // ── Public Site Operations ───────────────────────────────────────────────────
  listIssues(): Promise<Issue[]>;
  getIssue(id: string): Promise<Issue | null>;
  listArticles(filters?: ArticleFilters): Promise<Article[]>;
  getArticle(id: string): Promise<Article | null>;
  searchArticles(params: SearchParams): Promise<Article[]>;

  // ── Authentication, Session & User Profile ──────────────────────────────────
  signIn(credentials: SignInCredentials): Promise<User>;
  signOut(): Promise<void>;
  getSession(): Promise<User | null>;
  getCurrentUser?(): Promise<User | null>;
  register(payload: {
    fullName: string;
    email: string;
    password?: string;
    preferredLocale?: Locale;
    affiliation?: string;
  }): Promise<User>;
  requestPasswordReset?(email: string): Promise<void>;
  resetPassword?(newPassword: string): Promise<void>;
  updateProfile(userId: string, payload: UserProfileUpdate): Promise<User>;
  changePassword(userId: string, payload: { currentPassword?: string; newPassword?: string }): Promise<void>;
  getNotifications(): Promise<Notification[]>;
  markNotificationAsRead(id: string): Promise<void>;
  markAllNotificationsAsRead(): Promise<void>;

  // ── Author Portal Operations ─────────────────────────────────────────────────
  listMySubmissions(filters?: { status?: string; limit?: number; offset?: number }): Promise<Submission[]>;
  createDraft(payload: CreateDraftPayload): Promise<Submission>;
  saveDraft(submissionId: string, payload: Partial<Submission>): Promise<Submission>;
  deleteDraft(submissionId: string): Promise<void>;
  getSubmission(id: string): Promise<Submission | null>;
  uploadManuscript(
    submissionId: string,
    file: File | { name: string; size: number },
    options?: UploadFileOptions
  ): Promise<Submission>;
  uploadBlindCopy(
    submissionId: string,
    file: File | { name: string; size: number },
    options?: UploadFileOptions
  ): Promise<Submission>;
  replaceBlindCopy(
    submissionId: string,
    file: File | { name: string; size: number },
    options?: UploadFileOptions
  ): Promise<Submission>;
  getFileUrl(
    submissionId: string,
    kind: "manuscript" | "blind-copy",
    round?: number
  ): Promise<FileDownloadUrlResult>;
  runExtraction(submissionId: string): Promise<ExtractionResult>;
  getExtraction(submissionId: string): Promise<ExtractionResult>;
  updateMetadata(
    submissionId: string,
    metadata: {
      title?: MultilingualText;
      abstract?: MultilingualText;
      keywords?: Keywords;
      manuscriptLanguage?: Locale;
    }
  ): Promise<Submission>;
  updateAuthors(submissionId: string, authors: Author[]): Promise<Submission>;
  submit(submissionId: string, options?: SubmitOptions): Promise<Submission>;
  getFeedback(submissionId: string): Promise<AuthorFeedbackView | null>;
  resubmitRevision(submissionId: string, responseToReviewers: string): Promise<Submission>;

  // ── Reviewer Portal Operations ───────────────────────────────────────────────
  listAssignments(): Promise<ReviewerSubmissionView[]>;
  getAssignment(assignmentId: string): Promise<ReviewerSubmissionView | null>;
  /** Signed URL of the verified blind copy for an accepted assignment (live mode). */
  getAssignmentFileUrl?(assignmentId: string): Promise<FileDownloadUrlResult>;
  respondToInvitation(assignmentId: string, accept: boolean, declineReason?: string): Promise<ReviewAssignment>;
  requestDueDateExtension(assignmentId: string, payload: { proposedDate: string; reason: string }): Promise<DueDateExtensionRequest>;
  reportConflict(assignmentId: string, reason: string): Promise<ConflictReport>;
  getReview(assignmentId: string): Promise<Review | null>;
  saveReviewDraft(
    assignmentId: string,
    draft: {
      scores?: Partial<ReviewScores>;
      recommendation?: Recommendation;
      commentsToAuthor?: string;
      confidentialCommentsToEditor?: string;
    }
  ): Promise<Review>;
  submitReview(
    assignmentId: string,
    review: {
      scores: ReviewScores;
      recommendation: Recommendation;
      commentsToAuthor: string;
      confidentialCommentsToEditor: string;
    }
  ): Promise<Review>;

  // ── Editor Portal Operations ─────────────────────────────────────────────────
  getEditorDashboardStats(): Promise<EditorDashboardStats>;
  getAttentionList(): Promise<NeedsAttentionItem[]>;
  getEditorActivity(): Promise<ActivityEvent[]>;
  listPipeline(): Promise<Submission[]>;
  listEditorSubmissions(filters?: { status?: string; search?: string }): Promise<EditorSubmissionView[]>;
  getSubmissionAdmin(id: string): Promise<Submission | null>;
  verifyBlindCopy(submissionId: string, round: number): Promise<Submission>;
  rejectBlindCopy(submissionId: string, round: number, note: string): Promise<Submission>;
  deskReject(submissionId: string, reason: string): Promise<Submission>;
  startReview(submissionId: string): Promise<Submission>;
  listReviewerCandidates(submissionId?: string): Promise<ReviewerCandidate[]>;
  assignReviewer(submissionId: string, round: number, reviewerId: string): Promise<ReviewAssignment>;
  sendReminder(assignmentId: string): Promise<void>;
  extendDeadline(assignmentId: string, newDate: string): Promise<ReviewAssignment>;
  removeAssignment(assignmentId: string): Promise<void>;
  getReviews(submissionId: string, round?: number): Promise<Review[]>;
  getEditorReviews(submissionId: string, round?: number): Promise<EditorReviewView[]>;
  decide(
    submissionId: string,
    decision: "accepted" | "revisions_requested" | "rejected",
    decisionNote: string
  ): Promise<Submission>;
  addEditorNote(submissionId: string, content: string): Promise<EditorNote>;
  getEditorNotes(submissionId: string): Promise<EditorNote[]>;
  deleteEditorNote(noteId: string): Promise<void>;

  // ── Issues & Publishing ──────────────────────────────────────────────────────
  listIssuesAdmin(): Promise<Issue[]>;
  createIssue(payload: { volume: number; number: number; year: number; title?: MultilingualText }): Promise<Issue>;
  addToIssue(issueId: string, submissionId: string): Promise<void>;
  removeFromIssue(issueId: string, submissionId: string): Promise<void>;
  reorderIssue(issueId: string, orderedArticleIds: string[]): Promise<void>;
  publishIssue(issueId: string): Promise<Issue>;
  getPublishChecklist(issueId: string): Promise<ChecklistItem[]>;
  updateArticleMetadata(issueId: string, articleId: string, metadata: { doi?: string; order?: number }): Promise<void>;

  // ── Admin Operations ─────────────────────────────────────────────────────────
  getAdminStats(): Promise<AdminStats>;
  listUsers(): Promise<User[]>;
  setUserRole(userId: string, role: Role): Promise<User>;
  inviteUser(payload: { email: string; fullName: string; role: Role }): Promise<User>;
  deactivateUser(userId: string): Promise<void>;
  reactivateUser(userId: string): Promise<void>;
  getUserActivity(userId: string): Promise<UserActivity>;
  getSettings(): Promise<JournalSettings>;
  updateSettings(settings: Partial<JournalSettings>): Promise<JournalSettings>;
  getAuditLog(filters?: { actorId?: string; action?: string }): Promise<AuditEntry[]>;
  getEmailTemplates(): Promise<EmailTemplate[]>;
  updateEmailTemplate(id: string, payload: Partial<EmailTemplate>): Promise<EmailTemplate>;
  resetDemoData(): Promise<void>;
}
