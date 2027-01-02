-- Newavely migration 179: 179_praise_reference_default.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 179';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 179) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 179';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 179) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 179';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 179';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '179_' or m.version = '179'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 179: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 179';
  end if;
end $newavely_once$;

-- The private snapshot only needs the chosen mode and a canonical video ID.
-- Never forward the team's original URL, share tokens, notes or sheet links.
create function app_private.praise_link_choice(song jsonb)
returns jsonb language plpgsql immutable strict set search_path='' as $$
declare
  link text := btrim(song->>'referenceUrl');
  host text;
  path text;
  video text;
begin
  if song ? 'listen' then return song->'listen'; end if;
  if length(link)<=2000 and link !~ '[[:cntrl:][:space:]]' and strpos(link,chr(92))=0 then
    host := lower(substring(link from '^https://([a-zA-Z0-9.-]+)/'));
    path := regexp_replace(split_part(split_part(link,'#',1),'?',1),'^https://[^/]+','');
    if host='youtu.be' then
      video := substring(path from '^/([A-Za-z0-9_-]{11})/?$');
    elsif host in ('youtube.com','www.youtube.com','m.youtube.com','music.youtube.com') then
      if path='/watch' then
        select case when count(*)=1 then min(substr(param,3)) end into video
          from unnest(string_to_array(substring(split_part(link,'#',1) from '[?](.*)$'),'&')) param
          where left(param,2)='v=';
      else
        video := substring(path from '^/(?:shorts|embed|live)/([A-Za-z0-9_-]{11})/?$');
      end if;
    end if;
  end if;
  return jsonb_build_object('reference',case when video ~ '^[A-Za-z0-9_-]{11}$' then video else '' end);
end $$;
revoke all on function app_private.praise_link_choice(jsonb) from public,anon,authenticated,service_role;

-- Record the reference at share time so a manual correction survives an unchanged confirmation.
create or replace function public.share_praise_playlist(p_day date,p_version integer,p_expected uuid,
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
      values(p_day,p_version,p_list,songs,(select jsonb_agg(app_private.praise_link_choice(t) order by n)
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

create or replace function app_private.publish_confirmed_playlist()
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
    choice:=app_private.praise_link_choice(song);
    preferences:=preferences||jsonb_build_array(choice);
    -- Retain an editor's later correction if the song and its link setting are unchanged.
    select case when count(distinct t->>'videoId')=1 then min(t->>'videoId') end into video
    from jsonb_array_elements(previous.tracks) with ordinality x(t,n)
    where t->>'title'=song->>'title' and previous.choices->(n::int-1)=choice
      and (n=position_in_plan+1
        or (select count(*) from jsonb_array_elements(new.songs) s where s->>'title'=song->>'title')=1);
    -- Empty string is an intentional search override. Only NULL means no override.
    video:=coalesce(video,choice->>'videoId',choice->>'reference','');
    items:=items||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'title',song->>'title','artist',nullif(choice->>'artist',''),'videoId',video)));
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
