/**
 * JSON adapters for Packages 1-4 (reviewer, editor, issues/public, admin).
 * Backend shapes mirror apps/api/app/schemas/{reviewer,editor,issues,admin}.py.
 */
import type {
  ActivityEvent,
  AdminStats,
  Article,
  AssignmentStatus,
  AuditEntry,
  AuthorFeedbackView,
  ChecklistItem,
  EditorDashboardStats,
  EditorNote,
  EditorReviewView,
  EditorSubmissionView,
  EmailTemplate,
  Issue,
  JournalSettings,
  NeedsAttentionItem,
  Notification,
  Recommendation,
  Review,
  ReviewAssignment,
  ReviewerCandidate,
  ReviewerSubmissionView,
  ReviewScores,
  Role,
  SubmissionStatus,
  User,
  UserActivity,
} from "@/lib/domain/types";
import {
  adaptAuthorFromBackend,
  normalizeKeywords,
  normalizeLocale,
  normalizeMultilingualText,
  normalizeSubmissionStatus,
  normalizeExtractionStatus,
  type BackendAuthor,
} from "./adapters";

type I18n = Record<string, string | null | undefined> | null | undefined;
type I18nList = Record<string, string[] | null | undefined> | null | undefined;

const ASSIGNMENT_STATUSES: AssignmentStatus[] = ["invited", "accepted", "declined", "completed"];
const RECOMMENDATIONS: Recommendation[] = [
  "accept",
  "minor_revisions",
  "major_revisions",
  "reject",
];
const ROLES: Role[] = ["author", "reviewer", "editor", "admin"];

function assignmentStatus(raw: unknown): AssignmentStatus {
  return ASSIGNMENT_STATUSES.includes(raw as AssignmentStatus)
    ? (raw as AssignmentStatus)
    : "invited";
}

function recommendation(raw: unknown): Recommendation {
  return RECOMMENDATIONS.includes(raw as Recommendation) ? (raw as Recommendation) : "accept";
}

function role(raw: unknown): Role | null {
  return ROLES.includes(raw as Role) ? (raw as Role) : null;
}

/* ── Reviewer ─────────────────────────────────────────────────────────────── */

export interface BackendReviewerAssignment {
  assignment_id: string;
  submission_id: string;
  round: number;
  assignment_status: string;
  due_at?: string | null;
  manuscript_language: string;
  title?: I18n;
  abstract?: I18n;
  keywords?: I18nList;
  blind_copy_available: boolean;
}

export function adaptReviewerAssignment(raw: BackendReviewerAssignment): ReviewerSubmissionView {
  return {
    assignmentId: raw.assignment_id,
    submissionId: raw.submission_id,
    round: raw.round,
    assignmentStatus: assignmentStatus(raw.assignment_status),
    dueAt: raw.due_at ?? "",
    manuscriptLanguage: normalizeLocale(raw.manuscript_language),
    title: normalizeMultilingualText(raw.title),
    abstract: normalizeMultilingualText(raw.abstract),
    keywords: normalizeKeywords(raw.keywords),
    blindCopyVerified: Boolean(raw.blind_copy_available),
  };
}

export interface BackendScores {
  originality?: number | null;
  methodology?: number | null;
  clarity?: number | null;
  significance?: number | null;
  relevance?: number | null;
}

function scores(raw: BackendScores | Record<string, number | null> | undefined): ReviewScores {
  const s = (raw ?? {}) as BackendScores;
  return {
    originality: s.originality ?? 0,
    methodology: s.methodology ?? 0,
    clarity: s.clarity ?? 0,
    significance: s.significance ?? 0,
    relevance: s.relevance ?? 0,
  };
}

/** Only the filled-in (1-5) scores, for draft saves. */
export function partialScoresToBackend(s: Partial<ReviewScores> | undefined): BackendScores {
  const out: BackendScores = {};
  for (const key of ["originality", "methodology", "clarity", "significance", "relevance"] as const) {
    const v = s?.[key];
    if (typeof v === "number" && v >= 1 && v <= 5) out[key] = v;
  }
  return out;
}

export interface BackendReview {
  assignment_id: string;
  scores: BackendScores;
  recommendation?: string | null;
  comments_to_author?: string;
  confidential_comments_to_editor?: string;
  submitted_at?: string | null;
  is_draft: boolean;
}

export function adaptReview(raw: BackendReview): Review {
  return {
    assignmentId: raw.assignment_id,
    scores: scores(raw.scores),
    recommendation: recommendation(raw.recommendation),
    commentsToAuthor: raw.comments_to_author ?? "",
    confidentialCommentsToEditor: raw.confidential_comments_to_editor ?? "",
    submittedAt: raw.submitted_at ?? undefined,
    isDraft: raw.is_draft,
  };
}

export interface BackendAssignment {
  id: string;
  submission_id: string;
  round: number;
  reviewer_id?: string;
  status: string;
  due_at?: string | null;
  invited_at?: string | null;
}

export function adaptAssignment(raw: BackendAssignment): ReviewAssignment {
  return {
    id: raw.id,
    submissionId: raw.submission_id,
    round: raw.round,
    reviewerId: raw.reviewer_id ?? "",
    status: assignmentStatus(raw.status),
    dueAt: raw.due_at ?? "",
    invitedAt: raw.invited_at ?? "",
  };
}

/* ── Notifications ────────────────────────────────────────────────────────── */

export interface BackendNotification {
  id: string;
  kind: string;
  event: string;
  link?: string | null;
  read: boolean;
  created_at: string;
}

/**
 * `title`/`message` carry the event key; the UI translates `notificationEvents.<event>`.
 */
export function adaptNotification(raw: BackendNotification, userId: string): Notification {
  const type = raw.kind === "review" || raw.kind === "submission" ? raw.kind : "system";
  return {
    id: raw.id,
    userId,
    event: raw.event,
    title: raw.event,
    message: raw.event,
    createdAt: raw.created_at,
    read: raw.read,
    link: raw.link ?? undefined,
    type,
  };
}

/* ── Editor ───────────────────────────────────────────────────────────────── */

export interface BackendEditorSubmission {
  id: string;
  author_id?: string | null;
  status: string;
  manuscript_language: string;
  title?: I18n;
  abstract?: I18n;
  keywords?: I18nList;
  current_round: number;
  extraction_status?: string;
  authors?: BackendAuthor[];
  decision_note?: string | null;
  submitted_at?: string | null;
  decided_at?: string | null;
  published_at?: string | null;
  issue_id?: string | null;
  article_order?: number | null;
  doi?: string | null;
  created_at: string;
  updated_at?: string;
  has_blind_copy: boolean;
  blind_copy_verified: boolean;
  assignment_count: number;
  completed_review_count: number;
  pending_review_count: number;
  days_in_current_status: number;
  is_overdue: boolean;
  is_own_submission: boolean;
}

export function adaptEditorSubmission(raw: BackendEditorSubmission): EditorSubmissionView {
  return {
    id: raw.id,
    authorId: raw.author_id ?? "",
    status: normalizeSubmissionStatus(raw.status),
    manuscriptLanguage: normalizeLocale(raw.manuscript_language),
    title: normalizeMultilingualText(raw.title),
    abstract: normalizeMultilingualText(raw.abstract),
    keywords: normalizeKeywords(raw.keywords),
    authors: (raw.authors ?? []).map(adaptAuthorFromBackend),
    currentRound: raw.current_round ?? 1,
    versions: [
      {
        round: raw.current_round ?? 1,
        hasManuscript: true,
        hasBlindCopy: raw.has_blind_copy,
        blindCopyVerified: raw.blind_copy_verified,
      },
    ],
    extractionStatus: normalizeExtractionStatus(raw.extraction_status),
    decisionNote: raw.decision_note ?? undefined,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
    submittedAt: raw.submitted_at ?? undefined,
    decidedAt: raw.decided_at ?? undefined,
    publishedAt: raw.published_at ?? undefined,
    issueId: raw.issue_id ?? undefined,
    articleOrder: raw.article_order ?? undefined,
    doi: raw.doi ?? undefined,
    assignmentCount: raw.assignment_count,
    completedReviewCount: raw.completed_review_count,
    pendingReviewCount: raw.pending_review_count,
    daysInCurrentStatus: raw.days_in_current_status,
    isOverdue: raw.is_overdue,
    isOwnSubmission: raw.is_own_submission,
  };
}

export interface BackendDashboardStats {
  total_submissions: number;
  awaiting_blind_copy: number;
  ready_to_start_review: number;
  in_review: number;
  awaiting_decision: number;
  accepted: number;
  revisions_requested: number;
  median_days_to_decision: number;
  by_status: Record<string, number>;
}

export function adaptDashboardStats(raw: BackendDashboardStats): EditorDashboardStats {
  const byStatus = {} as Record<SubmissionStatus, number>;
  for (const s of [
    "draft",
    "submitted",
    "in_review",
    "revisions_requested",
    "accepted",
    "rejected",
    "published",
  ] as SubmissionStatus[]) {
    byStatus[s] = raw.by_status?.[s] ?? 0;
  }
  return {
    totalSubmissions: raw.total_submissions,
    awaitingBlindCopy: raw.awaiting_blind_copy,
    readyToStartReview: raw.ready_to_start_review,
    inReview: raw.in_review,
    awaitingDecision: raw.awaiting_decision,
    accepted: raw.accepted,
    revisionsRequested: raw.revisions_requested,
    medianDaysToDecision: raw.median_days_to_decision,
    byStatus,
  };
}

export interface BackendAttentionItem {
  submission_id: string;
  title?: I18n;
  status: string;
  days_waiting: number;
  reason: string;
  urgency: "high" | "medium" | "low";
}

/** `reason` is a key; AttentionList translates `editorDashboard.attentionReasons.<key>`. */
export function adaptAttentionItem(raw: BackendAttentionItem): NeedsAttentionItem {
  return {
    submissionId: raw.submission_id,
    title: normalizeMultilingualText(raw.title),
    status: normalizeSubmissionStatus(raw.status),
    daysWaiting: raw.days_waiting,
    reason: raw.reason,
    urgency: raw.urgency,
  };
}

export interface BackendActivity {
  id: string;
  at: string;
  submission_id: string;
  submission_title?: I18n;
  event: string;
  actor?: string | null;
}

export function adaptActivity(raw: BackendActivity): ActivityEvent {
  return {
    id: raw.id,
    at: raw.at,
    submissionId: raw.submission_id,
    submissionTitle: normalizeMultilingualText(raw.submission_title),
    event: raw.event,
    actor: raw.actor ?? undefined,
  };
}

export interface BackendCandidate {
  id: string;
  full_name: string;
  email?: string | null;
  role?: string | null;
  affiliation?: string | null;
  orcid?: string | null;
  preferred_locale?: string;
  active_assignments: number;
  completed_reviews: number;
  has_conflict: boolean;
  conflict_reason?: string | null;
}

export function adaptCandidate(raw: BackendCandidate): ReviewerCandidate {
  return {
    id: raw.id,
    fullName: raw.full_name,
    email: raw.email ?? "",
    role: role(raw.role),
    preferredLocale: normalizeLocale(raw.preferred_locale),
    affiliation: raw.affiliation ?? undefined,
    orcid: raw.orcid ?? undefined,
    activeAssignments: raw.active_assignments,
    completedReviews: raw.completed_reviews,
    hasConflict: raw.has_conflict,
    conflictReason: raw.conflict_reason ?? undefined,
  };
}

export interface BackendEditorReview {
  assignment_id: string;
  reviewer_id: string;
  reviewer_name: string;
  reviewer_affiliation?: string | null;
  assignment_status: string;
  round: number;
  due_at?: string | null;
  invited_at?: string | null;
  decline_reason?: string | null;
  scores: Record<string, number | null>;
  recommendation?: string | null;
  comments_to_author: string;
  confidential_comments_to_editor: string;
  submitted_at?: string | null;
  is_draft: boolean;
  pending_extension?: { proposed_date: string; reason: string; requested_at?: string } | null;
  conflict_reported: boolean;
  last_reminder_at?: string | null;
}

export function adaptEditorReview(raw: BackendEditorReview): EditorReviewView {
  return {
    assignmentId: raw.assignment_id,
    reviewerId: raw.reviewer_id,
    scores: scores(raw.scores),
    recommendation: recommendation(raw.recommendation),
    commentsToAuthor: raw.comments_to_author,
    confidentialCommentsToEditor: raw.confidential_comments_to_editor,
    submittedAt: raw.submitted_at ?? undefined,
    isDraft: raw.is_draft,
    reviewerName: raw.reviewer_name,
    reviewerAffiliation: raw.reviewer_affiliation ?? undefined,
    assignmentStatus: assignmentStatus(raw.assignment_status),
    dueAt: raw.due_at ?? "",
    round: raw.round,
    invitedAt: raw.invited_at ?? undefined,
    declineReason: raw.decline_reason ?? undefined,
    pendingExtension: raw.pending_extension
      ? {
          proposedDate: raw.pending_extension.proposed_date,
          reason: raw.pending_extension.reason,
        }
      : undefined,
    conflictReported: raw.conflict_reported,
    lastReminderAt: raw.last_reminder_at ?? undefined,
  };
}

export interface BackendNote {
  id: string;
  submission_id: string;
  author_id: string;
  author_name: string;
  content: string;
  created_at: string;
}

export function adaptNote(raw: BackendNote): EditorNote {
  return {
    id: raw.id,
    submissionId: raw.submission_id,
    authorId: raw.author_id,
    authorName: raw.author_name,
    content: raw.content,
    createdAt: raw.created_at,
  };
}

export interface BackendFeedback {
  submission_id: string;
  current_round: number;
  status: string;
  decision_note?: string | null;
  reviews: Array<{
    round: number;
    reviewer_label: string;
    recommendation?: string | null;
    scores: Record<string, number | null>;
    comments_to_author: string;
  }>;
}

export function adaptFeedback(raw: BackendFeedback): AuthorFeedbackView {
  return {
    submissionId: raw.submission_id,
    currentRound: raw.current_round,
    status: normalizeSubmissionStatus(raw.status),
    decisionNote: raw.decision_note ?? undefined,
    reviews: raw.reviews.map((r) => ({
      round: r.round,
      reviewerLabel: r.reviewer_label,
      recommendation: recommendation(r.recommendation),
      scores: scores(r.scores),
      commentsToAuthor: r.comments_to_author,
      submittedAt: "",
    })),
  };
}

/* ── Issues & public catalog ──────────────────────────────────────────────── */

export interface BackendArticle {
  id: string;
  issue_id?: string | null;
  status?: string | null;
  doi?: string | null;
  title?: I18n;
  abstract?: I18n;
  keywords?: I18nList;
  manuscript_language?: string;
  authors?: BackendAuthor[];
  published_at?: string | null;
  volume?: number | null;
  number?: number | null;
  year?: number | null;
  order?: number | null;
  pdf_url?: string | null;
}

export function adaptArticle(raw: BackendArticle): Article {
  return {
    id: raw.id,
    submissionId: raw.id,
    issueId: raw.issue_id ?? undefined,
    doi: raw.doi ?? undefined,
    title: normalizeMultilingualText(raw.title),
    abstract: normalizeMultilingualText(raw.abstract),
    keywords: normalizeKeywords(raw.keywords),
    manuscriptLanguage: normalizeLocale(raw.manuscript_language),
    authors: (raw.authors ?? []).map(adaptAuthorFromBackend),
    publishedAt: raw.published_at ?? "",
    volume: raw.volume ?? undefined,
    number: raw.number ?? undefined,
    year: raw.year ?? undefined,
    pdfUrl: raw.pdf_url ?? "",
    order: raw.order ?? undefined,
  };
}

export interface BackendIssue {
  id: string;
  volume: number;
  number: number;
  year: number;
  title?: I18n;
  status: "draft" | "published";
  published_at?: string | null;
  article_count?: number;
  articles?: BackendArticle[];
}

export function adaptIssue(raw: BackendIssue): Issue {
  return {
    id: raw.id,
    volume: raw.volume,
    number: raw.number,
    year: raw.year,
    title: normalizeMultilingualText(raw.title),
    status: raw.status,
    publishedAt: raw.published_at ?? undefined,
    articles: (raw.articles ?? []).map(adaptArticle),
    articleCount: raw.article_count ?? raw.articles?.length ?? 0,
  };
}

export interface BackendChecklistItem {
  id: string;
  status: "ok" | "warning" | "error";
  detail?: string | null;
}

/** `label` is the check id; PublishChecklist translates `issueBuilder.checks.<id>`. */
export function adaptChecklistItem(raw: BackendChecklistItem): ChecklistItem {
  return {
    id: raw.id,
    label: raw.id,
    status: raw.status,
    detail: raw.detail ?? undefined,
  };
}

/* ── Admin ────────────────────────────────────────────────────────────────── */

export interface BackendAdminStats {
  total_users: number;
  total_submissions: number;
  total_articles: number;
  total_issues: number;
  users_this_month: number;
  submissions_this_month: number;
}

export function adaptAdminStats(raw: BackendAdminStats): AdminStats {
  return {
    totalUsers: raw.total_users,
    totalSubmissions: raw.total_submissions,
    totalArticles: raw.total_articles,
    totalIssues: raw.total_issues,
    usersThisMonth: raw.users_this_month,
    submissionsThisMonth: raw.submissions_this_month,
  };
}

export interface BackendAdminUser {
  id: string;
  full_name: string;
  email?: string | null;
  role?: string | null;
  preferred_locale?: string;
  affiliation?: string | null;
  orcid?: string | null;
  status: "active" | "deactivated";
  last_active_at?: string | null;
  email_confirmed?: boolean;
}

export function adaptAdminUser(raw: BackendAdminUser): User {
  return {
    id: raw.id,
    fullName: raw.full_name,
    email: raw.email ?? "",
    role: role(raw.role),
    preferredLocale: normalizeLocale(raw.preferred_locale),
    affiliation: raw.affiliation ?? undefined,
    orcid: raw.orcid ?? undefined,
    status: raw.status,
    lastActiveAt: raw.last_active_at ?? undefined,
    emailConfirmed: raw.email_confirmed,
  };
}

export interface BackendUserActivity {
  user_id: string;
  submissions: number;
  reviews: number;
  last_seen?: string | null;
}

export function adaptUserActivity(raw: BackendUserActivity): UserActivity {
  return {
    userId: raw.user_id,
    submissions: raw.submissions,
    reviews: raw.reviews,
    lastSeen: raw.last_seen ?? undefined,
  };
}

export interface BackendSettings {
  journal_name: string;
  issn_print: string;
  issn_online: string;
  publisher_name: string;
  contact_email: string;
  allow_open_submissions: boolean;
  default_round_duration_days: number;
  required_reviews_per_round: number;
  doi_prefix: string;
}

export function adaptSettings(raw: BackendSettings): JournalSettings {
  return {
    journalName: raw.journal_name,
    issnPrint: raw.issn_print,
    issnOnline: raw.issn_online,
    publisherName: raw.publisher_name,
    contactEmail: raw.contact_email,
    allowOpenSubmissions: raw.allow_open_submissions,
    defaultRoundDurationDays: raw.default_round_duration_days,
    requiredReviewsPerRound: raw.required_reviews_per_round,
    blindMode: "double_blind",
    doiPrefix: raw.doi_prefix,
  };
}

export function settingsToBackend(s: Partial<JournalSettings>): Partial<BackendSettings> {
  const out: Partial<BackendSettings> = {};
  if (s.journalName !== undefined) out.journal_name = s.journalName;
  if (s.issnPrint !== undefined) out.issn_print = s.issnPrint;
  if (s.issnOnline !== undefined) out.issn_online = s.issnOnline;
  if (s.publisherName !== undefined) out.publisher_name = s.publisherName;
  if (s.contactEmail !== undefined) out.contact_email = s.contactEmail;
  if (s.allowOpenSubmissions !== undefined) out.allow_open_submissions = s.allowOpenSubmissions;
  if (s.defaultRoundDurationDays !== undefined)
    out.default_round_duration_days = s.defaultRoundDurationDays;
  if (s.requiredReviewsPerRound !== undefined)
    out.required_reviews_per_round = s.requiredReviewsPerRound;
  if (s.doiPrefix !== undefined) out.doi_prefix = s.doiPrefix;
  return out;
}

export interface BackendTemplate {
  key: string;
  subject: string;
  body: string;
  merge_fields: string[];
}

export function adaptTemplate(raw: BackendTemplate): EmailTemplate {
  return {
    id: raw.key,
    key: raw.key,
    subject: raw.subject,
    body: raw.body,
    mergeFields: raw.merge_fields,
  };
}

export interface BackendAuditEntry {
  id: string;
  at: string;
  actor_id?: string | null;
  actor_name: string;
  action: string;
  target_type?: string | null;
  target_id?: string | null;
  details?: Record<string, unknown>;
}

export function adaptAuditEntry(raw: BackendAuditEntry): AuditEntry {
  const details = raw.details && Object.keys(raw.details).length > 0
    ? Object.entries(raw.details)
        .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`)
        .join("; ")
    : undefined;
  return {
    id: raw.id,
    at: raw.at,
    actorId: raw.actor_id ?? "",
    actorName: raw.actor_name,
    action: raw.action,
    target: raw.target_type ?? undefined,
    targetId: raw.target_id ?? undefined,
    details,
  };
}
