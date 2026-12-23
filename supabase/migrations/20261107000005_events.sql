-- =====================================================================
-- 0005 — events
-- =====================================================================
-- `category` is an addition to the brief's field list. The existing UI
-- filters activities by category (src/data/events.js exports
-- `categories`), so dropping it would break behaviour we must preserve.
-- =====================================================================

create table if not exists public.events (
  id             uuid primary key default gen_random_uuid(),
  title_en       text not null,
  title_mr       text not null,
  description_en text not null default '',
  description_mr text not null default '',
  category       text not null default 'other',
  event_date     date not null,
  end_date       date,
  location       text,
  cover_image    text,
  status         public.event_status not null default 'draft',
  created_by     uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint events_title_en_len check (char_length(btrim(title_en)) between 1 and 300),
  constraint events_title_mr_len check (char_length(btrim(title_mr)) between 1 and 300),
  constraint events_category_len check (char_length(category) between 1 and 60),
  constraint events_end_after_start check (end_date is null or end_date >= event_date)
);

create index if not exists events_status_date_idx
  on public.events (status, event_date desc);

create index if not exists events_category_idx
  on public.events (category);

create index if not exists events_created_by_idx
  on public.events (created_by);

drop trigger if exists events_touch_updated_at on public.events;
create trigger events_touch_updated_at
  before update on public.events
  for each row execute function app.touch_updated_at();

-- created_by comes from auth.uid(), not from the payload.
drop trigger if exists events_stamp_creator on public.events;
create trigger events_stamp_creator
  before insert or update on public.events
  for each row execute function app.stamp_creator('created_by');

alter table public.events enable row level security;

drop policy if exists events_select_public on public.events;
create policy events_select_public
  on public.events for select
  to anon, authenticated
  using (status = 'published');

drop policy if exists events_select_staff on public.events;
create policy events_select_staff
  on public.events for select
  to authenticated
  using (app.is_staff());

drop policy if exists events_insert_staff on public.events;
create policy events_insert_staff
  on public.events for insert
  to authenticated
  with check (app.is_staff());

drop policy if exists events_update_staff on public.events;
create policy events_update_staff
  on public.events for update
  to authenticated
  using (app.is_staff())
  with check (app.is_staff());

drop policy if exists events_delete_staff on public.events;
create policy events_delete_staff
  on public.events for delete
  to authenticated
  using (app.is_staff());

revoke all on public.events from anon;
grant select on public.events to anon;
grant select, insert, update, delete on public.events to authenticated;
