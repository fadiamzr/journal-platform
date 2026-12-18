-- =============================================================================
-- test_editorial_decisions.sql
-- Package 2: editorial-column guard, editor COI in the DB, status timestamps,
-- editor_notes isolation (incl. COI), reminders_log access.
-- Plan: 14 assertions.
--
--   author      a7000000-...-01     editor E1  a7000000-...-02 (independent)
--   editor E2   a7000000-...-03 (also author of sub_coi)       reviewer a7000000-...-04
--   sub_main    a7100000-...-01 (by author, submitted)
--   sub_coi     a7100000-...-02 (by editor E2, in_review)
-- =============================================================================
begin;
select plan(14);

insert into auth.users
  (id, instance_id, aud, role, email,
   raw_app_meta_data, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
values
  ('a7000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000',
   'authenticated','authenticated','ed_author@test.local','{}','{}',now(),now(),now()),
  ('a7000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000',
   'authenticated','authenticated','ed_e1@test.local','{}','{}',now(),now(),now()),
  ('a7000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000000',
   'authenticated','authenticated','ed_e2@test.local','{}','{}',now(),now(),now()),
  ('a7000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000000',
   'authenticated','authenticated','ed_rev@test.local','{}','{}',now(),now(),now());

update public.user_profiles set role = 'editor'
 where id in ('a7000000-0000-0000-0000-000000000002','a7000000-0000-0000-0000-000000000003');

insert into public.submissions (id, author_id, status, manuscript_language, title)
values
  ('a7100000-0000-0000-0000-000000000001','a7000000-0000-0000-0000-000000000001',
   'draft','en','{"en":"Main"}'::jsonb),
  ('a7100000-0000-0000-0000-000000000002','a7000000-0000-0000-0000-000000000003',
   'in_review','en','{"en":"Own paper of editor"}'::jsonb);

insert into public.editor_notes (submission_id, author_id, body)
values
  ('a7100000-0000-0000-0000-000000000001','a7000000-0000-0000-0000-000000000002','Main note'),
  ('a7100000-0000-0000-0000-000000000002','a7000000-0000-0000-0000-000000000002','About E2 paper');

-- (1) decision_note column exists
select has_column('public','submissions','decision_note','submissions has decision_note');

-- ── Author ───────────────────────────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"a7000000-0000-0000-0000-000000000001","role":"authenticated"}', true);

select throws_ok(
  $$update public.submissions set doi = '10.1/x' where id = 'a7100000-0000-0000-0000-000000000001'$$,
  '42501', null, 'author cannot set doi on own draft');
select throws_ok(
  $$update public.submissions set decision_note = 'self-accept'
    where id = 'a7100000-0000-0000-0000-000000000001'$$,
  '42501', null, 'author cannot write decision_note');
select lives_ok(
  $$update public.submissions set status = 'submitted' where id = 'a7100000-0000-0000-0000-000000000001'$$,
  'author can still submit');
select is((select count(*)::int from public.editor_notes), 0, 'author sees no editor notes');

reset role;
select isnt((select submitted_at from public.submissions
             where id = 'a7100000-0000-0000-0000-000000000001'), null::timestamptz,
  'submitted_at stamped on submit');

-- ── Editor E2 (author of sub_coi) ────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"a7000000-0000-0000-0000-000000000003","role":"authenticated"}', true);

select throws_ok(
  $$update public.submissions set status = 'accepted' where id = 'a7100000-0000-0000-0000-000000000002'$$,
  '42501', null, 'editor cannot accept own submission (DB COI)');
select is((select count(*)::int from public.editor_notes
           where submission_id = 'a7100000-0000-0000-0000-000000000002'), 0,
  'editor cannot read notes on own submission');
select is((select count(*)::int from public.editor_notes
           where submission_id = 'a7100000-0000-0000-0000-000000000001'), 1,
  'editor reads notes on other submissions');
select throws_ok(
  $$insert into public.editor_notes (submission_id, author_id, body)
    values ('a7100000-0000-0000-0000-000000000002','a7000000-0000-0000-0000-000000000003','x')$$,
  '42501', null, 'editor cannot add note on own submission');

-- ── Editor E1 ────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims',
  '{"sub":"a7000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
select lives_ok(
  $$update public.submissions set status = 'in_review', decision_note = null
    where id = 'a7100000-0000-0000-0000-000000000001'$$,
  'independent editor can transition');
select lives_ok(
  $$update public.submissions set status = 'revisions_requested', decision_note = 'Please revise'
    where id = 'a7100000-0000-0000-0000-000000000001'$$,
  'independent editor records decision with letter');

reset role;
select isnt((select decided_at from public.submissions
             where id = 'a7100000-0000-0000-0000-000000000001'), null::timestamptz,
  'decided_at stamped on decision');

-- ── Reviewer ────────────────────────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"a7000000-0000-0000-0000-000000000004","role":"authenticated"}', true);
select is((select count(*)::int from public.reminders_log), 0,
  'non-editor sees no reminders');

reset role;
select * from finish();
rollback;
