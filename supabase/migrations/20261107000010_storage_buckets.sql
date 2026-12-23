-- =====================================================================
-- 0010 — Storage buckets and object policies
-- =====================================================================
-- All three buckets are PRIVATE. That is the change from the first draft:
-- a public bucket serves any object to anyone holding the URL and ignores
-- the SELECT policies below entirely, so "RLS protects the record" would
-- have been true while the photograph was still world-readable.
--
-- Strategy: private bucket + short-lived signed URLs.
--   1. An anonymous visitor may only create a signed URL for an object that
--      a published record points at (published image in a published album,
--      published teacher photo). Supabase's signing endpoint enforces the
--      SELECT policy on storage.objects, so the policy — not the UI — decides.
--   2. The client requests the URL with a short TTL:
--        supabase.storage.from('school-gallery')
--          .createSignedUrl(row.image_url, 300)
--      Unpublish the record and new signatures are refused immediately;
--      already-issued URLs expire within the TTL. Keep it small (60–300s).
--   3. Documents are never signable by the public: staff only.
--
-- Path convention (these are object KEYS, not URLs — enforced by CHECK
-- constraints on gallery_images.image_url and teachers.photo_url):
--   school-gallery/<album_id>/<uuid>.<ext>
--   school-documents/<yyyy>/<uuid>.pdf
--   staff-profiles/<teacher_id>/<uuid>.<ext>
-- =====================================================================

-- ---------------------------------------------------------------------
-- Bucket definitions: size and MIME limits are enforced by the bucket, so
-- editing the browser cannot widen them.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('school-gallery',   'school-gallery',   false, 5242880,  array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('staff-profiles',   'staff-profiles',   false, 2097152,  array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('school-documents', 'school-documents', false, 10485760, array['application/pdf'])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Remove the policy from the earlier draft, which allowed anonymous reads of
-- every object in the two image buckets.
drop policy if exists storage_public_image_read on storage.objects;

-- ---------------------------------------------------------------------
-- READ — gallery: only published images inside published albums.
--
-- This subquery reads public.gallery_images, whose own RLS applies too, so
-- the check narrows rather than expands access. It does not recurse:
-- storage.objects -> gallery_images -> gallery_albums, three distinct tables.
-- ---------------------------------------------------------------------
drop policy if exists storage_gallery_read_published on storage.objects;
create policy storage_gallery_read_published
  on storage.objects for select
  to anon, authenticated
  using (
    bucket_id = 'school-gallery'
    and exists (
      select 1
      from public.gallery_images gi
      join public.gallery_albums ga on ga.id = gi.album_id
      where gi.image_url = storage.objects.name
        and gi.is_published
        and ga.is_published
    )
  );

-- ---------------------------------------------------------------------
-- READ — staff photographs: only photos of published teacher rows.
-- An unpublished profile picture is therefore not signable by the public.
-- ---------------------------------------------------------------------
drop policy if exists storage_staff_photos_read_published on storage.objects;
create policy storage_staff_photos_read_published
  on storage.objects for select
  to anon, authenticated
  using (
    bucket_id = 'staff-profiles'
    and exists (
      select 1
      from public.teachers t
      where t.photo_url = storage.objects.name
        and t.is_published
    )
  );

-- ---------------------------------------------------------------------
-- READ — documents: active staff only. The public cannot sign these at all.
-- ---------------------------------------------------------------------
drop policy if exists storage_documents_read_staff on storage.objects;
create policy storage_documents_read_staff
  on storage.objects for select
  to authenticated
  using (bucket_id = 'school-documents' and app.is_staff());

-- ---------------------------------------------------------------------
-- READ — own uploads. An editor must be able to preview a file they just
-- uploaded before it is published; they get their own objects, not everyone's.
--
-- Ownership alone is NOT sufficient: `owner` is stamped once at upload and
-- says nothing about the account's current state. Without the app.is_staff()
-- term, an editor demoted to viewer — or simply deactivated — would keep
-- reading every object they ever uploaded, which defeats the whole point of
-- deactivation (test 15). app.is_staff() is true only for an ACTIVE admin or
-- editor: app.current_role() filters on profiles.is_active, so the policy is
-- re-evaluated per request and access disappears the moment the row changes.
-- A viewer therefore matches neither term and gains nothing here, and the
-- public continues to reach published images only through the separate
-- publication-gated policies above.
-- ---------------------------------------------------------------------
drop policy if exists storage_own_objects_read on storage.objects;
create policy storage_own_objects_read
  on storage.objects for select
  to authenticated
  using (
    bucket_id in ('school-gallery', 'staff-profiles', 'school-documents')
    and app.is_staff()
    and owner::text = auth.uid()::text
  );

-- ---------------------------------------------------------------------
-- READ — administrators see everything in these buckets, including
-- unpublished uploads, so moderation is possible before publication.
-- ---------------------------------------------------------------------
drop policy if exists storage_admin_read_all on storage.objects;
create policy storage_admin_read_all
  on storage.objects for select
  to authenticated
  using (
    bucket_id in ('school-gallery', 'staff-profiles', 'school-documents')
    and app.is_admin()
  );

-- ---------------------------------------------------------------------
-- WRITE — insert: any active staff member, only inside these three buckets.
-- ---------------------------------------------------------------------
drop policy if exists storage_staff_insert on storage.objects;
create policy storage_staff_insert
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id in ('school-gallery', 'staff-profiles', 'school-documents')
    and app.is_staff()
    and auth.uid() is not null
  );

-- ---------------------------------------------------------------------
-- WRITE — update: the uploader, or an admin. Previously any staff member
-- could overwrite any object, which let one editor silently replace another
-- editor's file at the same path.
-- ---------------------------------------------------------------------
drop policy if exists storage_staff_update on storage.objects;
create policy storage_staff_update
  on storage.objects for update
  to authenticated
  using (
    bucket_id in ('school-gallery', 'staff-profiles', 'school-documents')
    and app.is_staff()
    and (owner::text = auth.uid()::text or app.is_admin())
  )
  with check (
    bucket_id in ('school-gallery', 'staff-profiles', 'school-documents')
    and app.is_staff()
    and (owner::text = auth.uid()::text or app.is_admin())
  );

-- ---------------------------------------------------------------------
-- WRITE — delete: the uploader, or an admin. Same reasoning.
-- ---------------------------------------------------------------------
drop policy if exists storage_staff_delete on storage.objects;
create policy storage_staff_delete
  on storage.objects for delete
  to authenticated
  using (
    bucket_id in ('school-gallery', 'staff-profiles', 'school-documents')
    and app.is_staff()
    and (owner::text = auth.uid()::text or app.is_admin())
  );

-- ---------------------------------------------------------------------
-- NOTES / KNOWN CONSEQUENCES
--
--  * getPublicUrl() no longer works for these buckets. Every <img> that
--    points into storage must resolve a signed URL first. Bundled assets
--    such as '/teacher/<name>.jpeg' are served by the SPA and are unaffected.
--  * A signed URL is a bearer token: whoever holds it can fetch the object
--    until it expires, even after the record is unpublished. That is why the
--    TTL should be short.
--  * Public notices cannot attach files from school-documents, because the
--    public has no read grant there by design. If public notice attachments
--    are needed, add a separate 'school-public-attachments' bucket with a
--    read policy keyed on a published, in-window notice — do not widen this
--    bucket.
--  * `public = false` is authoritative only once this migration has run.
--    Objects uploaded while a bucket was public may remain cached at their
--    public URL by a CDN; re-upload or purge if that matters.
-- ---------------------------------------------------------------------
