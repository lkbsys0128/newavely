-- 103: reconcile known pre-075 drift without replaying legacy table/role setup.
-- Keep existing requests intact. A conflicting pending pair must abort the migration.
create unique index if not exists member_link_requests_one_pending_per_requester_idx
  on public.member_link_requests(requester_member_id) where status = 'pending';
create index if not exists member_link_requests_target_idx on public.member_link_requests(target_member_id);
create index if not exists member_link_requests_status_idx on public.member_link_requests(status);

create index if not exists attendance_records_excuse_period_idx
  on public.attendance_records(excuse_start_date, excuse_end_date) where status = 'excused';
create index if not exists care_followups_created_at_idx on public.care_followups(created_at desc);
create index if not exists attendance_events_date_title_idx on public.attendance_events(event_date, title);
create index if not exists attendance_records_status_idx on public.attendance_records(status);
create index if not exists deleted_auth_users_restore_requested_at_idx
  on public.deleted_auth_users(restore_requested_at desc) where restore_requested_at is not null;

-- Preserve any customized field definition (including its sensitivity).
insert into public.member_custom_field_definitions (key, label, field_type, is_sensitive)
values ('community_leader_role', '공동체 리더 구분', 'text', false)
on conflict (key) do nothing;

create index if not exists members_community_leader_role_idx
  on public.members ((custom_fields ->> 'community_leader_role'))
  where custom_fields ? 'community_leader_role';

-- Keep the lower-role rule (023) and the restrictive registration boundary (045).
drop policy if exists "owners can delete members" on public.members;
drop policy if exists "authorized users can delete lower role members" on public.members;
create policy "authorized users can delete lower role members"
on public.members for delete
to authenticated
using (
  current_member_role() in ('owner', 'admin', 'leader', 'staff')
  and
  case current_member_role()
    when 'owner' then 5
    when 'admin' then 4
    when 'leader' then 3
    when 'staff' then 3
    when 'member' then 1
    else 0
  end >
  case role
    when 'owner' then 5
    when 'admin' then 4
    when 'leader' then 3
    when 'staff' then 3
    when 'member' then 1
    else 0
  end
);

-- 044. Deny onboarding accounts even when calling RPCs directly.
drop policy if exists "active members read prayer history" on public.prayer_meetings;
create policy "active members read prayer history" on public.prayer_meetings for select to authenticated
using (current_member_id() is not null and coalesce(current_member_status() in ('active', 'care'), false));

create or replace function public.claim_prayer_source_search()
returns boolean language plpgsql security definer set search_path = public
as $$
declare actor uuid := current_member_id(); used integer;
begin
  if auth.uid() is null or actor is null or not coalesce(current_member_status() in ('active', 'care'), false) then
    raise exception '활성 멤버만 검색할 수 있습니다.';
  end if;
  insert into prayer_search_limits(member_id, window_start, requests)
  values(actor, now(), 1)
  on conflict(member_id) do update set
    requests = case when prayer_search_limits.window_start <= now() - interval '1 minute' then 1 else least(prayer_search_limits.requests + 1, 21) end,
    window_start = case when prayer_search_limits.window_start <= now() - interval '1 minute' then now() else prayer_search_limits.window_start end
  returning requests into used;
  return used <= 20;
end;
$$;
revoke all on function public.claim_prayer_source_search() from public;
grant execute on function public.claim_prayer_source_search() to authenticated;

-- Private recovery drafts never create or update a published meeting.
alter table public.prayer_generation_requests add column if not exists draft jsonb;

create or replace function public.prayer_generation_public(p_request public.prayer_generation_requests)
returns jsonb language plpgsql immutable set search_path = pg_catalog, public
as $$
declare summary jsonb;
begin
  if p_request.result is not null then
    summary := jsonb_build_object(
      'songs', (select jsonb_agg(jsonb_build_object('title', song->'title', 'artist', song->'artist') order by position)
        from jsonb_array_elements(p_request.result->'songs') with ordinality as items(song, position)),
      'passage', p_request.result #> '{devotional,passage}',
      'devotionalTitle', p_request.result #> '{devotional,title}',
      'notes', p_request.result->'notes');
  end if;
  return jsonb_build_object(
    'id', p_request.id, 'event_date', p_request.event_date, 'input', p_request.input,
    'status', p_request.status, 'message', p_request.message, 'meeting_id', p_request.meeting_id,
    'draft', p_request.draft, 'result_summary', summary, 'created_at', p_request.created_at, 'updated_at', p_request.updated_at,
    'expires_at', p_request.expires_at, 'dispatched', p_request.dispatched_at is not null);
end;
$$;
revoke all on function public.prayer_generation_public(public.prayer_generation_requests) from public, anon, authenticated;

create or replace function public.save_prayer_generation_draft(p_id uuid, p_token text, p_draft jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype; entry jsonb; issue jsonb; url text;
begin
  request := public.lock_prayer_generation_callback(p_id, p_token);
  if request.status = 'needs_input' and request.draft is not null then return public.prayer_generation_public(request); end if;
  if request.status not in ('queued','running') then raise exception 'Request is no longer active.'; end if;
  if p_draft is null or jsonb_typeof(p_draft) <> 'object' or (p_draft - 'eventDate' - 'entries' - 'issues') <> '{}'
    or p_draft->>'eventDate' is distinct from request.event_date::text
    or jsonb_typeof(p_draft->'entries') is distinct from 'array'
    or jsonb_typeof(p_draft->'issues') is distinct from 'array'
    or length(p_draft::text) > 250000 or strpos(p_draft::text,p_token) > 0 then raise exception 'Invalid draft.'; end if;
  if jsonb_array_length(p_draft->'entries') <> jsonb_array_length(request.input->'beforeSongs') + jsonb_array_length(request.input->'afterSongs') + 4
    or jsonb_array_length(p_draft->'issues') > 24 then raise exception 'Invalid draft length.'; end if;
  for entry in select value from jsonb_array_elements(p_draft->'entries') loop
    if jsonb_typeof(entry) <> 'object' or (entry - 'title' - 'detail' - 'sourceUrl' - 'additionalSourceUrls' - 'sourceLabels') <> '{}'
      or jsonb_typeof(entry->'title') is distinct from 'string' or length(entry->>'title') not between 1 and 120
      or jsonb_typeof(entry->'detail') is distinct from 'string' or length(entry->>'detail') > 500 then raise exception 'Invalid draft entry.'; end if;
    if entry ? 'sourceUrl' and jsonb_typeof(entry->'sourceUrl') <> 'string' then raise exception 'Invalid URL.'; end if;
    if entry ? 'additionalSourceUrls' and jsonb_typeof(entry->'additionalSourceUrls') <> 'array' then raise exception 'Invalid links.'; end if;
    if jsonb_array_length(coalesce(entry->'additionalSourceUrls','[]')) > 9 then raise exception 'Too many links.'; end if;
    for url in select value from jsonb_array_elements_text(coalesce(entry->'additionalSourceUrls','[]') || case when entry ? 'sourceUrl' then jsonb_build_array(entry->'sourceUrl') else '[]'::jsonb end) loop
      if url is null or length(url) > 2000 or (url !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}([/?#][^[:space:]]*)?$'
        and url !~ '^http://www[.]holybible[.]or[.]kr/mobile/B_GAE/cgi-m/bibleftxt[.]php[?]VR=GAE&VL=[1-9][0-9]?&CN=[1-9][0-9]{0,2}&CV=99$') then raise exception 'Invalid draft link.'; end if;
    end loop;
    if entry ? 'sourceLabels' then
      if jsonb_typeof(entry->'sourceLabels') <> 'object' then raise exception 'Invalid labels.'; end if;
      if (select count(*) from jsonb_each(entry->'sourceLabels')) > 10
        or exists(select 1 from jsonb_each(entry->'sourceLabels') l where jsonb_typeof(l.value) <> 'string' or length(l.value #>> '{}') > 120
          or not (coalesce(entry->'additionalSourceUrls','[]') || jsonb_build_array(entry->'sourceUrl')) @> jsonb_build_array(l.key)) then raise exception 'Invalid labels.'; end if;
    end if;
  end loop;
  for issue in select value from jsonb_array_elements(p_draft->'issues') loop
    if jsonb_typeof(issue) <> 'object' or (issue - 'entryIndex' - 'message') <> '{}'
      or jsonb_typeof(issue->'entryIndex') is distinct from 'number' or (issue->>'entryIndex') !~ '^[0-9]+$'
      or (issue->>'entryIndex')::integer >= jsonb_array_length(p_draft->'entries')
      or jsonb_typeof(issue->'message') is distinct from 'string' or length(issue->>'message') > 200 then raise exception 'Invalid draft issue.'; end if;
  end loop;
  update public.prayer_generation_requests set draft=p_draft, status='needs_input',
    message='확인된 자료를 비공개 초안에 보관했습니다. 표시된 항목을 보완한 뒤 저장해주세요.', updated_at=clock_timestamp()
    where id=p_id returning * into request;
  return public.prayer_generation_public(request);
end;
$$;
revoke all on function public.save_prayer_generation_draft(uuid,text,jsonb) from public;
grant execute on function public.save_prayer_generation_draft(uuid,text,jsonb) to anon, authenticated;

-- Apply after 061. Optional URL-keyed image/external display preferences.
create or replace function public.valid_prayer_additional_links(entry jsonb)
returns boolean language plpgsql immutable set search_path = public
as $$
declare link jsonb; value text; label_key text; label_value jsonb;
begin
  if entry ? 'sourceModes' then
    if jsonb_typeof(entry->'sourceModes') is distinct from 'object' then return false; end if;
    if (select count(*) from jsonb_object_keys(entry->'sourceModes')) > 10 then return false; end if;
    for label_key, label_value in select * from jsonb_each(entry->'sourceModes') loop
      if jsonb_typeof(label_value) is distinct from 'string' or (label_value #>> '{}') not in ('image','external') then return false; end if;
      if label_key is distinct from entry->>'sourceUrl'
        and not coalesce((entry->'additionalSourceUrls') ? label_key, false) then return false; end if;
    end loop;
  end if;
  if entry ? 'sourceLabels' then
    if jsonb_typeof(entry->'sourceLabels') is distinct from 'object' then return false; end if;
    if (select count(*) from jsonb_object_keys(entry->'sourceLabels')) > 10 then return false; end if;
    for label_key, label_value in select * from jsonb_each(entry->'sourceLabels') loop
      if jsonb_typeof(label_value) is distinct from 'string' or char_length(label_value #>> '{}') > 120 then return false; end if;
      if label_key is distinct from entry->>'sourceUrl'
        and not coalesce((entry->'additionalSourceUrls') ? label_key, false) then return false; end if;
    end loop;
  end if;
  if not (entry ? 'additionalSourceUrls') then return true; end if;
  if jsonb_typeof(entry->'additionalSourceUrls') is distinct from 'array' then return false; end if;
  if jsonb_array_length(entry->'additionalSourceUrls') > 9 then return false; end if;
  for link in select * from jsonb_array_elements(entry->'additionalSourceUrls') loop
    if jsonb_typeof(link) is distinct from 'string' then return false; end if;
    value := link #>> '{}';
    if char_length(value) > 2000 or (value <> ''
      and value !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$'
      and not public.is_prayer_bible_link(value)) then return false; end if;
  end loop;
  return true;
end;
$$;

create or replace function public.save_prayer_meeting(p_id uuid, p_version integer, p_event_date date, p_entries jsonb)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  prior prayer_meetings%rowtype;
  saved prayer_meetings%rowtype;
  entry jsonb;
begin
  if auth.uid() is null or current_member_id() is null or not coalesce(current_member_status() in ('active', 'care'), false) then
    raise exception '로그인한 활성 멤버만 수정할 수 있습니다.';
  end if;
  if p_event_date is null or p_version is null or p_version < 0 then
    raise exception '날짜와 버전을 확인해주세요.';
  end if;
  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then
    raise exception '올바른 순서를 입력해주세요.';
  end if;
  if jsonb_array_length(p_entries) not between 1 and 100 then
    raise exception '순서는 1개에서 100개까지 등록할 수 있습니다.';
  end if;
  for entry in select value from jsonb_array_elements(p_entries) loop
    if jsonb_typeof(entry) <> 'object' or jsonb_typeof(entry->'title') is distinct from 'string'
       or char_length(btrim(entry->>'title')) not between 1 and 120
       or jsonb_typeof(entry->'detail') is distinct from 'string' or char_length(entry->>'detail') > 500
       or (entry - 'title' - 'detail' - 'sourceUrl' - 'additionalSourceUrls' - 'sourceLabels' - 'sourceModes') <> '{}'::jsonb then
      raise exception '항목 이름과 상세 내용을 확인해주세요.';
    end if;
    if entry ? 'sourceUrl' and (
      jsonb_typeof(entry->'sourceUrl') is distinct from 'string'
      or char_length(entry->>'sourceUrl') > 2000
      or ((entry->>'sourceUrl') <> '' and (entry->>'sourceUrl') !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$' and not public.is_prayer_bible_link(entry->>'sourceUrl'))
    ) then raise exception '원문 링크를 확인해주세요.'; end if;
    if not public.valid_prayer_additional_links(entry) then raise exception '추가 링크를 확인해주세요.'; end if;
  end loop;
  if p_id is null then
    if p_version <> 0 then raise exception '새 기도회 버전이 올바르지 않습니다.'; end if;
    insert into prayer_meetings(event_date, entries) values(p_event_date, p_entries) returning * into saved;
  else
    select * into prior from prayer_meetings where id = p_id for update;
    if not found then raise exception '기도회를 찾을 수 없습니다.'; end if;
    if prior.version <> p_version then
      raise exception '다른 멤버가 먼저 수정했습니다. 작성 내용을 보관한 뒤 최신 순서를 다시 열어주세요.';
    end if;
    update prayer_meetings set event_date = p_event_date, entries = p_entries,
      version = version + 1, updated_at = now() where id = p_id returning * into saved;
  end if;
  perform record_audit_log(
    case when p_id is null then 'prayer.create' else 'prayer.update' end,
    'prayer_meetings', saved.id,
    case when p_id is null then null else to_jsonb(prior) end, to_jsonb(saved), '{}'::jsonb);
  return to_jsonb(saved);
exception when unique_violation then
  raise exception '해당 날짜의 기도회가 이미 있습니다. 기존 기도회를 수정해주세요.';
end;
$$;

create or replace function public.save_prayer_template(p_id uuid, p_version integer, p_name text, p_entries jsonb)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare prior prayer_templates%rowtype; saved prayer_templates%rowtype; entry jsonb;
begin
  if not public.is_registered_member() then raise exception '멤버 등록 승인 후 템플릿을 사용할 수 있습니다.'; end if;
  if p_version is null or p_version < 0 or p_name is null or char_length(btrim(p_name)) not between 1 and 80 then
    raise exception '템플릿 이름과 버전을 확인해주세요.';
  end if;
  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then raise exception '순서를 확인해주세요.'; end if;
  if jsonb_array_length(p_entries) not between 1 and 100 then raise exception '순서는 1개에서 100개까지 등록할 수 있습니다.'; end if;
  for entry in select value from jsonb_array_elements(p_entries) loop
    if jsonb_typeof(entry) <> 'object' or jsonb_typeof(entry->'title') is distinct from 'string'
      or char_length(btrim(entry->>'title')) not between 1 and 120
      or jsonb_typeof(entry->'detail') is distinct from 'string' or char_length(entry->>'detail') > 500
      or (entry - 'title' - 'detail' - 'sourceUrl' - 'additionalSourceUrls' - 'sourceLabels' - 'sourceModes') <> '{}'::jsonb then
      raise exception '항목 이름과 내용을 확인해주세요.';
    end if;
    if entry ? 'sourceUrl' and (jsonb_typeof(entry->'sourceUrl') is distinct from 'string'
      or char_length(entry->>'sourceUrl') > 2000
      or ((entry->>'sourceUrl') <> '' and (entry->>'sourceUrl') !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$' and not public.is_prayer_bible_link(entry->>'sourceUrl')))
      then raise exception '원문 링크를 확인해주세요.'; end if;
    if not public.valid_prayer_additional_links(entry) then raise exception '추가 링크를 확인해주세요.'; end if;
  end loop;
  if p_id is null then
    if p_version <> 0 then raise exception '새 템플릿 버전을 확인해주세요.'; end if;
    insert into prayer_templates(name, entries) values(btrim(p_name), p_entries) returning * into saved;
  else
    select * into prior from prayer_templates where id = p_id for update;
    if not found then raise exception '템플릿이 삭제되었습니다. 목록을 새로고침해주세요.'; end if;
    if prior.version <> p_version then raise exception '다른 멤버가 변경했습니다. 목록을 새로고침한 후 다시 확인해주세요.'; end if;
    update prayer_templates set name=btrim(p_name), entries=p_entries, version=version+1, updated_at=now()
      where id=p_id returning * into saved;
  end if;
  perform record_audit_log(case when p_id is null then 'prayer_template.create' else 'prayer_template.update' end,
    'prayer_templates', saved.id, case when p_id is null then null else to_jsonb(prior) end, to_jsonb(saved));
  return to_jsonb(saved);
end;
$$;

-- Supabase default grants can survive a revoke from PUBLIC.
revoke execute on function public.claim_prayer_source_search() from anon;
revoke execute on function public.save_prayer_meeting(uuid, integer, date, jsonb) from public, anon;
revoke execute on function public.save_prayer_template(uuid, integer, text, jsonb) from public, anon;
