-- =============================================================================
-- 20261218100000_reviewer_workflow.sql
-- Package 1 — Reviewer workspace
--
-- Adds:
--   reviewer_assignments.decline_reason, reviewer_assignments.completed_at
--   public.assignment_extension_requests  (reviewer asks for a later due date)
--   public.assignment_conflict_reports    (reviewer recuses for a conflict)
--
-- Both new tables are written ONLY by the backend (service role) after the API
-- has checked that the caller owns an active assignment. Clients get SELECT:
-- reviewers see their own rows, editors/admins see all. Authors see nothing.
-- =============================================================================

alter table public.reviewer_assignments
  add column if not exists decline_reason text,
  add column if not exists completed_at   timestamptz;

comment on column public.reviewer_assignments.decline_reason is
  'Optional reason given by the reviewer when declining or recusing. Written by the backend.';

-- ── assignment_extension_requests ────────────────────────────────────────────
create table public.assignment_extension_requests (
  id              uuid        primary key default gen_random_uuid(),
  assignment_id   uuid        not null
                    references public.reviewer_assignments (id) on delete cascade,
  requested_by    uuid        not null references public.user_profiles (id),
  proposed_due_at timestamptz not null,
  reason          text        not null check (length(btrim(reason)) > 0),
  status          text        not null default 'pending'
                    check (status in ('pending', 'approved', 'rejected')),
  created_at      timestamptz not null default now(),
  resolved_at     timestamptz,
  resolved_by     uuid        references public.user_profiles (id)
);

create index idx_extension_requests_assignment
  on public.assignment_extension_requests (assignment_id);

comment on table public.assignment_extension_requests is
  'Reviewer due-date extension requests. Backend writes only; editors resolve them.';

-- ── assignment_conflict_reports ──────────────────────────────────────────────
create table public.assignment_conflict_reports (
  id            uuid        primary key default gen_random_uuid(),
  assignment_id uuid        not null
                  references public.reviewer_assignments (id) on delete cascade,
  reported_by   uuid        not null references public.user_profiles (id),
  reason        text        not null check (length(btrim(reason)) > 0),
  created_at    timestamptz not null default now()
);

create index idx_conflict_reports_assignment
  on public.assignment_conflict_reports (assignment_id);

comment on table public.assignment_conflict_reports is
  'Conflict-of-interest recusals by reviewers. The assignment is set to declined. '
  'Backend writes only.';

-- ── Grants & RLS ─────────────────────────────────────────────────────────────
alter table public.assignment_extension_requests enable row level security;
alter table public.assignment_conflict_reports   enable row level security;

revoke all on public.assignment_extension_requests from anon, authenticated;
revoke all on public.assignment_conflict_reports   from anon, authenticated;

grant select on public.assignment_extension_requests to authenticated;
grant select on public.assignment_conflict_reports   to authenticated;

create policy "extension_requests: reviewer selects own"
  on public.assignment_extension_requests for select
  to authenticated
  using (requested_by = (select auth.uid()));

create policy "extension_requests: editor or admin selects all"
  on public.assignment_extension_requests for select
  to authenticated
  using (private.is_editor_or_admin());

create policy "conflict_reports: reviewer selects own"
  on public.assignment_conflict_reports for select
  to authenticated
  using (reported_by = (select auth.uid()));

create policy "conflict_reports: editor or admin selects all"
  on public.assignment_conflict_reports for select
  to authenticated
  using (private.is_editor_or_admin());
