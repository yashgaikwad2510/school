-- =====================================================================
-- 0002 — Authorization helpers and shared triggers
-- =====================================================================
-- Every helper is SECURITY DEFINER so it can read public.profiles without
-- re-entering that table's RLS. That is precisely what avoids the classic
-- "infinite recursion detected in policy for relation profiles" failure.
--
-- Every function pins `search_path = ''`, so all object references inside
-- must be schema-qualified. This removes search_path hijacking as an
-- escalation vector.
-- =====================================================================

-- The helper bodies below read public.profiles, which migration 0003 creates.
-- PostgreSQL validates a SQL-language function body when it is created, so
-- without this the migration fails with "relation public.profiles does not
-- exist" on a clean project. Deferring body validation is safe here because the
-- table is created by the very next migration, and 0003 turns validation back
-- on, so every later function is still checked at creation time.
set check_function_bodies = off;

create schema if not exists app;

revoke all on schema app from public;
grant usage on schema app to authenticated;

-- ---------------------------------------------------------------------
-- Current caller's role. Returns NULL for anonymous users and for any
-- account that has been deactivated — so `is_active = false` instantly
-- strips all staff capability everywhere, with one source of truth.
-- ---------------------------------------------------------------------
create or replace function app.current_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = auth.uid()
    and p.is_active
$$;

create or replace function app.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(app.current_role() = 'admin', false)
$$;

create or replace function app.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(app.current_role() in ('admin', 'editor'), false)
$$;

revoke execute on function app.current_role() from public;
revoke execute on function app.is_admin()     from public;
revoke execute on function app.is_staff()     from public;

grant execute on function app.current_role() to authenticated;
grant execute on function app.is_admin()     to authenticated;
grant execute on function app.is_staff()     to authenticated;

comment on function app.current_role() is
  'Role of the authenticated caller, or NULL when anonymous/inactive.';
comment on function app.is_admin() is
  'True only for an active admin. Safe to use inside RLS policies.';
comment on function app.is_staff() is
  'True for an active admin or editor. Safe to use inside RLS policies.';

-- ---------------------------------------------------------------------
-- Generic updated_at maintenance.
-- ---------------------------------------------------------------------
create or replace function app.touch_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

revoke execute on function app.touch_updated_at() from public;

-- ---------------------------------------------------------------------
-- Creator attribution.
--
-- A column default (default auth.uid()) is NOT protection: a client that
-- supplies an explicit value wins over the default. This trigger overwrites
-- the attribution column on INSERT with auth.uid() and restores the stored
-- value on UPDATE, so a creator can never be forged or reassigned. The
-- column name is passed as a trigger argument, e.g.
--   execute function app.stamp_creator('created_by')
-- ---------------------------------------------------------------------
create or replace function app.stamp_creator()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_col text := tg_argv[0];
  v_val uuid;
begin
  if v_col is null or btrim(v_col) = '' then
    raise exception 'app.stamp_creator requires the attribution column name';
  end if;

  if tg_op = 'INSERT' then
    v_val := auth.uid();
  else
    -- Immutable after insert: keep whatever the row was created with.
    v_val := (to_jsonb(old) ->> v_col)::uuid;
  end if;

  new := jsonb_populate_record(new, jsonb_build_object(v_col, to_jsonb(v_val)));
  return new;
end
$$;

revoke execute on function app.stamp_creator() from public;

-- ---------------------------------------------------------------------
-- Row triggers do not fire on TRUNCATE, so append-only tables need an
-- explicit statement-level guard. Used by public.audit_logs.
-- ---------------------------------------------------------------------
create or replace function app.block_truncate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'public.% is append-only and cannot be truncated', tg_table_name
    using errcode = '42501',
          hint = 'Delete rows individually; audit history must be preserved.';
end
$$;

revoke execute on function app.block_truncate() from public;

-- Bodies from here on must be validated at CREATE time again.
set check_function_bodies = on;
