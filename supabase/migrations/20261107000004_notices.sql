-- =====================================================================
-- 0004 — notices
-- =====================================================================
-- Public visibility is a single predicate so there is one definition of
-- "visible to the world". A notice is public only when it is published,
-- its publish_date has arrived, and it has not expired.
-- =====================================================================

create table if not exists public.notices (
  id            uuid primary key default gen_random_uuid(),
  title_en      text not null,
  title_mr      text not null,
  content_en    text not null default '',
  content_mr    text not null default '',
  category      text not null default 'general',
  priority      public.notice_priority not null default 'normal',
  attachment_url text,
  publish_date  timestamptz not null default now(),
  expiry_date   timestamptz,
  status        public.notice_status not null default 'draft',
  created_by    uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by    uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint notices_title_en_len check (char_length(btrim(title_en)) between 1 and 300),
  constraint notices_title_mr_len check (char_length(btrim(title_mr)) between 1 and 300),
  constraint notices_category_len check (char_length(category) between 1 and 60),
  constraint notices_expiry_after_publish
    check (expiry_date is null or expiry_date >= publish_date)
);

create index if not exists notices_status_publish_idx
  on public.notices (status, publish_date desc);

create index if not exists notices_category_idx
  on public.notices (category);

create index if not exists notices_priority_idx
  on public.notices (priority)
  where status = 'published';

create index if not exists notices_created_by_idx
  on public.notices (created_by);

drop trigger if exists notices_touch_updated_at on public.notices;
create trigger notices_touch_updated_at
  before update on public.notices
  for each row execute function app.touch_updated_at();

-- Keep updated_by honest without trusting the client.
create or replace function app.stamp_updated_by()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end
$$;

revoke execute on function app.stamp_updated_by() from public;

drop trigger if exists notices_stamp_updated_by on public.notices;
create trigger notices_stamp_updated_by
  before update on public.notices
  for each row execute function app.stamp_updated_by();

-- created_by is derived from the authenticated session, never from the
-- request body, and cannot be reassigned afterwards.
drop trigger if exists notices_stamp_creator on public.notices;
create trigger notices_stamp_creator
  before insert or update on public.notices
  for each row execute function app.stamp_creator('created_by');

alter table public.notices enable row level security;

drop policy if exists notices_select_public on public.notices;
create policy notices_select_public
  on public.notices for select
  to anon, authenticated
  using (
    status = 'published'
    and publish_date <= now()
    and (expiry_date is null or expiry_date > now())
  );

drop policy if exists notices_select_staff on public.notices;
create policy notices_select_staff
  on public.notices for select
  to authenticated
  using (app.is_staff());

drop policy if exists notices_insert_staff on public.notices;
create policy notices_insert_staff
  on public.notices for insert
  to authenticated
  with check (app.is_staff());

drop policy if exists notices_update_staff on public.notices;
create policy notices_update_staff
  on public.notices for update
  to authenticated
  using (app.is_staff())
  with check (app.is_staff());

drop policy if exists notices_delete_staff on public.notices;
create policy notices_delete_staff
  on public.notices for delete
  to authenticated
  using (app.is_staff());

revoke all on public.notices from anon;
grant select on public.notices to anon;
grant select, insert, update, delete on public.notices to authenticated;
