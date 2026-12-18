-- =============================================================================
-- test_publishing.sql — Package 3: publish_issue(), COI on publish, public view.
-- Plan: 10 assertions.
--   author a8000000-...-01   editor a8000000-...-02   editor-author a8000000-...-03
--   issue I1 a8100000-...-01 (draft, one accepted article)
--   issue I2 a8100000-...-02 (draft, contains editor-author's own article)
-- =============================================================================
begin;
select plan(11);

insert into auth.users
  (id, instance_id, aud, role, email,
   raw_app_meta_data, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
values
  ('a8000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000000',
   'authenticated','authenticated','pb_author@test.local','{}','{}',now(),now(),now()),
  ('a8000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000000',
   'authenticated','authenticated','pb_editor@test.local','{}','{}',now(),now(),now()),
  ('a8000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000000',
   'authenticated','authenticated','pb_edauth@test.local','{}','{}',now(),now(),now());
update public.user_profiles set role = 'editor'
 where id in ('a8000000-0000-0000-0000-000000000002','a8000000-0000-0000-0000-000000000003');

insert into public.issues (id, volume, number, year, status) values
  ('a8100000-0000-0000-0000-000000000001', 901, 1, 2026, 'draft'),
  ('a8100000-0000-0000-0000-000000000002', 901, 2, 2026, 'draft'),
  ('a8100000-0000-0000-0000-000000000003', 901, 3, 2026, 'draft');

insert into public.submissions
  (id, author_id, status, manuscript_language, title, issue_id, article_order, published_pdf_path)
values
  ('a8200000-0000-0000-0000-000000000001','a8000000-0000-0000-0000-000000000001','accepted','en',
   '{"en":"Article One"}','a8100000-0000-0000-0000-000000000001',1,
   'a8200000-0000-0000-0000-000000000001/v1.pdf'),
  ('a8200000-0000-0000-0000-000000000002','a8000000-0000-0000-0000-000000000003','accepted','en',
   '{"en":"Editor own"}','a8100000-0000-0000-0000-000000000002',1,null),
  ('a8200000-0000-0000-0000-000000000004','a8000000-0000-0000-0000-000000000001','draft','en',
   '{"en":"Author draft"}',null,null,null);

select has_function('public','publish_issue', array['uuid'], 'publish_issue exists');
select has_column('public','published_articles','pdf_path','published_articles exposes pdf_path');

-- ── Author cannot publish ────────────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"a8000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$select public.publish_issue('a8100000-0000-0000-0000-000000000001')$$,
  '42501', null, 'author cannot publish');
-- On an editable (draft) row the editorial guard trigger must refuse the column.
select throws_ok(
  $$update public.submissions set published_pdf_path = 'x'
    where id = 'a8200000-0000-0000-0000-000000000004'$$,
  '42501', null, 'author cannot set published_pdf_path');
-- On an accepted row RLS filters the update out: the stored path must stay unchanged.
do $$ begin
  update public.submissions set published_pdf_path = 'x'
   where id = 'a8200000-0000-0000-0000-000000000001';
end $$;
select is(
  (select published_pdf_path from public.submissions
    where id = 'a8200000-0000-0000-0000-000000000001'),
  'a8200000-0000-0000-0000-000000000001/v1.pdf',
  'author update leaves published_pdf_path of an accepted article unchanged');

-- ── Editor-author: COI blocks publishing an issue with own article ───────────
select set_config('request.jwt.claims',
  '{"sub":"a8000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
select throws_ok($$select public.publish_issue('a8100000-0000-0000-0000-000000000002')$$,
  '42501', null, 'editor cannot publish an issue containing own article');

-- ── Independent editor ───────────────────────────────────────────────────────
select set_config('request.jwt.claims',
  '{"sub":"a8000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$select public.publish_issue('a8100000-0000-0000-0000-000000000003')$$,
  '23514', null, 'empty issue cannot be published');
select lives_ok($$select public.publish_issue('a8100000-0000-0000-0000-000000000001')$$,
  'editor publishes issue');
select throws_ok($$select public.publish_issue('a8100000-0000-0000-0000-000000000001')$$,
  '23514', null, 'cannot publish twice');

-- ── Anonymous reader sees the article with its pdf path ──────────────────────
reset role;
set local role anon;
select is((select pdf_path from public.published_articles
           where id = 'a8200000-0000-0000-0000-000000000001'),
  'a8200000-0000-0000-0000-000000000001/v1.pdf', 'anon reads published article');
select is((select count(*)::int from public.published_articles
           where id = 'a8200000-0000-0000-0000-000000000002'), 0,
  'unpublished article stays hidden');

reset role;
select * from finish();
rollback;
