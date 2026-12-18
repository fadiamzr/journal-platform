-- =============================================================================
-- test_administration.sql — Package 4: profile flags, settings, templates, audit.
-- Plan: 11 assertions.   user a9000000-...-01, admin a9000000-...-02
-- =============================================================================
begin;
select plan(11);

insert into auth.users
  (id, instance_id, aud, role, email,
   raw_app_meta_data, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
values
  ('a9000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000',
   'authenticated','authenticated','ad_user@test.local','{}','{}',now(),now(),now()),
  ('a9000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000',
   'authenticated','authenticated','ad_admin@test.local','{}','{}',now(),now(),now());
update public.user_profiles set role = 'admin' where id = 'a9000000-0000-0000-0000-000000000002';

insert into public.audit_log (actor_id, action, target_type)
values ('a9000000-0000-0000-0000-000000000002', 'user.role_changed', 'user');

select is((select is_active from public.user_profiles
           where id = 'a9000000-0000-0000-0000-000000000001'), true, 'users start active');

-- ── Regular user ─────────────────────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"a9000000-0000-0000-0000-000000000001","role":"authenticated"}', true);

select lives_ok(
  $$update public.user_profiles set notification_preferences = '{"reviews": false}'
    where id = 'a9000000-0000-0000-0000-000000000001'$$,
  'user edits own notification preferences');
select throws_ok(
  $$update public.user_profiles set is_active = true
    where id = 'a9000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'user cannot change is_active');
select throws_ok(
  $$insert into public.journal_settings (key, value) values ('journal_name', '"X"')$$,
  '42501', null, 'non-admin cannot write settings');
select is((select count(*)::int from public.audit_log), 0, 'non-admin sees no audit rows');
select throws_ok(
  $$insert into public.audit_log (action) values ('x')$$,
  '42501', null, 'clients cannot write audit rows');
select is((select count(*)::int from public.email_templates), 0, 'non-admin sees no templates');

-- ── Admin ────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims',
  '{"sub":"a9000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
select lives_ok(
  $$insert into public.journal_settings (key, value) values ('required_reviews_per_round', '3')$$,
  'admin writes settings');
select throws_ok(
  $$insert into public.journal_settings (key, value) values ('unknown_key', '1')$$,
  '23514', null, 'unknown setting keys are rejected');
select is((select count(*)::int from public.audit_log), 1, 'admin reads audit log');

reset role;
set local role anon;
select throws_ok('select 1 from public.journal_settings', '42501', null,
  'anon cannot read settings');

reset role;
select * from finish();
rollback;
