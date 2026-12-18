-- =============================================================================
-- 20261218100300_publishing.sql
-- Package 3 — Issue builder & publishing, public catalog
--
--   submissions.published_pdf_path     path in the public `published` bucket
--   guard_submission_editorial         now also protects published_pdf_path
--   public.publish_issue(uuid)         atomic publish (editor JWT, COI enforced)
--   published_articles view            + pdf_path column (appended)
-- =============================================================================

alter table public.submissions
  add column if not exists published_pdf_path text;

comment on column public.submissions.published_pdf_path is
  'Object path of the final PDF in the public `published` bucket ({submission_id}/v{round}.pdf). '
  'Set by the backend after publication.';

-- ── Editorial-column guard: add published_pdf_path ───────────────────────────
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
       new.decision_note       is distinct from old.decision_note
    or new.decided_at          is distinct from old.decided_at
    or new.published_at        is distinct from old.published_at
    or new.doi                 is distinct from old.doi
    or new.issue_id            is distinct from old.issue_id
    or new.article_order       is distinct from old.article_order
    or new.author_id           is distinct from old.author_id
    or new.published_pdf_path  is distinct from old.published_pdf_path
  ) then
    raise exception 'permission denied: editorial fields are editor-only'
      using errcode = 'insufficient_privilege';
  end if;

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

-- ── Atomic publication ───────────────────────────────────────────────────────
-- Called with the editor's JWT (user-scoped client) so status history records the
-- editor and the COI guard applies to every article. All-or-nothing.
create or replace function public.publish_issue(p_issue_id uuid)
  returns public.issues
  language plpgsql
  security definer
  set search_path = ''
as $$
declare
  v_issue public.issues;
  v_count int;
begin
  if (select auth.uid()) is not null and not private.is_editor_or_admin() then
    raise exception 'permission denied: editors only'
      using errcode = 'insufficient_privilege';
  end if;

  select * into v_issue from public.issues where id = p_issue_id for update;
  if not found then
    raise exception 'issue not found' using errcode = 'no_data_found';
  end if;
  if v_issue.status <> 'draft' then
    raise exception 'issue is already published' using errcode = 'check_violation';
  end if;

  select count(*) into v_count from public.submissions where issue_id = p_issue_id;
  if v_count = 0 then
    raise exception 'issue has no articles' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.submissions
             where issue_id = p_issue_id and status <> 'accepted') then
    raise exception 'every article must be accepted' using errcode = 'check_violation';
  end if;

  update public.submissions
     set status = 'published', published_at = now()
   where issue_id = p_issue_id;

  update public.issues
     set status = 'published', published_at = now()
   where id = p_issue_id
   returning * into v_issue;

  return v_issue;
end;
$$;

revoke all on function public.publish_issue(uuid) from public, anon;
grant execute on function public.publish_issue(uuid) to authenticated;

comment on function public.publish_issue(uuid) is
  'Publishes a draft issue and all its (accepted) articles atomically. Editors/admins only; '
  'an editor cannot publish an issue containing their own article (COI guard).';

-- ── published_articles: append pdf_path (same gate, same grants) ─────────────
create or replace view public.published_articles as
select
  s.id,
  s.manuscript_language,
  s.title,
  s.abstract,
  s.keywords,
  s.doi,
  s.published_at,
  s.issue_id,
  s.article_order,
  i.volume,
  i.number,
  i.year,
  s.published_pdf_path as pdf_path
from public.submissions s
join public.issues       i on i.id = s.issue_id
-- GATE: both submission and parent issue must be published
where s.status   = 'published'
  and i.status   = 'published';
