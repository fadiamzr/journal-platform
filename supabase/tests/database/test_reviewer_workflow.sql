-- =============================================================================
-- test_reviewer_workflow.sql
-- Package 1: extension requests and conflict reports (backend-written tables).
-- Plan: 10 assertions.
--
-- UUIDs (prefix e1..e9 to avoid clashes with other files):
--   author   e1000000-...-01   reviewer A e2000000-...-01   reviewer B e3000000-...-01
--   editor   e4000000-...-01   submission e5000000-...-01
--   assign A e6000000-...-01   assign B   e7000000-...-01
-- =============================================================================
begin;
select plan(10);

insert into auth.users
  (id, instance_id, aud, role, email,
   raw_app_meta_data, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
values
  ('e1000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000',
   'authenticated','authenticated','rw_author@test.local','{}','{}',now(),now(),now()),
  ('e2000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000',
   'authenticated','authenticated','rw_rev_a@test.local','{}','{}',now(),now(),now()),
  ('e3000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000',
   'authenticated','authenticated','rw_rev_b@test.local','{}','{}',now(),now(),now()),
  ('e4000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000',
   'authenticated','authenticated','rw_editor@test.local','{}','{}',now(),now(),now());

update public.user_profiles set role = 'editor' where id = 'e4000000-0000-0000-0000-000000000001';

insert into public.submissions (id, author_id, status, manuscript_language, title)
values ('e5000000-0000-0000-0000-000000000001', 'e1000000-0000-0000-0000-000000000001',
        'in_review', 'en', '{"en": "Workflow Paper"}'::jsonb);

insert into public.reviewer_assignments (id, submission_id, round, reviewer_id, status, invited_by)
values
  ('e6000000-0000-0000-0000-000000000001','e5000000-0000-0000-0000-000000000001', 1,
   'e2000000-0000-0000-0000-000000000001','accepted','e4000000-0000-0000-0000-000000000001'),
  ('e7000000-0000-0000-0000-000000000001','e5000000-0000-0000-0000-000000000001', 1,
   'e3000000-0000-0000-0000-000000000001','accepted','e4000000-0000-0000-0000-000000000001');

-- Rows written as the backend would (postgres / service role)
insert into public.assignment_extension_requests (assignment_id, requested_by, proposed_due_at, reason)
values ('e6000000-0000-0000-0000-000000000001','e2000000-0000-0000-0000-000000000001',
        now() + interval '30 days', 'Conference travel');
insert into public.assignment_conflict_reports (assignment_id, reported_by, reason)
values ('e7000000-0000-0000-0000-000000000001','e3000000-0000-0000-0000-000000000001',
        'I know the authors');

-- (1-2) schema
select has_column('public', 'reviewer_assignments', 'decline_reason',
  'reviewer_assignments has decline_reason');
select has_column('public', 'reviewer_assignments', 'completed_at',
  'reviewer_assignments has completed_at');

-- ── Reviewer A ───────────────────────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);

select is((select count(*)::int from public.assignment_extension_requests), 1,
  'reviewer A sees own extension request');
select is((select count(*)::int from public.assignment_conflict_reports), 0,
  'reviewer A does not see reviewer B conflict report');
select throws_ok(
  $$insert into public.assignment_extension_requests (assignment_id, requested_by, proposed_due_at, reason)
    values ('e6000000-0000-0000-0000-000000000001','e2000000-0000-0000-0000-000000000001', now(), 'x')$$,
  '42501', null, 'reviewer cannot insert extension requests directly');
select throws_ok(
  $$update public.reviewer_assignments set decline_reason = 'x'
    where id = 'e6000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'reviewer cannot write decline_reason directly');

-- ── Author ───────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims',
  '{"sub":"e1000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((select count(*)::int from public.assignment_extension_requests), 0,
  'author sees no extension requests');
select is((select count(*)::int from public.assignment_conflict_reports), 0,
  'author sees no conflict reports');

-- ── Editor ───────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims',
  '{"sub":"e4000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((select count(*)::int from public.assignment_conflict_reports
           where assignment_id = 'e7000000-0000-0000-0000-000000000001'), 1,
  'editor sees conflict reports');

-- ── Anon ─────────────────────────────────────────────────────────────────────
reset role;
set local role anon;
select throws_ok('select 1 from public.assignment_extension_requests',
  '42501', null, 'anon cannot read extension requests');

reset role;
select * from finish();
rollback;
