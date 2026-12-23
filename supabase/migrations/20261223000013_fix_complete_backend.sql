-- =====================================================================
-- 20261223000013_fix_complete_backend.sql
-- =====================================================================
-- SINGLE, SELF-CONTAINED, IDEMPOTENT SUPABASE FIX
-- Safe to run directly in Supabase Dashboard -> SQL Editor even if
-- migrations 0011 and 0012 were never executed.
--
-- Fixes all 3 reported errors:
--   1. "Bucket not found" (creates school-gallery, school-videos,
--      school-public-attachments, staff-profiles, school-documents + RLS)
--   2. "Could not find the 'attachment_name' column of 'notices'"
--   3. "Could not find the table 'public.media_assets'"
--
-- Preserves all existing data. No DROP TABLE. No ALTER TYPE enum changes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. public.school_profile (single-row config, U-DISE 27261501101)
-- ---------------------------------------------------------------------
create table if not exists public.school_profile (
  id                         integer primary key default 1 check (id = 1),
  school_name_en             text not null default 'Shri Chhatrapati Shivaji Maharaj Municipal Primary School, Bhutkarwadi',
  school_name_mr             text not null default 'श्री छत्रपती शिवाजी महाराज महानगरपालिका प्राथमिक शाळा, भुतकरवाडी',
  short_name_en              text not null default 'Shri Chhatrapati Shivaji Maharaj Municipal Primary School',
  short_name_mr              text not null default 'श्री छत्रपती शिवाजी महाराज मनपा प्राथमिक शाळा',
  tagline_en                 text not null default 'Holistic development of students through quality primary education.',
  tagline_mr                 text not null default 'गुणवत्तापूर्ण प्राथमिक शिक्षणातून विद्यार्थ्यांचा सर्वांगीण विकास.',
  department_en              text not null default 'Ahilyanagar Municipal Corporation | Education Department',
  department_mr              text not null default 'अहिल्यानगर महानगरपालिका | शिक्षण विभाग',
  udise_number               text not null default '27261501101',
  address_en                 text not null default 'Bhutkarwadi, Taluka Ahilyanagar, District Ahilyanagar',
  address_mr                 text not null default 'भुतकरवाडी, ता. अहिल्यानगर, जि. अहिल्यानगर',
  location_en                text not null default 'Bhutkarwadi, Ahilyanagar',
  location_mr                text not null default 'भुतकरवाडी, अहिल्यानगर',
  phone                      text not null default '8329664751',
  email                      text not null default 'mnpschoolbhutkarwadi03@gmail.com',
  establishment_year         text not null default '1940',
  introduction_en            text not null default '',
  introduction_mr            text not null default '',
  history_en                 text not null default '',
  history_mr                 text not null default '',
  headmaster_name_en         text not null default '',
  headmaster_name_mr         text not null default '',
  headmaster_designation_en  text not null default 'Headmaster',
  headmaster_designation_mr  text not null default 'मुख्याध्यापक',
  headmaster_message_en      text not null default '',
  headmaster_message_mr      text not null default '',
  facilities_en              text not null default '',
  facilities_mr              text not null default '',
  achievements_en            text not null default '',
  achievements_mr            text not null default '',
  logo_url                   text,
  cover_photos               text[] not null default '{}',
  updated_by                 uuid references public.profiles (id) on delete set null,
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now()
);

insert into public.school_profile (id, udise_number)
values (1, '27261501101')
on conflict (id) do nothing;

update public.school_profile
   set udise_number = '27261501101'
 where udise_number = '27260505108';

drop trigger if exists school_profile_touch_updated_at on public.school_profile;
create trigger school_profile_touch_updated_at
  before update on public.school_profile
  for each row execute function app.touch_updated_at();

alter table public.school_profile enable row level security;

drop policy if exists school_profile_select_public on public.school_profile;
create policy school_profile_select_public
  on public.school_profile for select
  to anon, authenticated
  using (true);

drop policy if exists school_profile_insert_admin on public.school_profile;
create policy school_profile_insert_admin
  on public.school_profile for insert
  to authenticated
  with check (app.is_admin());

drop policy if exists school_profile_update_admin on public.school_profile;
create policy school_profile_update_admin
  on public.school_profile for update
  to authenticated
  using (app.is_admin())
  with check (app.is_admin());

revoke all on public.school_profile from anon;
grant select on public.school_profile to anon;
grant select, insert, update on public.school_profile to authenticated;

-- ---------------------------------------------------------------------
-- 2. public.notices (add missing attachment_name + fix U-DISE + RLS)
-- ---------------------------------------------------------------------
alter table public.notices
  add column if not exists attachment_name text;

update public.notices
   set content_en = replace(content_en, '27260505108', '27261501101'),
       content_mr = replace(content_mr, '27260505108', '27261501101')
 where content_en like '%27260505108%'
    or content_mr like '%27260505108%';

drop policy if exists notices_select_viewer on public.notices;
create policy notices_select_viewer
  on public.notices for select
  to authenticated
  using (app.current_role() = 'viewer');

drop policy if exists notices_delete_staff on public.notices;
drop policy if exists notices_delete_admin on public.notices;
create policy notices_delete_admin
  on public.notices for delete
  to authenticated
  using (app.is_admin());

-- ---------------------------------------------------------------------
-- 3. public.events (add start_time, end_time, event_status + RLS)
-- ---------------------------------------------------------------------
alter table public.events
  add column if not exists start_time text,
  add column if not exists end_time text,
  add column if not exists event_status text not null default 'upcoming';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'events_event_status_check'
      and conrelid = 'public.events'::regclass
  ) then
    alter table public.events
      add constraint events_event_status_check
      check (event_status in ('upcoming', 'completed', 'cancelled'));
  end if;
end
$$;

drop policy if exists events_select_viewer on public.events;
create policy events_select_viewer
  on public.events for select
  to authenticated
  using (app.current_role() = 'viewer');

drop policy if exists events_delete_staff on public.events;
drop policy if exists events_delete_admin on public.events;
create policy events_delete_admin
  on public.events for delete
  to authenticated
  using (app.is_admin());

-- ---------------------------------------------------------------------
-- 4. public.media_assets (photos, uploaded videos, YouTube, documents)
-- ---------------------------------------------------------------------
create table if not exists public.media_assets (
  id               uuid primary key default gen_random_uuid(),
  title_en         text not null default '',
  title_mr         text not null default '',
  description_en   text not null default '',
  description_mr   text not null default '',
  media_type       text not null check (media_type in ('image', 'video', 'youtube', 'document')),
  storage_bucket   text,
  file_url         text not null,
  thumbnail_url    text,
  album_id         uuid references public.gallery_albums (id) on delete set null,
  category         text not null default 'general',
  tags             text[] not null default '{}',
  file_size        bigint not null default 0,
  mime_type        text,
  status           text not null default 'draft' check (status in ('draft', 'pending_approval', 'approved', 'published', 'archived')),
  uploaded_by      uuid default auth.uid() references public.profiles (id) on delete set null,
  approved_by      uuid references public.profiles (id) on delete set null,
  approved_at      timestamptz,
  rejection_reason text,
  display_order    integer not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

alter table public.media_assets
  add column if not exists storage_bucket text;

update public.media_assets
   set storage_bucket = 'school-gallery'
 where storage_bucket is null
   and media_type = 'image'
   and file_url !~* '^https?://';

update public.media_assets
   set storage_bucket = 'school-videos'
 where storage_bucket is null
   and media_type = 'video'
   and file_url !~* '^https?://';

create index if not exists media_assets_status_type_idx
  on public.media_assets (status, media_type, created_at desc);

create index if not exists media_assets_album_idx
  on public.media_assets (album_id);

create index if not exists media_assets_file_url_idx
  on public.media_assets (file_url);

create index if not exists media_assets_uploader_idx
  on public.media_assets (uploaded_by);

drop trigger if exists media_assets_touch_updated_at on public.media_assets;
create trigger media_assets_touch_updated_at
  before update on public.media_assets
  for each row execute function app.touch_updated_at();

drop trigger if exists media_assets_stamp_creator on public.media_assets;
create trigger media_assets_stamp_creator
  before insert or update on public.media_assets
  for each row execute function app.stamp_creator('uploaded_by');

alter table public.media_assets enable row level security;

drop policy if exists media_assets_select_public on public.media_assets;
create policy media_assets_select_public
  on public.media_assets for select
  to anon, authenticated
  using (status = 'published');

drop policy if exists media_assets_select_staff on public.media_assets;
create policy media_assets_select_staff
  on public.media_assets for select
  to authenticated
  using (app.is_staff() or app.current_role() = 'viewer');

drop policy if exists media_assets_select_viewer on public.media_assets;

drop policy if exists media_assets_insert_staff on public.media_assets;
create policy media_assets_insert_staff
  on public.media_assets for insert
  to authenticated
  with check (app.is_staff());

drop policy if exists media_assets_update_staff on public.media_assets;
create policy media_assets_update_staff
  on public.media_assets for update
  to authenticated
  using (app.is_staff())
  with check (app.is_staff());

drop policy if exists media_assets_delete_staff on public.media_assets;
create policy media_assets_delete_staff
  on public.media_assets for delete
  to authenticated
  using (app.is_admin() or (app.is_staff() and uploaded_by = auth.uid()));

revoke all on public.media_assets from anon;
grant select on public.media_assets to anon;
grant select, insert, update, delete on public.media_assets to authenticated;

-- ---------------------------------------------------------------------
-- 5. Viewer read-only access for gallery tables
-- ---------------------------------------------------------------------
drop policy if exists gallery_albums_select_viewer on public.gallery_albums;
create policy gallery_albums_select_viewer
  on public.gallery_albums for select
  to authenticated
  using (app.current_role() = 'viewer');

drop policy if exists gallery_images_select_viewer on public.gallery_images;
create policy gallery_images_select_viewer
  on public.gallery_images for select
  to authenticated
  using (app.current_role() = 'viewer');

-- ---------------------------------------------------------------------
-- 6. Storage Buckets (create missing + enforce limits & MIME types)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('school-gallery',            'school-gallery',            false, 10485760,  array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('school-videos',             'school-videos',             false, 104857600, array['video/mp4', 'video/webm', 'video/quicktime']),
  ('school-public-attachments', 'school-public-attachments', true,  20971520,  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
  ('staff-profiles',            'staff-profiles',            false, 2097152,   array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('school-documents',          'school-documents',          false, 10485760,  array['application/pdf'])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------
-- 7. Storage Object RLS Policies (no duplicate/conflicting policies)
-- ---------------------------------------------------------------------
drop policy if exists storage_public_image_read on storage.objects;

drop policy if exists storage_gallery_read_published_media on storage.objects;
create policy storage_gallery_read_published_media
  on storage.objects for select
  to anon, authenticated
  using (
    bucket_id = 'school-gallery'
    and (
      exists (
        select 1 from public.media_assets ma
        where ma.file_url = storage.objects.name
          and ma.media_type = 'image'
          and ma.status = 'published'
      )
      or exists (
        select 1 from public.events ev
        where ev.cover_image = storage.objects.name
          and ev.status = 'published'
      )
      or exists (
        select 1 from public.gallery_albums ga
        where ga.cover_image = storage.objects.name
          and ga.is_published
      )
      or exists (
        select 1 from public.school_profile sp
        where sp.logo_url = storage.objects.name
           or storage.objects.name = any(sp.cover_photos)
      )
    )
  );

drop policy if exists storage_videos_read_published on storage.objects;
create policy storage_videos_read_published
  on storage.objects for select
  to anon, authenticated
  using (
    bucket_id = 'school-videos'
    and exists (
      select 1 from public.media_assets ma
      where ma.file_url = storage.objects.name
        and ma.media_type = 'video'
        and ma.status = 'published'
    )
  );

drop policy if exists storage_public_attachments_read on storage.objects;
create policy storage_public_attachments_read
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'school-public-attachments');

drop policy if exists storage_staff_read_all_cms on storage.objects;
create policy storage_staff_read_all_cms
  on storage.objects for select
  to authenticated
  using (
    bucket_id in ('school-gallery', 'school-videos', 'school-public-attachments', 'staff-profiles')
    and (app.is_staff() or app.current_role() = 'viewer')
  );

drop policy if exists storage_admin_read_all on storage.objects;
create policy storage_admin_read_all
  on storage.objects for select
  to authenticated
  using (
    bucket_id in ('school-gallery', 'school-videos', 'school-public-attachments', 'staff-profiles', 'school-documents')
    and app.is_admin()
  );

drop policy if exists storage_staff_insert on storage.objects;
create policy storage_staff_insert
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id in ('school-gallery', 'school-videos', 'school-public-attachments', 'staff-profiles', 'school-documents')
    and app.is_staff()
    and auth.uid() is not null
  );

drop policy if exists storage_staff_update on storage.objects;
create policy storage_staff_update
  on storage.objects for update
  to authenticated
  using (
    bucket_id in ('school-gallery', 'school-videos', 'school-public-attachments', 'staff-profiles', 'school-documents')
    and app.is_staff()
    and (owner::text = auth.uid()::text or app.is_admin())
  )
  with check (
    bucket_id in ('school-gallery', 'school-videos', 'school-public-attachments', 'staff-profiles', 'school-documents')
    and app.is_staff()
    and (owner::text = auth.uid()::text or app.is_admin())
  );

drop policy if exists storage_staff_delete on storage.objects;
create policy storage_staff_delete
  on storage.objects for delete
  to authenticated
  using (
    bucket_id in ('school-gallery', 'school-videos', 'school-public-attachments', 'staff-profiles', 'school-documents')
    and app.is_staff()
    and (owner::text = auth.uid()::text or app.is_admin())
  );

-- ---------------------------------------------------------------------
-- 8. Attach audit triggers (safe if already attached)
-- ---------------------------------------------------------------------
drop trigger if exists school_profile_audit on public.school_profile;
create trigger school_profile_audit
  after insert or update or delete on public.school_profile
  for each row execute function app.log_audit();

drop trigger if exists media_assets_audit on public.media_assets;
create trigger media_assets_audit
  after insert or update or delete on public.media_assets
  for each row execute function app.log_audit();

-- ---------------------------------------------------------------------
-- 9. Immediately reload PostgREST schema cache
-- ---------------------------------------------------------------------
notify pgrst, 'reload schema';
