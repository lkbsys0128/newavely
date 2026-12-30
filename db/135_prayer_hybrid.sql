-- 135: immutable, explicit prayer song picks. Only new songs carry AI verification evidence.
create or replace function public.create_prayer_generation_request(p_id uuid, p_input jsonb, p_token_hash text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare v_member_id uuid; request public.prayer_generation_requests%rowtype; v_event_date date; song jsonb; replacement jsonb; pick record; titles jsonb;
begin
  v_member_id := public.require_prayer_generation_member();
  if p_id is null or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$'
    or jsonb_typeof(p_input) is distinct from 'object' then raise exception '생성 요청을 확인해주세요.'; end if;
  if (p_input - array['eventDate','beforeSongs','afterSongs','replacement','reuse']) <> '{}'::jsonb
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
  -- Match the whole selected row, not just its title. Idempotent retries above
  -- keep the original snapshot even if a source meeting is edited later.
  if p_input ? 'reuse' then
    titles := (p_input->'beforeSongs') || (p_input->'afterSongs');
    if jsonb_typeof(p_input->'reuse') <> 'object' or p_input->'reuse' = '{}'::jsonb
      or octet_length((p_input->'reuse')::text) > 62000 then raise exception 'Invalid song selection.'; end if;
    for pick in select key, value from jsonb_each(p_input->'reuse') loop
      if pick.key !~ '^[0-7]$' or jsonb_typeof(pick.value) <> 'object'
        or (pick.value - 'date' - 'entry') <> '{}'
        or (pick.value->>'date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') is not true
        or pick.value#>>'{entry,title}' is distinct from '찬양'
        or pick.value#>>'{entry,detail}' is distinct from (titles->>(pick.key::int))
        or not exists (
          select from public.prayer_meetings m cross join lateral jsonb_array_elements(m.entries) e(row_data)
          where m.event_date=(pick.value->>'date')::date
            and m.event_date <= (now() at time zone 'America/Los_Angeles')::date
            and e.row_data - (case when e.row_data->'additionalSourceUrls'='[]' then 'additionalSourceUrls' else '' end)
              = pick.value->'entry'
        ) then raise exception '보관함 곡이 변경되었습니다. 다시 선택해주세요.'; end if;
    end loop;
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
    jsonb_build_object('event_date',request.event_date,'input',request.input - 'reuse','status',request.status), '{}'::jsonb);
  return public.prayer_generation_public(request);
exception when unique_violation then
  raise exception '해당 날짜의 생성 요청이 이미 진행 중입니다. 잠시 후 기도회를 확인해주세요.';
end;
$$;
revoke all on function public.create_prayer_generation_request(uuid, jsonb, text) from public, anon, service_role;
grant execute on function public.create_prayer_generation_request(uuid, jsonb, text) to authenticated;

create or replace function public.valid_prayer_generation_result(p_input jsonb, p_entries jsonb, p_result jsonb)
returns boolean language plpgsql immutable set search_path = pg_catalog, public
as $$
declare fresh_index integer := 0; song jsonb; entry jsonb; devotional jsonb; note jsonb; position integer; row_index integer;
  before_count integer; song_count integer; requested_title text; url_key text; bible_url text; verse_match text[]; end_chapter integer;
  score_pages jsonb; score_labels jsonb; score_page jsonb; page_index integer;
  book_names text[] := array['창세기','출애굽기','레위기','민수기','신명기','여호수아','사사기','룻기','사무엘상','사무엘하','열왕기상','열왕기하','역대상','역대하','에스라','느헤미야','에스더','욥기','시편','잠언','전도서','아가','이사야','예레미야','예레미야애가','에스겔','다니엘','호세아','요엘','아모스','오바댜','요나','미가','나훔','하박국','스바냐','학개','스가랴','말라기','마태복음','마가복음','누가복음','요한복음','사도행전','로마서','고린도전서','고린도후서','갈라디아서','에베소서','빌립보서','골로새서','데살로니가전서','데살로니가후서','디모데전서','디모데후서','디도서','빌레몬서','히브리서','야고보서','베드로전서','베드로후서','요한일서','요한이서','요한삼서','유다서','요한계시록'];
begin
  if jsonb_typeof(p_input->'beforeSongs') is distinct from 'array' or jsonb_typeof(p_input->'afterSongs') is distinct from 'array' then return false; end if;
  before_count := jsonb_array_length(p_input->'beforeSongs');
  song_count := before_count + jsonb_array_length(p_input->'afterSongs');
  if song_count not between 1 and 8 then return false; end if;
  if jsonb_typeof(p_entries) is distinct from 'array' or jsonb_typeof(p_result) is distinct from 'object' then return false; end if;
  if jsonb_array_length(p_entries) <> song_count + 4 or octet_length(p_entries::text) > 60000
    or octet_length(p_result::text) > 65000
    or (p_result - array['songs','devotional','notes']) <> '{}'::jsonb
    or jsonb_typeof(p_result->'songs') is distinct from 'array'
    or jsonb_typeof(p_result->'devotional') is distinct from 'object'
    or jsonb_typeof(p_result->'notes') is distinct from 'array' then return false; end if;
  if jsonb_array_length(p_result->'songs') + (select count(*) from jsonb_object_keys(p_input->'reuse')) <> song_count or jsonb_array_length(p_result->'notes') > 8 then return false; end if;
  if p_entries->0 <> jsonb_build_object('title','기도','detail','시작기도')
    or p_entries->(before_count + 1) <> jsonb_build_object('title','기도','detail',E'릴레이 기도\n마무리 기도')
    or p_entries->(song_count + 3) <> jsonb_build_object('title','기도','detail',E'통성기도\n마무리 기도') then return false; end if;
  for position in 0..(song_count - 1) loop
    row_index := case when position < before_count then position + 1 else position + 3 end;
    entry := p_entries->row_index;
    requested_title := case when position < before_count then p_input->'beforeSongs'->>position else p_input->'afterSongs'->>(position - before_count) end;
    if (p_input->'reuse') ? position::text then
      if entry is distinct from p_input->'reuse'->(position::text)->'entry' then return false; end if;
      continue;
    end if;
    song := p_result->'songs'->fresh_index;
    fresh_index := fresh_index + 1;
    if jsonb_typeof(song) is distinct from 'object' or jsonb_typeof(entry) is distinct from 'object' then return false; end if;
    if (song - array['requestedTitle','title','artist','lyricsUrl','scoreImageUrl','additionalScoreImageUrls','scoreSourceUrl','scoreKey','lyricsVerified','scoreImageVerified','verifiedAt']) <> '{}'::jsonb
      or song->>'requestedTitle' is distinct from requested_title
      or jsonb_typeof(song->'requestedTitle') is distinct from 'string'
      or jsonb_typeof(song->'title') is distinct from 'string'
      or char_length(btrim(song->>'title')) not between 1 and 120 or (song->>'title') ~ '[[:cntrl:]]'
      or jsonb_typeof(song->'artist') is distinct from 'string'
      or char_length(btrim(song->>'artist')) not between 1 and 120 or (song->>'artist') ~ '[[:cntrl:]]'
      or song->'lyricsVerified' is distinct from 'true'::jsonb
      or song->'scoreImageVerified' is distinct from 'true'::jsonb
      or jsonb_typeof(song->'verifiedAt') is distinct from 'string'
      or char_length(song->>'verifiedAt') > 64
      or (song->>'verifiedAt') !~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9]([.][0-9]+)?)?Z$'
      or (song ? 'scoreKey' and (jsonb_typeof(song->'scoreKey') is distinct from 'string' or char_length(btrim(song->>'scoreKey')) not between 1 and 40 or (song->>'scoreKey') ~ '[[:cntrl:]]'))
      then return false; end if;
    foreach url_key in array array['lyricsUrl','scoreImageUrl','scoreSourceUrl'] loop
      if jsonb_typeof(song->url_key) is distinct from 'string' or char_length(song->>url_key) > 2000
        or (song->>url_key) !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$' then return false; end if;
    end loop;
    if song ? 'additionalScoreImageUrls' then
      if jsonb_typeof(song->'additionalScoreImageUrls') is distinct from 'array' then return false; end if;
      if jsonb_array_length(song->'additionalScoreImageUrls') > 8 then return false; end if;
    end if;
    score_pages := jsonb_build_array(song->>'scoreImageUrl') || coalesce(song->'additionalScoreImageUrls','[]'::jsonb);
    if (select count(distinct value) from jsonb_array_elements(score_pages)) <> jsonb_array_length(score_pages) then return false; end if;
    score_labels := jsonb_build_object(song->>'lyricsUrl','가사');
    page_index := 0;
    for score_page in select value from jsonb_array_elements(score_pages) loop
      page_index := page_index + 1;
      if jsonb_typeof(score_page) is distinct from 'string'
        or char_length(score_page #>> '{}') > 2000
        or (score_page #>> '{}') !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$'
        or (score_page #>> '{}') in (song->>'lyricsUrl',song->>'scoreSourceUrl',p_result#>>'{devotional,sourceUrl}')
        or (score_page #>> '{}') ~* '^https://([A-Za-z0-9-]+[.])*(duranno[.]com|fondant[.]kr|cgntv[.]net)([:/?#]|$)'
        then return false; end if;
      score_labels := score_labels || jsonb_build_object(score_page #>> '{}',case when jsonb_array_length(score_pages)=1 then '악보' else '악보 '||page_index end);
    end loop;
    if ((song->>'lyricsUrl') !~ '^https://music[.]bugs[.]co[.]kr/track/[0-9]+/?$'
      and (song->>'lyricsUrl') !~ '^https://www[.]melon[.]com/song/detail[.]htm[?]songId=[0-9]{1,18}$'
      and (song->>'lyricsUrl') !~ '^https://www[.]genie[.]co[.]kr/detail/songInfo[?]xgnm=[0-9]{1,18}$')
      or entry->>'title' is distinct from '찬양' or entry->>'detail' is distinct from song->>'title'
      or song->>'scoreImageUrl' = song->>'lyricsUrl' or song->>'scoreImageUrl' = song->>'scoreSourceUrl'
      or (song->>'scoreImageUrl') ~* '^https://([A-Za-z0-9-]+[.])*(duranno[.]com|fondant[.]kr|cgntv[.]net)([:/?#]|$)'
      or song->>'scoreImageUrl' = p_result#>>'{devotional,sourceUrl}'
      or (entry - array['title','detail','sourceUrl','additionalSourceUrls','sourceLabels']) <> '{}'::jsonb
      or entry->>'sourceUrl' is distinct from song->>'lyricsUrl'
      or entry->'additionalSourceUrls' is distinct from score_pages
      or entry->'sourceLabels' is distinct from score_labels
      then return false; end if;
  end loop;
  devotional := p_result->'devotional';
  if (devotional - array['date','title','book','chapter','passage','sourceUrl','verifiedAt']) <> '{}'::jsonb
    or devotional->>'date' is distinct from p_input->>'eventDate'
    or jsonb_typeof(devotional->'date') is distinct from 'string'
    or jsonb_typeof(devotional->'title') is distinct from 'string'
    or char_length(btrim(devotional->>'title')) not between 1 and 120 or (devotional->>'title') ~ '[[:cntrl:]]'
    or jsonb_typeof(devotional->'passage') is distinct from 'string'
    or char_length(btrim(devotional->>'passage')) not between 1 and 120 or (devotional->>'passage') ~ '[[:cntrl:]]'
    or jsonb_typeof(devotional->'book') is distinct from 'number' or (devotional->>'book') !~ '^[1-9][0-9]?$'
    or jsonb_typeof(devotional->'chapter') is distinct from 'number' or (devotional->>'chapter') !~ '^[1-9][0-9]{0,2}$'
    or jsonb_typeof(devotional->'sourceUrl') is distinct from 'string' or char_length(devotional->>'sourceUrl') > 2000
    or (devotional->>'sourceUrl') !~ '^https://(www[.])?(duranno[.]com|fondant[.]kr)([/?#][^[:space:]]*)?$'
    or jsonb_typeof(devotional->'verifiedAt') is distinct from 'string' or char_length(devotional->>'verifiedAt') > 64
    or (devotional->>'verifiedAt') !~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9]([.][0-9]+)?)?Z$' then return false; end if;
  bible_url := 'http://www.holybible.or.kr/mobile/B_GAE/cgi-m/bibleftxt.php?VR=GAE&VL='
    || (devotional->>'book') || '&CN=' || (devotional->>'chapter') || '&CV=99';
  if not public.is_prayer_bible_link(bible_url) then return false; end if;
  verse_match := regexp_match(devotional->>'passage', '^' || book_names[(devotional->>'book')::integer]
    || ' ' || (devotional->>'chapter') || ':([1-9][0-9]{0,2})(?:[-–](?:([1-9][0-9]{0,2}):)?([1-9][0-9]{0,2}))?$');
  if verse_match is null then return false; end if;
  end_chapter := coalesce(verse_match[2]::integer,(devotional->>'chapter')::integer);
  if end_chapter < (devotional->>'chapter')::integer
    or not public.is_prayer_bible_link('http://www.holybible.or.kr/mobile/B_GAE/cgi-m/bibleftxt.php?VR=GAE&VL='
      ||(devotional->>'book')||'&CN='||end_chapter||'&CV=99')
    or (end_chapter = (devotional->>'chapter')::integer and coalesce(verse_match[3]::integer,verse_match[1]::integer) < verse_match[1]::integer)
    then return false; end if;
  entry := p_entries->(before_count + 2);
  if not public.is_prayer_bible_link(bible_url) or jsonb_typeof(entry) is distinct from 'object'
    or (entry - array['title','detail','sourceUrl','additionalSourceUrls','sourceLabels']) <> '{}'::jsonb
    or entry->>'title' is distinct from '묵상/나눔'
    or entry->>'detail' is distinct from (devotional->>'passage') || E'\n생명의삶 — ' || (devotional->>'title')
    or entry->>'sourceUrl' is distinct from bible_url
    or (entry ? 'additionalSourceUrls' and entry->'additionalSourceUrls' <> '[]'::jsonb) then return false; end if;
  for note in select * from jsonb_array_elements(p_result->'notes') loop
    if jsonb_typeof(note) is distinct from 'string' or char_length(btrim(note #>> '{}')) not between 1 and 300 then return false; end if;
  end loop;
  return true;
end;
$$;
revoke all on function public.valid_prayer_generation_result(jsonb, jsonb, jsonb) from public, anon, authenticated, service_role;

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
  if exists (
    select from jsonb_each(request.input->'reuse') r
    where p_draft->'entries'->(r.key::int + case when r.key::int < jsonb_array_length(request.input->'beforeSongs') then 1 else 3 end)
      is distinct from r.value->'entry'
  ) then raise exception 'Archive entry changed.'; end if;
  for entry in select value from jsonb_array_elements(p_draft->'entries') loop
    if jsonb_typeof(entry) <> 'object' or (entry - 'title' - 'detail' - 'sourceUrl' - 'additionalSourceUrls' - 'sourceLabels' - 'sourceModes') <> '{}'
      or (entry ? 'sourceModes' and not public.valid_prayer_additional_links(entry))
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
revoke all on function public.save_prayer_generation_draft(uuid,text,jsonb) from public, service_role;
grant execute on function public.save_prayer_generation_draft(uuid,text,jsonb) to anon, authenticated;
