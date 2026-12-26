begin;

create index if not exists skills_title_idx
  on public.skills (title);

create index if not exists profiles_created_at_idx
  on public.profiles (created_at desc);

create index if not exists profile_skills_skill_intent_user_idx
  on public.profile_skills (skill_id, intent, user_id);

create index if not exists swap_requests_acceptance_unseen_idx
  on public.swap_requests (requester_id, created_at desc)
  where accepted_at is not null and requester_acceptance_seen_at is null;

create index if not exists community_posts_status_skill_created_idx
  on public.community_posts (status, skill_id, created_at desc);

create index if not exists community_posts_created_idx
  on public.community_posts (created_at desc);

create index if not exists access_requests_created_idx
  on public.access_requests (created_at desc);

create index if not exists site_pages_published_at_idx
  on public.site_pages (published_at desc)
  where published_at is not null;

create index if not exists site_announcements_status_created_idx
  on public.site_announcements (status, created_at desc);

create index if not exists swap_requests_status_created_idx
  on public.swap_requests (status, created_at desc);

create index if not exists swap_message_reports_created_idx
  on public.swap_message_reports (created_at desc);

create index if not exists swap_messages_unread_sender_idx
  on public.swap_messages (sender_id)
  where read_at is null;

drop index if exists public.swap_messages_request_created_idx;
create index swap_messages_request_created_idx
  on public.swap_messages (swap_request_id, created_at desc, id desc);

create or replace function public.admin_dashboard_metrics(p_owner_email text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with learner_users as (
    select user_record.email,
      user_record.email_confirmed_at,
      user_record.last_sign_in_at,
      user_record.banned_until
    from auth.users as user_record
    where pg_catalog.lower(pg_catalog.btrim(coalesce(user_record.email, '')))
      <> pg_catalog.lower(pg_catalog.btrim(coalesce(p_owner_email, '')))
  ),
  request_counts as (
    select
      pg_catalog.count(*) filter (where status = 'pending') as pending,
      pg_catalog.count(*) filter (where status = 'approved') as approved,
      pg_catalog.count(*) filter (where status = 'invited') as invited,
      pg_catalog.count(*) filter (where status = 'completed') as completed,
      pg_catalog.count(*) filter (where status = 'declined') as declined
    from public.access_requests
  ),
  post_counts as (
    select
      pg_catalog.count(*) as total,
      pg_catalog.count(*) filter (where status = 'published') as published,
      pg_catalog.count(*) filter (where status = 'hidden') as hidden,
      pg_catalog.count(*) filter (where status = 'removed') as removed
    from public.community_posts
  ),
  announcement_counts as (
    select
      pg_catalog.count(*) filter (where status = 'draft') as draft,
      pg_catalog.count(*) filter (where status = 'published') as published
    from public.site_announcements
  ),
  report_counts as (
    select
      pg_catalog.count(*) filter (where status = 'new') as new,
      pg_catalog.count(*) filter (where status = 'in_review') as in_review,
      pg_catalog.count(*) filter (where status = 'resolved') as resolved,
      pg_catalog.count(*) filter (where status = 'dismissed') as dismissed
    from public.swap_message_reports
  ),
  exchange_counts as (
    select
      pg_catalog.count(*) filter (where status = 'requested') as requested,
      pg_catalog.count(*) filter (where status = 'accepted') as accepted,
      pg_catalog.count(*) filter (where status = 'declined') as declined,
      pg_catalog.count(*) filter (where status = 'cancelled') as cancelled,
      pg_catalog.count(*) filter (where status = 'completed') as completed
    from public.swap_requests
  )
  select pg_catalog.jsonb_build_object(
    'totalRequests', (select pending + approved + invited + completed + declined from request_counts),
    'pendingRequests', (select pending from request_counts),
    'approvedRequests', (select approved from request_counts),
    'invitedRequests', (select invited from request_counts),
    'completedRequests', (select completed from request_counts),
    'declinedRequests', (select declined from request_counts),
    'members', (select pg_catalog.count(*) from learner_users),
    'activeMembers', (
      select pg_catalog.count(*)
      from learner_users
      where email_confirmed_at is not null
        and last_sign_in_at >= pg_catalog.now() - interval '30 days'
        and (banned_until is null or banned_until <= pg_catalog.now())
    ),
    'pendingMembers', (
      select pg_catalog.count(*) from learner_users where email_confirmed_at is null
    ),
    'suspendedMembers', (
      select pg_catalog.count(*)
      from learner_users
      where banned_until is not null and banned_until > pg_catalog.now()
    ),
    'communityPosts', (select total from post_counts),
    'publishedPosts', (select published from post_counts),
    'hiddenPosts', (select hidden from post_counts),
    'removedPosts', (select removed from post_counts),
    'sitePages', (select pg_catalog.count(*) from public.site_pages),
    'publishedPages', (
      select pg_catalog.count(*) from public.site_pages where published_at is not null
    ),
    'announcements', (select draft + published from announcement_counts),
    'draftAnnouncements', (select draft from announcement_counts),
    'publishedAnnouncements', (select published from announcement_counts),
    'messageReports', (select new + in_review + resolved + dismissed from report_counts),
    'newMessageReports', (select new from report_counts),
    'inReviewMessageReports', (select in_review from report_counts),
    'resolvedMessageReports', (select resolved from report_counts),
    'dismissedMessageReports', (select dismissed from report_counts),
    'exchanges', (select requested + accepted + declined + cancelled + completed from exchange_counts),
    'requestedExchanges', (select requested from exchange_counts),
    'acceptedExchanges', (select accepted from exchange_counts),
    'declinedExchanges', (select declined from exchange_counts),
    'cancelledExchanges', (select cancelled from exchange_counts),
    'completedExchanges', (select completed from exchange_counts),
    'messages', (select pg_catalog.count(*) from public.swap_messages),
    'learningProgress', (select pg_catalog.count(*) from public.learning_progress),
    'savedSkills', (select pg_catalog.count(*) from public.saved_skills),
    'savedLessons', (select pg_catalog.count(*) from public.saved_lessons),
    'catalogSkills', (select pg_catalog.count(*) from public.skills)
  );
$$;

create or replace function public.replace_saved_skills(p_skill_ids text[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Sign in to save skills';
  end if;
  if coalesce(pg_catalog.cardinality(p_skill_ids), 0) > 200 then
    raise exception 'Too many saved skills';
  end if;

  delete from public.saved_skills where user_id = v_user_id;
  insert into public.saved_skills (user_id, skill_id)
  select v_user_id, skill_id
  from pg_catalog.unnest(coalesce(p_skill_ids, array[]::text[])) as entry(skill_id)
  where skill_id is not null and skill_id <> ''
  on conflict (user_id, skill_id) do nothing;
end;
$$;

create or replace function public.replace_saved_lessons(p_lesson_keys jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Sign in to save lessons';
  end if;
  if p_lesson_keys is null
    or pg_catalog.jsonb_typeof(p_lesson_keys) <> 'array'
    or pg_catalog.jsonb_array_length(p_lesson_keys) > 500 then
    raise exception 'Invalid saved lesson list';
  end if;

  delete from public.saved_lessons where user_id = v_user_id;
  insert into public.saved_lessons (user_id, skill_id, lesson_title)
  select v_user_id, entry.skill_id, entry.lesson_title
  from pg_catalog.jsonb_to_recordset(p_lesson_keys) as entry(skill_id text, lesson_title text)
  where entry.skill_id is not null
    and pg_catalog.char_length(pg_catalog.btrim(entry.lesson_title)) between 1 and 200
  on conflict (user_id, skill_id, lesson_title) do nothing;
end;
$$;

create or replace function public.replace_learning_progress(p_progress jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Sign in to save learning progress';
  end if;
  if p_progress is null
    or pg_catalog.jsonb_typeof(p_progress) <> 'array'
    or pg_catalog.jsonb_array_length(p_progress) > 100 then
    raise exception 'Invalid learning progress';
  end if;

  delete from public.learning_progress where user_id = v_user_id;
  insert into public.learning_progress (
    user_id, skill_id, completed_lessons, active_lesson, notes, quiz_scores, time_spent_seconds
  )
  select
    v_user_id,
    entry.skill_id,
    coalesce(entry.completed_lessons, array[]::text[]),
    entry.active_lesson,
    coalesce(entry.notes, ''),
    coalesce(entry.quiz_scores, '{}'::jsonb),
    coalesce(entry.time_spent_seconds, 0)
  from pg_catalog.jsonb_to_recordset(p_progress) as entry(
    skill_id text,
    completed_lessons text[],
    active_lesson text,
    notes text,
    quiz_scores jsonb,
    time_spent_seconds integer
  )
  where entry.skill_id is not null
  on conflict (user_id, skill_id) do update set
    completed_lessons = excluded.completed_lessons,
    active_lesson = excluded.active_lesson,
    notes = excluded.notes,
    quiz_scores = excluded.quiz_scores,
    time_spent_seconds = excluded.time_spent_seconds;
end;
$$;

create or replace function public.apply_learning_changes(
  p_saved_skill_changes jsonb,
  p_lesson_changes jsonb,
  p_progress jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Sign in to sync learning changes';
  end if;
  if p_saved_skill_changes is null
    or pg_catalog.jsonb_typeof(p_saved_skill_changes) <> 'array'
    or pg_catalog.jsonb_array_length(p_saved_skill_changes) > 200
    or p_lesson_changes is null
    or pg_catalog.jsonb_typeof(p_lesson_changes) <> 'array'
    or pg_catalog.jsonb_array_length(p_lesson_changes) > 500
    or p_progress is null
    or pg_catalog.jsonb_typeof(p_progress) <> 'array'
    or pg_catalog.jsonb_array_length(p_progress) > 100 then
    raise exception 'Invalid offline learning changes';
  end if;

  delete from public.saved_skills as saved
  using pg_catalog.jsonb_to_recordset(p_saved_skill_changes) as change(skill_id text, saved boolean)
  where saved.user_id = v_user_id
    and saved.skill_id = change.skill_id
    and change.saved is false;

  insert into public.saved_skills (user_id, skill_id)
  select v_user_id, change.skill_id
  from pg_catalog.jsonb_to_recordset(p_saved_skill_changes) as change(skill_id text, saved boolean)
  where change.saved is true
  on conflict (user_id, skill_id) do nothing;

  delete from public.saved_lessons as saved
  using pg_catalog.jsonb_to_recordset(p_lesson_changes) as change(
    skill_id text, lesson_title text, saved boolean
  )
  where saved.user_id = v_user_id
    and saved.skill_id = change.skill_id
    and saved.lesson_title = change.lesson_title
    and change.saved is false;

  insert into public.saved_lessons (user_id, skill_id, lesson_title)
  select v_user_id, change.skill_id, change.lesson_title
  from pg_catalog.jsonb_to_recordset(p_lesson_changes) as change(
    skill_id text, lesson_title text, saved boolean
  )
  where change.saved is true
    and pg_catalog.char_length(pg_catalog.btrim(change.lesson_title)) between 1 and 200
  on conflict (user_id, skill_id, lesson_title) do nothing;

  insert into public.learning_progress (
    user_id, skill_id, completed_lessons, active_lesson, notes, quiz_scores, time_spent_seconds
  )
  select
    v_user_id,
    entry.skill_id,
    coalesce(entry.completed_lessons, array[]::text[]),
    entry.active_lesson,
    coalesce(entry.notes, ''),
    coalesce(entry.quiz_scores, '{}'::jsonb),
    coalesce(entry.time_spent_seconds, 0)
  from pg_catalog.jsonb_to_recordset(p_progress) as entry(
    skill_id text,
    completed_lessons text[],
    active_lesson text,
    notes text,
    quiz_scores jsonb,
    time_spent_seconds integer
  )
  where entry.skill_id is not null
  on conflict (user_id, skill_id) do update set
    completed_lessons = excluded.completed_lessons,
    active_lesson = excluded.active_lesson,
    notes = excluded.notes,
    quiz_scores = excluded.quiz_scores,
    time_spent_seconds = excluded.time_spent_seconds;
end;
$$;

create or replace function public.replace_learning_state(
  p_saved_skill_ids text[],
  p_lesson_keys jsonb,
  p_progress jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform public.replace_saved_skills(p_saved_skill_ids);
  perform public.replace_saved_lessons(p_lesson_keys);
  perform public.replace_learning_progress(p_progress);
end;
$$;

create or replace function public.get_message_inbox()
returns table (
  id uuid,
  requester_id uuid,
  receiver_id uuid,
  learn_skill_id text,
  teach_skill_id text,
  learn_custom_skill text,
  teach_custom_skill text,
  message text,
  status text,
  created_at timestamptz,
  updated_at timestamptz,
  accepted_at timestamptz,
  requester_acceptance_seen_at timestamptz,
  peer_name text,
  latest_message jsonb,
  unread_count bigint,
  blocked_by_me boolean,
  latest_message_hidden boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    request.id,
    request.requester_id,
    request.receiver_id,
    request.learn_skill_id,
    request.teach_skill_id,
    request.learn_custom_skill,
    request.teach_custom_skill,
    request.message,
    request.status,
    request.created_at,
    request.updated_at,
    request.accepted_at,
    request.requester_acceptance_seen_at,
    coalesce(peer.display_name, 'Skillex learner'),
    case when latest.id is null then null else pg_catalog.jsonb_build_object(
      'id', latest.id,
      'swap_request_id', latest.swap_request_id,
      'sender_id', latest.sender_id,
      'body', latest.body,
      'created_at', latest.created_at,
      'read_at', latest.read_at
    ) end,
    coalesce(unread.total, 0),
    exists (
      select 1
      from public.swap_user_blocks as block
      where block.blocker_id = (select auth.uid())
        and block.blocked_user_id = peer.id
    ),
    exists (
      select 1
      from public.swap_message_hides as hidden_message
      where hidden_message.user_id = (select auth.uid())
        and hidden_message.message_id = latest.id
    )
  from public.swap_requests as request
  join public.profiles as peer
    on peer.id = case
      when request.requester_id = (select auth.uid()) then request.receiver_id
      else request.requester_id
    end
  left join public.swap_conversation_hides as hidden_conversation
    on hidden_conversation.user_id = (select auth.uid())
    and hidden_conversation.swap_request_id = request.id
  left join lateral (
    select message.id, message.swap_request_id, message.sender_id,
      message.body, message.created_at, message.read_at
    from public.swap_messages as message
    where message.swap_request_id = request.id
    order by message.created_at desc, message.id desc
    limit 1
  ) as latest on true
  left join lateral (
    select pg_catalog.count(*) as total
    from public.swap_messages as message
    where message.swap_request_id = request.id
      and message.sender_id <> (select auth.uid())
      and message.read_at is null
  ) as unread on true
  where (select auth.uid()) is not null
    and (select auth.uid()) in (request.requester_id, request.receiver_id)
    and request.accepted_at is not null
    and request.status in ('accepted', 'completed', 'cancelled')
    and (
      hidden_conversation.hidden_at is null
      or coalesce(latest.created_at, request.accepted_at, request.created_at) > hidden_conversation.hidden_at
    )
  order by request.created_at desc;
$$;

revoke all on function public.replace_saved_skills(text[]) from public, anon, authenticated;
revoke all on function public.replace_saved_lessons(jsonb) from public, anon, authenticated;
revoke all on function public.replace_learning_progress(jsonb) from public, anon, authenticated;
revoke all on function public.apply_learning_changes(jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.replace_learning_state(text[], jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.get_message_inbox() from public, anon, authenticated;
revoke all on function public.admin_dashboard_metrics(text) from public, anon, authenticated;
grant execute on function public.replace_saved_skills(text[]) to authenticated;
grant execute on function public.replace_saved_lessons(jsonb) to authenticated;
grant execute on function public.replace_learning_progress(jsonb) to authenticated;
grant execute on function public.apply_learning_changes(jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.replace_learning_state(text[], jsonb, jsonb) to authenticated;
grant execute on function public.get_message_inbox() to authenticated;
grant execute on function public.admin_dashboard_metrics(text) to service_role;

commit;
