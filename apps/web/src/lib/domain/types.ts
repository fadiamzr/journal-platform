export type Role = "author" | "reviewer" | "editor" | "admin";

export type Locale = "en" | "fr" | "ar";

export type SubmissionStatus =
  | "draft"
  | "submitted"
  | "in_review"
  | "revisions_requested"
  | "accepted"
  | "rejected"
  | "published";

export type ExtractionStatus = "not_started" | "pending" | "succeeded" | "failed";

export type AssignmentStatus = "invited" | "accepted" | "declined" | "completed";

export type Recommendation = "accept" | "minor_revisions" | "major_revisions" | "reject";

export type MultilingualText = Partial<Record<Locale, string>>;

export type Keywords = Partial<Record<Locale, string[]>>;

export interface Author {
  fullName: string;
  affiliations: string[];
  email?: string;
  orcid?: string;
  isCorresponding?: boolean;
}

export interface BlindCopyWarning {
  type: string;
  page: number;
}

export interface SubmissionVersion {
  round: number;
  hasManuscript: boolean;
  hasBlindCopy: boolean;
  blindCopyVerified: boolean;
  blindCopyReviewNote?: string;
  sizeBytes?: number;
  responseToReviewers?: string;
  createdAt?: string;
}

export interface StatusEvent {
  from: SubmissionStatus | null;
  to: SubmissionStatus;
  at: string;
}

export interface Submission {
  id: string;
  authorId: string;
  status: SubmissionStatus;
  manuscriptLanguage: Locale;
  title: MultilingualText;
  abstract: MultilingualText;
  keywords: Keywords;
  authors: Author[];
  currentRound: number;
  versions?: SubmissionVersion[];
  extractionStatus: ExtractionStatus;
  extractionError?: string;
  decisionNote?: string;
  createdAt: string;
  updatedAt?: string;
  submittedAt?: string;
  decidedAt?: string;
  publishedAt?: string;
  issueId?: string;
  articleOrder?: number;
  doi?: string;
  history?: StatusEvent[];
  declarations?: SubmissionDeclarations;
  coverLetter?: string;
  suggestedReviewers?: string;
  excludedReviewers?: string;
  blindCopyWarnings?: Array<string | BlindCopyWarning>;
  step?: number;
}

export interface SubmissionDeclarations {
  originalWork: boolean;
  notUnderConsideration: boolean;
  ethicalCompliance: boolean;
  licenseAgreement: boolean;
  conflictOfInterest: boolean;
}

export interface JournalSettings {
  journalName: string;
  issnPrint: string;
  issnOnline: string;
  publisherName: string;
  contactEmail: string;
  allowOpenSubmissions: boolean;
  defaultRoundDurationDays?: number;
  blindMode?: "double_blind";
  requiredReviewsPerRound?: number;
  doiPrefix?: string;
}

export interface ExtractionResult {
  status: "not_started" | "pending" | "succeeded" | "failed";
  title?: MultilingualText;
  abstract?: MultilingualText;
  keywords?: Keywords;
  authors?: Author[];
  error?: string;
  data?: {
    title?: string;
    abstract?: string;
    keywords?: string[];
    authors?: Author[];
  };
}

export interface ReviewAssignment {
  id: string;
  submissionId: string;
  round: number;
  reviewerId: string;
  status: AssignmentStatus;
  dueAt: string;
  invitedAt: string;
}

export interface ReviewScores {
  originality: number; // 1-5
  methodology: number; // 1-5
  clarity: number; // 1-5
  significance: number; // 1-5
  relevance: number; // 1-5
}

export interface Review {
  assignmentId: string;
  scores: ReviewScores;
  recommendation: Recommendation;
  commentsToAuthor: string;
  confidentialCommentsToEditor: string;
  submittedAt?: string;
  isDraft?: boolean;
}

export type IssueStatus = "draft" | "published";

export interface Issue {
  id: string;
  volume: number;
  number: number;
  year: number;
  title?: MultilingualText;
  status: IssueStatus;
  publishedAt?: string;
  articles?: Article[];
  articleCount?: number;
}

/**
 * Public view of a published submission.
 */
export interface Article {
  id: string;
  submissionId: string;
  issueId?: string;
  doi?: string;
  title: MultilingualText;
  abstract: MultilingualText;
  keywords: Keywords;
  manuscriptLanguage: Locale;
  authors: Author[];
  publishedAt: string;
  volume?: number;
  number?: number;
  year?: number;
  pdfUrl: string;
  order?: number;
}

export interface NotificationPreferences {
  emailSubmissions?: boolean;
  emailReviews?: boolean;
  emailDecisions?: boolean;
  submissions?: boolean;
  reviews?: boolean;
  decisions?: boolean;
}

export interface UserProfileUpdate {
  fullName?: string;
  affiliation?: string;
  orcid?: string;
  preferredLocale?: Locale;
  notificationPreferences?: NotificationPreferences;
}

export interface User {
  id: string;
  fullName: string;
  email: string;
  role: Role | null;
  preferredLocale: Locale;
  affiliation?: string;
  orcid?: string;
  notificationPreferences?: NotificationPreferences;
  status?: "active" | "deactivated";
  lastActiveAt?: string;
  emailConfirmed?: boolean;
}

export interface Notification {
  id: string;
  userId: string;
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
  link?: string;
  type?: "submission" | "review" | "system";
  /** Live mode: stable event key, translated via notificationEvents.<event>. */
  event?: string;
}

export interface DueDateExtensionRequest {
  assignmentId: string;
  proposedDate: string;
  reason: string;
  requestedAt: string;
}

export interface ConflictReport {
  assignmentId: string;
  reason: string;
  reportedAt: string;
}

/* ─────────────────────────────────────────────────────────────────────────────
   DOUBLE-BLIND SEPARATION TYPES
   Enforce double-blind privacy at compile-time:
   • Reviewers NEVER receive author identity (no author fields).
   • Authors NEVER receive reviewer identity or confidential editor comments.
────────────────────────────────────────────────────────────────────────────── */

export interface ReviewerSubmissionView {
  assignmentId: string;
  submissionId: string;
  round: number;
  assignmentStatus: AssignmentStatus;
  dueAt: string;
  manuscriptLanguage: Locale;
  title: MultilingualText;
  abstract: MultilingualText;
  keywords: Keywords;
  anonymizedPath?: string;
  blindCopyVerified: boolean;
  // STRICT DOUBLE-BLIND: NO authorId, NO authors list, NO manuscript_path
}

export interface AnonymousReviewFeedbackItem {
  round: number;
  reviewerLabel: string; // "Reviewer 1", "Reviewer 2" (deterministic anonymous label)
  recommendation: Recommendation;
  scores: ReviewScores;
  commentsToAuthor: string;
  submittedAt: string;
  // STRICT DOUBLE-BLIND: NO reviewerId, NO reviewer name, NO confidentialCommentsToEditor
}

export interface AuthorFeedbackView {
  submissionId: string;
  currentRound: number;
  status: SubmissionStatus;
  decisionNote?: string;
  reviews: AnonymousReviewFeedbackItem[];
}

/* ─────────────────────────────────────────────────────────────────────────────
   EDITOR-PORTAL TYPES
   Full author-visible views (editors can see everything)
────────────────────────────────────────────────────────────────────────────── */

export interface EditorSubmissionView extends Submission {
  assignmentCount: number;
  completedReviewCount: number;
  pendingReviewCount: number;
  daysInCurrentStatus: number;
  isOverdue: boolean;
  /** True when the viewing editor/admin authored this submission (conflict of interest). */
  isOwnSubmission?: boolean;
}

export interface EditorDashboardStats {
  totalSubmissions: number;
  awaitingBlindCopy: number;
  readyToStartReview: number;
  inReview: number;
  awaitingDecision: number;
  accepted: number;
  revisionsRequested: number;
  medianDaysToDecision: number;
  byStatus: Record<SubmissionStatus, number>;
}

export interface NeedsAttentionItem {
  submissionId: string;
  title: MultilingualText;
  status: SubmissionStatus;
  daysWaiting: number;
  reason: string;
  urgency: "high" | "medium" | "low";
}

export interface ActivityEvent {
  id: string;
  at: string;
  submissionId?: string;
  submissionTitle?: MultilingualText;
  event: string;
  actor?: string;
  meta?: string;
}

export interface EditorNote {
  id: string;
  submissionId: string;
  authorId: string;
  authorName: string;
  content: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ReviewerCandidate extends User {
  activeAssignments: number;
  completedReviews: number;
  hasConflict: boolean;
  conflictReason?: string;
}

export interface EditorReviewView extends Review {
  reviewerName: string;
  reviewerAffiliation?: string;
  assignmentStatus: AssignmentStatus;
  dueAt: string;
  round: number;
  reviewerId?: string;
  invitedAt?: string;
  declineReason?: string;
  pendingExtension?: { proposedDate: string; reason: string };
  conflictReported?: boolean;
  lastReminderAt?: string;
}

/* ─────────────────────────────────────────────────────────────────────────────
   ADMIN-PORTAL TYPES
────────────────────────────────────────────────────────────────────────────── */

export interface AdminStats {
  totalUsers: number;
  totalSubmissions: number;
  totalArticles: number;
  totalIssues: number;
  usersThisMonth: number;
  submissionsThisMonth: number;
}

export interface AuditEntry {
  id: string;
  at: string;
  actorId: string;
  actorName: string;
  action: string;
  target?: string;
  targetId?: string;
  details?: string;
}

export interface UserActivity {
  userId: string;
  submissions: number;
  reviews: number;
  lastSeen?: string;
}

export interface EmailTemplate {
  id: string;
  key: string;
  subject: string;
  body: string;
  mergeFields: string[];
}

export type ChecklistItemStatus = "ok" | "warning" | "error";

export interface ChecklistItem {
  id: string;
  label: string;
  status: ChecklistItemStatus;
  fixHref?: string;
  detail?: string;
}
