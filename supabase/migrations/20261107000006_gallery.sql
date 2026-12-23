-- =====================================================================
-- 0006 — gallery_albums and gallery_images
-- =====================================================================
-- An image is publicly visible only if the image itself is published AND
-- its parent album is published. The album subquery is a lookup on a
-- different table, so this does not recurse; the album's own RLS also
-- applies, making the result strictly narrower than either rule alone.
-- =====================================================================

create table if not exists public.gallery_albums (
  id             uuid primary key default gen_random_uuid(),
  title_en       text not null,
  title_mr       text not null,
  description_en text not null default '',
  description_mr text not null default '',
  category       text not null default 'other',
  cover_image    text,
  event_date     date,
  is_published   boolean not null default false,
  created_by     uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint gallery_albums_title_en_len check (char_length(btrim(title_en)) between 1 and 300),
  constraint gallery_albums_title_mr_len check (char_length(btrim(title_mr)) between 1 and 300)
);

create index if not exists gallery_albums_published_date_idx
  on public.gallery_albums (is_published, event_date desc);

create index if not exists gallery_albums_category_idx
  on public.gallery_albums (category);

create table if not exists public.gallery_images (
  id            uuid primary key default gen_random_uuid(),
  album_id      uuid not null references public.gallery_albums (id) on delete cascade,
  image_url     text not null,
  caption_en    text not null default '',
  caption_mr    text not null default '',
  display_order integer not null default 0,
  is_published  boolean not null default false,
  uploaded_by   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  constraint gallery_images_url_len check (char_length(image_url) between 1 and 2048),
  -- image_url holds the object KEY inside the private school-gallery bucket
  -- (e.g. 'album-uuid/photo.jpg'), never a public URL. Storing a URL would
  -- dodge the signed-URL strategy below and pin an unprotected location.
  constraint gallery_images_path_not_url check (image_url !~* '^https?://')
);

create index if not exists gallery_images_album_order_idx
  on public.gallery_images (album_id, display_order);

create index if not exists gallery_images_published_idx
  on public.gallery_images (album_id)
  where is_published;

-- Needed by the storage read policy in 0010, which looks images up by their
-- object key on every signed-URL request. Without it that policy is a scan.
create index if not exists gallery_images_path_idx
  on public.gallery_images (image_url);

drop trigger if exists gallery_albums_touch_updated_at on public.gallery_albums;
create trigger gallery_albums_touch_updated_at
  before update on public.gallery_albums
  for each row execute function app.touch_updated_at();

drop trigger if exists gallery_albums_stamp_creator on public.gallery_albums;
create trigger gallery_albums_stamp_creator
  before insert or update on public.gallery_albums
  for each row execute function app.stamp_creator('created_by');

drop trigger if exists gallery_images_stamp_creator on public.gallery_images;
create trigger gallery_images_stamp_creator
  before insert or update on public.gallery_images
  for each row execute function app.stamp_creator('uploaded_by');

alter table public.gallery_albums enable row level security;
alter table public.gallery_images enable row level security;

-- ---------------- albums ----------------

drop policy if exists gallery_albums_select_public on public.gallery_albums;
create policy gallery_albums_select_public
  on public.gallery_albums for select
  to anon, authenticated
  using (is_published);

drop policy if exists gallery_albums_select_staff on public.gallery_albums;
create policy gallery_albums_select_staff
  on public.gallery_albums for select
  to authenticated
  using (app.is_staff());

drop policy if exists gallery_albums_insert_staff on public.gallery_albums;
create policy gallery_albums_insert_staff
  on public.gallery_albums for insert
  to authenticated
  with check (app.is_staff());

drop policy if exists gallery_albums_update_staff on public.gallery_albums;
create policy gallery_albums_update_staff
  on public.gallery_albums for update
  to authenticated
  using (app.is_staff())
  with check (app.is_staff());

drop policy if exists gallery_albums_delete_staff on public.gallery_albums;
create policy gallery_albums_delete_staff
  on public.gallery_albums for delete
  to authenticated
  using (app.is_staff());

-- ---------------- images ----------------

drop policy if exists gallery_images_select_public on public.gallery_images;
create policy gallery_images_select_public
  on public.gallery_images for select
  to anon, authenticated
  using (
    is_published
    and exists (
      select 1
      from public.gallery_albums a
      where a.id = gallery_images.album_id
        and a.is_published
    )
  );

drop policy if exists gallery_images_select_staff on public.gallery_images;
create policy gallery_images_select_staff
  on public.gallery_images for select
  to authenticated
  using (app.is_staff());

drop policy if exists gallery_images_insert_staff on public.gallery_images;
create policy gallery_images_insert_staff
  on public.gallery_images for insert
  to authenticated
  with check (app.is_staff());

drop policy if exists gallery_images_update_staff on public.gallery_images;
create policy gallery_images_update_staff
  on public.gallery_images for update
  to authenticated
  using (app.is_staff())
  with check (app.is_staff());

drop policy if exists gallery_images_delete_staff on public.gallery_images;
create policy gallery_images_delete_staff
  on public.gallery_images for delete
  to authenticated
  using (app.is_staff());

revoke all on public.gallery_albums from anon;
revoke all on public.gallery_images from anon;
grant select on public.gallery_albums to anon;
grant select on public.gallery_images to anon;
grant select, insert, update, delete on public.gallery_albums to authenticated;
grant select, insert, update, delete on public.gallery_images to authenticated;
