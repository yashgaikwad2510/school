-- =====================================================================
-- 0001 — Extensions and enumerated types
-- =====================================================================
-- Additive only. Safe to re-run.
-- =====================================================================

create extension if not exists pgcrypto;

do $$
begin
  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where t.typname = 'user_role' and n.nspname = 'public'
  ) then
    create type public.user_role as enum ('admin', 'editor', 'viewer');
  end if;

  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where t.typname = 'notice_priority' and n.nspname = 'public'
  ) then
    create type public.notice_priority as enum ('normal', 'important', 'urgent');
  end if;

  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where t.typname = 'notice_status' and n.nspname = 'public'
  ) then
    create type public.notice_status as enum ('draft', 'published', 'archived');
  end if;

  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where t.typname = 'event_status' and n.nspname = 'public'
  ) then
    create type public.event_status as enum ('draft', 'published', 'archived');
  end if;

  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where t.typname = 'message_status' and n.nspname = 'public'
  ) then
    create type public.message_status as enum ('unread', 'read', 'replied', 'archived');
  end if;
end
$$;
