-- Capability-scoped research memory. No public result includes this checkpoint.
alter table public.prayer_generation_requests
  add column if not exists resource_retry_checkpoint jsonb,
  add column if not exists resource_review jsonb;

create or replace function public.get_prayer_resource_research(p_id uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype;
        history jsonb; usage jsonb;
begin
  request := public.lock_prayer_generation_callback(p_id, p_token);
  if request.status not in ('queued','running') or request.api_trigger_id is distinct from 'responses_v1' then
    raise exception 'Research request is no longer active.';
  end if;
  -- Only previously published material from the last 90 days, with four public link/identity fields.
  -- No account IDs, private drafts, dates, old asset URLs, or devotional metadata leave this RPC.
  with wanted as (
    select distinct nullif(lower(regexp_replace(split_part(regexp_replace(value, ' +[-–—/] +', ' / '), ' / ', 1), '[[:space:][:punct:]]+', '', 'g')), '') as title
    from jsonb_array_elements_text((request.input->'beforeSongs') || (request.input->'afterSongs'))
  ), recent as (
    select r.result
    from public.prayer_generation_requests r join public.prayer_meetings m on m.id=r.meeting_id
    where r.status='completed' and r.event_date >= request.event_date - 90
      and r.event_date < request.event_date and jsonb_typeof(r.result->'songs')='array'
    order by r.event_date desc, r.created_at desc limit 40
  ), links as (
    select distinct song.value->>'title' as title, song.value->>'artist' as artist,
      song.value->>'lyricsUrl' as "lyricsUrl", song.value->>'scoreSourceUrl' as "scoreSourceUrl"
    from recent r cross join lateral jsonb_array_elements(r.result->'songs') as song
    join wanted w on w.title = lower(regexp_replace(song.value->>'title', '[[:space:][:punct:]]+', '', 'g'))
      or w.title = lower(regexp_replace(split_part(regexp_replace(song.value->>'requestedTitle', ' +[-–—/] +', ' / '), ' / ', 1), '[[:space:][:punct:]]+', '', 'g'))
    where song.value->'lyricsVerified'='true' and song.value->'scoreImageVerified'='true'
  )
  select coalesce(jsonb_agg(to_jsonb(bounded)), '[]') into history
    from (select * from links order by title, artist, "lyricsUrl", "scoreSourceUrl" limit 24) bounded;
  select jsonb_build_object(
    'searches', coalesce(sum(u.search_calls),0),
    'researchResponses', count(*) filter(where u.stage='research'),
    'outputTokens', coalesce(sum(u.output_tokens) filter(where u.stage='research'),0)
  ) into usage from public.prayer_api_usage u where u.request_id=p_id;
  return jsonb_build_object('history',history,'usage',usage,'checkpoint',request.resource_retry_checkpoint,
    'reviewCheckpoint',case when request.resource_review->>'responseId'=request.run_id then request.resource_review->'checkpoint' end);
end;
$$;
revoke all on function public.get_prayer_resource_research(uuid,text) from public;
grant execute on function public.get_prayer_resource_research(uuid,text) to anon, authenticated;

-- A charged image inspection can run once per provider response. A resumed worker
-- can read a completed checkpoint or continue with source-only validation.
create or replace function public.checkpoint_prayer_resource_review(p_id uuid, p_token text, p_response_id text, p_checkpoint jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype;
begin
  request := public.lock_prayer_generation_callback(p_id, p_token);
  if request.status not in ('queued','running') or request.api_trigger_id is distinct from 'responses_v1'
    or p_response_id is null or request.run_id is distinct from p_response_id then raise exception 'Research response is no longer active.'; end if;
  if p_checkpoint is null then
    if request.resource_review->>'responseId' = p_response_id then
      return jsonb_build_object('claimed',false,'checkpoint',request.resource_review->'checkpoint',
        'pending',not (request.resource_review ? 'checkpoint') and
          (request.resource_review->>'reservedAt')::timestamptz > clock_timestamp()-interval '75 seconds');
    end if;
    update public.prayer_generation_requests set resource_review=jsonb_build_object('responseId',p_response_id,'reservedAt',clock_timestamp()) where id=p_id;
    return jsonb_build_object('claimed',true,'checkpoint',null);
  end if;
  if request.resource_review->>'responseId' is distinct from p_response_id or jsonb_typeof(p_checkpoint) <> 'object'
    or (p_checkpoint - array['songs','devotional','verifiedAt']) <> '{}'
    or octet_length(p_checkpoint::text) > 180000 or strpos(p_checkpoint::text,p_token) > 0
    or jsonb_typeof(p_checkpoint->'songs') is distinct from 'array' then raise exception 'Invalid research review.'; end if;
  if jsonb_array_length(p_checkpoint->'songs') <> jsonb_array_length(request.input->'beforeSongs') + jsonb_array_length(request.input->'afterSongs') then
    raise exception 'Invalid research review.';
  end if;
  if not (request.resource_review ? 'checkpoint') then
    update public.prayer_generation_requests set resource_review=request.resource_review||jsonb_build_object('checkpoint',p_checkpoint)
      where id=p_id returning * into request;
  end if;
  return jsonb_build_object('claimed',false,'checkpoint',request.resource_review->'checkpoint');
end;
$$;
revoke all on function public.checkpoint_prayer_resource_review(uuid,text,text,jsonb) from public;
grant execute on function public.checkpoint_prayer_resource_review(uuid,text,text,jsonb) to anon, authenticated;

-- Persist verified sibling results in the same transaction that reserves the one retry.
-- Missing acknowledgements may replay only the existing idempotent commit, never the paid POST.
create or replace function public.reserve_prayer_resource_retry(p_id uuid, p_token text, p_previous_response_id text, p_checkpoint jsonb)
returns boolean language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype;
begin
  request := public.lock_prayer_generation_callback(p_id, p_token);
  if request.status not in ('queued','running') or request.api_trigger_id is distinct from 'responses_v1'
    or request.resource_retry_checkpoint is not null or request.run_id is distinct from p_previous_response_id then return false; end if;
  if p_checkpoint is null or jsonb_typeof(p_checkpoint) <> 'object'
    or (p_checkpoint - array['songs','devotional','verifiedAt']) <> '{}'
    or octet_length(p_checkpoint::text) > 180000 or strpos(p_checkpoint::text, p_token) > 0
    or jsonb_typeof(p_checkpoint->'songs') is distinct from 'array' then raise exception 'Invalid research checkpoint.'; end if;
  if jsonb_array_length(p_checkpoint->'songs') <> jsonb_array_length(request.input->'beforeSongs') + jsonb_array_length(request.input->'afterSongs') then
    raise exception 'Invalid research checkpoint.';
  end if;
  if not public.reserve_prayer_research_step(p_id, p_token, p_previous_response_id) then return false; end if;
  update public.prayer_generation_requests set resource_retry_checkpoint=p_checkpoint where id=p_id;
  return true;
end;
$$;
revoke all on function public.reserve_prayer_resource_retry(uuid,text,text,jsonb) from public;
grant execute on function public.reserve_prayer_resource_retry(uuid,text,text,jsonb) to anon, authenticated;

-- Preserve all checks from 059 and allow only canonical, server-verified alternate track pages.
create or replace function public.valid_prayer_generation_result(p_input jsonb, p_entries jsonb, p_result jsonb)
returns boolean language plpgsql immutable set search_path = pg_catalog, public
as $$
declare song jsonb; entry jsonb; devotional jsonb; note jsonb; position integer; row_index integer;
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
  if jsonb_array_length(p_result->'songs') <> song_count or jsonb_array_length(p_result->'notes') > 8 then return false; end if;
  if p_entries->0 <> jsonb_build_object('title','기도','detail','시작기도')
    or p_entries->(before_count + 1) <> jsonb_build_object('title','기도','detail',E'릴레이 기도\n마무리 기도')
    or p_entries->(song_count + 3) <> jsonb_build_object('title','기도','detail',E'통성기도\n마무리 기도') then return false; end if;
  for position in 0..(song_count - 1) loop
    song := p_result->'songs'->position;
    row_index := case when position < before_count then position + 1 else position + 3 end;
    entry := p_entries->row_index;
    requested_title := case when position < before_count then p_input->'beforeSongs'->>position else p_input->'afterSongs'->>(position - before_count) end;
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
revoke all on function public.valid_prayer_generation_result(jsonb, jsonb, jsonb) from public, anon, authenticated;
