# Frontend-to-Backend Integration Map & Gap Analysis

This document provides a comprehensive operational gap analysis bridging the Next.js frontend (`apps/web`) and the FastAPI backend (`apps/api` / Supabase). It catalogs every user-facing operation across all portals (Public, Author, Reviewer, Editor, and Admin), mapping TypeScript domain types to backend endpoints, database RLS policies, and JWT role assertions.

> [!NOTE]
> **Precedence**: the "Ground truth" section of `CLAUDE.md` wins over this document; where they disagree, fix this document. After that, the backend code, the migrations, and the FastAPI routes are authoritative. For what currently runs live, see `docs/LIVE_MODE.md`.

---

> [!NOTE]
> **Status (2026-12-18)**: packages 1-4 are built (branch `live-full-backend`). Every operation below marked `MISSING` now exists, except outgoing e-mail delivery (templates are stored; notifications are in-app) and demo reset (mock only). Exact routes: `docs/API.md` "Packages 1-4"; live status: `docs/LIVE_MODE.md`. Paths differ from this plan in a few places: public reads are under `/public/*`, reviewer candidates take `submission_id`, and there is no `/me/preferences` (preferences go through `PATCH /me/profile`).

## 1. Executive Summary & Readiness Metrics

**Old counts (pre-correction):** 50 total — 16 EXISTS, 34 MISSING (32%)
**New counts (post-correction):** 55 total — 20 EXISTS, 35 MISSING (36%)

Three operations that were previously mis-listed as MISSING are now correctly shown as EXISTS: `GET /submissions/{id}` (single submission fetch), the signed-URL file download endpoint, and the extraction-status polling endpoint (corrected path). Two new operations were also added for register and login via Supabase Auth directly.

| Domain Category | Total Operations | EXISTS in Backend | MISSING in Backend | Readiness (%) |
|---|---|---|---|---|
| **Public Site & Discovery** | 4 | 2 | 2 | 50% |
| **Auth & Profile** | 5 | 4 | 1 | 80% |
| **Author Portal & Submission** | 8 | 8 | 0 | 100% |
| **AI Extraction Engine** | 2 | 2 | 0 | 100% |
| **Reviewer Workspace** | 7 | 0 | 7 | 0% |
| **Editor Dashboard & Pipeline** | 12 | 3 | 9 | 25% |
| **Issue Builder & Publishing** | 6 | 0 | 6 | 0% |
| **Admin & System Governance** | 11 | 1 | 10 | 9% |
| **TOTALS** | **55** | **20** | **35** | **36%** |

---

## 2. Comprehensive Operation Inventory & Mapping Table

Columns:
- **Status**: `EXISTS` = endpoint in production backend today; `MISSING` = must be built.
- **DB work needed**: `none` = current schema is sufficient; `migration: <what>` = schema change required.

### A. Public Site & Discovery

| Operation / Screen | UI Component / Hook | Frontend Data Consumed | Backend Endpoint & Method | Status | Auth & Permissions | DB work needed | Notes & Data Shape Differences |
|---|---|---|---|---|---|---|---|
| View Published Issues | `apps/web/src/app/[locale]/issues` | `Issue[]` via `api.listIssues()` | `GET /issues/published` | `MISSING` | Public (Anonymous) | none — query `issues` table where `status = 'published'`; use `published_issues` view | Returns issue list with article counts; frontend can read via `published_issues` view directly from Supabase. |
| View Single Issue / ToC | `apps/web/src/app/[locale]/issues/[id]` | `Issue`, `Article[]` via `api.getIssue(id)`, `api.listArticles({ issueId })` | `GET /issues/{id}` | `MISSING` | Public (Anonymous) | none — use `published_articles` and `published_article_authors` views | Should return published issue metadata and ordered ToC articles. Frontend can query views. |
| View Article Detail / Abstract | `apps/web/src/app/[locale]/articles/[id]` | `Article` via `api.getArticle(id)` | `GET /articles/{id}` | `MISSING` | Public (Anonymous) | none — use `published_articles` view | Articles served from `published_articles` view. Final PDF served from the `published` bucket (public). |
| Search Public Catalog | `apps/web/src/app/[locale]/search` | `Article[]` via `api.listArticles({ query })` | `GET /articles/search?q={query}` | `MISSING` | Public (Anonymous) | none — add pg_trgm or full-text index on `published_articles` view if not already present | Full-text search across English, French, and Arabic titles, abstracts, and keywords. |

---

### B. Authentication & Session

| Operation / Screen | UI Component / Hook | Frontend Data Consumed | Backend Endpoint & Method | Status | Auth & Permissions | DB work needed | Notes & Data Shape Differences |
|---|---|---|---|---|---|---|---|
| Register (Create Account) | `apps/web/src/app/[locale]/register` | User session via `supabase.auth.signUp()` | Supabase Auth `POST /auth/v1/signup` | `EXISTS` | Anonymous | none | Handled natively by Supabase GoTrue. No backend proxy needed. Frontend calls `supabase.auth.signUp` directly. |
| Sign In | `apps/web/src/app/[locale]/login` | User session via `supabase.auth.signInWithPassword()` | Supabase Auth `POST /auth/v1/token?grant_type=password` | `EXISTS` | Anonymous → Authenticated | none | Handled natively by Supabase GoTrue. No backend proxy needed. Frontend calls `supabase.auth.signInWithPassword` directly. |
| Sign Out | `PortalHeader` | Void via `supabase.auth.signOut()` | Supabase Auth `POST /auth/v1/logout` | `EXISTS` | Authenticated | none | Clears session cookies. Frontend calls `supabase.auth.signOut` directly. |
| Get Current User & Role | `SessionProvider`, `apps/web/src/lib/auth` | `User` via `api.getCurrentUser()` | `GET /me` | `EXISTS` | Authenticated Bearer | none | Returns `{ id, email, role, profile }`. Role comes from the `user_role` top-level JWT claim (not `user_metadata` or `app_metadata`). Match frontend `User` (`preferredLocale`, `affiliation`, `orcid`). |
| Update Notification Preferences | `apps/web/src/components/layout/PortalHeader` | `NotificationPreferences` | `PATCH /me/preferences` | `MISSING` | Authenticated Bearer | migration: add `notification_preferences` column or table | Persists email/in-app notification toggles for submissions and reviews. |

---

### C. Author Portal & Submission Lifecycle

| Operation / Screen | UI Component / Hook | Frontend Data Consumed | Backend Endpoint & Method | Status | Auth & Permissions | DB work needed | Notes & Data Shape Differences |
|---|---|---|---|---|---|---|---|
| List Author Submissions | `apps/web/src/app/[locale]/author/page.tsx` | `Submission[]` via `api.listSubmissions()` | `GET /submissions` | `EXISTS` | Any authenticated (RLS: own rows for authors, all for editors/admins) | none | Supports `status`, `limit`, `offset`, and `mine=true` (only the caller's own submissions, for every role; used by the author dashboard). Each row carries `author_id`, returned only to the owner and to editors/admins. |
| Create Draft Submission | `apps/web/src/app/[locale]/author/submit` | `Submission` via `api.createSubmission()` | `POST /submissions` | `EXISTS` | Any authenticated | none | Creates empty draft with round 1 initialization. |
| Get Submission Detail | `apps/web/src/app/[locale]/author/[id]` | `Submission` via `api.getSubmission(id)` | `GET /submissions/{id}` | `EXISTS` | Owner, Editor, Admin | none | Returns full submission with current-round version data. RLS controls what fields are visible per role. |
| Update Manuscript Metadata | `MetadataStep.tsx` | `MultilingualText`, `Keywords` via `api.updateMetadata()` | `PUT /submissions/{id}/metadata` | `EXISTS` | Owner, Editor, Admin | none | Requires submission status `draft` or `revisions_requested`. |
| Declare Authors List | `AuthorsStep.tsx` | `Author[]` via `api.updateAuthors()` | `PUT /submissions/{id}/authors` | `EXISTS` | Owner, Editor, Admin | none — stored as rows in `submission_authors` with affiliation joined with `"; "` | Frontend uses an array of objects; backend stores `affiliation` as a single semicolon-joined string. |
| Upload Manuscript PDF | `FilesStep.tsx` | Multipart File via `api.uploadManuscript()` | `POST /submissions/{id}/manuscript` | `EXISTS` | Owner, Editor, Admin | none | Stores in Supabase bucket `manuscripts` at path `{author_id}/{submission_id}/v{round}.pdf`. |
| Upload Blind Copy PDF | `FilesStep.tsx` | Multipart File via `api.uploadBlindCopy()` | `POST /submissions/{id}/blind-copy` | `EXISTS` | Owner, Editor, Admin | none | Stores in bucket `manuscripts-anonymized` at path `{submission_id}/v{round}.pdf`. Written only by the backend after strip/validation. |
| Submit Manuscript for Review | `ReviewSubmitStep.tsx` | Submission Status via `api.submitManuscript()` | `POST /submissions/{id}/submit` | `EXISTS` | Owner, Editor, Admin | none | Validates required files and metadata and transitions `draft → submitted`, or `revisions_requested → submitted` (requires `response_to_reviewers`; the DB trigger increments the round). |

---

### D. File Download (Signed URLs)

| Operation / Screen | UI Component / Hook | Frontend Data Consumed | Backend Endpoint & Method | Status | Auth & Permissions | DB work needed | Notes & Data Shape Differences |
|---|---|---|---|---|---|---|---|
| Download Manuscript or Blind Copy | `FilesStep`, `BlindCopyCheckPanel`, `PdfViewer` | Signed URL via `api.getFileUrl(id, kind)` | `GET /submissions/{id}/files/{kind}` | `EXISTS` | Owner, Editor, Admin. **Reviewers have no access to this endpoint** | none | Returns a 300-second signed URL. `kind` values: `manuscript` (from `manuscripts` bucket) or `blind-copy` (from `manuscripts-anonymized` bucket). Reviewer access to verified blind copies is Package 1 work (a reviewer-scoped endpoint gated on an accepted/completed assignment and `anonymized_verified_at IS NOT NULL`). |

---

### E. AI Extraction Engine

| Operation / Screen | UI Component / Hook | Frontend Data Consumed | Backend Endpoint & Method | Status | Auth & Permissions | DB work needed | Notes & Data Shape Differences |
|---|---|---|---|---|---|---|---|
| Trigger Document Extraction | `ExtractionProgress.tsx` | `ExtractionResult` via `api.startExtraction()` | `POST /submissions/{id}/extract` | `EXISTS` | Owner, Editor, Admin | none | Asynchronous extraction via Gemini / Anthropic provider. Rate-limited and prompt-injection scrubbed. |
| Poll Extraction Status | `ExtractionProgress.tsx` | Status via `api.getExtractionStatus()` | `GET /submissions/{id}/extraction` | `EXISTS` | Owner, Editor, Admin | none | Returns `pending`, `succeeded`, or `failed` with extracted JSON. **Correct path is `/extraction` (not `/extract/status`).** Extracted "notes" field is not persisted in DB. |

---

### F. Reviewer Workspace

| Operation / Screen | UI Component / Hook | Frontend Data Consumed | Backend Endpoint & Method | Status | Auth & Permissions | DB work needed | Notes & Data Shape Differences |
|---|---|---|---|---|---|---|---|
| List Reviewer Assignments | `apps/web/src/app/[locale]/reviewer/page.tsx` | `ReviewAssignment[]` via `api.listAssignments()` | `GET /reviewer/assignments` | `MISSING` | Any authenticated user with assignments (`auth.uid() = reviewer_id`; **not** gated on the `reviewer` role) | none — query `reviewer_assignments` where `reviewer_id = auth.uid()` | Must strictly omit author identities. Use `reviewer_submissions` view. Filter by `status in ('invited','accepted','completed')`. Note: `cancelled` is **not** a valid enum value. |
| Get Blind Review Package | `apps/web/src/app/[locale]/reviewer/[id]` | `ReviewerSubmissionView` via `api.getAssignment()` | `GET /reviewer/assignments/{id}` | `MISSING` | Assigned reviewer (any role) | none — use `reviewer_submissions` view | Strict double-blind view: NO `author_id`, NO author names, NO raw manuscript path. File access via a new reviewer-scoped signed URL endpoint (the existing `/files/{kind}` endpoint excludes reviewers). |
| Respond to Invitation | `InvitationCard.tsx` | `ReviewAssignment` via `api.respondToInvitation()` | `POST /reviewer/assignments/{id}/respond` | `MISSING` | Assigned reviewer (any role) | none — update `reviewer_assignments.status` to `accepted` or `declined` | Accepts or declines assignment. Valid status transitions: `invited → accepted` or `invited → declined`. Note: there is no `cancelled` status in the enum. |
| Save Review Draft | `ReviewForm.tsx` | `ReviewScores`, comments via `api.saveReviewDraft()` | `PUT /reviewer/assignments/{id}/review/draft` | `MISSING` | Assigned reviewer, accepted (any role) | none — upsert into `reviews` table without setting `submitted_at` | Persists in-progress rubric scores and draft comments without submitting. |
| Submit Completed Review | `ReviewForm.tsx` | `Review` via `api.submitReview()` | `POST /reviewer/assignments/{id}/review` | `MISSING` | Assigned reviewer, accepted (any role) | none — set `reviews.submitted_at`; update `reviewer_assignments.status = 'completed'` | Validates scores (5 categories) and comments (`comments_to_author`, `confidential_comments_to_editor`), locks assignment to `completed`, notifies editor. `recommendation` column holds the recommendation value. |
| Request Due Date Extension | `RequestExtensionDialog.tsx` | `DueDateExtensionRequest` via `api.requestExtension()` | `POST /reviewer/assignments/{id}/extend-request` | `MISSING` | Assigned reviewer, accepted (any role) | migration: add extension request table or columns | Submits requested date and reason for editorial review. No DB table for this yet. |
| Report Conflict of Interest | `ConflictReportDialog.tsx` | `ConflictReport` via `api.reportConflict()` | `POST /reviewer/assignments/{id}/report-conflict` | `MISSING` | Assigned reviewer (any role) | migration: add conflict_reports table | Recuses reviewer and **does not** use `cancelled` (not a valid status). Backend should mark assignment `declined` or use a separate conflict_reports table, then notify editor. |

---

### G. Editor Dashboard & Pipeline

| Operation / Screen | UI Component / Hook | Frontend Data Consumed | Backend Endpoint & Method | Status | Auth & Permissions | DB work needed | Notes & Data Shape Differences |
|---|---|---|---|---|---|---|---|
| Editor Dashboard Metrics | `apps/web/src/app/[locale]/editor/page.tsx` | `EditorDashboardStats` via `api.getEditorDashboardStats()` | `GET /editor/dashboard/stats` | `MISSING` | `editor`, `admin` | none — aggregate query over `submissions` and `reviewer_assignments` | Aggregates queue counts (unverified, ready_for_review, in_review, decision_pending, revisions) + median days. |
| Priority Attention Queue | `AttentionList.tsx` | `NeedsAttentionItem[]` via `api.getAttentionList()` | `GET /editor/dashboard/attention` | `MISSING` | `editor`, `admin` | none — query over `submissions` and `reviewer_assignments` | Urgency-sorted list of stalled manuscripts, unassigned submissions, and overdue reviews. |
| List Pipeline Submissions | `PipelineBoard.tsx` | `EditorSubmissionView[]` via `api.listEditorSubmissions()` | `GET /editor/submissions` | `MISSING` | `editor`, `admin` | none — join `submissions`, `submission_versions`, `reviewer_assignments` | Enriched view with round number, reviewer progress, blind status, and COI indicator. `GET /submissions` with editor/admin role already returns all submissions; this endpoint adds enrichment. |
| Verify Blind Copy | `BlindCopyCheckPanel.tsx` | `Submission` via `api.verifyBlindCopy()` | `POST /submissions/{id}/blind-copy/verify` | `EXISTS` | `editor`, `admin` (No COI) | none — sets `submission_versions.anonymized_verified_at` and `anonymized_verified_by` | Marks blind copy verified on current round. Backend checks caller COI. |
| Reject Blind Copy (Triage Return) | `BlindCopyCheckPanel.tsx` | `Submission` via `api.rejectBlindCopy()` | `POST /submissions/{id}/blind-copy/reject` | `EXISTS` | `editor`, `admin` (No COI) | none — sets `submission_versions.anonymized_review_note` and clears `anonymized_verified_at` / `anonymized_verified_by` | Returns note to author requesting anonymization fix (exposed as `review_note` in `GET /submissions/{id}` versions). |
| Desk Reject Submission | `SubmissionDetailTabs.tsx` | `Submission` via `api.deskReject()` | `POST /submissions/{id}/desk-reject` | `MISSING` | `editor`, `admin` (No COI) | migration: add `decision_note` column to `submissions` or `submission_versions` | Direct transition `submitted → rejected` with editorial letter. Decision note field does not yet exist. |
| Start Review Round | `SubmissionDetailTabs.tsx` | `Submission` via `api.startReview()` | `POST /submissions/{id}/start-review` | `EXISTS` | `editor`, `admin` (No COI) | none | Requires `anonymized_verified_at IS NOT NULL`; transitions `submitted → in_review`. |
| Reviewer Pool Candidates | `AssignReviewerDialog.tsx` | `ReviewerCandidate[]` via `api.listReviewerCandidates()` | `GET /editor/reviewers/candidates?subId={id}` | `MISSING` | `editor`, `admin` | none — query `user_profiles` (any role: any user may be invited as reviewer), excluding the submission's author and users already assigned this round | Roles are single-valued, so the pool is not limited to `role = 'reviewer'`. |
| Assign Reviewer | `AssignReviewerDialog.tsx` | `ReviewAssignment` via `api.assignReviewer()` | `POST /submissions/{id}/assignments` | `MISSING` | `editor`, `admin` (No COI) | none — insert into `reviewer_assignments` with `status = 'invited'` | Creates assignment in `invited` state; sets due date (default 21 days); dispatches invite email. |
| Record Editorial Decision | `DecisionPanel.tsx` | `Submission` via `api.decide()` | `POST /submissions/{id}/decide` | `MISSING` | `editor`, `admin` (No COI) | migration: add `decision_note` column to `submissions` | Transitions to `accepted`, `revisions_requested`, or `rejected`. Saves decision letter in `decision_note`. |
| Internal Confidential Notes | `EditorNotesThread.tsx` | `EditorNote[]` via `api.getEditorNotes()` / `addEditorNote()` | `GET/POST /submissions/{id}/notes` | `MISSING` | `editor`, `admin` only | migration: add `editor_notes` table (submission_id, author_id, body, created_at) | Strictly shielded from authors and reviewers via RLS. Table does not yet exist. |
| Send Reviewer Reminder | `SubmissionDetailTabs.tsx` | Notification trigger via `api.sendReminder()` | `POST /assignments/{id}/remind` | `MISSING` | `editor`, `admin` | migration: add `reminders_log` table (optional; for idempotency / rate-limiting) | Sends reminder email to pending or overdue reviewer. |

---

### H. Issue Builder & Publishing

| Operation / Screen | UI Component / Hook | Frontend Data Consumed | Backend Endpoint & Method | Status | Auth & Permissions | DB work needed | Notes & Data Shape Differences |
|---|---|---|---|---|---|---|---|
| List Issues (Draft & Published) | `apps/web/src/app/[locale]/editor/issues` | `Issue[]` via `api.listIssues()` | `GET /editor/issues` | `MISSING` | `editor`, `admin` | none — query `issues` table (all statuses) | Includes draft and published volumes with article counts. `issues` table has `volume`, `number`, `year`, `title` (jsonb), `status` (`draft`\|`published`), `published_at`. |
| Create Draft Issue | `NewIssueDialog.tsx` | `Issue` via `api.createIssue()` | `POST /editor/issues` | `MISSING` | `editor`, `admin` | none — insert into `issues` table | Volume, number, year, trilingual title (stored as jsonb). |
| Add Article to Issue | `IssueBuilder.tsx` | Updated issue assignment via `api.addToIssue()` | `POST /editor/issues/{id}/articles` | `MISSING` | `editor`, `admin` | none — set `submissions.issue_id` and `submissions.article_order` | Associates an `accepted` submission with this issue. `submissions.doi` is a plain text field typed by editors; there is no automatic or sequential DOI assignment. |
| Remove Article from Issue | `IssueBuilder.tsx` | Updated issue assignment via `api.removeFromIssue()` | `DELETE /editor/issues/{id}/articles/{subId}` | `MISSING` | `editor`, `admin` | none — clear `submissions.issue_id` and `submissions.article_order` | Unassigns submission, returning it to accepted unscheduled pool. |
| Reorder Table of Contents | `TocDraggableItem.tsx`, `IssueBuilder.tsx` | Reordered array via `api.reorderIssue()` | `PUT /editor/issues/{id}/toc/reorder` | `MISSING` | `editor`, `admin` | none — update `submissions.article_order` for each article in bulk | Accessible drag-and-drop / keyboard reordering. Persists order indices into `submissions.article_order`. |
| Publish Issue | `IssueBuilder.tsx`, `PublishChecklist.tsx` | Published `Issue` via `api.publishIssue()` | `POST /editor/issues/{id}/publish` | `MISSING` | `editor`, `admin` | none — update `issues.status = 'published'`, set `issues.published_at`, transition `submissions.status → 'published'` | Validates pre-pub checklist, marks issue `published`, transitions accepted submissions to `published`. **DOI is a plain editor-typed field on `submissions`; no minting or sequential assignment happens on publish.** Final PDF is copied to the `published` bucket (public). |

---

### I. Admin & System Governance

| Operation / Screen | UI Component / Hook | Frontend Data Consumed | Backend Endpoint & Method | Status | Auth & Permissions | DB work needed | Notes & Data Shape Differences |
|---|---|---|---|---|---|---|---|
| Admin Overview Metrics | `apps/web/src/app/[locale]/admin/page.tsx` | `AdminStats` via `api.getAdminStats()` | `GET /admin/stats` | `MISSING` | `admin` strictly | none — aggregate queries over existing tables | Aggregates registered users, submissions, published articles, and monthly deltas. |
| List All Users | `UsersTable.tsx` | `User[]` via `api.listUsers()` | `GET /admin/users` | `MISSING` | `admin` strictly | none — query `user_profiles` table | Returns all users with role, status, email, affiliation, and paper activity counts. |
| Change User Role | `ChangeRoleDialog.tsx` | `User` via `api.setUserRole()` | `PUT /admin/users/{id}/role` | `MISSING` | `admin` strictly | none — call `admin_set_user_role(uuid, role)` SQL function (already exists); also updates `user_profiles.role` | The existing SQL function `admin_set_user_role(uuid, role)` updates the role in `public.user_profiles`. The `user_role` JWT claim (top-level, not in `user_metadata` or `app_metadata`) is re-injected by the Postgres hook on the user's **next sign-in**. No immediate session invalidation. |
| Invite New User | `InviteUserDialog.tsx` | `User` via `api.inviteUser()` | `POST /admin/users/invite` | `MISSING` | `admin` strictly | none — uses Supabase Auth admin invite API | Dispatches Supabase Auth invite email with designated initial role. |
| Deactivate / Reactivate User | `UsersTable.tsx` | Status change via `api.deactivateUser()` / `reactivateUser()` | `PUT /admin/users/{id}/status` | `MISSING` | `admin` strictly | migration: add `is_active` boolean column to `user_profiles` | Toggles `is_active` flag on `user_profiles`. Note: **no such column exists yet**; the backend currently has no user deactivation mechanism. Blocking sign-in requires either Supabase Auth admin ban or a custom RLS/hook check. |
| Journal Configuration Settings | `JournalSettingsForm.tsx` | `JournalSettings` via `api.getSettings()` / `updateSettings()` | `GET/PUT /admin/settings` | `MISSING` | `admin` strictly | migration: add `journal_settings` table (key-value or structured) | General info, review round duration (default 21d), double-blind locked mode, required reviews (default 2). No such table exists yet. |
| Email Notification Templates | `EmailTemplateEditor.tsx` | `EmailTemplate[]` via `api.getEmailTemplates()` / `updateEmailTemplate()` | `GET/PUT /admin/email-templates/{id}` | `MISSING` | `admin` strictly | migration: add `email_templates` table | Configurable triggers (`submission_received`, `reviewer_invited`, etc.) with merge field replacement. No such table exists yet. |
| View System Audit Log | `AuditLogTable.tsx` | `AuditEntry[]` via `api.getAuditLog()` | `GET /admin/audit-log` | `MISSING` | `admin` strictly | migration: add `audit_log` table | The existing `submission_status_history` table tracks status transitions only. A general `audit_log` table (action, actor_id, target_id, details jsonb, created_at) does not yet exist. |
| Notifications & Preferences | Various portal components | `NotificationPreferences` | `GET/PATCH /me/preferences` | `MISSING` | Authenticated Bearer | migration: add notification preferences storage | No notifications table or preferences storage exists yet. |
| Reset Demo Data | `DemoToolsPanel.tsx` | Void via `api.resetDemoData()` | `POST /admin/demo/reset` | `MISSING` | Dev / Mock only | none — dev-only endpoint | Resets database or local storage to initial seed data. Disabled in production. |
| **Change User Role (DB function already exists)** | | | SQL: `admin_set_user_role(uuid, role)` | `EXISTS` | `admin` SQL | none | The Postgres function `admin_set_user_role` already exists. The REST API wrapper (`PUT /admin/users/{id}/role`) is still MISSING. |

---

## 3. Auth, Permissions & JWT Claims Architecture

### JWT Claims Contract

All API requests must supply a Bearer token issued by Supabase Auth. The database Postgres hook injects a **top-level** `user_role` claim into the JWT. The standard Supabase `role` claim remains `"authenticated"`.

> [!IMPORTANT]
> There is **no** `user_metadata.role` and **no** `app_metadata` role field. Earlier documentation stating otherwise was incorrect. The app role is a top-level claim named `user_role`.

```json
{
  "sub": "usr-editor-01",
  "email": "editor@journal.example",
  "role": "authenticated",
  "user_role": "editor",
  "iss": "https://<project>.supabase.co/auth/v1",
  "iat": 1700000000,
  "exp": 1700003600
}
```

**Role persistence:**
- Roles live in `public.user_profiles.role`.
- The `admin_set_user_role(uuid, role)` SQL function (admin-only) updates `user_profiles.role` atomically.
- The Postgres hook re-reads `user_profiles.role` and injects it as `user_role` into the JWT **at the user's next sign-in**. A role change does not invalidate active sessions.
- Register and login go **directly** to Supabase Auth — no backend proxy is needed or used.

### Storage Bucket Architecture

| Bucket | Access | Path Pattern | Written By |
|---|---|---|---|
| `manuscripts` | Private | `{author_id}/{submission_id}/v{round}.pdf` | Author (via backend) |
| `manuscripts-anonymized` | Private | `{submission_id}/v{round}.pdf` | Backend only (after strip & validation) |
| `published` | **Public** | (implementation-defined) | Backend (on issue publish) |

> [!NOTE]
> The `published` bucket contains the final PDFs of published articles, copied from `manuscripts` (or `manuscripts-anonymized` where appropriate) on issue publication. It is publicly readable with no auth required.

### Critical RLS Policies Required in Supabase

1. **Double-Blind Separation**:
   - `reviewer_assignments`: Reviewers can SELECT only rows where `reviewer_id = auth.uid()` and `status IN ('invited', 'accepted', 'completed')`.
   - `submissions`: Reviewers have ZERO direct select access to `public.submissions` or `public.submission_versions` (caller RLS). They must read through the `reviewer_submissions` secure view or a `SECURITY DEFINER` function.
   - `manuscripts-anonymized` bucket: Reviewers can download verified blind copies only when an active assignment exists and `anonymized_verified_at IS NOT NULL` on the current round. The existing migration `20261029100000_blind_copy_verification.sql` creates `private.reviewer_can_read_blind_copy()` as a `SECURITY DEFINER` function precisely to avoid this caller-RLS problem.

2. **Conflict of Interest (COI) Defense**:
   - An editor whose `auth.uid() = submission.author_id` cannot verify blind copies, cannot assign reviewers, and cannot record editorial decisions for that submission.
   - An author cannot be assigned as reviewer to their own paper (`reviewer_id != submission.author_id`).
   - A reviewer cannot have duplicate active assignments in the same round.

3. **Confidential Editorial Notes** (pending migration):
   - `editor_notes` (once created): RLS policy allows SELECT/INSERT/DELETE only when `private.is_editor_or_admin()` is true. That helper reads `public.user_profiles.role`, not the JWT claim (the claim is for UI routing and API guards). Never exposed to author or reviewer tokens.

4. **User Deactivation** (pending migration):
   - Until `is_active` exists, deactivation must be done via Supabase Auth admin API (ban user), not via the `user_profiles` table.

---

## 4. Priority-Ordered Backend Implementation Packages

The backend team should deliver missing endpoints in dependency order. Package 0 unblocks the live frontend switch immediately using **already-existing** endpoints; subsequent packages build in feature-dependency order.

---

### Package 0: Mock → Live Frontend Switch (No new endpoints needed)

**Goal**: Switch the frontend from mock mode to LIVE for everything that already exists: auth (login, register), author portal, editor blind-copy verification, and start-review.

**DB migrations needed**: none.

**Endpoints used (all already exist)**:
- Supabase Auth directly: sign-up, sign-in, sign-out
- `GET /me`
- `GET /submissions` (author's own; editor/admin all)
- `GET /submissions/{id}`
- `POST /submissions`
- `PUT /submissions/{id}/metadata`
- `PUT /submissions/{id}/authors`
- `POST /submissions/{id}/manuscript` → `manuscripts` bucket
- `POST /submissions/{id}/blind-copy` → `manuscripts-anonymized` bucket
- `POST /submissions/{id}/submit`
- `GET /submissions/{id}/files/{kind}` (signed URL, 300 s)
- `POST /submissions/{id}/extract`
- `GET /submissions/{id}/extraction`
- `POST /submissions/{id}/blind-copy/verify`
- `POST /submissions/{id}/blind-copy/reject`
- `POST /submissions/{id}/start-review`

**Screens unblocked**:
- Full author portal (dashboard, submission wizard, detail view, revision flow)
- Login / register / sign-out
- Editor blind-copy panel (verify & reject)
- Editor start-review action

**Live-switch checklist** (see Section 5 for the full checklist):
- [ ] Set `NEXT_PUBLIC_API_MODE=live` in `apps/web/.env.local`
- [ ] Configure Supabase URL and anon key in `apps/web/.env.local`
- [x] Live client in `apps/web/src/lib/api/live/` (`index.ts`, `auth.ts`, `http.ts`, `adapters.ts`)
- [ ] Read `user_role` top-level JWT claim (not `user_metadata.role`)
- [ ] Bucket path constants: `manuscripts` and `manuscripts-anonymized` (not `manuscripts-source`, `manuscripts-original`, or `manuscripts-raw`)
- [ ] Extraction poll path: `GET /submissions/{id}/extraction` (not `/extract/status`)
- [ ] Affiliation: backend stores as a semicolon-joined string; frontend must split on `"; "` to populate the array

---

### Package 1: Reviewer Workspace & Double-Blind Endpoints (Urgency: High)

**Goal**: Let any invited user (whatever their role) view invitations, accept/decline, read verified blind copies, and submit rubric evaluations. The `/reviewer` portal must not be gated on the `reviewer` role.

**DB migrations needed**: none for core flow; `conflict_reports` table and `extension_requests` table needed for the two ancillary features.

**Endpoints to create**:
- `GET /reviewer/assignments` — query via `reviewer_submissions` view
- `GET /reviewer/assignments/{id}` — strict double-blind projection (no author fields)
- `POST /reviewer/assignments/{id}/respond` — `invited → accepted` or `invited → declined`
- `PUT /reviewer/assignments/{id}/review/draft` — upsert `reviews` without `submitted_at`
- `POST /reviewer/assignments/{id}/review` — set `submitted_at`; mark assignment `completed`
- `POST /reviewer/assignments/{id}/extend-request` — requires new `extension_requests` table
- `POST /reviewer/assignments/{id}/report-conflict` — requires new `conflict_reports` table (do **not** use `cancelled` status; it is not in the enum)

**Screens unblocked**: entire reviewer workspace (`/reviewer`, `/reviewer/[assignmentId]`, `/reviewer/guidelines`, `/reviewer/profile`).

---

### Package 2: Editor Pipeline & Decision Engine (Urgency: High)

**Goal**: Complete the editorial pipeline from triage to final decision.

**DB migrations needed**:
- Add `decision_note TEXT` column to `submissions` (for desk-reject letter and decision letter).
- Add `editor_notes` table: `(id UUID PK, submission_id UUID FK, author_id UUID FK, body TEXT, created_at TIMESTAMPTZ)`.
- Add `reminders_log` table (optional, for idempotency): `(id UUID PK, assignment_id UUID FK, sent_at TIMESTAMPTZ)`.

**Endpoints to create**:
- `GET /editor/dashboard/stats`
- `GET /editor/dashboard/attention`
- `GET /editor/submissions` — enriched view over `submissions` + `submission_versions` + `reviewer_assignments`
- `POST /submissions/{id}/desk-reject` — `submitted → rejected` with `decision_note`
- `GET /editor/reviewers/candidates?subId={id}`
- `POST /submissions/{id}/assignments` — insert into `reviewer_assignments`
- `GET /submissions/{id}/reviews` — read `reviews` for all rounds
- `POST /submissions/{id}/decide` — `in_review → accepted|revisions_requested|rejected` with `decision_note`
- `GET /submissions/{id}/notes`, `POST /submissions/{id}/notes` — `editor_notes` CRUD
- `POST /assignments/{id}/remind`

**Screens unblocked**: editor dashboard (`/editor`), pipeline board (`/editor/pipeline`), submission detail view (`/editor/[id]`), reviewer directory (`/editor/reviewers`).

---

### Package 3: Issue Builder & Publishing (Urgency: Medium)

**Goal**: Allow editors to assemble accepted articles into issues, reorder ToC, and publish.

**DB migrations needed**: none — `issues`, `submissions.issue_id`, `submissions.article_order`, and `submissions.doi` already exist.

**Endpoints to create**:
- `GET /editor/issues` — all issues (draft & published)
- `POST /editor/issues` — create draft issue
- `POST /editor/issues/{id}/articles` — set `submissions.issue_id`
- `DELETE /editor/issues/{id}/articles/{subId}` — clear `submissions.issue_id`
- `PUT /editor/issues/{id}/toc/reorder` — bulk-update `submissions.article_order`
- `POST /editor/issues/{id}/publish` — set `issues.status = 'published'`, `issues.published_at`; transition accepted submissions to `published`; copy final PDFs to the `published` bucket

**Public read endpoints** (can alternatively be served directly from Supabase via `published_issues`, `published_articles`, `published_article_authors` views):
- `GET /issues/published`
- `GET /issues/{id}`
- `GET /articles/{id}`
- `GET /articles/search?q=`

> [!NOTE]
> DOI assignment is **manual**: editors type the DOI into `submissions.doi`. There is no automatic DOI minting or sequential DOI generation on publish.

**Screens unblocked**: issue catalog (`/editor/issues`), issue builder (`/editor/issues/[id]`), public issue archive (`/issues`, `/issues/[id]`, `/articles/[id]`, `/search`).

---

### Package 4: Administration, Governance & Audit Logging (Urgency: Medium)

**Goal**: Journal administration, user role management, system settings, and immutable audit tracking.

**DB migrations needed**:
- Add `is_active BOOLEAN DEFAULT TRUE` to `user_profiles`.
- Create `journal_settings` table: `(key TEXT PK, value JSONB, updated_at TIMESTAMPTZ)`.
- Create `email_templates` table: `(trigger TEXT PK, subject TEXT, body TEXT, updated_at TIMESTAMPTZ)`.
- Create `audit_log` table: `(id UUID PK, actor_id UUID FK, action TEXT, target_type TEXT, target_id UUID, details JSONB, created_at TIMESTAMPTZ)`.

**Endpoints to create**:
- `GET /admin/stats`
- `GET /admin/users` — query `user_profiles`
- `PUT /admin/users/{id}/role` — calls `admin_set_user_role(uuid, role)` SQL function; role takes effect at next sign-in
- `POST /admin/users/invite` — Supabase Auth admin invite
- `PUT /admin/users/{id}/status` — toggle `user_profiles.is_active`
- `GET /admin/settings`, `PUT /admin/settings`
- `GET /admin/email-templates/{id}`, `PUT /admin/email-templates/{id}`
- `GET /admin/audit-log`
- `PATCH /me/preferences` — notification preferences

**Screens unblocked**: entire admin portal (`/admin`, `/admin/users`, `/admin/settings`, `/admin/audit`), notification preferences in portal header.

---

## 5. Mock-to-Live Switch Checklist

The following checklist must be completed before the live adapter (`apps/web/src/lib/api/live/index.ts`) is activated. Setup steps are in `docs/LIVE_MODE.md`:

| # | Checklist Item | Notes |
|---|---|---|
| 1 | Set `NEXT_PUBLIC_API_MODE=live` | In `apps/web/.env.local` |
| 2 | Set Supabase project URL and anon key | In `apps/web/.env.local`; use the publishable anon key (safe for browser) |
| 3 | Initialize `supabase-js` clients (`lib/supabase/client.ts`, `server.ts`, `middleware.ts`) | Use `createBrowserClient` from `@supabase/ssr` for Next.js App Router |
| 4 | Auth: call `supabase.auth.signInWithPassword` and `supabase.auth.signUp` directly | No backend proxy for auth |
| 5 | Read role from **top-level `user_role` JWT claim** | Not `user_metadata.role`, not `app_metadata`; decode from `session.user.user_metadata` is wrong — read from `session.access_token` decoded payload or `GET /me` |
| 6 | Use `GET /me` to hydrate the `User` object in `SessionProvider` | Fallback to JWT claims for role if `/me` is unavailable |
| 7 | Bucket names: `manuscripts` and `manuscripts-anonymized` | Do **not** use `manuscripts-source`, `manuscripts-original`, `manuscripts-raw`, or `issue-galleys` — these buckets do not exist |
| 8 | Extraction poll path: `GET /submissions/{id}/extraction` | Not `/extract/status` |
| 9 | Affiliation round-trip: split on `"; "` when reading; join with `"; "` when writing | Backend stores `submission_authors.affiliation` as a single semicolon-joined string |
| 10 | Reviewer assignment status values: `invited`, `accepted`, `declined`, `completed` | `cancelled` is **not** a valid status enum value |
| 11 | DOI field: plain editor-typed text field on `submissions.doi` | No minting, no sequential generation; editors type it manually |
| 12 | File download: use `GET /submissions/{id}/files/{kind}` for 300-s signed URLs | `kind` = `manuscript` or `blind-copy` |
| 13 | Public read stays on the **mock catalog** in Package 0 | Public read endpoints are not built yet (Package 3). The `published_*` views exist, but the web app does not read them yet (`publicCatalogApi` in `lib/api/index.ts`) |
| 14 | Role change takes effect at next sign-in | Inform users to sign out and back in after a role change |
| 15 | Author dashboard uses `GET /submissions?mine=true` | Editors/admins who also author papers see only their own papers there; the pipeline flags those papers as a conflict of interest |

---

## 6. Corrections Log

The following factual errors were present in the previous version of this document and have been corrected:

| # | Error | Correction |
|---|---|---|
| 1 | JWT claim said `user_metadata.role` injects the app role | The app role is a **top-level** claim `user_role` injected by the Postgres hook. `user_metadata` and `app_metadata` carry no role field. |
| 2 | `app_metadata.journal_role` appeared in the JWT example | Removed. `app_metadata` does not carry a role claim. |
| 3 | Bucket named `manuscripts-original` (upload step) | Bucket is `manuscripts` (path: `{author_id}/{submission_id}/v{round}.pdf`). |
| 4 | Bucket named `manuscripts-raw` (live-switch table) | Bucket is `manuscripts`. |
| 5 | Blind-copy upload said it stores in `manuscripts-anonymized` written by the author | The `manuscripts-anonymized` bucket is written **only by the backend** after strip/validation; the author's upload endpoint is `POST /submissions/{id}/blind-copy`. |
| 6 | Extraction poll path listed as `GET /submissions/{id}/extract/status` | Correct path is `GET /submissions/{id}/extraction`. |
| 7 | Register and login described as going through the backend API | They go **directly to Supabase Auth**; no backend proxy. These operations were missing from the table entirely and have been added as EXISTS. |
| 8 | `GET /submissions/{id}` was missing from the operation table | Added as EXISTS. |
| 9 | Signed-URL file download was not in the operation table | Added as `GET /submissions/{id}/files/{kind}` — EXISTS. |
| 10 | `reviewer_assignments.status` said `cancelled` was valid | The enum is `invited`, `accepted`, `declined`, `completed` — no `cancelled` value exists. The conflict-report endpoint should not set `cancelled`. |
| 11 | Change-role row said it updates `user_metadata.role` | Role is updated in `public.user_profiles.role` via `admin_set_user_role(uuid, role)`. JWT claim updates at next sign-in. |
| 12 | Deactivate/Reactivate said it toggles an `active` flag | Column does not exist yet. Noted as requiring `migration: add is_active to user_profiles`. |
| 13 | Publish Issue said it "assigns sequential DOIs" | DOI is a plain text field (`submissions.doi`) typed by editors. No minting or sequential assignment occurs on publish. |
| 14 | Frontend mock-to-live table listed `manuscripts-raw/{id}/...` | Bucket is `manuscripts` with path `{author_id}/{submission_id}/v{round}.pdf`. |
| 15 | "Atomic Publication" in Section 13 of FRONTEND.md described sequential DOI assignment (`10.5555/journal.YYYY.VV.NN.XXX`) | This is a mock-only simulation; the real backend has no DOI minting. FRONTEND.md corrected accordingly. |
| 16 | `issue-galleys` bucket referenced in earlier notes | This bucket does not exist. Final PDFs go to the `published` bucket. |
| 17 | Old total: 50 operations, 16 EXISTS, 34 MISSING | New total: 55 operations, 20 EXISTS, 35 MISSING (added register, sign-in, sign-out, `GET /submissions/{id}`, file download). |

**Uncertainties / open questions:**
- The exact path prefix for published PDFs in the `published` bucket (e.g., `{issue_id}/{submission_id}.pdf` or flat) is not specified in the ground truth; noted as "implementation-defined" above.
- Whether `GET /submissions` with an editor/admin token already returns enriched fields (round, reviewer count, blind status) or only bare submission data — if the latter, `GET /editor/submissions` must be a separate enriched endpoint.
- ~~Whether `review_note` is the blind-copy rejection note~~ Resolved: the column is `submission_versions.anonymized_review_note`, surfaced as `review_note` in the API detail response.
