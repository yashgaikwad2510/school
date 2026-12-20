-- =====================================================================
-- 0011 — Complete School CMS: Roles, Media, Approvals, and Storage
-- =====================================================================
-- Enhances RBAC with Super Admin, Staff, dynamic custom permissions,
-- dedicated media assets (photos & videos), approval workflows, and
-- secure storage buckets.
-- =====================================================================

-- 1. Extend user_role enum
alter type public.user_role add value if not exists 'super_admin' before 'admin';
alter type public.user_role add value if not exists 'staff' before 'viewer';

-- 2. Extend notice_status enum for workflow
alter type public.notice_status add value if not exists 'pending_approval' before 'published';
alter type public.notice_status add value if not exists 'approved' before 'published';

-- 3. Granular permissions catalogue
create table if not exists public.permissions (
  id          text primary key,
  name        text not null,
  category    text not null default 'general',
  description text not null default '',
  created_at  timestamptz not null default now()
);

-- 4. Dynamic roles table
create table if not exists public.roles (
  id          text primary key,
  name        text not null,
  description text not null default '',
  is_system   boolean not null default false,
  created_at  timestamptz not null default now()
);

-- 5. Role-to-permission mapping
create table if not exists public.role_permissions (
  role_id       text not null references public.roles (id) on delete cascade,
  permission_id text not null references public.permissions (id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (role_id, permission_id)
);

-- 6. User-specific granular overrides
create table if not exists public.user_permissions (
  user_id       uuid not null references public.profiles (id) on delete cascade,
  permission_id text not null references public.permissions (id) on delete cascade,
  is_granted    boolean not null default true,
  created_at    timestamptz not null default now(),
  primary key (user_id, permission_id)
);

-- 7. Populate core permissions
insert into public.permissions (id, name, category, description)
values
  ('users.view',         'वापरकर्ते पहा',          'users',     'सर्व वापरकर्त्यांची यादी व माहिती पाहणे'),
  ('users.create',       'वापरकर्ता जोडा',        'users',     'नवीन प्रशासक व कर्मचारी खाती तयार करणे'),
  ('users.edit',         'वापरकर्ता संपादित करा',  'users',     'वापरकर्ता माहिती व खाते स्थिती बदलणे'),
  ('users.delete',       'वापरकर्ता हटवा',         'users',     'वापरकर्ता खाते काढून टाकणे'),
  ('users.assign_roles', 'भूमिका नियुक्त करा',     'users',     'वापरकर्त्यांना भूमिका व परवानग्या देणे'),
  ('roles.manage',       'भूमिका व्यवस्थापन',      'security',  'नवीन भूमिका व अधिकार प्रणाली नियंत्रित करणे'),
  ('notices.view',       'सूचना पहा',              'notices',   'सर्व सूचना व परिपत्रके पाहणे'),
  ('notices.create',     'सूचना तयार करा',         'notices',   'नवीन सूचना मसुदा तयार करणे'),
  ('notices.edit',       'सूचना संपादित करा',      'notices',   'अस्तित्वात असलेल्या सूचना बदलणे'),
  ('notices.publish',    'सूचना प्रकाशित करा',     'notices',   'सूचना संकेतस्थळावर थेट प्रकाशित करणे'),
  ('notices.delete',     'सूचना हटवा',             'notices',   'सूचना नष्ट करणे किंवा संग्रहित करणे'),
  ('media.view',         'मीडिया पहा',             'media',     'छायाचित्रे व मीडिया फाइल्स पाहणे'),
  ('media.upload',       'मीडिया अपलोड करा',       'media',     'नवीन छायाचित्रे व फाइल्स अपलोड करणे'),
  ('media.edit',         'मीडिया संपादित करा',     'media',     'शीर्षक, कॅप्शन व अल्बम बदलणे'),
  ('media.delete',       'मीडिया हटवा',            'media',     'छायाचित्रे व फाइल्स हटवणे'),
  ('videos.upload',      'व्हिडिओ अपलोड करा',      'videos',    'शालेय उपक्रम व्हिडिओ किंवा YouTube एम्बेड करणे'),
  ('videos.publish',     'व्हिडिओ प्रकाशित करा',   'videos',    'व्हिडिओ संकेतस्थळावर प्रकाशित करणे'),
  ('videos.delete',      'व्हिडिओ हटवा',           'videos',    'व्हिडिओ हटवणे'),
  ('events.manage',      'कार्यक्रम व्यवस्थापन',   'events',    'शालेय कार्यक्रम तयार व व्यवस्थापित करणे'),
  ('events.publish',     'कार्यक्रम प्रकाशित करा', 'events',    'कार्यक्रम जाहीर करणे'),
  ('approvals.review',   'मंजुरी पुनरावलोकन',      'approvals', 'कर्मचाऱ्यांनी पाठवलेली सामग्री तपासणे'),
  ('approvals.publish',  'थेट मंजुरी व प्रकाशन',   'approvals', 'तपासलेली सामग्री अंतिम मान्य करून प्रकाशित करणे'),
  ('reports.view',       'अहवाल पहा',              'reports',   'वापर व भेटींची सांख्यिकी पाहणे'),
  ('settings.manage',    'प्रणाली सेटिंग्ज',       'settings',  'शाळा माहिती व सिस्टीम कॉन्फिगरेशन बदलणे'),
  ('audit.view',         'सुरक्षा ऑडिट पहा',       'audit',     'सर्व प्रशासकीय कृतींच्या नोंदी तपासणे')
on conflict (id) do update
  set name        = excluded.name,
      category    = excluded.category,
      description = excluded.description;

-- 8. Populate standard system roles
insert into public.roles (id, name, description, is_system)
values
  ('super_admin', 'मुख्य प्रशासक (Super Admin)',     'संपूर्ण शाळा नियंत्रण, वापरकर्ते व प्रणाली सेटिंग्ज पूर्ण अधिकार', true),
  ('admin',       'शाळा प्रशासक (Admin)',             'सूचना, गॅलरी, व्हिडिओ, कार्यक्रम व कर्मचारी व्यवस्थापन',        true),
  ('editor',      'संपादक (Content Manager / Editor)', 'सामग्री तयार करणे, छायाचित्रे/व्हिडिओ अपलोड करणे व संपादन',       true),
  ('staff',       'शिक्षक / कर्मचारी (Teacher/Staff)', 'सूचना व छायाचित्रे मसुदा पाठवणे (मंजुरी आवश्यक)',                 true),
  ('viewer',      'वाचक (Viewer)',                     'केवळ प्रकाशित माहिती वाचन अधिकार',                         true)
on conflict (id) do update
  set name        = excluded.name,
      description = excluded.description;

-- 9. Map default permissions to system roles
-- Super Admin gets everything
insert into public.role_permissions (role_id, permission_id)
select 'super_admin', p.id from public.permissions p
on conflict do nothing;

-- Admin gets almost everything except Super Admin role management
insert into public.role_permissions (role_id, permission_id)
select 'admin', p.id from public.permissions p
where p.id not in ('roles.manage')
on conflict do nothing;

-- Editor gets content creation, media uploads, notice drafting, event editing
insert into public.role_permissions (role_id, permission_id)
values
  ('editor', 'notices.view'),
  ('editor', 'notices.create'),
  ('editor', 'notices.edit'),
  ('editor', 'media.view'),
  ('editor', 'media.upload'),
  ('editor', 'media.edit'),
  ('editor', 'videos.upload'),
  ('editor', 'events.manage'),
  ('editor', 'reports.view')
on conflict do nothing;

-- Staff gets notice creation, photo upload, event info (draft/submit)
insert into public.role_permissions (role_id, permission_id)
values
  ('staff', 'notices.view'),
  ('staff', 'notices.create'),
  ('staff', 'media.view'),
  ('staff', 'media.upload'),
  ('staff', 'events.manage')
on conflict do nothing;

-- Viewer gets public viewing permissions
insert into public.role_permissions (role_id, permission_id)
values
  ('viewer', 'notices.view'),
  ('viewer', 'media.view')
on conflict do nothing;

-- ---------------------------------------------------------------------
-- 10. Update app schema authorization helpers
-- ---------------------------------------------------------------------
create or replace function app.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(app.current_role() = 'super_admin', false);
$$;

create or replace function app.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(app.current_role() in ('super_admin', 'admin'), false);
$$;

create or replace function app.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(app.current_role() in ('super_admin', 'admin', 'editor', 'staff'), false);
$$;

create or replace function app.has_permission(p_permission text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_role     public.user_role;
  v_override boolean;
begin
  if v_uid is null then
    return false;
  end if;

  select p.role into v_role
  from public.profiles p
  where p.id = v_uid and p.is_active;

  if v_role is null then
    return false;
  end if;

  -- Super Admin always has full bypass authority
  if v_role = 'super_admin' then
    return true;
  end if;

  -- User-specific granular override takes precedence
  select up.is_granted into v_override
  from public.user_permissions up
  where up.user_id = v_uid and up.permission_id = p_permission;

  if v_override is not null then
    return v_override;
  end if;

  -- Check role assignment
  return exists (
    select 1
    from public.role_permissions rp
    where rp.role_id = v_role::text
      and rp.permission_id = p_permission
  );
end
$$;

grant execute on function app.is_super_admin() to authenticated;
grant execute on function app.has_permission(text) to authenticated;

-- ---------------------------------------------------------------------
-- 11. Dedicated Media Assets Table (Images, Videos, YouTube, Documents)
-- ---------------------------------------------------------------------
create table if not exists public.media_assets (
  id               uuid primary key default gen_random_uuid(),
  title_en         text not null default '',
  title_mr         text not null default '',
  description_en   text not null default '',
  description_mr   text not null default '',
  media_type       text not null check (media_type in ('image', 'video', 'youtube', 'document')),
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

create index if not exists media_assets_status_type_idx
  on public.media_assets (status, media_type, created_at desc);

create index if not exists media_assets_album_idx
  on public.media_assets (album_id);

create index if not exists media_assets_uploader_idx
  on public.media_assets (uploaded_by);

drop trigger if exists media_assets_touch_updated_at on public.media_assets;
create trigger media_assets_touch_updated_at
  before update on public.media_assets
  for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------------
-- 12. Content Approval Workflows Table
-- ---------------------------------------------------------------------
create table if not exists public.content_approvals (
  id               uuid primary key default gen_random_uuid(),
  content_type     text not null check (content_type in ('notice', 'media', 'event', 'teacher')),
  content_id       uuid not null,
  title            text not null default '',
  submitted_by     uuid default auth.uid() references public.profiles (id) on delete set null,
  reviewed_by      uuid references public.profiles (id) on delete set null,
  approved_by      uuid references public.profiles (id) on delete set null,
  status           text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'published')),
  rejection_reason text,
  notes            text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists content_approvals_status_idx
  on public.content_approvals (status, created_at desc);

drop trigger if exists content_approvals_touch_updated_at on public.content_approvals;
create trigger content_approvals_touch_updated_at
  before update on public.content_approvals
  for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------------
-- 13. Security: Super Admin Protection in Profile Management
-- ---------------------------------------------------------------------
create or replace function public.admin_update_user_v2(
  p_user_id   uuid,
  p_role      public.user_role default null,
  p_is_active boolean default null
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target_profile   public.profiles;
  v_caller_role      public.user_role;
  v_active_super_count integer;
  v_row              public.profiles;
begin
  if not app.is_admin() then
    raise exception 'Only administrators may manage accounts' using errcode = '42501';
  end if;

  select * into v_target_profile from public.profiles where id = p_user_id;
  if v_target_profile.id is null then
    raise exception 'Target user profile not found' using errcode = '22023';
  end if;

  v_caller_role := app.current_role();

  -- Rule 1: Only Super Admin can promote someone to Super Admin
  if p_role = 'super_admin' and v_caller_role <> 'super_admin' then
    raise exception 'Only a Super Admin can grant Super Admin privileges' using errcode = '42501';
  end if;

  -- Rule 2: A regular Admin cannot edit, demote, or deactivate a Super Admin
  if v_target_profile.role = 'super_admin' and v_caller_role <> 'super_admin' then
    raise exception 'Regular administrators cannot modify Super Admin accounts' using errcode = '42501';
  end if;

  -- Rule 3: Protection against removing the last active Super Admin
  if v_target_profile.role = 'super_admin'
     and v_target_profile.is_active
     and (
       (p_role is not null and p_role <> 'super_admin')
       or p_is_active = false
     )
  then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('profiles:active_super_admins', 0)
    );

    select count(*) into v_active_super_count
    from public.profiles
    where role = 'super_admin' and is_active;

    if v_active_super_count <= 1 then
      raise exception 'Cannot deactivate or demote the last active Super Admin'
        using errcode = '42501',
              hint = 'Promote another account to Super Admin first.';
    end if;
  end if;

  update public.profiles
     set role      = coalesce(p_role, role),
         is_active = coalesce(p_is_active, is_active),
         updated_at = now()
   where id = p_user_id
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.admin_update_user_v2(uuid, public.user_role, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 14. Storage Buckets (school-videos & school-public-attachments)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('school-videos', 'school-videos', false, 104857600, array['video/mp4', 'video/webm', 'video/quicktime']),
  ('school-public-attachments', 'school-public-attachments', true, 20971520, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------
-- 15. RLS Policies for New Tables
-- ---------------------------------------------------------------------
alter table public.permissions enable row level security;
alter table public.roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.user_permissions enable row level security;
alter table public.media_assets enable row level security;
alter table public.content_approvals enable row level security;

-- Permissions and Roles: readable by authenticated staff, writable by Super Admin
create policy permissions_select on public.permissions for select to authenticated using (true);
create policy roles_select on public.roles for select to authenticated using (true);
create policy role_permissions_select on public.role_permissions for select to authenticated using (true);
create policy user_permissions_select on public.user_permissions for select to authenticated
  using (user_id = auth.uid() or app.is_admin());

create policy role_permissions_manage on public.role_permissions
  for all to authenticated
  using (app.is_super_admin())
  with check (app.is_super_admin());

create policy user_permissions_manage on public.user_permissions
  for all to authenticated
  using (app.is_admin())
  with check (app.is_admin());

-- Media Assets RLS:
-- Public can view published media
create policy media_assets_select_public on public.media_assets for select
  to anon, authenticated
  using (status = 'published');

-- Staff can view all media assets
create policy media_assets_select_staff on public.media_assets for select
  to authenticated
  using (app.is_staff());

-- Staff can upload (insert) media
create policy media_assets_insert_staff on public.media_assets for insert
  to authenticated
  with check (app.is_staff());

-- Edit: author can edit own, or admins can edit any
create policy media_assets_update_staff on public.media_assets for update
  to authenticated
  using (uploaded_by = auth.uid() or app.is_admin())
  with check (uploaded_by = auth.uid() or app.is_admin());

-- Delete: admins or author
create policy media_assets_delete_staff on public.media_assets for delete
  to authenticated
  using (uploaded_by = auth.uid() or app.is_admin());

-- Content Approvals RLS:
create policy content_approvals_select on public.content_approvals for select
  to authenticated
  using (submitted_by = auth.uid() or app.is_admin());

create policy content_approvals_insert on public.content_approvals for insert
  to authenticated
  with check (app.is_staff());

create policy content_approvals_update on public.content_approvals for update
  to authenticated
  using (app.is_admin())
  with check (app.is_admin());

-- ---------------------------------------------------------------------
-- 16. Attach Audit Triggers to New Tables
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['media_assets', 'content_approvals', 'roles', 'user_permissions']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_audit', t);
    execute format(
      'create trigger %I after insert or update or delete on public.%I
         for each row execute function app.log_audit()',
      t || '_audit', t
    );
  end loop;
end
$$;

