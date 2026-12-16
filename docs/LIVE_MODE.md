# Live Mode (Package 0)

How to run the web app against the real FastAPI backend and the hosted Supabase project, what works live today, and how to fix the usual problems.

Mock mode stays the default (`NEXT_PUBLIC_API_MODE=mock`) and needs no setup.

---

## 1. What is live in Package 0

| Area | Live? | Backed by |
|---|---|---|
| Register, sign in, sign out | Yes | Supabase Auth directly (no backend proxy) |
| Forgot / reset password | Yes | Supabase Auth → `/auth/callback?type=recovery` → `/[locale]/reset-password` |
| Current user and role | Yes | `GET /me`; falls back to the top-level `user_role` JWT claim |
| Author dashboard | Yes | `GET /submissions?mine=true` (only the caller's own submissions, for every role) |
| Submission wizard, detail, revision | Yes | `POST /submissions`, `PUT .../metadata`, `PUT .../authors`, `POST .../manuscript`, `POST .../blind-copy`, `POST .../submit` |
| AI extraction | Yes | `POST /submissions/{id}/extract`, then polling `GET /submissions/{id}/extraction` |
| File downloads | Yes | `GET /submissions/{id}/files/{manuscript\|blind-copy}` (300 s signed URL; owner, editor, admin only) |
| Editor pipeline list | Yes | `GET /submissions` (all, for editors/admins). Own submissions are flagged as a conflict of interest and their actions are hidden |
| Editor submission detail | Yes | `GET /submissions/{id}` |
| Blind copy verify / reject, start review | Yes | `POST .../blind-copy/verify`, `POST .../blind-copy/reject`, `POST .../start-review` |
| Public site (home, issues, articles, search) | **Mock catalog** | Public read endpoints are not built yet (Package 3) |
| Editor dashboard, desk reject, reviewers, decisions, notes | No: "not available yet" panel | Package 2 |
| Reviewer workspace | No: "not available yet" panel | Package 1 |
| Issues and publishing | No: "not available yet" panel | Package 3 |
| Admin (users, settings, audit), profile editing | No: "not available yet" panel | Package 4 |

The single source of truth is `LIVE_CAPABILITIES` in `apps/web/src/lib/api/capabilities.ts`. Pages whose main operation is `false` there are wrapped in `LiveGate` (`components/portal/LiveGate.tsx`). They show `ComingSoonLive` and never call the API. Live mode never shows demo personas.

Live client code: `apps/web/src/lib/api/live/` (`index.ts` client, `auth.ts` Supabase auth, `http.ts` fetch/upload with Bearer token and one refresh-retry on 401, `adapters.ts` JSON mapping).

---

## 2. Configuration

### Web: `apps/web/.env.local` (copy from `.env.example`)

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_API_MODE` | `live` |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the project's **publishable** key (never the secret key) |

`NEXT_PUBLIC_*` values are compiled into the browser bundle. Restart `pnpm dev` after changing them. If the Supabase values are missing, portal and auth pages show a setup error (`LiveConfigError`) instead of crashing.

### API: `apps/api/.env`

See `docs/API.md` §1. For live mode, also set `CORS_ORIGINS=http://localhost:3000`.

### Supabase dashboard (hosted dev project)

1. **Authentication → Hooks → Customize Access Token**: Postgres function `public.custom_access_token_hook` enabled (see `docs/AUTH.md` §4).
2. **Authentication → URL Configuration**:
   - Site URL `http://localhost:3000`.
   - Redirect URLs include `http://localhost:3000/auth/callback` (query strings such as `?type=recovery&locale=fr` are added by the app).
3. **Authentication → Providers → Email**: email confirmation on or off as you prefer. When it is on, the confirmation link goes through `/auth/callback`.

---

## 3. Start order (PowerShell, repo root)

```powershell
# 1. API
cd apps\api
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000

# 2. Web (second terminal)
cd apps\web
pnpm dev
```

Open `http://localhost:3000/en/login`.

---

## 4. Roles in live mode

- New accounts are always `author` (DB trigger). Promote with `admin_set_user_role(uuid, role)` (or the bootstrap SQL in `docs/AUTH.md` §5 for the first admin).
- The role reaches the browser as the top-level JWT claim `user_role`. **Role changes apply at next sign-in**, so sign out and back in after a change.
- An editor/admin can also author papers. `/author` only lists their own papers (`?mine=true`). In the pipeline those papers carry a conflict-of-interest badge with no actions, and the API refuses verify/reject/start-review on them with 403.
- Being a reviewer does not depend on the role: any user may be invited (Package 1).

---

## 5. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| "Setup error" panel on login or portal | `NEXT_PUBLIC_SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` missing; fix `.env.local`, restart `pnpm dev` |
| "Account not ready" after sign-in | `user_role` is null: the auth hook is not enabled, or the user has no `user_profiles` row. Enable the hook, then sign out and in |
| Logged out with `?reason=expired` | The API returned 401 twice (after one refresh). Check that the API `SUPABASE_URL` / `SUPABASE_JWKS_URL` point to the same project as the web app |
| Browser console: CORS error | `CORS_ORIGINS` in `apps/api/.env` does not include `http://localhost:3000`; restart uvicorn |
| "Cannot reach the server" | API not running on `NEXT_PUBLIC_API_URL` |
| 503 from submission endpoints | `SUPABASE_PUBLISHABLE_KEY` missing in `apps/api/.env` |
| 503 on extraction | LLM provider not configured in `apps/api/.env` |
| Reset-password link opens the portal or login | Redirect URL `http://localhost:3000/auth/callback` not allowed in Supabase URL Configuration |
| Role change not visible | Sign out and back in (Ground truth: next sign-in) |
