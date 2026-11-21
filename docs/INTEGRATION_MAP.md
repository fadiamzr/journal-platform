# Frontend-to-Backend Integration Map & Gap Analysis

This document provides a comprehensive operational gap analysis bridging the Next.js frontend (`apps/web`) and the FastAPI backend (`apps/api` / Supabase). It catalogs every user-facing operation across all portals (Public, Author, Reviewer, Editor, and Admin), mapping TypeScript domain types to backend endpoints, database RLS policies, and JWT role assertions.

---

## 1. Executive Summary & Readiness Metrics

| Domain Category | Total Operations | EXISTS in Backend | MISSING in Backend | Readiness (%) |
|---|---|---|---|---|
| **Public Site & Discovery** | 4 | 2 | 2 | 50% |
| **Auth & Profile** | 3 | 2 | 1 | 67% |
| **Author Portal & Submission** | 7 | 7 | 0 | 100% |
| **AI Extraction Engine** | 2 | 2 | 0 | 100% |
| **Reviewer Workspace** | 7 | 0 | 7 | 0% |
| **Editor Dashboard & Pipeline** | 12 | 3 | 9 | 25% |
| **Issue Builder & Publishing** | 6 | 0 | 6 | 0% |
| **Admin & System Governance** | 9 | 0 | 9 | 0% |
| **TOTALS** | **50** | **16** | **34** | **32%** |

---

## 2. Comprehensive Operation Inventory & Mapping Table

### A. Public Site & Discovery

| Operation / Screen | UI Component / Hook | Frontend Data Consumed | Backend Endpoint & Method | Status | Auth & Permissions | Notes & Data Shape Differences |
|---|---|---|---|---|---|---|
| View Published Issues | `apps/web/src/app/[locale]/issues` | `Issue[]` via `api.listIssues()` | `GET /issues/published` | `MISSING` | Public (Anonymous) | Needs public issue list filtering `status = 'published'`, including article counts and cover URLs. |
| View Single Issue / ToC | `apps/web/src/app/[locale]/issues/[id]` | `Issue`, `Article[]` via `api.getIssue(id)`, `api.listArticles({ issueId })` | `GET /issues/{id}` | `MISSING` | Public (Anonymous) | Should return published issue metadata and ordered ToC articles. |
| View Article Detail / Abstract | `apps/web/src/app/[locale]/articles/[id]` | `Article` via `api.getArticle(id)` | `GET /articles/{id}` | `MISSING` | Public (Anonymous) | Currently articles are served via Supabase Storage/mock. Requires dedicated table and endpoint. |
| Search Public Catalog | `apps/web/src/app/[locale]/search` | `Article[]` via `api.listArticles({ query })` | `GET /articles/search?q={query}` | `MISSING` | Public (Anonymous) | Full-text search across English, French, and Arabic titles, abstracts, and keywords. |

---

### B. Authentication & Session

| Operation / Screen | UI Component / Hook | Frontend Data Consumed | Backend Endpoint & Method | Status | Auth & Permissions | Notes & Data Shape Differences |
|---|---|---|---|---|---|---|
| Get Current User & Role | `SessionProvider`, `apps/web/src/lib/auth` | `User` via `api.getCurrentUser()` | `GET /me` | `EXISTS` | Authenticated Bearer | Returns `{ id, email, role, profile }`. Match frontend `User` (`preferredLocale`, `affiliation`, `orcid`). |
| Sign In / Persona Switch | `apps/web/src/app/[locale]/auth/signin` | `User` via `api.signIn()` | Supabase Auth `POST /auth/v1/token` | `EXISTS` | Anonymous -> Authenticated | Handled natively by Supabase GoTrue; custom JWT claim hook injects `user_metadata.role`. |
| Update Notification Preferences | `apps/web/src/components/layout/PortalHeader` | `NotificationPreferences` | `PATCH /me/preferences` | `MISSING` | Authenticated Bearer | Persists email/in-app notification toggles for submissions and reviews. |

---

### C. Author Portal & Submission Lifecycle

| Operation / Screen | UI Component / Hook | Frontend Data Consumed | Backend Endpoint & Method | Status | Auth & Permissions | Notes & Data Shape Differences |
|---|---|---|---|---|---|---|
| List Author Submissions | `apps/web/src/app/[locale]/author/page.tsx` | `Submission[]` via `api.listSubmissions()` | `GET /submissions` | `EXISTS` | `author` role (`auth.uid() = author_id`) | Backend filters to author's own submissions via RLS. |
| Create Draft Submission | `apps/web/src/app/[locale]/author/submit` | `Submission` via `api.createSubmission()` | `POST /submissions` | `EXISTS` | `author` role | Creates empty draft with round 1 initialization. |
| Update Manuscript Metadata | `MetadataStep.tsx` | `MultilingualText`, `Keywords` via `api.updateMetadata()` | `PUT /submissions/{id}/metadata` | `EXISTS` | `author` (Owner only) | Requires submission status `draft` or `revisions_requested`. |
| Declare Authors List | `AuthorsStep.tsx` | `Author[]` via `api.updateAuthors()` | `PUT /submissions/{id}/authors` | `EXISTS` | `author` (Owner only) | Replaces declared authors table with order index. |
| Upload Manuscript PDF | `FilesStep.tsx` | Multipart File via `api.uploadManuscript()` | `POST /submissions/{id}/manuscript` | `EXISTS` | `author` (Owner only) | Stores in Supabase bucket `manuscripts-original`. |
| Upload Blind Copy PDF | `FilesStep.tsx` | Multipart File via `api.uploadBlindCopy()` | `POST /submissions/{id}/blind-copy` | `EXISTS` | `author` (Owner only) | Strips metadata, validates anonymity, stores in `manuscripts-anonymized`. |
| Submit Manuscript for Review | `ReviewSubmitStep.tsx` | Submission Status via `api.submitManuscript()` | `POST /submissions/{id}/submit` | `EXISTS` | `author` (Owner only) | Validates mandatory declarations and transitions `draft -> submitted`. |

---

### D. AI Extraction Engine

| Operation / Screen | UI Component / Hook | Frontend Data Consumed | Backend Endpoint & Method | Status | Auth & Permissions | Notes & Data Shape Differences |
|---|---|---|---|---|---|---|
| Trigger Document Extraction | `ExtractionProgress.tsx` | `ExtractionResult` via `api.startExtraction()` | `POST /submissions/{id}/extract` | `EXISTS` | Owner, Editor, Admin | Asynchronous extraction via Gemini / Anthropic provider. Rate-limited and prompt-injection scrubbed. |
| Poll Extraction Status | `ExtractionProgress.tsx` | Status via `api.getExtractionStatus()` | `GET /submissions/{id}/extract/status` | `EXISTS` | Owner, Editor, Admin | Returns `pending`, `succeeded`, or `failed` with extracted JSON. |

---

### E. Reviewer Workspace

| Operation / Screen | UI Component / Hook | Frontend Data Consumed | Backend Endpoint & Method | Status | Auth & Permissions | Notes & Data Shape Differences |
|---|---|---|---|---|---|---|
| List Reviewer Assignments | `apps/web/src/app/[locale]/reviewer/page.tsx` | `ReviewAssignment[]` via `api.listAssignments()` | `GET /reviewer/assignments` | `MISSING` | `reviewer` (`auth.uid() = reviewer_id`) | Must strictly omit author identities. Filter by `status in ('invited','accepted','completed')`. |
| Get Blind Review Package | `apps/web/src/app/[locale]/reviewer/[id]` | `ReviewerSubmissionView` via `api.getAssignment()` | `GET /reviewer/assignments/{id}` | `MISSING` | `reviewer` (Assigned) | Strict double-blind view: NO `author_id`, NO author names, NO raw manuscript file path. |
| Respond to Invitation | `InvitationCard.tsx` | `ReviewAssignment` via `api.respondToInvitation()` | `POST /reviewer/assignments/{id}/respond` | `MISSING` | `reviewer` (Assigned) | Accepts or declines assignment (`accepted` or `declined`). |
| Save Review Draft | `ReviewForm.tsx` | `ReviewScores`, comments via `api.saveReviewDraft()` | `PUT /reviewer/assignments/{id}/review/draft` | `MISSING` | `reviewer` (Accepted) | Persists in-progress rubric scores and draft comments without submitting. |
| Submit Completed Review | `ReviewForm.tsx` | `Review` via `api.submitReview()` | `POST /reviewer/assignments/{id}/review` | `MISSING` | `reviewer` (Accepted) | Validates scores and comments, locks assignment to `completed`, notifies editor. |
| Request Due Date Extension | `RequestExtensionDialog.tsx` | `DueDateExtensionRequest` via `api.requestExtension()` | `POST /reviewer/assignments/{id}/extend-request` | `MISSING` | `reviewer` (Accepted) | Submits requested date and reason for editorial review. |
| Report Conflict of Interest | `ConflictReportDialog.tsx` | `ConflictReport` via `api.reportConflict()` | `POST /reviewer/assignments/{id}/report-conflict` | `MISSING` | `reviewer` (Assigned) | Recuses reviewer and marks assignment `cancelled`, notifying editor. |

---

### F. Editor Dashboard & Pipeline

| Operation / Screen | UI Component / Hook | Frontend Data Consumed | Backend Endpoint & Method | Status | Auth & Permissions | Notes & Data Shape Differences |
|---|---|---|---|---|---|---|
| Editor Dashboard Metrics | `apps/web/src/app/[locale]/editor/page.tsx` | `EditorDashboardStats` via `api.getEditorDashboardStats()` | `GET /editor/dashboard/stats` | `MISSING` | `editor`, `admin` | Aggregates queue counts (unverified, ready_for_review, in_review, decision_pending, revisions) + median days. |
| Priority Attention Queue | `AttentionList.tsx` | `NeedsAttentionItem[]` via `api.getAttentionList()` | `GET /editor/dashboard/attention` | `MISSING` | `editor`, `admin` | Urgency-sorted list of stalled manuscripts, unassigned submissions, and overdue reviews. |
| List Pipeline Submissions | `PipelineBoard.tsx` | `EditorSubmissionView[]` via `api.listEditorSubmissions()` | `GET /editor/submissions` | `MISSING` | `editor`, `admin` | Enriched view with round number, reviewer progress, blind status, and COI indicator. |
| Verify Blind Copy | `BlindCopyCheckPanel.tsx` | `Submission` via `api.verifyBlindCopy()` | `POST /submissions/{id}/blind-copy/verify` | `EXISTS` | `editor`, `admin` (No COI) | Marks `blind_copy_verified = true` on current round. Backend currently checks caller COI. |
| Reject Blind Copy (Triage Return) | `BlindCopyCheckPanel.tsx` | `Submission` via `api.rejectBlindCopy()` | `POST /submissions/{id}/blind-copy/reject` | `EXISTS` | `editor`, `admin` (No COI) | Returns note to author requesting anonymization fix. |
| Desk Reject Submission | `SubmissionDetailTabs.tsx` | `Submission` via `api.deskReject()` | `POST /submissions/{id}/desk-reject` | `MISSING` | `editor`, `admin` (No COI) | Direct transition `submitted -> rejected` with editorial letter. |
| Start Review Round | `SubmissionDetailTabs.tsx` | `Submission` via `api.startReview()` | `POST /submissions/{id}/start-review` | `EXISTS` | `editor`, `admin` (No COI) | Requires verified blind copy; transitions `submitted -> in_review`. |
| Reviewer Pool Candidates | `AssignReviewerDialog.tsx` | `ReviewerCandidate[]` via `api.listReviewerCandidates()` | `GET /editor/reviewers/candidates?subId={id}` | `MISSING` | `editor`, `admin` | Filters out authors, co-authors, and reviewers already assigned this round. |
| Assign Reviewer | `AssignReviewerDialog.tsx` | `ReviewAssignment` via `api.assignReviewer()` | `POST /submissions/{id}/assignments` | `MISSING` | `editor`, `admin` (No COI) | Creates assignment in `invited` state; sets due date (default 21 days); dispatches invite email. |
| Record Editorial Decision | `DecisionPanel.tsx` | `Submission` via `api.decide()` | `POST /submissions/{id}/decide` | `MISSING` | `editor`, `admin` (No COI) | Transitions to `accepted`, `revisions_requested`, or `rejected`. Saves decision letter. |
| Internal Confidential Notes | `EditorNotesThread.tsx` | `EditorNote[]` via `api.getEditorNotes()` / `addEditorNote()` | `GET/POST /submissions/{id}/notes` | `MISSING` | `editor`, `admin` only | Strictly shielded from authors and reviewers via RLS. |
| Send Reviewer Reminder | `SubmissionDetailTabs.tsx` | Notification trigger via `api.sendReminder()` | `POST /assignments/{id}/remind` | `MISSING` | `editor`, `admin` | Sends reminder email to pending or overdue reviewer. |

---

### G. Issue Builder & Publishing

| Operation / Screen | UI Component / Hook | Frontend Data Consumed | Backend Endpoint & Method | Status | Auth & Permissions | Notes & Data Shape Differences |
|---|---|---|---|---|---|---|
| List Issues (Draft & Published) | `apps/web/src/app/[locale]/editor/issues` | `Issue[]` via `api.listIssues()` | `GET /editor/issues` | `MISSING` | `editor`, `admin` | Includes draft and published volumes with article counts. |
| Create Draft Issue | `NewIssueDialog.tsx` | `Issue` via `api.createIssue()` | `POST /editor/issues` | `MISSING` | `editor`, `admin` | Volume, number, year, trilingual title. |
| Add Article to Issue | `IssueBuilder.tsx` | Updated issue assignment via `api.addToIssue()` | `POST /editor/issues/{id}/articles` | `MISSING` | `editor`, `admin` | Associates an `accepted` submission with this issue. |
| Remove Article from Issue | `IssueBuilder.tsx` | Updated issue assignment via `api.removeFromIssue()` | `DELETE /editor/issues/{id}/articles/{subId}` | `MISSING` | `editor`, `admin` | Unassigns submission, returning it to accepted unscheduled pool. |
| Reorder Table of Contents | `TocDraggableItem.tsx`, `IssueBuilder.tsx` | Reordered array via `api.reorderIssue()` | `PUT /editor/issues/{id}/toc/reorder` | `MISSING` | `editor`, `admin` | Accessible drag-and-drop / keyboard reordering. Persists sequential order indices. |
| Publish Issue | `IssueBuilder.tsx`, `PublishChecklist.tsx` | Published `Issue` via `api.publishIssue()` | `POST /editor/issues/{id}/publish` | `MISSING` | `editor`, `admin` | Atomically validates pre-pub checklist, converts accepted submissions to published articles, assigns sequential DOIs, and updates public catalog. |

---

### H. Admin & System Governance

| Operation / Screen | UI Component / Hook | Frontend Data Consumed | Backend Endpoint & Method | Status | Auth & Permissions | Notes & Data Shape Differences |
|---|---|---|---|---|---|---|
| Admin Overview Metrics | `apps/web/src/app/[locale]/admin/page.tsx` | `AdminStats` via `api.getAdminStats()` | `GET /admin/stats` | `MISSING` | `admin` strictly | Aggregates registered users, submissions, published articles, and monthly deltas. |
| List All Users | `UsersTable.tsx` | `User[]` via `api.listUsers()` | `GET /admin/users` | `MISSING` | `admin` strictly | Returns all users with role, status, email, affiliation, and paper activity counts. |
| Change User Role | `ChangeRoleDialog.tsx` | `User` via `api.setUserRole()` | `PUT /admin/users/{id}/role` | `MISSING` | `admin` strictly | Updates `user_metadata.role` and DB profile; takes effect upon next JWT issuance; logs audit entry. |
| Invite New User | `InviteUserDialog.tsx` | `User` via `api.inviteUser()` | `POST /admin/users/invite` | `MISSING` | `admin` strictly | Dispatches Supabase Auth invite email with designated initial role; logs audit entry. |
| Deactivate / Reactivate User | `UsersTable.tsx` | Status change via `api.deactivateUser()` / `reactivateUser()` | `PUT /admin/users/{id}/status` | `MISSING` | `admin` strictly | Toggles `active` flag; blocks sign-in or invalidates existing sessions; logs audit entry. |
| Journal Configuration Settings | `JournalSettingsForm.tsx` | `JournalSettings` via `api.getSettings()` / `updateSettings()` | `GET/PUT /admin/settings` | `MISSING` | `admin` strictly | General info, review round duration (default 21d), double-blind locked mode, required reviews (default 2). |
| Email Notification Templates | `EmailTemplateEditor.tsx` | `EmailTemplate[]` via `api.getEmailTemplates()` / `updateEmailTemplate()` | `GET/PUT /admin/email-templates/{id}` | `MISSING` | `admin` strictly | Configurable triggers (`submission_received`, `reviewer_invited`, etc.) with merge field replacement. |
| View System Audit Log | `AuditLogTable.tsx` | `AuditEntry[]` via `api.getAuditLog()` | `GET /admin/audit-log` | `MISSING` | `admin` strictly | Queryable immutable ledger of administrative and editorial actions. Filterable by action, actor, target. |
| Reset Demo Data | `DemoToolsPanel.tsx` | Void via `api.resetDemoData()` | `POST /admin/demo/reset` | `MISSING` | Dev / Mock only | Resets database or local storage to initial seed data. Disabled in production environments. |

---

## 3. Auth, Permissions & JWT Claims Architecture

### JWT Claims Contract
All API requests must supply a Bearer token issued by Supabase Auth with custom claims injected by the database auth hook:

```json
{
  "sub": "usr-editor-01",
  "email": "editor@journal.example",
  "user_metadata": {
    "role": "editor",
    "full_name": "Hélène Vance",
    "locale": "fr"
  },
  "app_metadata": {
    "provider": "email",
    "journal_role": "editor"
  }
}
```

### Critical RLS Policies Required in Supabase

1. **Double-Blind Separation**:
   - `assignments`: Reviewers can SELECT only rows where `reviewer_id = auth.uid()` and `status in ('invited', 'accepted', 'completed')`.
   - `submissions`: Reviewers have ZERO select access to `public.submissions` or `public.submission_versions` (caller RLS). They must read strictly through a secure view or SECURITY DEFINER function (`reviewer_can_read_blind_copy`).
   - `manuscripts-anonymized`: Reviewers can download verified blind copies only when an active assignment exists and the blind copy is verified by an editor.

2. **Conflict of Interest (COI) Defense**:
   - An editor whose `auth.uid() = submission.author_id` cannot verify blind copies, cannot assign reviewers, and cannot record editorial decisions for that submission.
   - An author cannot be assigned as reviewer to their own paper (`reviewer_id != submission.author_id`).
   - A reviewer cannot have duplicate active assignments in the same round.

3. **Confidential Editorial Notes**:
   - `editor_notes`: RLS policy allows SELECT/INSERT/DELETE strictly to users with JWT claim `role in ('editor', 'admin')`. Never exposed to author or reviewer tokens.

---

## 4. Priority-Ordered Backend Implementation Packages

To achieve 100% full-stack integration, the backend team should deliver the missing endpoints in four sequential packages:

### Package 1: Reviewer Workspace & Double-Blind Endpoints (Urgency: High)
- **Goal**: Enable reviewers to log in, view invitations, accept/decline, read blind copies, and submit rubric evaluations.
- **Routes to create**:
  - `GET /reviewer/assignments`
  - `GET /reviewer/assignments/{id}`
  - `POST /reviewer/assignments/{id}/respond`
  - `PUT /reviewer/assignments/{id}/review/draft`
  - `POST /reviewer/assignments/{id}/review`
  - `POST /reviewer/assignments/{id}/extend-request`
  - `POST /reviewer/assignments/{id}/report-conflict`

### Package 2: Editor Pipeline & Decision Engine (Urgency: High)
- **Goal**: Complete the editorial pipeline from triage to final decision.
- **Routes to create**:
  - `GET /editor/dashboard/stats`
  - `GET /editor/dashboard/attention`
  - `GET /editor/submissions`
  - `POST /submissions/{id}/desk-reject`
  - `GET /editor/reviewers/candidates`
  - `POST /submissions/{id}/assignments`
  - `POST /assignments/{id}/remind`
  - `GET /submissions/{id}/reviews`
  - `POST /submissions/{id}/decide`
  - `GET/POST /submissions/{id}/notes`

### Package 3: Issue Builder & Atomic Publishing (Urgency: Medium)
- **Goal**: Allow editors to assemble accepted articles into issues, reorder ToC, and atomically publish with DOIs.
- **Routes to create**:
  - `GET/POST /editor/issues`
  - `POST/DELETE /editor/issues/{id}/articles`
  - `PUT /editor/issues/{id}/toc/reorder`
  - `GET /editor/issues/{id}/checklist`
  - `POST /editor/issues/{id}/publish` (assigns DOIs and creates published article records)

### Package 4: Administration, Governance & Audit Logging (Urgency: Medium)
- **Goal**: Journal administration, user role management, system settings, and immutable audit tracking.
- **Routes to create**:
  - `GET /admin/stats`
  - `GET /admin/users`
  - `PUT /admin/users/{id}/role`
  - `POST /admin/users/invite`
  - `PUT /admin/users/{id}/status`
  - `GET/PUT /admin/settings`
  - `GET/PUT /admin/email-templates/{id}`
  - `GET /admin/audit-log`
