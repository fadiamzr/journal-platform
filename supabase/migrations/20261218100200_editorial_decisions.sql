-- =============================================================================
-- 20261218100200_editorial_decisions.sql
-- Package 2 — Editor pipeline & decisions
--
--   submissions.decision_note           decision / desk-reject letter (author reads it)
--   private.guard_submission_editorial  editor-only columns + editor COI in the DB
--   private.stamp_status_times          submitted_at / decided_at / published_at
--   public.editor_notes                 confidential editor discussion (no COI access)
--   public.reminders_log                reviewer reminders (backend writes)
-- =============================================================================

alter table public.submissions
  add column if not exists decision_note text;

comment on column public.submissions.decision_note is
  'Latest editorial decision letter (desk reject, accept, revisions, reject). '
  'Visible to the submission author. Written by editors/admins or the backend only.';

-- ── Editor-only columns and editor conflict of interest ──────────────────────
-- Authors may update their own row in draft / revisions_requested (RLS), so the
-- editorial columns must be protected here. An editor/admin who authored the
-- submission is treated as its author: no editorial transitions, no editorial columns.
create or replace function private.guard_submission_editorial()
  returns trigger
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_is_editor boolean;
begin
  if v_uid is null then
    return new;  -- backend / service role
  end if;

  v_is_editor := private.is_editor_or_admin() and old.author_id <> v_uid;

  if not v_is_editor and (
       new.decision_note  is distinct from old.decision_note
    or new.decided_at     is distinct from old.decided_at
    or new.published_at   is distinct from old.published_at
    or new.doi            is distinct from old.doi
    or new.issue_id       is distinct from old.issue_id
    or new.article_order  is distinct from old.article_order
    or new.author_id      is distinct from old.author_id
  ) then
    raise exception 'permission denied: editorial fields are editor-only'
      using errcode = 'insufficient_privilege';
  end if;

  -- Authors are already limited by validate_status_transition; this closes the gap
  -- for editors/admins acting on a submission they authored.
  if new.status is distinct from old.status
     and old.author_id = v_uid
     and private.is_editor_or_admin()
     and not (old.status in ('draft', 'revisions_requested') and new.status = 'submitted') then
    raise exception 'conflict of interest: cannot act on own submission'
      using errcode = 'insufficient_privilege';
  end if;

  return new;
end;
$$;

-- Named to fire after trg_submissions_validate_transition (triggers run alphabetically)
create trigger trg_submissions_x_guard_editorial
  before update on public.submissions
  for each row execute function private.guard_submission_editorial();

-- ── Status timestamps ────────────────────────────────────────────────────────
create or replace function private.stamp_status_times()
  returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'submitted' then
      new.submitted_at := now();
    elsif new.status in ('accepted', 'rejected', 'revisions_requested') then
      new.decided_at := now();
    elsif new.status = 'published' and new.published_at is null then
      new.published_at := now();
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_submissions_y_stamp_status_times
  before update of status on public.submissions
  for each row execute function private.stamp_status_times();

-- ── Helper: may the caller act as editor on this submission? ──────────────────
create or replace function private.is_editor_without_coi(p_submission_id uuid)
  returns boolean
  language sql
  stable
  security definer
  set search_path = ''
as $$
  select private.is_editor_or_admin()
     and not exists (
       select 1 from public.submissions s
       where s.id = p_submission_id
         and s.author_id = (select auth.uid())
     );
$$;

grant execute on function private.is_editor_without_coi(uuid) to authenticated;

-- ── editor_notes ─────────────────────────────────────────────────────────────
create table public.editor_notes (
  id            uuid        primary key default gen_random_uuid(),
  submission_id uuid        not null references public.submissions (id) on delete cascade,
  author_id     uuid        not null references public.user_profiles (id),
  body          text        not null check (length(btrim(body)) between 1 and 10000),
  created_at    timestamptz not null default now()
);

create index idx_editor_notes_submission on public.editor_notes (submission_id, created_at);

comment on table public.editor_notes is
  'Confidential editorial notes. Editors/admins only, and never on a submission they authored. '
  'Authors and reviewers have no access.';

alter table public.editor_notes enable row level security;
revoke all on public.editor_notes from anon, authenticated;
grant select, insert, delete on public.editor_notes to authenticated;

create policy "editor_notes: editor without coi selects"
  on public.editor_notes for select
  to authenticated
  using (private.is_editor_without_coi(submission_id));

create policy "editor_notes: editor without coi inserts own"
  on public.editor_notes for insert
  to authenticated
  with check (
    author_id = (select auth.uid())
    and private.is_editor_without_coi(submission_id)
  );

create policy "editor_notes: writer or admin deletes"
  on public.editor_notes for delete
  to authenticated
  using (
    private.is_editor_without_coi(submission_id)
    and (author_id = (select auth.uid()) or private.is_admin())
  );

-- ── reminders_log ────────────────────────────────────────────────────────────
create table public.reminders_log (
  id            uuid        primary key default gen_random_uuid(),
  assignment_id uuid        not null references public.reviewer_assignments (id) on delete cascade,
  sent_by       uuid        not null references public.user_profiles (id),
  sent_at       timestamptz not null default now()
);

create index idx_reminders_log_assignment on public.reminders_log (assignment_id, sent_at desc);

alter table public.reminders_log enable row level security;
revoke all on public.reminders_log from anon, authenticated;
grant select on public.reminders_log to authenticated;

create policy "reminders_log: editor or admin selects"
  on public.reminders_log for select
  to authenticated
  using (private.is_editor_or_admin());
