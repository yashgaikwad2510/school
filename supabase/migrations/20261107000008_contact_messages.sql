-- =====================================================================
-- 0008 — contact_messages
-- =====================================================================
-- Design: the table has NO insert policy. Anonymous visitors write through
-- public.submit_contact_message(), a SECURITY DEFINER function that
-- enforces validation and throttling. This gives us one auditable write
-- path instead of a raw insert primitive open to the internet.
-- =====================================================================

create table if not exists public.contact_messages (
  id            uuid primary key default gen_random_uuid(),
  sender_name   text not null,
  sender_email  text not null,
  subject       text not null default '',
  message       text not null,
  status        public.message_status not null default 'unread',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint contact_name_len    check (char_length(btrim(sender_name)) between 2 and 120),
  constraint contact_email_len   check (char_length(sender_email) between 3 and 320),
  constraint contact_subject_len check (char_length(subject) <= 200),
  constraint contact_message_len check (char_length(btrim(message)) between 10 and 5000)
);

create index if not exists contact_messages_status_created_idx
  on public.contact_messages (status, created_at desc);

create index if not exists contact_messages_created_idx
  on public.contact_messages (created_at desc);

create index if not exists contact_messages_email_created_idx
  on public.contact_messages (lower(sender_email), created_at desc);

drop trigger if exists contact_messages_touch_updated_at on public.contact_messages;
create trigger contact_messages_touch_updated_at
  before update on public.contact_messages
  for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------------
-- Public write path.
--
-- Limitations, stated honestly:
--  * Throttling is per email address. A client cannot supply a trustworthy
--    IP, and PostgREST does not expose one to SQL, so per-IP limits are NOT
--    implemented and must not be claimed. Rotating addresses defeats it.
--    Real protection needs an edge function or host/CDN rate limit in front
--    of PostgREST that keys on the transport-level client IP.
--  * The advisory lock serialises one address across the whole database, which
--    is what makes the limit correct; it does not admit a global flood limit,
--    because a global cap would let one attacker deny the form to everyone.
--  * Content is stored verbatim and must be treated as untrusted text. The
--    React frontend renders it escaped; never switch admin views to
--    dangerouslySetInnerHTML.
-- ---------------------------------------------------------------------
create or replace function public.submit_contact_message(
  p_name    text,
  p_email   text,
  p_subject text,
  p_message text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name    text := btrim(coalesce(p_name, ''));
  v_email   text := lower(btrim(coalesce(p_email, '')));
  v_subject text := btrim(coalesce(p_subject, ''));
  v_message text := btrim(coalesce(p_message, ''));
  v_recent  integer;
begin
  if char_length(v_name) not between 2 and 120 then
    raise exception 'Please enter a valid name' using errcode = '22023';
  end if;

  -- Deliberately conservative: no local part starting/ending with a dot,
  -- no consecutive dots, at least one dot in the domain.
  if v_email !~ '^[a-z0-9!#$%&''*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&''*+/=?^_`{|}~-]+)*@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$' then
    raise exception 'Please enter a valid email address' using errcode = '22023';
  end if;

  if char_length(v_email) > 320 then
    raise exception 'Email address is too long' using errcode = '22023';
  end if;

  if char_length(v_subject) > 200 then
    raise exception 'Subject is too long' using errcode = '22023';
  end if;

  if char_length(v_message) not between 10 and 5000 then
    raise exception 'Message must be between 10 and 5000 characters' using errcode = '22023';
  end if;

  -- Serialise concurrent submissions from the same address before counting.
  --
  -- Why this exists: a plain "count, then insert" has a race window. Ten
  -- parallel requests all read count = 2, all pass the check, and all insert,
  -- defeating the throttle. This is trivially exploitable with a script.
  --
  -- A transaction-scoped advisory lock keyed on the normalised email makes the
  -- count-and-insert pair atomic per address. Different addresses still proceed
  -- in parallel, so one sender cannot block others. Postgres releases the lock
  -- automatically at transaction end — including when the function raises — so
  -- there is no unlock path to forget.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('contact:' || v_email, 0)
  );

  select count(*) into v_recent
  from public.contact_messages m
  where lower(m.sender_email) = v_email
    and m.created_at > now() - interval '1 hour';

  if v_recent >= 3 then
    raise exception 'Too many messages from this address. Please try again later.'
      using errcode = '22023';
  end if;

  insert into public.contact_messages (sender_name, sender_email, subject, message)
  values (v_name, v_email, v_subject, v_message);
end
$$;

revoke execute on function public.submit_contact_message(text, text, text, text) from public;
grant execute on function public.submit_contact_message(text, text, text, text) to anon, authenticated;

comment on function public.submit_contact_message(text, text, text, text) is
  'Only supported way for the public to create a contact message.';

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.contact_messages enable row level security;

-- No INSERT policy on purpose: writes go through the RPC above.
drop policy if exists contact_messages_select_admin on public.contact_messages;
create policy contact_messages_select_admin
  on public.contact_messages for select
  to authenticated
  using (app.is_admin());

drop policy if exists contact_messages_update_admin on public.contact_messages;
create policy contact_messages_update_admin
  on public.contact_messages for update
  to authenticated
  using (app.is_admin())
  with check (app.is_admin());

drop policy if exists contact_messages_delete_admin on public.contact_messages;
create policy contact_messages_delete_admin
  on public.contact_messages for delete
  to authenticated
  using (app.is_admin());

-- Editors deliberately have no access to contact submissions.
revoke all on public.contact_messages from anon;
revoke insert on public.contact_messages from anon, authenticated;
grant select, update, delete on public.contact_messages to authenticated;
