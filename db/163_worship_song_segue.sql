-- Newavely migration 163: 163_worship_song_segue.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 163';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 163) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 163';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 163) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 163';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 163';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '163_' or m.version = '163'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 163: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 163';
  end if;
end $newavely_once$;

-- A segue belongs to the boundary after a song, never to the last song.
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
  actor:=(app_private.worship_music_actor()).id;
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
    if exists(select from jsonb_object_keys(song) k where k not in ('title','key','flow','scoreUrl','referenceUrl','partLyrics','segue'))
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

  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  -- Assignment changes lock the same member row. Recheck after acquiring it.
  perform 1 from public.members where id=actor for share;
  if (app_private.worship_music_actor()).id is distinct from actor then raise exception 'forbidden' using errcode='42501'; end if;
  current_plan:=app_private.worship_music_view(p_day);
  if current_plan->>'editable' <> 'true' then raise exception 'week_read_only'; end if;
  if p_version<>(current_plan->>'version')::integer then raise exception 'changed' using errcode='40001'; end if;
  if p_version>0 and (current_plan->>'ready')::boolean=p_ready and current_plan->'songs'=p_songs
    and current_plan->>'memo'=btrim(p_memo) then return current_plan; end if;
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
