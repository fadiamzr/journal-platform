# FastAPI Backend Core API & Security Specification

This document details the architecture, configuration, security model, token verification mechanics, and route contracts for the **Journal Platform FastAPI backend** (`apps/api`).

---

## 1. Environment Configuration

Settings are managed via Pydantic Settings and automatically loaded from `apps/api/.env`.

| Variable | Type | Default | Required | Description |
|---|---|---|---|---|
| `APP_ENV` | String | `development` | No | Application environment (`development` or `production`). Debug routes exist only in development. |
| `LOG_LEVEL` | String | `INFO` | No | Logging verbosity (`DEBUG`, `INFO`, `WARNING`, `ERROR`). |
| `SUPABASE_URL` | String | — | **Yes** | Base URL for your Supabase project (e.g. `https://<ref>.supabase.co`). |
| `SUPABASE_SECRET_KEY` | SecretStr | — | **Yes** | Supabase Secret API key ("new-format secret key" or service role key). Used only in `apikey` header. |
| `SUPABASE_JWKS_URL` | String | — | **Yes** | Supabase Auth JWKS endpoint (`https://<ref>.supabase.co/auth/v1/.well-known/jwks.json`). |
| `SUPABASE_PUBLISHABLE_KEY` | String | `""` | No (Lazy) | Supabase Publishable Key for user-scoped PostgREST client. Endpoints that require it return 503 if omitted. |
| `JWT_AUDIENCE` | String | `authenticated` | No | Expected JWT `aud` claim for authenticated Supabase users. |
| `JWKS_CACHE_TTL_SECONDS` | Integer | `600` | No | Duration (in seconds) to cache fetched public JWKS in memory. |
| `CORS_ORIGINS` | String | `""` | No | Comma-delimited list of permitted CORS browser origins. |
| `MAX_UPLOAD_MB` | Integer | `50` | No | Maximum allowed payload upload size in megabytes. |
| `SIGNED_URL_SECONDS` | Integer | `300` | No | Validity duration (in seconds) for temporary signed file download URLs. |
| `DATABASE_URL` | SecretStr | `None` | No | PostgreSQL connection URI for administrative or batch operations. |
| `LLM_PROVIDER` | String | `None` | No | AI provider identifier (optional in Phase 4). |
| `GEMINI_API_KEY` | SecretStr | `None` | No | Gemini API key (optional in Phase 4). |
| `GEMINI_MODEL` | String | `None` | No | Target Gemini model name (optional in Phase 4). |

> [!IMPORTANT]
> If any required configuration variables (`SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_JWKS_URL`) are missing or empty on startup, the application terminates immediately with a clear error listing the **variable names only**, preventing credential leakage.

---

## 2. JWT Verification & Cryptographic Security

Supabase Auth signs user access tokens using asymmetric cryptography (ECC P-256 / ES256). The FastAPI backend verifies every incoming token directly against Supabase's published JWKS without requiring a database query.

### Verification Lifecycle
1. **Algorithm Lockdown**:
   - Verification accepts **`ES256` ONLY**.
   - PyJWT strictly rejects `none`, `HS256`, `RS256`, or any other algorithm. This entirely eliminates algorithm-confusion attacks (e.g. attempting to sign an HMAC token using the public key as the secret).
2. **JWKS Key Resolution**:
   - The token header `kid` (Key ID) is matched against the in-memory keyset.
   - Keyset is cached in memory for `JWKS_CACHE_TTL_SECONDS` (default: 10 minutes), preventing repetitive network round-trips.
3. **Unknown `kid` Rate-Limiting**:
   - If a token contains a `kid` not present in the cached JWKS (e.g. during a key rotation), the service will refresh the JWKS **once**.
   - To defend against denial-of-service (DoS) attacks where an attacker floods requests with random `kid` values, JWKS refresh for unknown keys is rate-limited to **at most once per 60 seconds**.
4. **Claim Validation**:
   - `iss` (Issuer): Must match `{SUPABASE_URL}/auth/v1`.
   - `aud` (Audience): Must match `JWT_AUDIENCE` (`authenticated`).
   - `exp` (Expiration) & `iat` (Issued At): Enforced with a 30-second clock skew tolerance (`leeway = 30`).
   - Required claims: `sub`, `exp`, `aud`, `iss`.

---

## 3. Authorization Model: 401 vs 403 & Role Semantics

### 401 Unauthorized vs 403 Forbidden
The platform enforces a clear, unambiguous boundary between authentication failures and permission denials:

| Status Code | Reason | Response Details |
|---|---|---|
| **401 Unauthorized** | Token is missing, malformed, expired, has invalid signature, invalid audience/issuer, or uses an untrusted key. | Always includes `WWW-Authenticate: Bearer` header. Returns generic message `"invalid or expired token"`. Internal logger records root cause without token. |
| **403 Forbidden** | Token is valid, but authenticated user lacks required platform permissions. | Returns message `"forbidden: insufficient permissions"`. |

### Role Hierarchy & Semantics
Roles are authored in PostgreSQL enum `public.user_role` (`author`, `reviewer`, `editor`, `admin`) and embedded in the token's top-level `user_role` claim by the custom hook.

- **Admin Inheritance**: Administrators (`admin`) automatically inherit access to all routes permitting editors (`editor`).
- **Exact Matching**: Other roles (`author`, `reviewer`, `admin`) require an exact match unless explicitly grouped.
- **Null / Missing Role**: If `user_role` is `null` or unassigned, the user can authenticate (`/me` succeeds with `user_role: null`), but **all role-guarded endpoints immediately reject with 403**.

---

## 4. Centralized Uniform Error Shape

All application errors—including HTTP exceptions, Pydantic validation errors, and unhandled server exceptions—are serialized into a consistent, predictable JSON schema:

```json
{
  "error": {
    "code": "unauthorized",
    "message": "invalid or expired token",
    "request_id": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d"
  }
}
```

### Common Error Codes
- `unauthorized` (401): Missing, malformed, or invalid bearer token.
- `forbidden` (403): Role or permission check failed.
- `not_found` (404): Endpoint or entity not found.
- `validation_error` (422): Request schema or parameter validation failure.
- `internal_error` (500): Unhandled exception (stack trace logged internally, never returned).
- `service_unavailable` (503): Readiness probe failed (e.g. JWKS or Auth unreachable).

---

## 5. Route Table

### Core & Health
| Method | Path | Auth Required | Allowed Roles | Description |
|---|---|---|---|---|
| `GET` | `/health` | No | Public | Liveness probe; returns service status, environment, and version. |
| `GET` | `/health/ready` | No | Public | Readiness probe; checks JWKS and Supabase Auth connectivity. Returns 200 or 503. |
| `GET` | `/me` | Yes (Bearer) | Any authenticated | Returns user ID, email, role from JWT, and profile from database. |
| `GET` | `/debug/author` | Yes (Bearer) | `author` | **Development only**: Tests author access guard. |
| `GET` | `/debug/reviewer` | Yes (Bearer) | `reviewer` | **Development only**: Tests reviewer access guard. |
| `GET` | `/debug/editor` | Yes (Bearer) | `editor`, `admin` | **Development only**: Tests editor access guard (permits admin). |
| `GET` | `/debug/admin` | Yes (Bearer) | `admin` | **Development only**: Tests strict admin access guard. |

### Submissions & Workflow (Stage 1A)
| Method | Path | Auth Required | Allowed Roles | Description |
|---|---|---|---|---|
| `POST` | `/submissions` | Yes (Bearer) | Any authenticated | Creates a draft submission for the authenticated author. |
| `GET` | `/submissions` | Yes (Bearer) | Any authenticated | List submissions: own submissions for authors, all submissions for editors/admins. Query: `status`, `limit` (1–100, default 20), `offset`, `mine` (bool, default false: when true, only submissions the caller authored, for every role). |
| `GET` | `/submissions/{id}` | Yes (Bearer) | Owner, Editor, Admin | Detailed view including metadata, authors, versions summary, and status history. |
| `PUT` | `/submissions/{id}/metadata` | Yes (Bearer) | Owner, Editor, Admin | Update titles, abstracts, and keywords (draft or revisions_requested). |
| `PUT` | `/submissions/{id}/authors` | Yes (Bearer) | Owner, Editor, Admin | Replace declared authors list (draft or revisions_requested). |
| `POST` | `/submissions/{id}/manuscript` | Yes (Bearer) | Owner, Editor, Admin | Upload full manuscript PDF (multipart). |
| `POST` | `/submissions/{id}/blind-copy` | Yes (Bearer) | Owner, Editor, Admin | Upload anonymized blind copy PDF (strips metadata, scans trace warnings). |
| `POST` | `/submissions/{id}/submit` | Yes (Bearer) | Owner, Editor, Admin | Validate required files and metadata, transition draft -> submitted or revisions -> submitted. |
| `GET` | `/submissions/{id}/files/{kind}` | Yes (Bearer) | Owner, Editor, Admin | Returns short-lived signed URL (300 s) for manuscript or blind-copy download. |
| `POST` | `/submissions/{id}/blind-copy/verify` | Yes (Bearer) | `editor`, `admin` (No COI) | Mark blind copy verified for the current round. |
| `POST` | `/submissions/{id}/blind-copy/reject` | Yes (Bearer) | `editor`, `admin` (No COI) | Reject blind copy with review note, requesting replacement. |
| `POST` | `/submissions/{id}/start-review` | Yes (Bearer) | `editor`, `admin` (No COI) | Transition submitted -> in_review (requires verified blind copy). |

### Packages 1-4
| Method | Path | Allowed | Description |
|---|---|---|---|
| `PATCH` | `/me/profile` | Any authenticated | Own name, affiliation, ORCID, locale, notification preferences |
| `GET` | `/me/notifications` | Any authenticated | In-app notifications (`event` keys, translated by the web app) |
| `POST` | `/me/notifications/{id}/read`, `/me/notifications/read-all` | Any authenticated | Mark read (204) |
| `GET` | `/reviewer/assignments`, `/reviewer/assignments/{id}` | Assigned user (any role) | Blind projection, never author fields or paths |
| `POST` | `/reviewer/assignments/{id}/respond` | Assigned user | `{accept, decline_reason}` |
| `GET` | `/reviewer/assignments/{id}/file` | Assigned user, accepted, verified copy | Signed URL of the blind copy |
| `GET`/`PUT`/`POST` | `/reviewer/assignments/{id}/review[/draft]` | Assigned user, accepted | Read, save draft, submit (marks completed) |
| `POST` | `/reviewer/assignments/{id}/extend-request`, `/report-conflict` | Assigned user | 201 |
| `GET` | `/editor/submissions`, `/editor/dashboard/stats`, `/editor/dashboard/attention`, `/editor/activity`, `/editor/reviewers/candidates` | `editor`, `admin` | Pipeline and dashboard |
| `POST` | `/submissions/{id}/desk-reject`, `/submissions/{id}/decide` | `editor`, `admin` (No COI) | Decision letter stored in `decision_note` |
| `POST` | `/submissions/{id}/assignments` | `editor`, `admin` (No COI) | Invite reviewer (default due date from settings) |
| `POST`/`PUT`/`DELETE` | `/assignments/{id}/remind`, `/assignments/{id}/due-date`, `/assignments/{id}` | `editor`, `admin` | Reminder (24 h cooldown), due date, withdraw |
| `GET` | `/submissions/{id}/reviews` | `editor`, `admin` (No COI) | All reviews incl. confidential comments |
| `GET`/`POST` | `/submissions/{id}/notes`; `DELETE /editor/notes/{id}` | `editor`, `admin` (No COI) | Confidential notes |
| `GET` | `/submissions/{id}/feedback` | Owner | Anonymized reviews ("Reviewer 1") after a decision, no confidential comments |
| `DELETE` | `/submissions/{id}` | Owner, draft only | Deletes the draft and its files |
| `GET`/`POST` | `/editor/issues`, `/editor/issues/{id}` | `editor`, `admin` | List, create, detail |
| `POST`/`DELETE`/`PUT`/`PATCH` | `/editor/issues/{id}/articles[/{sub}]`, `/toc/reorder` | `editor`, `admin` | Table of contents and DOI |
| `GET`/`POST` | `/editor/issues/{id}/checklist`, `/editor/issues/{id}/publish` | `editor`, `admin` | Atomic publish (SQL `publish_issue`), PDFs copied to `published` |
| `GET` | `/public/issues[/{id}]`, `/public/articles[/{id}]` | Public | Published catalog, never e-mails |
| `GET`/`PUT`/`POST` | `/admin/stats`, `/admin/users`, `/admin/users/{id}/role`, `/admin/users/invite`, `/admin/users/{id}/status`, `/admin/users/{id}/activity`, `/admin/settings`, `/admin/email-templates[/{key}]`, `/admin/audit-log` | `admin` | Administration; own role/status cannot be changed (409) |

**Submission summary shape** (`POST /submissions`, `GET /submissions`, `PUT /submissions/{id}/metadata`): `id`, `author_id`, `status`, `manuscript_language`, `title`, `abstract`, `keywords`, `current_round`, `created_at`, `updated_at`. `author_id` is returned only to the submission's own author and to editors/admins; for anyone else it is `null`.

> [!NOTE]
> All `/debug/*` routes are conditionally registered **only** when `APP_ENV=development`. In production (`APP_ENV=production`), these routes are omitted entirely, returning 404 Not Found.


---

## 6. Tracing & Logging Redaction

- **Request ID Echo**: Every request is assigned a unique `X-Request-ID` (either adopted from incoming headers if sanitized, or newly generated via UUID4). The ID is reflected in the response headers and attached to every log record.
- **Sensitive String Scrubbing**: The logging pipeline employs a `RedactingFilter` that scrubs Bearer tokens, Supabase API keys (<secret-key>, <publishable-key>), raw JWT signatures, and database URLs containing passwords, replacing them with `[REDACTED]`.
