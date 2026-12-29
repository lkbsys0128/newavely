-- Preserve the existing 091 research capability and 120 grants.
create or replace function public.get_prayer_resource_research(p_id uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype;
        history jsonb; usage jsonb; archive jsonb;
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
  -- A saved manual program is a hint, not evidence. Only canonical track
  -- URLs for an unambiguous exact slot can leave this capability boundary.
  with wanted as (
    select (ord - 1)::int as idx, lower(regexp_replace(value, '[[:space:]]+', '', 'g')) as title
    from jsonb_array_elements_text((request.input->'beforeSongs') || (request.input->'afterSongs')) with ordinality s(value,ord)
  ), recent as (
    select m.entries from public.prayer_meetings m
    where m.event_date >= request.event_date - 90 and m.event_date < request.event_date
      and m.event_date <= (now() at time zone 'America/Los_Angeles')::date
    order by m.event_date desc limit 40
  ), tracks as (
    select w.idx, min(link) as track
    from recent m cross join lateral jsonb_array_elements(m.entries) song
    join wanted w on lower(regexp_replace(song->>'detail','[[:space:]]+', '', 'g')) = w.title
    cross join lateral jsonb_array_elements_text(jsonb_build_array(song->>'sourceUrl')
      || coalesce(song->'additionalSourceUrls','[]'::jsonb)) as links(link)
    where song->>'title'='찬양'
      and link ~ '^https://(music[.]bugs[.]co[.]kr/track/[0-9]{1,18}/?|www[.]melon[.]com/song/detail[.]htm[?]songId=[0-9]{1,18}|www[.]genie[.]co[.]kr/detail/songInfo[?]xgnm=[0-9]{1,18})$'
    group by w.idx having count(distinct link) = 1
  )
  select coalesce(jsonb_agg(jsonb_build_object('index',idx,'url',track) order by idx),'[]') into archive from tracks;
  select jsonb_build_object(
    'searches', coalesce(sum(u.search_calls),0),
    'researchResponses', count(*) filter(where u.stage='research'),
    'outputTokens', coalesce(sum(u.output_tokens) filter(where u.stage='research'),0)
  ) into usage from public.prayer_api_usage u where u.request_id=p_id;
  return jsonb_build_object('archive',archive,'history',history,'usage',usage,'checkpoint',request.resource_retry_checkpoint,
    'reviewCheckpoint',case when request.resource_review->>'responseId'=request.run_id then request.resource_review->'checkpoint' end);
end;
$$;
revoke all on function public.get_prayer_resource_research(uuid,text) from public, service_role;
grant execute on function public.get_prayer_resource_research(uuid,text) to anon, authenticated;
