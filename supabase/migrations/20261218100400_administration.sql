-- =============================================================================
-- 20261218100400_administration.sql
-- Package 4 — Administration, governance, audit
--
--   user_profiles.is_active                  deactivation flag (backend writes; auth ban too)
--   user_profiles.notification_preferences   owner-editable jsonb
--   public.journal_settings                  key/value settings (admin writes)
--   public.email_templates                   editable notification templates (admin)
--   public.audit_log                         append-only, backend writes, admin reads
-- =============================================================================

alter table public.user_profiles
  add column if not exists is_active boolean not null default true,
  add column if not exists notification_preferences jsonb not null default '{}'::jsonb
    check (jsonb_typeof(notification_preferences) = 'object');

-- Owners may edit their notification preferences (is_active stays backend-only).
grant update (notification_preferences) on public.user_profiles to authenticated;

-- ── journal_settings ─────────────────────────────────────────────────────────
create table public.journal_settings (
  key        text        primary key check (key in (
               'journal_name', 'issn_print', 'issn_online', 'publisher_name',
               'contact_email', 'allow_open_submissions', 'default_round_duration_days',
               'required_reviews_per_round', 'doi_prefix')),
  value      jsonb       not null,
  updated_at timestamptz not null default now(),
  updated_by uuid        references public.user_profiles (id) on delete set null
);

alter table public.journal_settings enable row level security;
revoke all on public.journal_settings from anon, authenticated;
grant select on public.journal_settings to authenticated;
grant insert, update on public.journal_settings to authenticated;

create policy "journal_settings: authenticated selects"
  on public.journal_settings for select to authenticated using (true);
create policy "journal_settings: admin inserts"
  on public.journal_settings for insert to authenticated with check (private.is_admin());
create policy "journal_settings: admin updates"
  on public.journal_settings for update to authenticated
  using (private.is_admin()) with check (private.is_admin());

-- ── email_templates ──────────────────────────────────────────────────────────
create table public.email_templates (
  key        text        primary key check (key ~ '^[a-z_]{1,64}$'),
  subject    text        not null check (length(subject) between 1 and 300),
  body       text        not null check (length(body) between 1 and 20000),
  updated_at timestamptz not null default now(),
  updated_by uuid        references public.user_profiles (id) on delete set null
);

alter table public.email_templates enable row level security;
revoke all on public.email_templates from anon, authenticated;
grant select, insert, update on public.email_templates to authenticated;

create policy "email_templates: admin selects"
  on public.email_templates for select to authenticated using (private.is_admin());
create policy "email_templates: admin inserts"
  on public.email_templates for insert to authenticated with check (private.is_admin());
create policy "email_templates: admin updates"
  on public.email_templates for update to authenticated
  using (private.is_admin()) with check (private.is_admin());

-- ── audit_log ────────────────────────────────────────────────────────────────
create table public.audit_log (
  id          uuid        primary key default gen_random_uuid(),
  actor_id    uuid        references public.user_profiles (id) on delete set null,
  action      text        not null check (action ~ '^[a-z_.]{1,64}$'),
  target_type text,
  target_id   uuid,
  details     jsonb       not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index idx_audit_log_created on public.audit_log (created_at desc);

comment on table public.audit_log is
  'Append-only administrative and editorial audit trail. Backend inserts; admins read.';

alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;

create policy "audit_log: admin selects"
  on public.audit_log for select to authenticated using (private.is_admin());
