# Journal Platform

Replacement for Open Journal Systems for a university research journal, built by Fadia for a professor. Trilingual (en/fr/ar with RTL), double-blind peer review. Fadia writes casual, abbreviated English: keep answers short and practical, give exact Windows PowerShell commands.

## Layout
- apps/api: FastAPI, Python 3.12, venv at apps\api\.venv
- apps/web: Next.js App Router, TypeScript, Tailwind, shadcn/ui, next-intl, pnpm. NEXT_PUBLIC_API_MODE=mock|live (mock by default)
- supabase: migrations and pgTAP tests. Only the hosted dev project exists. NO Docker and no local Supabase on this machine: never run supabase start, db reset or test db.
- scripts: smoke_test, run_pgtap, auth_check, api_check, submission_check, verify.ps1, save.ps1
- Read before big tasks: @docs/INTEGRATION_MAP.md @docs/WORKFLOW.md @docs/API.md @docs/DATABASE.md @docs/AUTH.md @docs/LIVE_MODE.md @docs/FRONTEND.md (where docs disagree with "Ground truth" below, Ground truth wins and the doc should be fixed)

## Commands (Windows PowerShell, repo root)
- API tests: .\apps\api\.venv\Scripts\python.exe -m pytest -q (run in apps\api); lint: ruff check apps\api; run: uvicorn app.main:app --reload --port 8000 (in apps\api)
- Web: cd apps\web; pnpm lint; pnpm typecheck; pnpm test; pnpm build; pnpm dev
- Database: supabase db push --dry-run (ask before the real push); python scripts/run_pgtap.py --yes (root venv .\.venv). Expected pgTAP: 13 files, 149 passed (after the 20261218* migrations are pushed).
- Everything: .\scripts\verify.ps1 -Remote
- Save work: .\scripts\save.ps1 "message" (secret scan, commit, push). Always on a feature branch.

## Ground truth
- Auth: Supabase Auth; the role is a TOP-LEVEL JWT claim `user_role` (author|reviewer|editor|admin|null) added by a Postgres hook; `role` stays "authenticated". Roles live in public.user_profiles.role, changed with SQL function admin_set_user_role(uuid, role). Changes apply at next sign-in.
- Buckets: `manuscripts` (private, {author_id}/{submission_id}/v{round}.pdf), `manuscripts-anonymized` (private, {submission_id}/v{round}.pdf, backend writes only), `published` (public).
- State machine (DB trigger enforces): draft->submitted; submitted->in_review (needs verified blind copy) or rejected; in_review->accepted|revisions_requested|rejected; revisions_requested->submitted (round+1 by trigger); accepted->published|rejected.
- Blindness: reviewers never see author identity or the full manuscript; authors never see reviewer identity or confidential comments; editors see everything. Editors/admins cannot act on submissions they authored. Any user may be invited as reviewer (roles are single-valued). Blind copy must be verified by an editor before reviewers can read it.
- API uses a user-scoped client (user's JWT, RLS applies) for user actions and the admin client only for storage and privileged writes. Never expose raw storage paths; use signed URLs.
- Submission summaries carry `author_id` only for the owner and editors/admins (null for anyone else). GET /submissions?mine=true returns only the caller's own submissions for every role (author dashboard); without it, behavior is unchanged (authors: own, editors/admins: all).
- Existing endpoints are listed in docs/API.md. DOI is a plain field typed by editors (no minting). Affiliations are stored joined with "; " (UI uses arrays).
- Built (packages 1-4): reviewer workspace (/reviewer/*), editor pipeline/decisions/assignments/notes (/editor/*, /submissions/{id}/decide|desk-reject|assignments|reviews|notes|feedback), issues and atomic publishing (/editor/issues/*, SQL publish_issue), public catalog (/public/*, no auth), admin (/admin/*), profile (PATCH /me/profile), in-app notifications (/me/notifications). Not built: outgoing e-mail (templates are stored only; notifications are in-app).

## Rules
- Never read or edit real .env files; never print keys, tokens or passwords. Only .env.example is editable.
- Never weaken, skip or delete an existing test. Fix the code. Never edit an applied migration: add new ones only.
- Database changes need pgTAP tests. Backend changes need pytest tests (no network, fakes).
- The repo must never contain the literal prefixes that the secret scan in scripts\save.ps1 looks for: build fake keys by concatenation in tests.
- Frontend: design tokens only, logical Tailwind classes (RTL must mirror), lucide icons strokeWidth 1.5, every string in messages/en|fr|ar.json (parity test must pass), no academic honorifics in displayed names, keep mock mode working, accessibility checks (vitest-axe) on new screens.
- Work on a feature branch, small steps, run the relevant tests after changes, and finish each task with a short report: what changed, test results, what Fadia must verify manually.

## Status
Done: database + RLS + pgTAP, auth hook, API packages 0-4, frontend F1-F3, full live wiring (branch live-full-backend). Live mode uses only real data; only demo reset is mock-only. Next: push the 20261218* migrations, run pgTAP, manual live test, outgoing e-mail.