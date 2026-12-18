import type {
  Author,
  BlindCopyWarning,
  EditorSubmissionView,
  ExtractionResult,
  ExtractionStatus,
  Keywords,
  Locale,
  MultilingualText,
  StatusEvent,
  Submission,
  SubmissionStatus,
  SubmissionVersion,
} from "@/lib/domain/types";
import type { FileDownloadUrlResult } from "@/lib/api/client";

/* ─────────────────────────────────────────────────────────────────────────────
   BACKEND JSON SHAPES (derived directly from apps/api/app/schemas & routes)
────────────────────────────────────────────────────────────────────────────── */

export interface BackendAuthor {
  position?: number;
  full_name: string;
  affiliations?: string[];
  affiliation?: string | null;
  email?: string | null;
  orcid?: string | null;
  is_corresponding?: boolean;
}

export interface BackendAuthorInput {
  full_name: string;
  affiliations: string[];
  email: string | null;
  orcid: string | null;
  is_corresponding: boolean;
}

export interface BackendVersionInfo {
  round: number;
  has_manuscript: boolean;
  has_blind_copy: boolean;
  blind_copy_verified: boolean;
  file_size_bytes?: number | null;
  review_note?: string | null;
  response_to_reviewers?: string | null;
  created_at?: string | null;
}

export interface BackendStatusEvent {
  from_status?: string | null;
  to_status: string;
  at: string;
}

export interface BackendSubmissionSummary {
  id: string;
  /** Only present for the owner and for editors/admins; null otherwise. */
  author_id?: string | null;
  status: string;
  manuscript_language: string;
  title?: Record<string, string | null | undefined> | null;
  abstract?: Record<string, string | null | undefined> | null;
  keywords?: Record<string, string[] | null | undefined> | null;
  current_round: number;
  created_at: string;
  updated_at?: string;
}

export interface BackendSubmissionDetail extends BackendSubmissionSummary {
  extraction_status?: string | null;
  decision_note?: string | null;
  submitted_at?: string | null;
  decided_at?: string | null;
  published_at?: string | null;
  issue_id?: string | null;
  article_order?: number | null;
  doi?: string | null;
  authors?: BackendAuthor[];
  versions?: BackendVersionInfo[];
  status_history?: BackendStatusEvent[];
}

export interface BackendFileUploadResponse {
  round: number;
  size: number;
  warnings?: Array<{ type: string; page: number }> | null;
}

export interface BackendFileDownloadResponse {
  url: string;
  expires_in: number;
}

export interface BackendExtractionResponse {
  status: string;
  error?: string | null;
  language?: string | null;
  title?: Record<string, string | null | undefined> | null;
  abstract?: Record<string, string | null | undefined> | null;
  keywords?: Record<string, string[] | null | undefined> | null;
  authors?: BackendAuthor[];
  notes?: string | null; // Never stored or used
}

/* ─────────────────────────────────────────────────────────────────────────────
   NORMALIZATION & AFFILIATION HELPERS
────────────────────────────────────────────────────────────────────────────── */

const ALLOWED_LOCALES: Set<Locale> = new Set(["en", "fr", "ar"]);
const ALLOWED_STATUSES: Set<SubmissionStatus> = new Set([
  "draft",
  "submitted",
  "in_review",
  "revisions_requested",
  "accepted",
  "rejected",
  "published",
]);
const ALLOWED_EXTRACTION_STATUSES: Set<ExtractionStatus> = new Set([
  "not_started",
  "pending",
  "succeeded",
  "failed",
]);

export function normalizeLocale(raw: unknown): Locale {
  if (typeof raw === "string") {
    const clean = raw.toLowerCase().trim() as Locale;
    if (ALLOWED_LOCALES.has(clean)) return clean;
  }
  return "en";
}

export function normalizeSubmissionStatus(raw: unknown): SubmissionStatus {
  if (typeof raw === "string" && ALLOWED_STATUSES.has(raw as SubmissionStatus)) {
    return raw as SubmissionStatus;
  }
  return "draft";
}

export function normalizeExtractionStatus(raw: unknown): ExtractionStatus {
  if (
    typeof raw === "string" &&
    ALLOWED_EXTRACTION_STATUSES.has(raw as ExtractionStatus)
  ) {
    return raw as ExtractionStatus;
  }
  return "not_started";
}

/**
 * Splits a semicolon-delimited affiliation string (or cleans a string array)
 * into trimmed, non-empty affiliation entries.
 */
export function splitAffiliations(raw: string | string[] | null | undefined): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof raw === "string") {
    return raw
      .split(";")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Joins an array of affiliations with "; " for backend persistence.
 */
export function joinAffiliations(affiliations: string[] | null | undefined): string {
  if (!Array.isArray(affiliations)) return "";
  return affiliations
    .map((item) => item.trim())
    .filter(Boolean)
    .join("; ");
}

export function normalizeMultilingualText(
  raw: Record<string, string | null | undefined> | null | undefined
): MultilingualText {
  if (!raw || typeof raw !== "object") return {};
  const result: MultilingualText = {};
  for (const loc of ALLOWED_LOCALES) {
    const val = raw[loc];
    if (typeof val === "string" && val.length > 0) {
      result[loc] = val;
    }
  }
  return result;
}

export function normalizeKeywords(
  raw: Record<string, string[] | null | undefined> | null | undefined
): Keywords {
  if (!raw || typeof raw !== "object") return {};
  const result: Keywords = {};
  for (const loc of ALLOWED_LOCALES) {
    const val = raw[loc];
    if (Array.isArray(val) && val.length > 0) {
      result[loc] = val.map((item) => String(item).trim()).filter(Boolean);
    }
  }
  return result;
}

/* ─────────────────────────────────────────────────────────────────────────────
   TO-FRONTEND ADAPTERS
────────────────────────────────────────────────────────────────────────────── */

export function adaptAuthorFromBackend(raw: BackendAuthor): Author {
  const affiliations = raw.affiliations?.length
    ? splitAffiliations(raw.affiliations)
    : splitAffiliations(raw.affiliation);

  return {
    fullName: raw.full_name || "",
    affiliations,
    email: raw.email || undefined,
    orcid: raw.orcid || undefined,
    isCorresponding: Boolean(raw.is_corresponding),
  };
}

export function adaptVersionFromBackend(raw: BackendVersionInfo): SubmissionVersion {
  return {
    round: raw.round,
    hasManuscript: Boolean(raw.has_manuscript),
    hasBlindCopy: Boolean(raw.has_blind_copy),
    blindCopyVerified: Boolean(raw.blind_copy_verified),
    sizeBytes: typeof raw.file_size_bytes === "number" ? raw.file_size_bytes : undefined,
    blindCopyReviewNote: raw.review_note ?? undefined,
    responseToReviewers: raw.response_to_reviewers ?? undefined,
    createdAt: raw.created_at ?? undefined,
  };
}

export function adaptStatusHistoryFromBackend(
  raw: BackendStatusEvent[] | undefined | null
): StatusEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((evt) => ({
    from: evt.from_status ? normalizeSubmissionStatus(evt.from_status) : null,
    to: normalizeSubmissionStatus(evt.to_status),
    at: evt.at,
  }));
}

export function adaptSubmissionSummaryFromBackend(raw: BackendSubmissionSummary): Submission {
  return {
    id: String(raw.id),
    authorId: raw.author_id || "",
    status: normalizeSubmissionStatus(raw.status),
    manuscriptLanguage: normalizeLocale(raw.manuscript_language),
    title: normalizeMultilingualText(raw.title),
    abstract: normalizeMultilingualText(raw.abstract),
    keywords: normalizeKeywords(raw.keywords),
    authors: [],
    currentRound: raw.current_round ?? 1,
    extractionStatus: "not_started",
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
  };
}

export function adaptSubmissionDetailFromBackend(raw: BackendSubmissionDetail): Submission {
  const history = adaptStatusHistoryFromBackend(raw.status_history);
  const submittedEvent = [...history].reverse().find((h) => h.to === "submitted");
  const decidedEvent = [...history]
    .reverse()
    .find(
      (h) =>
        h.to === "accepted" || h.to === "rejected" || h.to === "revisions_requested"
    );
  const publishedEvent = [...history].reverse().find((h) => h.to === "published");

  return {
    id: String(raw.id),
    authorId: raw.author_id || "",
    status: normalizeSubmissionStatus(raw.status),
    manuscriptLanguage: normalizeLocale(raw.manuscript_language),
    title: normalizeMultilingualText(raw.title),
    abstract: normalizeMultilingualText(raw.abstract),
    keywords: normalizeKeywords(raw.keywords),
    authors: Array.isArray(raw.authors) ? raw.authors.map(adaptAuthorFromBackend) : [],
    currentRound: raw.current_round ?? 1,
    versions: Array.isArray(raw.versions)
      ? raw.versions.map(adaptVersionFromBackend)
      : [],
    extractionStatus: normalizeExtractionStatus(raw.extraction_status),
    history,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
    submittedAt: raw.submitted_at ?? submittedEvent?.at,
    decidedAt: raw.decided_at ?? decidedEvent?.at,
    publishedAt: raw.published_at ?? publishedEvent?.at,
    decisionNote: raw.decision_note ?? undefined,
    issueId: raw.issue_id ?? undefined,
    articleOrder: raw.article_order ?? undefined,
    doi: raw.doi ?? undefined,
  };
}

export function adaptEditorSubmissionViewFromBackend(
  raw: BackendSubmissionSummary | BackendSubmissionDetail
): EditorSubmissionView {
  const base =
    "authors" in raw || "versions" in raw
      ? adaptSubmissionDetailFromBackend(raw as BackendSubmissionDetail)
      : adaptSubmissionSummaryFromBackend(raw);

  return {
    ...base,
    assignmentCount: 0,
    completedReviewCount: 0,
    pendingReviewCount: 0,
    daysInCurrentStatus: -1, // Unavailable from GET /submissions summary; UI hides when < 0
    isOverdue: false,
  };
}

export function adaptExtractionPayloadFromBackend(
  raw: BackendExtractionResponse
): ExtractionResult {
  const status = normalizeExtractionStatus(raw.status);
  const title = normalizeMultilingualText(raw.title);
  const abstract = normalizeMultilingualText(raw.abstract);
  const keywords = normalizeKeywords(raw.keywords);
  const authors = Array.isArray(raw.authors)
    ? raw.authors.map(adaptAuthorFromBackend)
    : undefined;

  // Explicitly ignore `notes` (not stored in backend DB) and unknown extra fields.
  return {
    status,
    error: raw.error ?? undefined,
    title: Object.keys(title).length > 0 ? title : undefined,
    abstract: Object.keys(abstract).length > 0 ? abstract : undefined,
    keywords: Object.keys(keywords).length > 0 ? keywords : undefined,
    authors: authors && authors.length > 0 ? authors : undefined,
  };
}

export function adaptBlindCopyWarningsFromBackend(
  warnings: Array<{ type?: unknown; page?: unknown }> | null | undefined
): BlindCopyWarning[] {
  if (!Array.isArray(warnings)) return [];
  return warnings
    .filter((w) => w && typeof w === "object")
    .map((w) => ({
      type: String(w.type || "author_trace"),
      page: typeof w.page === "number" ? w.page : Number(w.page) || 1,
    }));
}

export function adaptFileDownloadUrlFromBackend(
  raw: BackendFileDownloadResponse
): FileDownloadUrlResult {
  return {
    url: raw.url,
    expiresIn: raw.expires_in,
  };
}

/* ─────────────────────────────────────────────────────────────────────────────
   TO-BACKEND ADAPTERS
────────────────────────────────────────────────────────────────────────────── */

export function adaptAuthorsToBackendPayload(authors: Author[]): {
  authors: BackendAuthorInput[];
} {
  return {
    authors: authors.map((a) => ({
      full_name: a.fullName.trim(),
      affiliations: splitAffiliations(a.affiliations),
      email: a.email?.trim() || null,
      orcid: a.orcid?.trim() || null,
      is_corresponding: Boolean(a.isCorresponding),
    })),
  };
}

export function adaptMetadataToBackendPayload(metadata: {
  title?: MultilingualText;
  abstract?: MultilingualText;
  keywords?: Keywords;
  manuscriptLanguage?: Locale;
}): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  if (metadata.manuscriptLanguage !== undefined) {
    payload.language = metadata.manuscriptLanguage;
  }
  if (metadata.title !== undefined) {
    payload.title = metadata.title;
  }
  if (metadata.abstract !== undefined) {
    payload.abstract = metadata.abstract;
  }
  if (metadata.keywords !== undefined) {
    payload.keywords = metadata.keywords;
  }
  return payload;
}
