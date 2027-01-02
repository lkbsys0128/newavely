-- Newavely migration 178: 178_praise_playlists.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 178';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 178) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 178';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 178) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 178';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 178';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '178_' or m.version = '178'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 178: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 178';
  end if;
end $newavely_once$;

-- A member playlist is a separately published snapshot. Never read team
-- reference URLs, arrangements, lyrics or notes from the member-facing RPC.
create table app_private.praise_playlists (
  sunday date primary key check (extract(isodow from sunday)=7),
  edition uuid not null default gen_random_uuid(),
  plan_version integer not null,
  list_id text not null,
  choices jsonb not null default '[]',
  tracks jsonb not null
);
alter table app_private.praise_playlists enable row level security;
revoke all on app_private.praise_playlists from public,anon,authenticated,service_role;

-- Match the existing archive key, including post-sermon repeats.
create function app_private.praise_key(title text)
returns text language sql immutable strict set search_path='' as $$
  select lower(regexp_replace(normalize(regexp_replace(btrim(title),
    '^설교[[:space:]]*후[[:space:]]*찬양[[:space:]]*[:：][[:space:]]*', ''), NFKC),'[[:space:]]+','','g'))
$$;
revoke all on function app_private.praise_key(text) from public,anon,authenticated,service_role;

create function public.read_praise_playlists(p_day date, p_before date default null, p_song text default null, p_weeks boolean default true)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if public.is_registered_member() is not true then raise exception 'forbidden' using errcode='42501'; end if;
  return jsonb_build_object(
    'selected',(select jsonb_build_object('day',sunday,'edition',edition,'version',plan_version,
      'listId',list_id,'tracks',tracks) from app_private.praise_playlists where sunday=p_day),
    'weeks',(select coalesce(jsonb_agg(jsonb_build_object('day',sunday,'count',jsonb_array_length(tracks),
      'first',tracks->0->>'title') order by sunday desc),'[]'::jsonb)
      from (select sunday,tracks from app_private.praise_playlists
        where p_weeks and (p_before is null or sunday<p_before)
        and (p_song is null or (length(p_song) between 1 and 120 and exists(
          select from jsonb_array_elements(tracks) t where app_private.praise_key(t->>'title')=app_private.praise_key(p_song))))
        order by sunday desc limit 13) weeks));
end $$;
revoke all on function public.read_praise_playlists(date,date,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.read_praise_playlists(date,date,text,boolean) to authenticated;

create function public.share_praise_playlist(p_day date,p_version integer,p_expected uuid,
  p_list text,p_videos jsonb,p_publish boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor uuid := app_private.worship_music_editor_id(p_day);
  plan app_private.worship_music_plans;
  previous uuid;
  result uuid;
  songs jsonb;
begin
  if actor is null or public.is_registered_member() is not true then
    raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or extract(isodow from p_day)<>7 or p_publish is null or p_version is null then
    raise exception 'invalid_playlist' using errcode='22023'; end if;
  perform pg_advisory_xact_lock_shared(84002,1);
  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  perform 1 from public.members where id=actor for share;
  if app_private.worship_music_editor_id(p_day) is distinct from actor or public.is_registered_member() is not true
    then raise exception 'forbidden' using errcode='42501'; end if;
  if app_private.bulletin_worship_sync_open(p_day) is not true then raise exception 'week_read_only'; end if;
  select * into plan from app_private.worship_music_plans where sunday=p_day for share;
  select edition into previous from app_private.praise_playlists where sunday=p_day;
  if plan.revision is distinct from p_version or previous is distinct from p_expected then
    raise exception 'changed' using errcode='40001'; end if;
  if p_publish then
    if plan.ready is not true or jsonb_array_length(plan.songs) not between 1 and 20
      or jsonb_typeof(p_videos) is distinct from 'array' or p_list is null
      or (p_list<>'' and p_list !~ '^[A-Za-z0-9_-]{10,100}$') then
      raise exception 'invalid_playlist' using errcode='22023'; end if;
    if jsonb_array_length(p_videos)<>jsonb_array_length(plan.songs)
      or exists(select from jsonb_array_elements(p_videos) v where jsonb_typeof(v)<>'string'
        or (v#>>'{}'<>'' and v#>>'{}' !~ '^[A-Za-z0-9_-]{11}$')) then
      raise exception 'invalid_playlist' using errcode='22023'; end if;
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('title',item->>'title','videoId',p_videos->>(ord::int-1),
      'artist',nullif(item->'listen'->>'artist',''))) order by ord)
      into songs from jsonb_array_elements(plan.songs) with ordinality as s(item,ord);
    insert into app_private.praise_playlists(sunday,plan_version,list_id,tracks,choices)
      values(p_day,p_version,p_list,songs,(select jsonb_agg(t->'listen' order by n)
        from jsonb_array_elements(plan.songs) with ordinality x(t,n)))
      on conflict(sunday) do update set plan_version=excluded.plan_version,edition=excluded.edition,choices=excluded.choices,
        list_id=excluded.list_id,tracks=excluded.tracks returning edition into result;
  else
    if previous is null then raise exception 'changed' using errcode='40001'; end if;
    delete from app_private.praise_playlists where sunday=p_day;
  end if;
  perform public.record_audit_log('worship.playlist.share','praise_playlists',null,null,null,
    jsonb_build_object('sunday',p_day,'revision',p_version,'published',p_publish));
  return result;
end $$;
revoke all on function public.share_praise_playlist(date,integer,uuid,text,jsonb,boolean) from public,anon,authenticated,service_role;
grant execute on function public.share_praise_playlist(date,integer,uuid,text,jsonb,boolean) to authenticated;

-- Publish only the confirmed snapshot in the same transaction as the plan and archive.
-- No private reference URL, notes, key or lyrics are copied to the playlist.
create function app_private.publish_confirmed_playlist()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  previous app_private.praise_playlists;
  song jsonb;
  choice jsonb;
  video text;
  items jsonb := '[]';
  preferences jsonb := '[]';
  position_in_plan integer := 0;
begin
  select * into previous from app_private.praise_playlists where sunday=new.sunday for update;
  for song in select value from jsonb_array_elements(new.songs) loop
    choice:=coalesce(song->'listen','null'::jsonb);
    preferences:=preferences||jsonb_build_array(choice);
    -- Retain an editor's later correction if the song and its link setting are unchanged.
    select case when count(distinct t->>'videoId')=1 then min(t->>'videoId') end into video
    from jsonb_array_elements(previous.tracks) with ordinality x(t,n)
    where t->>'title'=song->>'title' and previous.choices->(n::int-1)=choice
      and (n=position_in_plan+1
        or (select count(*) from jsonb_array_elements(new.songs) s where s->>'title'=song->>'title')=1);
    if video is null then
      video:=choice->>'videoId';
      if choice='null'::jsonb then
        -- Use only a previous Sunday with one unambiguous video. Never copy future links.
        select case when count(distinct t->>'videoId')=1 then min(t->>'videoId') end into video
        from app_private.praise_playlists p cross join lateral jsonb_array_elements(p.tracks) t
        where p.sunday<new.sunday and t->>'videoId'<>''
          and app_private.praise_key(t->>'title')=app_private.praise_key(song->>'title')
        group by p.sunday order by p.sunday desc limit 1;
      end if;
    end if;
    items:=items||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'title',song->>'title','artist',nullif(choice->>'artist',''),'videoId',coalesce(video,''))));
    position_in_plan:=position_in_plan+1;
  end loop;
  insert into app_private.praise_playlists(sunday,plan_version,list_id,tracks,choices)
    values(new.sunday,new.revision,coalesce(previous.list_id,''),items,preferences)
    on conflict(sunday) do update set plan_version=excluded.plan_version,edition=excluded.edition,
      tracks=excluded.tracks,choices=excluded.choices;
  perform public.record_audit_log('worship.playlist.share','praise_playlists',null,null,null,
    jsonb_build_object('sunday',new.sunday,'revision',new.revision,'published',true));
  return new;
end $$;
revoke all on function app_private.publish_confirmed_playlist() from public,anon,authenticated,service_role;
create trigger publish_confirmed_playlist after insert or update of ready,songs on app_private.worship_music_plans
  for each row when (new.ready) execute function app_private.publish_confirmed_playlist();

-- Resolve the recording from the same Sunday at read time, so corrections and withdrawals
-- cannot leave a stale public link on an archived arrangement.
create or replace function public.read_worship_song_archive()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare actor public.members := app_private.worship_music_actor();
begin
  if actor.id is null then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'canImport', actor.role in ('owner', 'admin'),
    'versions', coalesce((
      select jsonb_agg(jsonb_build_object('songKey', v.song_key, 'title', v.title, 'day', v.day,
        'musicalKey', v.musical_key, 'flow', v.flow, 'sourceTab', v.source_tab,
          'track', (select t from jsonb_array_elements(p.tracks) with ordinality x(t,n)
            where app_private.praise_key(t->>'title')=v.song_key
            order by (t->>'title'=v.title) desc,n limit 1))
        order by v.day desc, v.song_key, v.musical_key, v.flow)
      from app_private.worship_song_archive v left join app_private.praise_playlists p on p.sunday=v.day
    ), '[]'::jsonb)
  );
end;
$$;

-- Only names already shared by the music team. Return the latest Sunday per
-- song and artist, including distinct arrangements sung on the same Sunday.
create function public.read_worship_song_artists()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if (app_private.worship_music_actor()).id is null then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return coalesce((
    with appearances as (
      select p.sunday, app_private.praise_key(t->>'title') as song_key,
        btrim(t->>'artist') as artist
      from app_private.praise_playlists p cross join lateral jsonb_array_elements(p.tracks) t
      where btrim(t->>'artist')<>''
    ), latest as (
      select distinct on (song_key, lower(normalize(artist,NFKC))) song_key,artist,sunday
      from appearances a where exists (
        select from app_private.worship_song_archive v where v.song_key=a.song_key and v.day=a.sunday
      )
      order by song_key, lower(normalize(artist,NFKC)), sunday desc, artist
    )
    select jsonb_agg(jsonb_build_object('songKey',song_key,'artist',artist,'day',sunday)
      order by sunday desc,artist,song_key) from latest
  ),'[]'::jsonb);
end $$;
revoke all on function public.read_worship_song_artists() from public,anon,authenticated,service_role;
grant execute on function public.read_worship_song_artists() to authenticated;

-- Keep the existing editor checks and save contract. The optional choice is either
-- a public video ID or a search artist (empty for title-only). Missing means automatic.
create or replace function public.save_worship_music_plan(p_day date,p_version integer,p_ready boolean,p_songs jsonb,p_memo text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid;
  current_plan jsonb;
  song jsonb;
  field text;
  song_link text;
  lyric jsonb;
  lyric_label text;
  lyric_labels text[];
  next_version integer;
begin
  actor:=app_private.worship_music_editor_id(p_day);
  if actor is null then raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 or p_version is null or p_version<0 or p_ready is null or p_memo is null
    or length(p_memo)>1000 or jsonb_typeof(p_songs) is distinct from 'array'
    or octet_length(p_songs::text)>512000 then raise exception 'invalid_input'; end if;
  if jsonb_array_length(p_songs)>20 or (p_ready and jsonb_array_length(p_songs)=0)
    then raise exception 'invalid_input'; end if;
  if (p_songs -> -1) ? 'segue' then raise exception 'invalid_input'; end if;
  for song in select value from jsonb_array_elements(p_songs) loop
    if jsonb_typeof(song) is distinct from 'object' then raise exception 'invalid_input'; end if;
    if exists(select from jsonb_object_keys(song) k where k not in ('title','key','flow','scoreUrl','referenceUrl','partLyrics','segue','listen'))
      then raise exception 'invalid_input'; end if;
    foreach field in array array['title','key','flow','scoreUrl','referenceUrl'] loop
      if jsonb_typeof(song->field) is distinct from 'string' then raise exception 'invalid_input'; end if;
    end loop;
    if length(btrim(song->>'title')) not between 1 and 120 or length(song->>'key')>12
      or length(song->>'flow')>300 then raise exception 'invalid_input'; end if;
    foreach song_link in array array[song->>'scoreUrl',song->>'referenceUrl'] loop
      if song_link<>'' and (length(song_link)>2000 or song_link ~ '[[:space:][:cntrl:]]' or strpos(song_link,chr(92))>0
        or song_link !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*([/?#].*)?$')
        then raise exception 'invalid_input'; end if;
    end loop;
    if song ? 'listen' and (
      (jsonb_typeof(song->'listen'->'artist')='string' and song->'listen'=jsonb_build_object('artist',song->'listen'->'artist')
        and length(song->'listen'->>'artist')<=80 and song->'listen'->>'artist' !~ '[[:cntrl:]]'
        and song->'listen'->>'artist'=btrim(song->'listen'->>'artist'))
      or (jsonb_typeof(song->'listen'->'videoId')='string' and song->'listen'=jsonb_build_object('videoId',song->'listen'->'videoId')
        and song->'listen'->>'videoId' ~ '^[A-Za-z0-9_-]{11}$')
    ) is not true then raise exception 'invalid_input'; end if;
    if song ? 'segue' and song->'segue' <> 'true'::jsonb then raise exception 'invalid_input'; end if;
    if song ? 'partLyrics' then
      if jsonb_typeof(song->'partLyrics') is distinct from 'array' then raise exception 'invalid_input'; end if;
      if jsonb_array_length(song->'partLyrics')>48 then raise exception 'invalid_input'; end if;
      lyric_labels:='{}'::text[];
      for lyric in select value from jsonb_array_elements(song->'partLyrics') loop
        if jsonb_typeof(lyric->'label') is distinct from 'string' or jsonb_typeof(lyric->'text') is distinct from 'string'
          or lyric is distinct from jsonb_build_object('label',lyric->'label','text',lyric->'text')
          then raise exception 'invalid_input'; end if;
        lyric_label:=lyric->>'label';
        if length(lyric_label) not between 1 and 300 or lyric_label<>btrim(lyric_label)
          or strpos(lyric_label,'→')>0 or strpos(lyric_label,'->')>0
          or strpos(lyric_label,chr(10))>0 or strpos(lyric_label,chr(13))>0
          or lyric_label=any(lyric_labels) or length(lyric->>'text')>2000
          then raise exception 'invalid_input'; end if;
        lyric_labels:=array_append(lyric_labels,lyric_label);
      end loop;
    end if;
  end loop;

  perform pg_advisory_xact_lock_shared(84002,1);
  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  -- Assignment changes lock the same member row. Recheck after acquiring it.
  perform 1 from public.members where id=actor for share;
  if app_private.worship_music_editor_id(p_day) is distinct from actor then raise exception 'forbidden' using errcode='42501'; end if;
  current_plan:=app_private.worship_music_view(p_day);
  if current_plan->>'editable' <> 'true' then raise exception 'week_read_only'; end if;
  if p_version<>(current_plan->>'version')::integer then raise exception 'changed' using errcode='40001'; end if;
  if p_version>0 and (current_plan->>'ready')::boolean=p_ready and current_plan->'songs'=p_songs
    and current_plan->>'memo'=btrim(p_memo)
    and (not p_ready or exists(select from app_private.praise_playlists where sunday=p_day))
    then return current_plan; end if;
  next_version:=p_version+1;

  insert into app_private.worship_music_plans(sunday,revision,ready,songs,memo)
  values(p_day,next_version,p_ready,p_songs,btrim(p_memo))
  on conflict(sunday) do update set revision=excluded.revision,ready=excluded.ready,songs=excluded.songs,memo=excluded.memo;

  insert into app_private.worship_tasks(sunday,step,state,assignee,note,basis,updated_by)
  values(p_day,'music',case when p_ready then 'done' else 'working' end,'','','native-music:'||next_version,actor)
  on conflict(sunday,step) do update set state=excluded.state,basis=excluded.basis,updated_by=excluded.updated_by,
    revision=app_private.worship_tasks.revision+1,updated_at=now();

  perform public.record_audit_log('worship.music.save','worship_music_plans',null,null,null,
    jsonb_build_object('sunday',p_day,'revision',next_version,'ready',p_ready,'songCount',jsonb_array_length(p_songs)));
  return app_private.worship_music_view(p_day);
end $$;
revoke all on function public.save_worship_music_plan(date,integer,boolean,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.save_worship_music_plan(date,integer,boolean,jsonb,text) to authenticated;
