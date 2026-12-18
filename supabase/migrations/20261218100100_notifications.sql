-- =============================================================================
-- 20261218100100_notifications.sql
-- In-app notifications. The backend writes rows (service role) when workflow
-- events happen; users read their own rows and may only set read_at.
-- `event` is a stable key (e.g. 'review_submitted'); the web app translates it.
-- =============================================================================

create table public.notifications (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null references public.user_profiles (id) on delete cascade,
  kind       text        not null default 'system'
               check (kind in ('submission', 'review', 'system')),
  event      text        not null check (event ~ '^[a-z_]{1,64}$'),
  link       text        check (link is null or link ~ '^/[A-Za-z0-9/_\-]*$'),
  read_at    timestamptz,
  created_at timestamptz not null default now()
);

create index idx_notifications_user_created
  on public.notifications (user_id, created_at desc);

comment on table public.notifications is
  'In-app notifications. Backend inserts; owner selects and marks read (read_at only).';

alter table public.notifications enable row level security;

revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy "notifications: owner selects"
  on public.notifications for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "notifications: owner marks read"
  on public.notifications for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
