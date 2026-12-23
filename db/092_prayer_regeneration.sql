-- Published prayer regeneration always ends in a private, version-bound draft.
create or replace function public.create_prayer_generation_request(p_id uuid, p_input jsonb, p_token_hash text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare v_member_id uuid; request public.prayer_generation_requests%rowtype; v_event_date date; song jsonb; replacement jsonb;
begin
  v_member_id := public.require_prayer_generation_member();
  if p_id is null or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$'
    or jsonb_typeof(p_input) is distinct from 'object' then raise exception '생성 요청을 확인해주세요.'; end if;
  if (p_input - array['eventDate','beforeSongs','afterSongs','replacement']) <> '{}'::jsonb
    or jsonb_typeof(p_input->'eventDate') is distinct from 'string' or (p_input->>'eventDate') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or jsonb_typeof(p_input->'beforeSongs') is distinct from 'array'
    or jsonb_typeof(p_input->'afterSongs') is distinct from 'array' then raise exception '날짜와 찬양을 확인해주세요.'; end if;
  if jsonb_array_length(p_input->'beforeSongs') + jsonb_array_length(p_input->'afterSongs') not between 1 and 8 then
    raise exception '찬양은 총 1~8곡을 입력해주세요.';
  end if;
  begin v_event_date := (p_input->>'eventDate')::date;
  exception when invalid_datetime_format or datetime_field_overflow then raise exception '올바른 날짜를 선택해주세요.'; end;
  for song in select * from jsonb_array_elements((p_input->'beforeSongs') || (p_input->'afterSongs')) loop
    if jsonb_typeof(song) is distinct from 'string' or char_length(btrim(song #>> '{}')) not between 1 and 120
      or (song #>> '{}') <> btrim(song #>> '{}') or (song #>> '{}') ~ '[[:cntrl:]]' then
      raise exception '찬양 제목을 120자 이내로 입력해주세요.';
    end if;
  end loop;
  -- Serialize a member's admissions so simultaneous requests cannot evade limits.
  perform pg_advisory_xact_lock(hashtext('newavely.prayer_generation'), hashtext(v_member_id::text));
  perform public.expire_prayer_generation_requests(v_member_id);
  select * into request from public.prayer_generation_requests where id = p_id;
  if found then
    if request.member_id is distinct from v_member_id or request.requester_auth_user_id is distinct from auth.uid()
      or request.input is distinct from p_input or request.token_hash is distinct from p_token_hash then
      raise exception '같은 요청 번호의 입력이 다릅니다. 새로 요청해주세요.';
    end if;
    return public.prayer_generation_public(request);
  end if;
  if p_input ? 'replacement' then
    replacement := p_input->'replacement';
    if jsonb_typeof(replacement) is distinct from 'object' or (replacement - 'id' - 'version') <> '{}'
      or jsonb_typeof(replacement->'id') is distinct from 'string'
      or replacement->>'id' !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      or jsonb_typeof(replacement->'version') is distinct from 'number'
      or replacement->>'version' !~ '^[1-9][0-9]{0,9}$' then
      raise exception '다시 생성할 기도회와 버전을 확인해주세요.';
    end if;
    if not exists (select 1 from public.prayer_meetings as meeting
      where meeting.id=(replacement->>'id')::uuid and meeting.event_date=v_event_date
        and meeting.version::text=replacement->>'version') then
      raise exception '공개된 기도회가 변경됐습니다. 최신 순서에서 다시 생성해주세요.';
    end if;
  elsif exists (select 1 from public.prayer_meetings as meeting where meeting.event_date = v_event_date) then
    raise exception '해당 날짜의 기도회가 이미 있습니다. 기존 기도회를 확인해주세요.';
  end if;
  update public.prayer_generation_requests as expired
    set status = 'failed', message = '요청 시간이 만료되었습니다. 새로 생성해주세요.', updated_at = clock_timestamp()
    where expired.event_date = v_event_date and expired.status in ('queued','running')
      and expired.expires_at <= clock_timestamp();
  if (select count(*) from public.prayer_generation_requests as recent
    where recent.member_id = v_member_id and recent.created_at >= clock_timestamp() - interval '1 hour') >= 5 then
    raise exception '기도회 자동 생성은 한 시간에 다섯 번까지 요청할 수 있습니다.';
  end if;
  if (select count(*) from public.prayer_generation_requests as pending
    where pending.member_id = v_member_id and pending.status in ('queued','running')) >= 2 then
    raise exception '진행 중인 생성 요청을 마치거나 취소한 뒤 다시 요청해주세요.';
  end if;
  insert into public.prayer_generation_requests(id, member_id, requester_auth_user_id, event_date, input, token_hash)
    values(p_id, v_member_id, auth.uid(), v_event_date, p_input, p_token_hash) returning * into request;
  perform public.record_audit_log('prayer_generation.create', 'prayer_generation_requests', request.id, null,
    jsonb_build_object('event_date',request.event_date,'input',request.input,'status',request.status), '{}'::jsonb);
  return public.prayer_generation_public(request);
exception when unique_violation then
  raise exception '해당 날짜의 생성 요청이 이미 진행 중입니다. 잠시 후 기도회를 확인해주세요.';
end;
$$;
revoke all on function public.create_prayer_generation_request(uuid, jsonb, text) from public, anon;
grant execute on function public.create_prayer_generation_request(uuid, jsonb, text) to authenticated;

create or replace function public.complete_prayer_generation_request(p_id uuid, p_token text, p_entries jsonb, p_result jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype; saved jsonb;
  prior_sub text; prior_claims text; date_conflict boolean := false; checked jsonb; verified_at timestamptz;
begin
  request := public.lock_prayer_generation_callback(p_id, p_token);
  if request.status = 'completed'
    or (request.input ? 'replacement' and request.status = 'needs_input' and request.draft is not null) then return public.prayer_generation_public(request); end if;
  if request.status not in ('queued','running') then raise exception '종료된 생성 요청입니다. 새로 요청해주세요.'; end if;
  if strpos(p_entries::text,p_token) > 0 or strpos(p_result::text,p_token) > 0
    or not public.valid_prayer_generation_result(request.input, p_entries, p_result) then
    raise exception '찬양, 악보, 말씀의 확인 결과를 다시 확인해주세요.';
  end if;
  for checked in select * from jsonb_array_elements((p_result->'songs') || jsonb_build_array(p_result->'devotional')) loop
    begin verified_at := (checked->>'verifiedAt')::timestamptz;
    exception when invalid_datetime_format or datetime_field_overflow then
      raise exception '자료를 이번 요청에서 다시 확인해주세요.';
    end;
    if verified_at > clock_timestamp() + interval '5 minutes'
      or verified_at < greatest(request.created_at - interval '5 minutes', clock_timestamp() - interval '24 hours') then
      raise exception '자료를 이번 요청에서 다시 확인해주세요.';
    end if;
  end loop;
  -- A delegated AI run can only prepare a private replacement. Publishing
  -- still requires the registered editor and its original version check.
  if request.input ? 'replacement' then
    update public.prayer_generation_requests set status='needs_input',
      draft=jsonb_build_object('eventDate',request.event_date,'entries',p_entries,'issues','[]'::jsonb),
      message='새 순서지 초안이 준비됐습니다. 검토 후 게시하면 공개본에 반영됩니다.',
      updated_at=clock_timestamp()
      where id=request.id returning * into request;
    return public.prayer_generation_public(request);
  end if;
  if exists (select 1 from public.prayer_meetings where event_date = request.event_date) then
    date_conflict := true;
  else
    -- The capability has already been checked and its original member is locked.
    -- Delegate only this new, fixed-date save to the existing validation/audit RPC.
    -- No caller-supplied identity, meeting ID, version or event date is accepted.
    prior_sub := current_setting('request.jwt.claim.sub', true);
    prior_claims := current_setting('request.jwt.claims', true);
    begin
      perform set_config('request.jwt.claim.sub', request.requester_auth_user_id::text, true);
      perform set_config('request.jwt.claims', jsonb_build_object('sub',request.requester_auth_user_id,'role','authenticated')::text, true);
      saved := public.save_prayer_meeting(null, 0, request.event_date, p_entries);
      perform public.record_audit_log('prayer_generation.complete','prayer_generation_requests',request.id,
        null,jsonb_build_object('meeting_id',saved->'id','status','completed'),jsonb_build_object('source','workspace_agent'));
      perform set_config('request.jwt.claim.sub', coalesce(prior_sub,''), true);
      perform set_config('request.jwt.claims', coalesce(prior_claims,''), true);
    exception when others then
      perform set_config('request.jwt.claim.sub', coalesce(prior_sub,''), true);
      perform set_config('request.jwt.claims', coalesce(prior_claims,''), true);
      -- A manual save may win the date uniqueness race after the first check.
      -- Preserve that meeting and expose a conflict; all other save errors escape.
      if sqlstate = 'P0001' and exists (select 1 from public.prayer_meetings where event_date = request.event_date) then
        date_conflict := true;
      else raise; end if;
    end;
  end if;
  if date_conflict then
    update public.prayer_generation_requests set status = 'needs_input',
      message = '해당 날짜의 기도회가 이미 만들어졌습니다. 기존 기도회를 확인해주세요.', updated_at = clock_timestamp()
      where id = request.id returning * into request;
  else
    update public.prayer_generation_requests set status = 'completed', message = '기도회를 생성하고 저장했습니다.',
      meeting_id = (saved->>'id')::uuid, result = p_result, updated_at = clock_timestamp()
      where id = request.id returning * into request;
  end if;
  return public.prayer_generation_public(request);
end;
$$;
revoke all on function public.complete_prayer_generation_request(uuid, text, jsonb, jsonb) from public;
grant execute on function public.complete_prayer_generation_request(uuid, text, jsonb, jsonb) to anon, authenticated;
