alter table public.swap_requests
  add column if not exists accepted_at timestamptz,
  add column if not exists requester_acceptance_seen_at timestamptz;

update public.swap_requests
set accepted_at = updated_at
where status = 'accepted'
  and accepted_at is null;

update public.swap_requests
set requester_acceptance_seen_at = accepted_at
where accepted_at is not null
  and requester_acceptance_seen_at is null;

create or replace function public.set_swap_request_accepted_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'accepted' and old.status is distinct from 'accepted' then
    new.accepted_at = pg_catalog.now();
  end if;
  return new;
end;
$$;

revoke all on function public.set_swap_request_accepted_at() from public, anon, authenticated;

drop trigger if exists swap_requests_set_accepted_at on public.swap_requests;
create trigger swap_requests_set_accepted_at
before update of status on public.swap_requests
for each row execute function public.set_swap_request_accepted_at();

create or replace function public.enforce_requester_acceptance_seen()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.requester_acceptance_seen_at is distinct from old.requester_acceptance_seen_at
    and (
      (select auth.uid()) is distinct from old.requester_id
      or old.accepted_at is null
      or new.requester_acceptance_seen_at is null
    ) then
    raise exception 'Only the requester can dismiss an accepted exchange notification';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_requester_acceptance_seen() from public, anon, authenticated;

drop trigger if exists swap_requests_enforce_acceptance_seen on public.swap_requests;
create trigger swap_requests_enforce_acceptance_seen
before update of requester_acceptance_seen_at on public.swap_requests
for each row execute function public.enforce_requester_acceptance_seen();

create table public.swap_messages (
  id uuid primary key default gen_random_uuid(),
  swap_request_id uuid not null references public.swap_requests (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default pg_catalog.now(),
  read_at timestamptz
);

create index swap_messages_request_created_idx
  on public.swap_messages (swap_request_id, created_at desc);
create index swap_messages_unread_idx
  on public.swap_messages (swap_request_id, sender_id)
  where read_at is null;

alter table public.swap_messages enable row level security;
alter table public.swap_messages force row level security;

revoke all on public.swap_messages from anon, authenticated;
grant select, insert on public.swap_messages to authenticated;
grant update (read_at) on public.swap_messages to authenticated;
grant update (requester_acceptance_seen_at) on public.swap_requests to authenticated;

create policy "Accepted exchange participants can read messages"
on public.swap_messages for select
to authenticated
using (
  exists (
    select 1
    from public.swap_requests as request
    where request.id = swap_request_id
      and (select auth.uid()) in (request.requester_id, request.receiver_id)
      and request.accepted_at is not null
  )
);

create policy "Accepted exchange participants can send messages"
on public.swap_messages for insert
to authenticated
with check (
  sender_id = (select auth.uid())
  and exists (
    select 1
    from public.swap_requests as request
    where request.id = swap_request_id
      and (select auth.uid()) in (request.requester_id, request.receiver_id)
      and request.status = 'accepted'
      and request.accepted_at is not null
  )
);

create policy "Recipients can mark messages read"
on public.swap_messages for update
to authenticated
using (
  sender_id <> (select auth.uid())
  and exists (
    select 1
    from public.swap_requests as request
    where request.id = swap_request_id
      and (select auth.uid()) in (request.requester_id, request.receiver_id)
      and request.accepted_at is not null
  )
)
with check (
  sender_id <> (select auth.uid())
  and read_at is not null
  and exists (
    select 1
    from public.swap_requests as request
    where request.id = swap_request_id
      and (select auth.uid()) in (request.requester_id, request.receiver_id)
      and request.accepted_at is not null
  )
);

do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1
      from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'swap_messages'
    ) then
    execute 'alter publication supabase_realtime add table public.swap_messages';
  end if;
end;
$$;
