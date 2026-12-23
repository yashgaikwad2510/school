-- =====================================================================
-- 0003 — profiles
-- =====================================================================
-- One row per auth.users row. Created exclusively by trigger, so no client
-- can ever insert itself. New accounts always start as 'viewer'.
-- =====================================================================

create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  full_name  text not null default '',
  email      text not null,
  role       public.user_role not null default 'viewer',
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_full_name_len check (char_length(full_name) <= 200),
  constraint profiles_email_len     check (char_length(email) between 3 and 320)
);

create unique index if not exists profiles_email_lower_key
  on public.profiles (lower(email));

create index if not exists profiles_role_idx
  on public.profiles (role)
  where is_active;

-- ---------------------------------------------------------------------
-- Mirror every new auth user into profiles. Role is hard-coded to
-- 'viewer': there is no code path that grants admin at signup.
-- ---------------------------------------------------------------------
create or replace function app.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, email, role, is_active)
  values (
    new.id,
    coalesce(
      nullif(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), ''),
      split_part(coalesce(new.email, 'user'), '@', 1)
    ),
    coalesce(new.email, ''),
    'viewer',
    true
  )
  on conflict (id) do nothing;
  return new;
end
$$;

revoke execute on function app.handle_new_user() from public;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app.handle_new_user();

-- ---------------------------------------------------------------------
-- Backfill: any auth user that predates this migration.
-- ---------------------------------------------------------------------
insert into public.profiles (id, full_name, email, role, is_active)
select
  u.id,
  coalesce(
    nullif(btrim(coalesce(u.raw_user_meta_data ->> 'full_name', '')), ''),
    split_part(coalesce(u.email, 'user'), '@', 1)
  ),
  coalesce(u.email, ''),
  'viewer',
  true
from auth.users u
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- Email is owned by Supabase Auth, not by this table.
--
-- profiles.email is a denormalised copy for display and admin search. It is
-- never written by a client: ordinary columns are withheld from the UPDATE
-- grant below, and the guard trigger rejects any value that does not match
-- the authoritative auth.users row. When someone changes their email through
-- Auth (or an admin does), this trigger keeps the copy in step.
-- ---------------------------------------------------------------------
create or replace function app.sync_user_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is distinct from old.email then
    update public.profiles p
       set email = new.email
     where p.id = new.id
       and p.email is distinct from new.email;
  end if;
  return new;
end
$$;

revoke execute on function app.sync_user_email() from public;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row execute function app.sync_user_email();

-- ---------------------------------------------------------------------
-- Immutability guard.
--
-- WITH CHECK on a policy cannot compare OLD to NEW, so a "self can update
-- own profile" policy would otherwise allow role self-promotion. A BEFORE
-- UPDATE trigger can see both rows, so the rule lives here.
-- ---------------------------------------------------------------------
create or replace function app.protect_profile_immutables()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_active_admins integer;
begin
  if new.id <> old.id then
    raise exception 'profiles.id is immutable';
  end if;

  if new.created_at is distinct from old.created_at then
    raise exception 'profiles.created_at is immutable';
  end if;

  -- profiles.email may only ever equal the authoritative auth.users value.
  -- This permits the sync trigger above and blocks every direct client edit,
  -- including an attempt to change it to an address the user does not own.
  if new.email is distinct from old.email then
    if not exists (
      select 1
      from auth.users u
      where u.id = new.id
        and lower(u.email) = lower(new.email)
    ) then
      raise exception 'profiles.email is managed by Supabase Auth and cannot be edited here'
        using errcode = '42501',
              hint = 'Change the address through Supabase Auth; profiles follows automatically.';
    end if;
  end if;

  -- Authorization for privileged columns.
  --
  -- auth.uid() IS NULL means the statement carries no end-user JWT: it is the
  -- SQL console (or a service-role context), which is how the very first
  -- administrator is created. Requiring app.is_admin() unconditionally would
  -- make that bootstrap impossible, because the console is not an admin yet —
  -- it is the thing that creates one. This is not an escalation path for
  -- clients: every PostgREST request from an end user carries a `sub`, and a
  -- browser session additionally cannot reach these columns at all (they are
  -- outside the UPDATE grant).
  if auth.uid() is not null and not app.is_admin() then
    if new.role is distinct from old.role then
      raise exception 'Only an active administrator may change a role'
        using errcode = '42501';
    end if;

    if new.is_active is distinct from old.is_active then
      raise exception 'Only an active administrator may change active status'
        using errcode = '42501';
    end if;
  end if;

  -- -------------------------------------------------------------------
  -- Last-administrator protection.
  --
  -- Covers BOTH ways to remove the final administrator: demotion
  -- (admin -> editor/viewer) and deactivation. The previous version only
  -- guarded deactivation, so the last admin could demote themselves and
  -- lock the school out with no way back in short of the SQL console.
  --
  -- Concurrency: two administrators can be demoted in the same instant by
  -- two sessions. Without serialisation each transaction counts 2 active
  -- admins, each concludes "the other one remains", and both commit — zero
  -- admins. The transaction-scoped advisory lock below makes this path
  -- mutually exclusive, so the second transaction counts only after the
  -- first has committed and sees the reduced total.
  --
  -- READ COMMITTED note: the SELECT count(*) is a separate statement inside
  -- this PL/pgSQL function, so it takes a fresh snapshot after the lock is
  -- granted rather than reusing the UPDATE's snapshot. That is what makes
  -- the post-wait count see the winner's committed change.
  --
  -- The lock is taken only when an active admin is actually being removed,
  -- so ordinary profile edits (full_name) never contend on it.
  -- -------------------------------------------------------------------
  if old.role = 'admin'::public.user_role
     and old.is_active
     and (
       new.role is distinct from 'admin'::public.user_role
       or new.is_active = false
     )
  then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('profiles:active_admins', 0)
    );

    select count(*) into v_active_admins
    from public.profiles p
    where p.role = 'admin' and p.is_active;

    if v_active_admins <= 1 then
      raise exception 'Cannot remove the last active administrator'
        using errcode = '42501',
              hint = 'Promote another account to admin first, then change this one.';
    end if;
  end if;

  return new;
end
$$;

revoke execute on function app.protect_profile_immutables() from public;

drop trigger if exists profiles_protect_immutables on public.profiles;
create trigger profiles_protect_immutables
  before update on public.profiles
  for each row execute function app.protect_profile_immutables();

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------------
-- Administrator-only role and activation management.
--
-- No client holds UPDATE privilege on role or is_active (see the column
-- grants below), so this function is the ONLY path by which a role or an
-- activation state can change. Keeping it to one entry point means:
--   * authority is re-checked in SQL, not in a React guard;
--   * the last-admin rule cannot be bypassed by a code path that forgets it;
--   * every change lands in audit_logs (profiles is audited).
--
-- It is SECURITY DEFINER because the caller deliberately lacks the column
-- privilege. search_path is pinned to '' and every object is schema-qualified,
-- so the elevated context cannot be redirected via a shadowed table.
-- ---------------------------------------------------------------------
create or replace function public.admin_update_user(
  p_user_id   uuid,
  p_role      public.user_role default null,
  p_is_active boolean default null
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.profiles;
begin
  if not app.is_admin() then
    raise exception 'Only an active administrator may manage roles'
      using errcode = '42501';
  end if;

  if p_user_id is null then
    raise exception 'p_user_id is required' using errcode = '22023';
  end if;

  if p_role is null and p_is_active is null then
    raise exception 'Nothing to change: pass p_role and/or p_is_active'
      using errcode = '22023';
  end if;

  -- NULL means "leave this column alone", so activation and role changes
  -- can be made independently through the same audited path.
  update public.profiles p
     set role      = coalesce(p_role, p.role),
         is_active = coalesce(p_is_active, p.is_active)
   where p.id = p_user_id
  returning * into v_row;

  if v_row.id is null then
    raise exception 'No profile exists for %', p_user_id using errcode = '22023';
  end if;

  return v_row;
end
$$;

revoke execute on function public.admin_update_user(uuid, public.user_role, boolean) from public;
revoke execute on function public.admin_update_user(uuid, public.user_role, boolean) from anon;
grant execute on function public.admin_update_user(uuid, public.user_role, boolean) to authenticated;

comment on function public.admin_update_user(uuid, public.user_role, boolean) is
  'Admin-only role/activation change. Refuses to remove the last active administrator.';

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;

-- Users may read their own row only; admins may read all.
drop policy if exists profiles_select_self  on public.profiles;
create policy profiles_select_self
  on public.profiles for select
  to authenticated
  using (id = auth.uid());

drop policy if exists profiles_select_admin on public.profiles;
create policy profiles_select_admin
  on public.profiles for select
  to authenticated
  using (app.is_admin());

-- Users may edit their own non-privileged fields (role/is_active are
-- blocked by the trigger above).
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists profiles_update_admin on public.profiles;
create policy profiles_update_admin
  on public.profiles for update
  to authenticated
  using (app.is_admin())
  with check (app.is_admin());

-- No INSERT or DELETE policy: rows are created by trigger only, and
-- removed by cascading from auth.users.
--
-- UPDATE is granted per column, which is stronger than a policy: every column
-- except full_name is unwritable by any client, by privilege rather than by
-- convention. `email` follows Supabase Auth, and `role`/`is_active` are reachable
-- only through public.admin_update_user(). Removing them from the grant means a
-- self-promotion attempt fails as a privilege error before any policy or trigger
-- is consulted — the trigger stays as a second layer.
revoke all on public.profiles from anon;
revoke insert, delete on public.profiles from anon, authenticated;
revoke update on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;
