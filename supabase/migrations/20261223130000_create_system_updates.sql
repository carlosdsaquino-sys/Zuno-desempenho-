/*
  System updates / release notes.

  - system_updates: admin-managed release notes (draft/published).
  - system_update_reads: per-user read state (DB-backed, not localStorage).

  RLS enforces:
  - any authenticated user can read published updates;
  - only admins can read drafts and manage updates;
  - each authenticated user can read/insert only their own read state.
*/

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
      and p.active is true
  );
$$;

revoke all on function public.is_admin() from public, anon, authenticated;
grant execute on function public.is_admin() to authenticated;

create table if not exists public.system_updates (
  id uuid primary key default gen_random_uuid(),
  version text not null,
  title text not null,
  description text not null default '',
  features jsonb not null default '[]'::jsonb,
  improvements jsonb not null default '[]'::jsonb,
  fixes jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint system_updates_version_not_blank check (char_length(trim(version)) > 0),
  constraint system_updates_title_not_blank check (char_length(trim(title)) > 0),
  constraint system_updates_features_array check (jsonb_typeof(features) = 'array'),
  constraint system_updates_improvements_array check (jsonb_typeof(improvements) = 'array'),
  constraint system_updates_fixes_array check (jsonb_typeof(fixes) = 'array'),
  constraint system_updates_published_at_check check (
    (status = 'published' and published_at is not null)
    or (status = 'draft')
  )
);

create index if not exists system_updates_status_published_at_idx
  on public.system_updates (status, published_at desc nulls last, created_at desc);

create table if not exists public.system_update_reads (
  update_id uuid not null references public.system_updates(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  seen_at timestamptz not null default now(),
  primary key (update_id, user_id)
);

create index if not exists system_update_reads_user_id_idx
  on public.system_update_reads (user_id, seen_at desc);

alter table public.system_updates enable row level security;
alter table public.system_update_reads enable row level security;

-- Updates: published are readable by any authenticated user; drafts only by admins.
drop policy if exists "system_updates_select_published" on public.system_updates;
create policy "system_updates_select_published"
  on public.system_updates
  for select
  to authenticated
  using (status = 'published' or public.is_admin());

drop policy if exists "system_updates_admin_insert" on public.system_updates;
create policy "system_updates_admin_insert"
  on public.system_updates
  for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "system_updates_admin_update" on public.system_updates;
create policy "system_updates_admin_update"
  on public.system_updates
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "system_updates_admin_delete" on public.system_updates;
create policy "system_updates_admin_delete"
  on public.system_updates
  for delete
  to authenticated
  using (public.is_admin());

-- Read state: each user manages only their own rows.
drop policy if exists "system_update_reads_select_own" on public.system_update_reads;
create policy "system_update_reads_select_own"
  on public.system_update_reads
  for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "system_update_reads_insert_own" on public.system_update_reads;
create policy "system_update_reads_insert_own"
  on public.system_update_reads
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.system_updates u
      where u.id = update_id and u.status = 'published'
    )
  );

-- No update/delete policies: read markers are immutable; admins do not need to alter them.

-- Keep updated_at in sync.
create or replace function public.touch_system_update_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_system_updates_updated_at on public.system_updates;
create trigger trg_system_updates_updated_at
before update on public.system_updates
for each row execute function public.touch_system_update_updated_at();
