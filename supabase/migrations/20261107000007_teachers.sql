-- =====================================================================
-- 0007 — teachers
-- =====================================================================
-- Only the columns the public site actually renders. No phone numbers,
-- no personal email, no employee IDs: private staff data must not have a
-- home in a publicly readable table.
-- =====================================================================

create table if not exists public.teachers (
  id              uuid primary key default gen_random_uuid(),
  full_name       text not null,
  designation_en  text not null default '',
  designation_mr  text not null default '',
  qualification   text not null default '',
  description_en  text not null default '',
  description_mr  text not null default '',
  photo_url       text,
  display_order   integer not null default 0,
  is_published    boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint teachers_name_len check (char_length(btrim(full_name)) between 1 and 200),
  -- photo_url is either a bundled frontend asset path ('/teacher/x.jpeg') or
  -- an object key in the private staff-profiles bucket. Never a public URL:
  -- a public URL would bypass the signed-URL policy in migration 0010.
  constraint teachers_photo_path_not_url
    check (photo_url is null or photo_url !~* '^https?://')
);

create index if not exists teachers_published_order_idx
  on public.teachers (is_published, display_order);

drop trigger if exists teachers_touch_updated_at on public.teachers;
create trigger teachers_touch_updated_at
  before update on public.teachers
  for each row execute function app.touch_updated_at();

alter table public.teachers enable row level security;

drop policy if exists teachers_select_public on public.teachers;
create policy teachers_select_public
  on public.teachers for select
  to anon, authenticated
  using (is_published);

drop policy if exists teachers_select_staff on public.teachers;
create policy teachers_select_staff
  on public.teachers for select
  to authenticated
  using (app.is_staff());

drop policy if exists teachers_insert_staff on public.teachers;
create policy teachers_insert_staff
  on public.teachers for insert
  to authenticated
  with check (app.is_staff());

drop policy if exists teachers_update_staff on public.teachers;
create policy teachers_update_staff
  on public.teachers for update
  to authenticated
  using (app.is_staff())
  with check (app.is_staff());

drop policy if exists teachers_delete_staff on public.teachers;
create policy teachers_delete_staff
  on public.teachers for delete
  to authenticated
  using (app.is_staff());

revoke all on public.teachers from anon;
grant select on public.teachers to anon;
grant select, insert, update, delete on public.teachers to authenticated;
