-- =============================================================================
-- test_notifications.sql — owner-only read, read_at-only update, backend-only insert.
-- Plan: 7 assertions.
-- =============================================================================
begin;
select plan(7);

insert into auth.users
  (id, instance_id, aud, role, email,
   raw_app_meta_data, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
values
  ('f1000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000',
   'authenticated','authenticated','nt_a@test.local','{}','{}',now(),now(),now()),
  ('f2000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000',
   'authenticated','authenticated','nt_b@test.local','{}','{}',now(),now(),now());

insert into public.notifications (id, user_id, kind, event, link)
values ('f3000000-0000-0000-0000-000000000001','f1000000-0000-0000-0000-000000000001',
        'review','review_submitted','/editor/abc');

select throws_ok(
  $$insert into public.notifications (user_id, event, link)
    values ('f1000000-0000-0000-0000-000000000001', 'Bad Event!', null)$$,
  '23514', null, 'event must be a lowercase key');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"f2000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((select count(*)::int from public.notifications), 0, 'user B sees no rows of user A');
select throws_ok(
  $$insert into public.notifications (user_id, event) values
    ('f2000000-0000-0000-0000-000000000001', 'x')$$,
  '42501', null, 'clients cannot insert notifications');

select set_config('request.jwt.claims',
  '{"sub":"f1000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((select count(*)::int from public.notifications), 1, 'owner sees own row');
update public.notifications set read_at = now()
 where id = 'f3000000-0000-0000-0000-000000000001';
select isnt((select read_at from public.notifications
             where id = 'f3000000-0000-0000-0000-000000000001'), null::timestamptz,
  'owner can mark read');
select throws_ok(
  $$update public.notifications set event = 'tampered'
    where id = 'f3000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'owner cannot change event');

reset role;
set local role anon;
select throws_ok('select 1 from public.notifications', '42501', null, 'anon has no access');

reset role;
select * from finish();
rollback;
