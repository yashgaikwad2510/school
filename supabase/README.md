# School Website — Supabase Database Layer

Schema, Row Level Security, storage policy and seed data for the school website.

**Scope of this delivery:** database layer only. The React frontend has **not** been
changed — no `@supabase/supabase-js` dependency, no client module, no page
integration, no admin dashboard. That is a separate, approved-first step.

---

## Honest status

| Item | State |
|---|---|
| Written into this repository | ✅ 10 migrations + `seed.sql` + this document |
| Executed against PostgreSQL | ✅ 16, run against in-process Postgres 16 (PGlite) with stubbed `auth`/`storage` — see *Verification performed* |
| Applied to a Supabase project | ❌ **Not applied** — no project exists |
| Tested against Supabase itself | ❌ **Not tested** — no project, no Storage service, no GoTrue, no PostgREST |

Two different claims, deliberately kept apart. The schema, triggers, policies and
privileges have been **executed** against a real PostgreSQL engine. They have
**not** been exercised through Supabase's own services, which is where signed-URL
signing, JWT issuance and PostgREST's role switching actually live. No claim of
"secured" or "deployed" is made anywhere in this repository.

---

## Files

```
supabase/
  migrations/
    20261107000001_extensions_and_enums.sql   enums: user_role, notice_*, event_status, message_status
    20261107000002_app_helpers.sql            role helpers, updated_at, creator stamping, truncate guard
    20261107000003_profiles.sql               profiles, auth mirror + email sync, immutable guard,
                                              last-admin protection, admin_update_user() RPC, RLS
    20261107000004_notices.sql                notices, publish predicate, indexes, RLS
    20261107000005_events.sql                 events, indexes, RLS
    20261107000006_gallery.sql                albums + images, parent-published gating, RLS
    20261107000007_teachers.sql               teachers, RLS
    20261107000008_contact_messages.sql       contact_messages + submit_contact_message() RPC, RLS
    20261107000009_audit_logs.sql             audit_logs, triggers, TRUNCATE guard, RLS
    20261107000010_storage_buckets.sql        3 private buckets, publication-gated signed URLs
  seed.sql                                    current content, fixed ids, notices as drafts
```

All migrations are **additive and re-runnable**. There is no `drop table`,
`truncate` or `delete from` anywhere, so applying them cannot destroy data.

### Why these are edited in place rather than patched by a new migration

The security review arrived before any migration had been applied anywhere, so
the files were corrected at source instead of layering a corrective migration on
top of a schema that no database contains. This keeps one readable definition of
each policy. **If you had already run the first draft, do not re-run these files
blindly** — the changed parts are idempotent (`create or replace function`,
`drop policy if exists … create policy`, `on conflict (id) do update`), but the
`profiles` privilege change and the private-bucket flip should be reviewed
first. See *Corrections applied* at the end.

---

## Apply it

### 1. Create the project

1. Create a project at <https://supabase.com/dashboard>.
2. Note the project URL and the **anon** key from *Project Settings → API*.
3. The **service-role key must never enter the frontend bundle, this repository,
   or a chat message.** Nothing in this schema requires it.

### 2. Disable public signup

*Authentication → Providers → Email*: turn **off** "Allow new users to sign up"
unless the school genuinely wants self-service accounts.

With signup enabled, anyone on the internet can create a `viewer` account. That
is harmless for data (a viewer can read only published content, same as an
anonymous visitor) but it still creates rows in `profiles` and noisy rows in
`audit_logs`. For a school site, staff accounts should be created by an
administrator.

### 3. Run the migrations, in filename order

Dashboard → **SQL Editor** → paste each file and run it, in numbered order.
Do not skip `0002` — later policies call its functions.

CLI alternative:

```bash
npm i -D supabase
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

> `0003` creates triggers on `auth.users`. That needs the elevated role the SQL
> editor already runs as; a plain `authenticated` connection cannot do it.

### 4. Seed the current content (optional)

Run `seed.sql`. Then **review the notices before publishing** — see
*Seed behaviour* below.

### 5. Bootstrap the first administrator

There is no code path that grants admin at signup. The first admin is created
**once, by someone with database console access** — which is what makes the step
unrepeatable by ordinary users: an end-user session has no `UPDATE` privilege on
`role` at all, so the only place this can happen is the console.

> The guard distinguishes the two contexts by JWT, not by guesswork: a console
> statement carries no end-user JWT (`auth.uid()` is NULL), while every PostgREST
> request from a signed-in user carries a `sub`. That is why the plain `UPDATE`
> below works in the SQL editor and the same statement from a browser session is
> refused twice — by the missing column privilege and, behind it, by the trigger.

1. *Authentication → Users → Add user*. Set an email and password, and **confirm
   the address** (the dashboard's "Auto Confirm User" option, or click the
   confirmation link). An unconfirmed account cannot sign in, so promoting it
   would be pointless.
2. The `on_auth_user_created` trigger creates the matching `profiles` row as
   `viewer`.
3. **Find the exact auth UUID** — do not promote by email. Email is editable and
   is not the identity:

```sql
select id, email, email_confirmed_at, created_at
from auth.users
where lower(email) = lower('owner@example.edu');
```

4. Verify the account is real and confirmed, then promote **by id**:

```sql
update public.profiles
set role = 'admin'
where id = '00000000-0000-0000-0000-000000000000';   -- paste the UUID from step 3
```

5. Confirm exactly one admin exists and the account is confirmed:

```sql
select p.id, p.email, p.role, p.is_active, u.email_confirmed_at
from public.profiles p
join auth.users u on u.id = p.id
where p.role = 'admin';
```

If that returns more than one row, or a row with `email_confirmed_at is null`,
stop and investigate before deploying.

Every later promotion goes through the admin UI, is audited, and is blocked for
non-admins by the trigger. Deactivating an admin is refused if it would leave
zero active admins.

### 6. Add the frontend environment (later step)

`.env` is git-ignored. When frontend integration is approved, the client reads
only these two public values:

```
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>
```

The anon key is public by design; all protection comes from RLS. Nothing else
may go in that file.

---

## Signed URLs for images (required reading)

All three buckets are **private**. `getPublicUrl()` will no longer work. A page
that renders a gallery image must resolve a signed URL first:

```js
// one call per object, or use createSignedUrls() for a batch
const { data, error } = await supabase.storage
  .from('school-gallery')
  .createSignedUrl(image.image_url, 300); // path + TTL in seconds
```

`image_url` in `gallery_images` and `photo_url` in `teachers` are **object keys**
(e.g. `album-uuid/photo.jpg`), not URLs. CHECK constraints reject `http(s)://`
values so a URL cannot be smuggled in and bypass signing.

**Why this is safe:** Supabase's signing endpoint checks the caller's `SELECT`
permission on the object. The policies in `0010` grant that permission only when
a published record points at the object:

| Bucket | Who can obtain a signed URL |
|---|---|
| `school-gallery` | anyone, but only for an image that is published **and** in a published album |
| `staff-profiles` | anyone, but only for the photo of a published teacher row |
| `school-documents` | active staff only — the public cannot sign these at all |

Unpublishing a row stops new signatures immediately. Already-issued URLs remain
valid until they expire, which is why the TTL should be short (60–300 s).

Uploads are restricted to active staff. Overwriting or deleting an object is
restricted to **its uploader or an admin** — one editor can no longer replace or
remove another editor's file.

---

## How the security model works

**One source of truth for authorization.** `app.current_role()` is
`SECURITY DEFINER`, so it reads `profiles` without re-entering that table's RLS.
That avoids the recursive-policy failure that breaks naive Supabase setups. It
also filters on `is_active`, so deactivating an account instantly removes every
staff capability, everywhere.

**Profile fields are protected by privilege, not convention.** `authenticated`
holds `UPDATE` on exactly one column: `full_name`. `email` is not writable by any
client, and neither are `role` or `is_active` — a self-promotion attempt fails as
a privilege error before a policy or trigger is even consulted. The same trigger
refuses a `profiles.email` that does not match `auth.users`, and
`app.sync_user_email()` keeps the two in step when someone changes their address
through Auth.

**Role changes go through one audited function.** Because no client holds the
privilege, `public.admin_update_user(user_id, role, is_active)` is the only path
by which a role or activation state can change from the app. It is
`SECURITY DEFINER`, pins `search_path = ''`, re-checks `app.is_admin()` in SQL,
and releases `EXECUTE` to `authenticated` only. Being able to see an admin screen
is never permission to use it.

**The last administrator cannot be removed.** A `BEFORE UPDATE` guard covers both
ways that could happen — demotion *and* deactivation — and takes a
transaction-scoped advisory lock before counting, so two administrators demoted
at the same instant cannot each conclude that the other remains. The lock is taken
only when an active admin is actually being removed, so ordinary profile edits
never contend on it.

**Creator attribution cannot be forged.** A column default is not protection: an
explicit value in the request body wins over `default auth.uid()`.
`app.stamp_creator()` overwrites `created_by` (notices, events, gallery_albums)
and `uploaded_by` (gallery_images) with `auth.uid()` on insert, and restores the
stored value on update so attribution cannot be reassigned afterwards.

**Contact messages have no insert policy at all.** The only write path is
`public.submit_contact_message()`, which validates lengths and shapes, normalises
the email, and throttles to 3 messages per address per hour. Concurrent
submissions are serialised with a transaction-scoped advisory lock, because a
plain count-then-insert can be beaten by parallel requests.

**Audit logs are append-only by construction.** No insert policy (writes come only
from `SECURITY DEFINER` triggers), no update or delete policy, privileges
revoked, and a statement-level trigger blocks `TRUNCATE` — which row triggers
would not catch.

---

## Access matrix (as encoded in the policies)

| Table | anon | viewer | editor | admin |
|---|---|---|---|---|
| `profiles` | — | own row; may write `full_name` only | same | all rows; role/active only via `admin_update_user()` |
| `notices` | published + in-window | same | full CRUD | full CRUD |
| `events` | `status = 'published'` | same | full CRUD | full CRUD |
| `gallery_albums` | `is_published` | same | full CRUD | full CRUD |
| `gallery_images` | published **and** parent published | same | full CRUD | full CRUD |
| `teachers` | `is_published` | same | full CRUD | full CRUD |
| `contact_messages` | insert only, via RPC | — | **no access** | read, update status, delete |
| `audit_logs` | — | — | — | read only (nobody updates/deletes) |

Storage objects follow their records: a published record makes its object
signable; unpublished records make it unreachable to the public.

An authenticated user's **own** uploads are readable only while that account is
an *active editor or admin*: `storage_own_objects_read` requires `app.is_staff()`
as well as `owner = auth.uid()`. Ownership is stamped once at upload and says
nothing about the account's current state, so without that term a demoted or
deactivated editor would keep reading everything they had ever uploaded — exactly
the access deactivation is supposed to remove. Viewers match neither term and
gain nothing here; anonymous visitors still reach published images only through
the separate publication-gated policies; administrators keep full read access
through `storage_admin_read_all`.

---

## Seed behaviour

`seed.sql` reproduces the current hardcoded content using **fixed UUIDs**
(`5eed0000-…`) and `on conflict (id) do nothing`:

- Re-running it is a no-op.
- Each row is independent — adding a fifth teacher later still inserts it. (The
  first draft used `where not exists (select 1 from public.teachers)`, which
  skipped the entire block once *any* row existed.)
- An administrator's edits are never overwritten.

**Notices are seeded as `draft`.** All three are dated May–June 2026 and are in
the past; publishing them would present stale announcements as current. Review
each one and publish only what is still true:

```sql
update public.notices set status = 'published' where id = '5eed0000-0000-4000-8000-000000000101';
```

Marathi and English text is preserved verbatim. Seeded `created_by` is NULL,
because no single user created the content and inventing an author would corrupt
the audit trail.

---

## Verification performed

### A. Executed against PostgreSQL 16 (in-process, PGlite)

All ten migrations and `seed.sql` were run in order against a real PostgreSQL 16
engine, with `auth.users`, `auth.uid()` and `storage.buckets` / `storage.objects`
replaced by minimal stubs carrying Supabase's real grants. The full run executed
**55 checks**; after the `storage_own_objects_read` change a focused re-run of the
storage and role-regression cases executed **37 checks**. **0 failures in both.**
Selected results, with the actual message observed:

| Behaviour | Result |
|---|---|
| All 10 migrations apply cleanly, in order, on an empty database | ✅ |
| Seed runs, and a second run inserts nothing | ✅ notices=3 teachers=4 albums=8 |
| `auth.users` insert creates a `viewer` profile | ✅ 3/3 |
| Console (no JWT) can promote the first admin | ✅ |
| Viewer self-promote / change `is_active` / edit email | ✅ `permission denied for table profiles` |
| Viewer edits own `full_name` | ✅ applied |
| Viewer edits another profile | ✅ 0 rows |
| Viewer calls `admin_update_user` | ✅ `Only an active administrator may manage roles` |
| Admin promotes via RPC → `editor` | ✅ applied |
| Admin deactivates via RPC | ✅ `is_active = false` |
| Admin re-activates via RPC | ✅ `editor`, active |
| **Last admin deactivated** | ✅ `Cannot remove the last active administrator` |
| **Last admin demoted to `viewer`** | ✅ same error |
| **Last admin demoted to `editor`** | ✅ same error |
| **Last admin demoted via the RPC path** | ✅ same error |
| **Two demotions inside one transaction** | ✅ second one refused, both admins intact after `rollback` |
| `created_by` forged on insert | ✅ stored the caller's uuid, not the claimed one |
| `created_by` reassigned on update | ✅ unchanged |
| Anon inserts a notice / contact row / reads audit log | ✅ `permission denied` |
| Anon sees draft notices | ✅ 0 rows |
| Contact RPC: valid, too-short, 4th in an hour | ✅ accepted / length error / `Too many messages` |
| `truncate public.audit_logs` as owner | ✅ `append-only and cannot be truncated` |
| `auth.users` email change → `profiles.email` | ✅ synced automatically |
| Direct `profiles.email` edit | ✅ `managed by Supabase Auth` |
| All three buckets private | ✅ `false, false, false` |
| Anon sees gallery objects | ✅ only `pub/one.jpg` — the one in a published album |
| Anon sees document objects | ✅ 0 rows |
| Admin sees document objects | ✅ 1 row |
| Anon sees notices | ✅ published + in-window only (`Live`, not `Future`) |
| Active editor reads own uploads (gallery **and** documents) | ✅ own objects only — never another editor's |
| **Viewer** reads an object they uploaded earlier | ✅ 0 rows — ownership alone grants nothing |
| **Editor deactivated** reads own upload | ✅ 0 rows at once; regains it when re-activated |
| **Editor demoted to viewer** reads own upload | ✅ 0 rows; regains it when promoted back |
| Admin reads all objects (`storage_admin_read_all`) | ✅ 6/6, including other people's unpublished uploads |
| Anon reads a published gallery image after unpublishing it | ✅ 0 rows |

Two real defects were found this way and fixed, not argued away:

1. **`0002` could not run on an empty database.** PostgreSQL validates
   SQL-language function bodies at `CREATE` time, and those helpers read
   `public.profiles`, which `0003` creates. A clean project would have failed with
   `relation "public.profiles" does not exist`. Fixed with
   `set check_function_bodies = off` around that migration only.
2. **The documented first-admin command would have been rejected.** The console
   sends no JWT, so `app.is_admin()` is false and the original guard refused the
   promotion — the bootstrap could never have worked. The guard now requires
   `auth.uid() is not null and not app.is_admin()`, i.e. it constrains *client*
   sessions. Verified both ways: console promotion succeeds; a signed-in viewer is
   still refused (twice over — by privilege and by trigger).

### B. Static checks over the SQL text

| Check | Result |
|---|---|
| 8 tables created | ✅ profiles, notices, events, gallery_albums, gallery_images, teachers, contact_messages, audit_logs |
| RLS enabled on every table | ✅ 8/8 |
| `$$` markers balanced | ✅ |
| Creator stamping trigger per table | ✅ notices, events, gallery_albums, gallery_images |
| All three buckets private | ✅ `false` on all three |
| Legacy public-object read policy removed | ✅ |
| Gallery objects require image **and** album published | ✅ |
| Staff photos require a published teacher row | ✅ |
| Documents readable by active staff only | ✅ |
| Object overwrite/delete = uploader or admin | ✅ (using + with check) |
| `profiles` UPDATE scoped to `full_name` only | ✅ `email`, `role`, `is_active` excluded |
| Email sync trigger from `auth.users` | ✅ |
| Direct `profiles.email` edit rejected | ✅ |
| Contact throttle serialised (advisory lock) | ✅ |
| `audit_logs` TRUNCATE blocked | ✅ |
| 15 unique seed ids, 3 idempotent inserts | ✅ |
| Destructive statements | ✅ none |
| Every `app.*` reference defined | ✅ |
| Anon write grants on app tables | ✅ none |

### C. What these results do **not** prove

- **Not Supabase.** PGlite has no GoTrue, no PostgREST and no Storage service.
  Signed-URL *signing* (`createSignedUrl` consulting the object policies) is
  Supabase behaviour and remains unverified. What is proven is the database-side
  rule it consults: the `SELECT` policy on `storage.objects` returns the object
  only when a published record points at it.
- **Not true concurrency.** PGlite is single-connection, so two sessions racing
  cannot be reproduced. The advisory lock and the same-transaction case are
  tested; parallel-session behaviour needs a multi-connection Postgres (test 30).
- **Not the frontend.** No React code was run; there is no client yet.

Every item in the test plan below still needs a live Supabase project.

---

## Test plan — run after applying

Impersonation cheat-sheet:

```sql
set local role anon;                        -- anonymous visitor
set local role authenticated;
set local request.jwt.claims = '{"sub":"<uuid>","role":"authenticated"}';
```

| # | Test | Expected |
|---|---|---|
| 1 | `select count(*) from notices;` as `anon` | only published, in-window rows |
| 2 | `insert into notices …` as `anon` | `permission denied` |
| 3 | `update notices set status='published'` as `anon` | 0 rows affected |
| 4 | `delete from notices` as `anon` | 0 rows affected |
| 5 | `select * from contact_messages` as `anon` | `permission denied` |
| 6 | `select * from audit_logs` as editor | 0 rows |
| 7 | `update audit_logs set action='x'` as admin | `permission denied` |
| 8 | `truncate public.audit_logs` as admin | `append-only and cannot be truncated` |
| 9 | as viewer: `update profiles set role='admin' where id=auth.uid()` | `Only an active administrator may change a role` |
| 10 | as viewer: `update profiles set email='x@y.z' where id=auth.uid()` | `permission denied` (column grant) |
| 11 | as admin: force `profiles.email` to an unrelated address | `managed by Supabase Auth` |
| 12 | change a user's email in Auth, then read `profiles.email` | updated automatically |
| 13 | as editor: `insert into notices(…, created_by) values (…, '<other uuid>')` | stored `created_by` = caller |
| 14 | as editor: `update notices set created_by='<other uuid>'` | value unchanged |
| 15 | set a profile `is_active = false`, sign in as it, write a notice | denied |
| 16 | admin makes a draft notice; fetch as `anon` | row absent |
| 17 | future `publish_date`; fetch as `anon` | row absent |
| 18 | unpublish an album; fetch its images as `anon` | 0 rows **and** `createSignedUrl` fails |
| 19 | `createSignedUrl` for an unpublished gallery object as `anon` | error, no URL |
| 20 | `createSignedUrl` for a published gallery object as `anon` | signed URL that resolves |
| 21 | `createSignedUrl` for an unpublished teacher photo as `anon` | error |
| 22 | `createSignedUrl` in `school-documents` as `anon` | error |
| 23 | `createSignedUrl` in `school-documents` as editor | succeeds |
| 24 | editor A overwrites editor B's object | denied |
| 25 | editor A deletes editor B's object | denied |
| 26 | upload a `.exe` to `school-gallery` | rejected by `allowed_mime_types` |
| 27 | upload an 8 MB image to `school-gallery` | rejected by `file_size_limit` |
| 28 | `select storage.objects` for `school-documents` as `anon` | 0 rows |
| 29 | `submit_contact_message` 4× with one email in an hour | 4th raises "Too many messages" |
| 30 | **20 parallel** `submit_contact_message` calls, one email | at most 3 rows inserted |
| 31 | `submit_contact_message` with a 5-character message | raises length error |
| 32 | `insert into contact_messages` directly as `anon` | `permission denied` |
| 33 | as viewer: `select admin_update_user(auth.uid(), 'admin')` | `Only an active administrator may manage roles` |
| 34 | as editor: same call | `Only an active administrator may manage roles` |
| 35 | as admin: demote the **only** remaining admin (self) | `Cannot remove the last active administrator` |
| 36 | as admin: deactivate the **only** remaining admin | same error |
| 37 | as admin: demote one of two admins, then the second | first succeeds, second refused |
| 38 | **two sessions** demote the two admins simultaneously | exactly one succeeds; one admin remains |
| 39 | as admin: `admin_update_user(x, null, false)` then `(x, 'editor', true)` | deactivated, then restored |
| 40 | deactivate an editor; read the object they uploaded earlier | 0 rows; re-activate → visible again |
| 41 | demote an editor to `viewer`; read an object they uploaded earlier | 0 rows |
| 42 | viewer reads an object they own in `school-documents` | 0 rows |
| 43 | anon reads a **published** image after this change | still succeeds (guard against over-tightening) |

Test 38 is the concurrency case the advisory lock exists for, and it needs a real
multi-connection database — the in-process harness cannot reproduce a race.
Test 30 is the one worth running properly — it is what distinguishes a real
throttle from a race. Test 15 is the one people skip: it proves deactivation
revokes access rather than merely hiding a menu item.

---

## Known limitations — stated, not hidden

1. **A signed URL is a bearer token.** Anyone holding the URL can fetch the
   object until it expires, even after the record is unpublished. Short TTLs
   bound this; they do not eliminate it. True per-request authorization would
   need a proxy/edge function that re-checks publication on every fetch.
2. **Signing is a per-object network round trip.** Rendering a 40-image gallery
   should batch with `createSignedUrls()`; otherwise first paint is slow.
   A CDN in front of signed URLs is the usual next step if traffic grows.
3. **Contact throttling is per email address, not per IP.** The client cannot
   supply a trustworthy IP and PostgREST does not expose one to SQL. Rotating
   addresses defeats the limit. Real protection needs an edge function or a
   host/CDN rate limit keyed on the transport-level client IP. **Per-IP
   protection is not implemented and is not claimed.**
4. **Objects uploaded while a bucket was public may stay cached** at their
   public URL by a CDN. Re-upload or purge if that matters.
5. **Public notices cannot attach files** from `school-documents`, which is
   staff-only by design. If public attachments are needed, add a separate
   `school-public-attachments` bucket with a read policy keyed on a published,
   in-window notice — do not widen the documents bucket.
6. **`event_date` is NULL in seeded albums.** The current site derives no dates
   from folder names; inventing them would assert facts absent from the
   repository.
7. **`category` columns on `events` and `gallery_albums` extend the brief.** The
   existing UI filters by category (`src/data/events.js`), so removing it would
   break behaviour that must be preserved.
8. **Password policy, MFA and email templates** are project settings, not
   schema, and are not configured here.
9. **`contact_messages` is not audited** on purpose: it holds private
   correspondence, and copying it into a second table would duplicate sensitive
   data without adding control.
10. **Storage limits are advisory to the client until upload.** The bucket
    enforces them server-side, but a multipart upload that exceeds the limit
    fails at the end rather than at the start.
11. **Parallel-session behaviour is unverified.** The last-admin guard uses a
    transaction-scoped advisory lock and is proven for sequential and
    same-transaction cases; two genuinely concurrent sessions could not be
    exercised here (single-connection engine). Test 38 covers it on a real project.
12. **The console path is unguarded by design.** Anyone with the database
    password (or dashboard access) can change roles, because they are the database
    owner. `admin_update_user()` constrains *application* sessions only. Protect
    console access with MFA and do not share the service-role key.

---

## Corrections applied in this revision

| # | Area | Change |
|---|---|---|
| 1 | Storage | `school-gallery` and `staff-profiles` made **private**; public-object read policy dropped |
| 2 | Storage | Publication-gated signed-URL read policies for gallery, staff photos, documents |
| 3 | Storage | Object overwrite/delete limited to uploader or admin (was any staff member) |
| 4 | Storage | Object-key CHECK constraints on `gallery_images.image_url`, `teachers.photo_url` |
| 5 | Storage | Index on `gallery_images(image_url)` for the signing policy's lookup |
| 6 | Profiles | `UPDATE` reduced to column grants; `email` no longer client-writable |
| 7 | Profiles | `app.sync_user_email()` + `auth.users` trigger keeps the copy in step |
| 8 | Profiles | Guard trigger rejects any email that does not match `auth.users`, and freezes `created_at` |
| 9 | Attribution | `app.stamp_creator()` on notices, events, gallery_albums, gallery_images |
| 10 | Contact | Advisory lock so the per-email throttle survives concurrent requests |
| 11 | Audit | `TRUNCATE` guard, since row triggers do not fire on it |
| 12 | Bootstrap | Promote by auth UUID with a confirmation check, not by email |
| 13 | Seed | Fixed UUIDs + `on conflict (id) do nothing`; per-row idempotency |
| 14 | Seed | Notices seeded as `draft` — stale announcements are not published |
| 15 | Roles | `role`/`is_active` removed from the `authenticated` UPDATE grant |
| 16 | Roles | `public.admin_update_user()` — definer, pinned `search_path`, admin check inside |
| 17 | Roles | Last-admin guard now covers **demotion** as well as deactivation |
| 18 | Roles | Advisory lock serialises concurrent removals of the final admin |
| 19 | Bootstrap | Guard allows the no-JWT console path so the first admin can exist |
| 20 | Ordering | `0002` defers function-body validation; it previously failed on a clean database |
| 21 | Storage | `storage_own_objects_read` also requires `app.is_staff()`: ownership alone no longer grants read, so a demoted or deactivated editor loses access to their uploads immediately |

---

## Next step (not started)

Frontend integration: `@supabase/supabase-js`, a single client module, data hooks
with loading/empty/error states, static fallbacks so pages never render blank,
bilingual `*_en`/`*_mr` selection through the existing `LanguageContext`, signed
URL resolution for gallery and staff images, and the `/admin/*` foundation — with
the understanding that RLS, not the route guard, is the actual access control.
