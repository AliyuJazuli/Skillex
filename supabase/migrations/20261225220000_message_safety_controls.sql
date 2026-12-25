create table public.swap_conversation_hides (
  user_id uuid not null references public.profiles (id) on delete cascade,
  swap_request_id uuid not null references public.swap_requests (id) on delete cascade,
  hidden_at timestamptz not null default pg_catalog.now(),
  primary key (user_id, swap_request_id)
);

alter table public.swap_conversation_hides enable row level security;
alter table public.swap_conversation_hides force row level security;
revoke all on public.swap_conversation_hides from anon, authenticated;
grant select, insert, update, delete on public.swap_conversation_hides to authenticated;

create policy "Members can manage their own conversation hides"
on public.swap_conversation_hides for all
to authenticated
using (
  user_id = (select auth.uid())
  and exists (
    select 1
    from public.swap_requests as request
    where request.id = swap_request_id
      and (select auth.uid()) in (request.requester_id, request.receiver_id)
      and request.accepted_at is not null
  )
)
with check (
  user_id = (select auth.uid())
  and exists (
    select 1
    from public.swap_requests as request
    where request.id = swap_request_id
      and (select auth.uid()) in (request.requester_id, request.receiver_id)
      and request.accepted_at is not null
  )
);

create table public.swap_message_hides (
  user_id uuid not null references public.profiles (id) on delete cascade,
  message_id uuid not null references public.swap_messages (id) on delete cascade,
  hidden_at timestamptz not null default pg_catalog.now(),
  primary key (user_id, message_id)
);

create index swap_message_hides_message_idx on public.swap_message_hides (message_id);
alter table public.swap_message_hides enable row level security;
alter table public.swap_message_hides force row level security;
revoke all on public.swap_message_hides from anon, authenticated;
grant select, insert, delete on public.swap_message_hides to authenticated;

create policy "Members can read their own message hides"
on public.swap_message_hides for select
to authenticated
using (user_id = (select auth.uid()));

create policy "Members can hide messages in their exchanges"
on public.swap_message_hides for insert
to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1
    from public.swap_messages as message
    join public.swap_requests as request on request.id = message.swap_request_id
    where message.id = message_id
      and (select auth.uid()) in (request.requester_id, request.receiver_id)
      and request.accepted_at is not null
  )
);

create policy "Members can undo their own message hides"
on public.swap_message_hides for delete
to authenticated
using (user_id = (select auth.uid()));

create table public.swap_user_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now(),
  primary key (blocker_id, blocked_user_id),
  check (blocker_id <> blocked_user_id)
);

create index swap_user_blocks_blocked_idx on public.swap_user_blocks (blocked_user_id, blocker_id);
alter table public.swap_user_blocks enable row level security;
alter table public.swap_user_blocks force row level security;
revoke all on public.swap_user_blocks from anon, authenticated;
grant select, insert, delete on public.swap_user_blocks to authenticated;

create policy "Members can read their own blocks"
on public.swap_user_blocks for select
to authenticated
using (blocker_id = (select auth.uid()));

create policy "Members can block exchange partners"
on public.swap_user_blocks for insert
to authenticated
with check (
  blocker_id = (select auth.uid())
  and blocker_id <> blocked_user_id
  and exists (
    select 1
    from public.swap_requests as request
    where request.accepted_at is not null
      and (request.requester_id, request.receiver_id) in (
        (blocker_id, blocked_user_id),
        (blocked_user_id, blocker_id)
      )
  )
);

create policy "Members can unblock their own blocks"
on public.swap_user_blocks for delete
to authenticated
using (blocker_id = (select auth.uid()));

create or replace function public.swap_pair_is_blocked(user_a uuid, user_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.uid()) in (user_a, user_b), false)
    and exists (
      select 1
      from public.swap_user_blocks as block
      where (block.blocker_id = user_a and block.blocked_user_id = user_b)
        or (block.blocker_id = user_b and block.blocked_user_id = user_a)
    );
$$;

revoke all on function public.swap_pair_is_blocked(uuid, uuid) from public, anon;
grant execute on function public.swap_pair_is_blocked(uuid, uuid) to authenticated;

create or replace function public.prevent_blocked_swap_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.swap_pair_is_blocked(new.requester_id, new.receiver_id) then
    raise exception using
      errcode = 'P0001',
      message = 'This member does not accept new exchange requests.';
  end if;
  return new;
end;
$$;

revoke all on function public.prevent_blocked_swap_request() from public, anon, authenticated;
drop trigger if exists swap_requests_prevent_blocked_pair on public.swap_requests;
create trigger swap_requests_prevent_blocked_pair
before insert on public.swap_requests
for each row execute function public.prevent_blocked_swap_request();

drop policy if exists "Accepted exchange participants can send messages" on public.swap_messages;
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
      and not public.swap_pair_is_blocked(request.requester_id, request.receiver_id)
  )
);

grant delete on public.swap_messages to authenticated;
create policy "Senders can unsend their recent messages"
on public.swap_messages for delete
to authenticated
using (
  sender_id = (select auth.uid())
  and created_at >= pg_catalog.now() - interval '15 minutes'
  and exists (
    select 1
    from public.swap_requests as request
    where request.id = swap_request_id
      and (select auth.uid()) in (request.requester_id, request.receiver_id)
      and request.accepted_at is not null
  )
);

create table public.swap_message_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null,
  reported_user_id uuid not null,
  swap_request_id uuid references public.swap_requests (id) on delete set null,
  message_id uuid references public.swap_messages (id) on delete set null,
  reason text not null check (reason in ('harassment', 'spam', 'scam', 'unsafe', 'other')),
  details text check (details is null or char_length(details) <= 1000),
  reported_message_body text check (
    reported_message_body is null or char_length(reported_message_body) <= 2000
  ),
  status text not null default 'new'
    check (status in ('new', 'in_review', 'resolved', 'dismissed')),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  check (reporter_id <> reported_user_id)
);

create index swap_message_reports_status_created_idx
  on public.swap_message_reports (status, created_at desc);
alter table public.swap_message_reports enable row level security;
alter table public.swap_message_reports force row level security;
revoke all on public.swap_message_reports from anon, authenticated;
grant insert on public.swap_message_reports to authenticated;

create policy "Members can report a partner in their exchange"
on public.swap_message_reports for insert
to authenticated
with check (
  reporter_id = (select auth.uid())
  and reporter_id <> reported_user_id
  and exists (
    select 1
    from public.swap_requests as request
    where request.id = swap_request_id
      and (select auth.uid()) in (request.requester_id, request.receiver_id)
      and reported_user_id in (request.requester_id, request.receiver_id)
      and request.accepted_at is not null
  )
);

create or replace function public.capture_swap_message_report_context()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  message_sender uuid;
  message_request uuid;
  message_body text;
begin
  new.reported_message_body = null;
  if new.message_id is null then
    return new;
  end if;

  select message.sender_id, message.swap_request_id, message.body
    into message_sender, message_request, message_body
  from public.swap_messages as message
  where message.id = new.message_id;

  if not found
    or message_sender <> new.reported_user_id
    or message_request <> new.swap_request_id then
    raise exception using
      errcode = '23514',
      message = 'The reported message does not belong to this exchange or member.';
  end if;

  new.reported_message_body = message_body;
  return new;
end;
$$;

revoke all on function public.capture_swap_message_report_context() from public, anon, authenticated;
create trigger swap_message_reports_capture_context
before insert on public.swap_message_reports
for each row execute function public.capture_swap_message_report_context();

create or replace function public.set_swap_message_report_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

revoke all on function public.set_swap_message_report_updated_at() from public, anon, authenticated;
create trigger swap_message_reports_set_updated_at
before update on public.swap_message_reports
for each row execute function public.set_swap_message_report_updated_at();
