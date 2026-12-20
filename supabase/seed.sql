-- =====================================================================
-- seed.sql — reproduce the content currently hardcoded in the frontend
-- =====================================================================
-- Source of truth for each block:
--   notices  <- src/locales/{en,mr}.json  keys `notice.*`
--   teachers <- src/components/ProfileCard.jsx  `teachers` + `teacher.*`
--   albums   <- src/data/events.js folder discovery over
--               src/assets/upakrm/  (title/category logic mirrored below)
--
-- Idempotency model
-- -----------------
-- Every row carries a FIXED id. Re-running this file is a no-op, each row is
-- independent (adding a fifth teacher later still inserts it, unlike a
-- "where not exists (select 1 from table)" guard which skips the whole block),
-- and `on conflict (id) do nothing` means an administrator's edits are never
-- overwritten. Delete a row whose id appears here and re-run if you want it
-- back.
--
-- Attribution: created_by / uploaded_by are stamped from auth.uid() by a
-- trigger. Run in the SQL editor these are NULL — correct, since no single
-- user created seeded content. The audit trail is not fabricated.
--
-- Safe to skip entirely if you would rather author content in the admin UI.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Notices (3).
--
-- Seeded as 'draft', deliberately. All three are dated May–June 2026 and are
-- in the past; publishing them would present stale announcements as current
-- and, because the public policy filters on publish_date <= now(), some would
-- appear on the home page immediately. Review each one and publish only the
-- ones that are still true. The text is otherwise unchanged.
-- ---------------------------------------------------------------------
insert into public.notices
  (id, title_en, title_mr, content_en, content_mr, category, priority,
   publish_date, status)
values
  (
    '5eed0000-0000-4000-8000-000000000101',
    'New', 'नवीन',
    'The admission process for the new academic year 2026-27 has started.',
    'शाळेत नवीन शैक्षणिक वर्ष २०२६-२७ ची प्रवेश प्रक्रिया सुरू झाली आहे.',
    'admission', 'normal', '2026-06-01'::timestamptz, 'draft'
  ),
  (
    '5eed0000-0000-4000-8000-000000000102',
    'Important', 'महत्त्वाचे',
    'Textbook and uniform distribution camp for students.',
    'विद्यार्थ्यांसाठी गणवेश व पाठ्यपुस्तके वाटप शिबीर.',
    'uniform', 'important', '2026-05-28'::timestamptz, 'draft'
  ),
  (
    '5eed0000-0000-4000-8000-000000000103',
    'Parent Meeting', 'पालक सभा',
    'Special meeting for parents of students from grades one to four.',
    'इयत्ता पहिली ते चौथीच्या पालकांसाठी विशेष सभा.',
    'meeting', 'normal', '2026-05-25'::timestamptz, 'draft'
  )
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- Teachers (4). Order matches the current ProfileCard array.
-- ---------------------------------------------------------------------
insert into public.teachers
  (id, full_name, designation_en, designation_mr, qualification,
   description_en, description_mr, photo_url, display_order, is_published)
values
  (
    '5eed0000-0000-4000-8000-000000000201',
    'श्री अरुण मारुती पवार',
    'Headmaster', 'मुख्याध्यापक',
    'B.A. D.Ed',
    'Ahmednagar Municipal Corporation Education Department, Ahmednagar',
    'अहिल्यानगर महानगरपालिका शिक्षण विभाग ,अहिल्यानगर',
    '/teacher/श्री अरुण मारुती पवार.jpeg', 1, true
  ),
  (
    '5eed0000-0000-4000-8000-000000000202',
    'वर्षा शाम गायकवाड',
    'Teacher', 'शिक्षक',
    'M.A D.Ed',
    'Ahmednagar Municipal Corporation Education Department, Ahmednagar',
    'अहिल्यानगर महानगरपालिका शिक्षण विभाग ,अहिल्यानगर',
    '/teacher/वर्षा शाम गायकवाड.jpeg', 2, true
  ),
  (
    '5eed0000-0000-4000-8000-000000000203',
    'मा. रजिया दफेदार',
    'School Co-teacher', 'शालेय सहकारी शिक्षिका',
    'M.A B.Ed',
    'Under Snehgyandeep Project — School Co-teacher',
    'स्नेहज्ञानदीप प्रकल्प अंतर्गत — शालेय सहकारी शिक्षिका',
    '/teacher/मा.रजिया दफेदार.jpeg', 3, true
  ),
  (
    '5eed0000-0000-4000-8000-000000000204',
    'मा. उज्वला पडोळे',
    'School Co-teacher', 'शालेय सहकारी शिक्षिका',
    'M.Sc D.Ed',
    'Under Snehgyandeep Project — School Co-teacher',
    'स्नेहज्ञानदीप प्रकल्प अंतर्गत — शालेय सहकारी शिक्षिका',
    '/teacher/मा.उज्वला  पडोळे.jpeg', 4, true
  )
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- Gallery albums (8), mirroring src/data/events.js getTitle/getCategory.
--
-- event_date stays NULL: the current site derives no date from folder names,
-- and inventing one would assert a fact the repository does not contain.
-- No gallery_images rows: each would need a real uploaded object key in the
-- private school-gallery bucket, so images are added after upload.
-- ---------------------------------------------------------------------
insert into public.gallery_albums
  (id, title_en, title_mr, category, event_date, is_published)
values
  ('5eed0000-0000-4000-8000-000000000301', 'Cultural Programme',
   'सांस्कृतिक कार्यक्रम', 'सांस्कृतिक', null, true),
  ('5eed0000-0000-4000-8000-000000000302', 'Health Check-up',
   'आरोग्य तपासणी', 'इतर', null, true),
  ('5eed0000-0000-4000-8000-000000000303', 'Fort Building Activity',
   'किल्ले बनवा उपक्रम', 'इतर', null, true),
  ('5eed0000-0000-4000-8000-000000000304', 'Textbook and Uniform Distribution',
   'पाठ्यपुस्तक व गणवेश वाटप कार्यक्रम', 'शैक्षणिक', null, true),
  ('5eed0000-0000-4000-8000-000000000305', 'Reading Corner',
   'वाचन कट्टा', 'शैक्षणिक', null, true),
  ('5eed0000-0000-4000-8000-000000000306', 'Teachers'' Day',
   'शिक्षक दिन', 'राष्ट्रीय दिन', null, true),
  ('5eed0000-0000-4000-8000-000000000307', 'Drawing Competition',
   'सेवा संकल्प अभियाना अंतर्गत चित्रकला स्पर्धा', 'स्पर्धा', null, true),
  ('5eed0000-0000-4000-8000-000000000308', 'Independence Day',
   'स्वातंत्र्य दिन', 'राष्ट्रीय दिन', null, true)
on conflict (id) do nothing;
