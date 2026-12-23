-- =====================================================================
-- 0009 — audit_logs
-- =====================================================================
-- Append-only by construction:
--   * no INSERT policy  -> only SECURITY DEFINER triggers can write
--   * no UPDATE policy  -> nothing can rewrite history
--   * no DELETE policy  -> nothing can erase history
--   * privileges revoked as a second layer
--
-- contact_messages is deliberately NOT audited: its payload is private
-- correspondence from parents, and copying it into a second table would
-- duplicate sensitive data for no security benefit.
-- =====================================================================

create table if not exists public.audit_logs (
  id         uuid primary key default gen_random_uuid(),
  actor_id   uuid references public.profiles (id) on delete set null,
  action     text not null,
  table_name text not null,
  record_id  uuid,
  details    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint audit_action_len check (char_length(action) between 1 and 40),
  constraint audit_table_len  check (char_length(table_name) between 1 and 80)
);

create index if not exists audit_logs_table_created_idx
  on public.audit_logs (table_name, created_at desc);

create index if not exists audit_logs_created_idx
  on public.audit_logs (created_at desc);

create index if not exists audit_logs_actor_idx
  on public.audit_logs (actor_id);

create index if not exists audit_logs_record_idx
  on public.audit_logs (record_id)
  where record_id is not null;

-- ---------------------------------------------------------------------
-- Generic auditing trigger.
-- ---------------------------------------------------------------------
create or replace function app.log_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_record  uuid;
  v_details jsonb;
begin
  if tg_op = 'DELETE' then
    v_record  := old.id;
    v_details := jsonb_build_object('old', to_jsonb(old));
  elsif tg_op = 'UPDATE' then
    v_record  := new.id;
    v_details := jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new));
  else
    v_record  := new.id;
    v_details := jsonb_build_object('new', to_jsonb(new));
  end if;

  insert into public.audit_logs (actor_id, action, table_name, record_id, details)
  values (auth.uid(), lower(tg_op), tg_table_name, v_record, v_details);

  return null;
end
$$;

revoke execute on function app.log_audit() from public;

do $$
declare
  t text;
begin
  foreach t in array array[
    'notices', 'events', 'gallery_albums', 'gallery_images', 'teachers', 'profiles'
  ]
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

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.audit_logs enable row level security;

drop policy if exists audit_logs_select_admin on public.audit_logs;
create policy audit_logs_select_admin
  on public.audit_logs for select
  to authenticated
  using (app.is_admin());

revoke all on public.audit_logs from anon;
revoke insert, update, delete, truncate on public.audit_logs from anon, authenticated;
grant select on public.audit_logs to authenticated;

-- Row triggers never fire for TRUNCATE, so the append-only guarantee needs a
-- statement-level guard to cover it. Without this, TRUNCATE would erase the
-- whole trail while leaving every row-level policy intact.
drop trigger if exists audit_logs_block_truncate on public.audit_logs;
create trigger audit_logs_block_truncate
  before truncate on public.audit_logs
  for each statement execute function app.block_truncate();
