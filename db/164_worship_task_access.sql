-- Newavely migration 164: 164_worship_task_access.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 164';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 164) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 164';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 164) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 164';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 164';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '164_' or m.version = '164'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 164: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 164';
  end if;
end $newavely_once$;

create or replace function app_private.worship_week_for_viewer(p_day date, p_step text default null,
  p_revision integer default null, p_state text default null,
  p_assignee text default '', p_note text default '', p_script text default null,
  p_materials jsonb default null, p_basis text default null, p_host jsonb default null,
  p_review uuid default null, p_history boolean default false, p_before integer default null,p_team text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.members;
  permissions text[] := coalesce(public.my_individual_permissions(),'{}');
  editor boolean;
  limited boolean := false;
  teams text[] := '{}';
  duties text[] := '{}';
  writable text[] := '{}';
  detail_steps text[] := '{}';
  saved app_private.worship_tasks;
  src app_private.worship_materials;
  snapshot jsonb;
  local_day date := (now() at time zone 'America/Los_Angeles')::date;
  current_sunday date := local_day + (7-extract(isodow from local_day)::integer);
  next_open boolean;
  sermon text;
  sermon_ref text;
  sermon_info jsonb;
  import_allowed boolean;
  issue text;
  issue_ref text;
  refs jsonb;
  k text;
  team_steps text[];
  material_keys text[];
begin
  select * into actor from public.members where auth_user_id=auth.uid() and status in ('active','care')
    and not exists(select from public.deleted_auth_users where auth_user_id=auth.uid());
  if not found then raise exception 'forbidden' using errcode='42501'; end if;
  editor := actor.role in ('owner','admin') or 'ministryLead'=any(permissions);
  import_allowed := editor and (actor.role in ('owner','admin') or 'sheetSync'=any(permissions));
  -- Serialize a scoped save with duty replacement and team removal. Re-read
  -- eligibility after the locks, not from the client or a free-text assignee.
  if not editor and p_step is not null then
    perform pg_advisory_xact_lock_shared(84002,1);
    perform 1 from public.members where id=actor.id for share;
    actor:=app_private.worship_assignment_actor();
    if actor.id is null then raise exception 'forbidden' using errcode='42501'; end if;
    permissions:=coalesce(public.my_individual_permissions(),'{}');
  end if;
  if p_team is null and not editor then
    teams:=array(select a.team from app_private.worship_team_assignments a where a.member_id=actor.id);
    duties:=array(select d.task from app_private.active_worship_duties(actor) d where d.day=p_day);
    limited:=actor.role<>'leader' and not (permissions && array['sermons','bulletin','publish','sheetSync']);
    if limited and not (teams && array['service','music'] or cardinality(duties)>0 or 'pastoral'=any(permissions))
      then raise exception 'forbidden' using errcode='42501'; end if;
    detail_steps:=duties;
    if 'service'=any(teams) then detail_steps:=detail_steps || array['sermonSlides','adSlides','ads','bulletin']; end if;
    if 'music'=any(teams) then detail_steps:=array_append(detail_steps,'music'); end if;
    if 'sermons'=any(permissions) then detail_steps:=array_append(detail_steps,'sermon'); end if;
    if p_day>=current_sunday then
      writable:=array(select step from unnest(array['music','sermon','sermonSlides','adSlides','script']) step
        where step=any(detail_steps) and (step<>'script' or p_day=current_sunday));
    end if;
  end if;
  if p_team is not null then
    if not exists (select from app_private.worship_team_assignments a where a.member_id=actor.id and a.team=p_team)
      or p_step is not null or p_materials is not null or p_history then
      raise exception 'forbidden' using errcode='42501';
    end if;
    editor:=false;
    import_allowed:=false;
    team_steps:=case p_team when 'music' then array['music'] when 'service' then array['ads','sermonSlides','adSlides','bulletin']
      else '{}'::text[] end;
    material_keys:=case p_team when 'music' then array['tab','docsError']
      when 'service' then array['folder','sermonZip','adsZip','driveError','digest','count','sheetError','sheetIssue','sheetPending']
      else '{}'::text[] end;

  end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 then raise exception 'invalid_day'; end if;

  -- Music has a separate versioned save RPC. Only a manager can attach a
  -- material snapshot, review history, publish a script or change approval.
  if not editor and (p_materials is not null or p_history or (p_step is not null and (
      not (p_step=any(writable)) or p_step='music' or p_review is not null
      or (p_step='script' and (p_state is distinct from 'review' or p_script is null))
      or (p_step<>'script' and (p_script is not null or p_host is not null))
    ))) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_step is not null or p_materials is not null then
    perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  end if;
  -- Serialize the access decision with a simultaneous close or re-open.
  next_open := exists(select from app_private.worship_early_openings where sunday=current_sunday+7);
  if p_day>current_sunday and (p_day<>current_sunday+7 or not next_open) then
    raise exception 'week_locked';
  end if;
  if p_day<current_sunday and (p_step is not null or p_materials is not null) then
    raise exception 'week_read_only';
  end if;
  select * into src from app_private.worship_materials where sunday=p_day;
  if p_materials is not null then
    if p_step is not null or
       jsonb_typeof(p_materials)<>'object' or octet_length(p_materials::text)>1024 then raise exception 'invalid'; end if;
    if p_revision is distinct from coalesce(src.revision,0) then raise exception 'changed'; end if;
    for k in select jsonb_object_keys(p_materials) loop
      if not (case
        when k in ('docsError','driveError','sheetError') then p_materials->k='true'::jsonb
        when k='sheetId' then jsonb_typeof(p_materials->k)='number' and p_materials->>k ~ '^(0|[1-9][0-9]{0,9})$'
        when k='sheetIssue' then p_materials ? 'sheetError' and p_materials->>k in ('wrong_week','ambiguous_link','no_opening','layout')
        when k in ('tab','folder') then jsonb_typeof(p_materials->k)='string' and p_materials->>k ~ '^[a-zA-Z0-9_.-]{1,160}$'
        when k in ('sermonZip','adsZip','digest') then jsonb_typeof(p_materials->k)='string' and p_materials->>k ~ '^[a-f0-9]{64}$'
        when k='count' then jsonb_typeof(p_materials->k)='number' and p_materials->>k ~ '^([1-9]|[1-4][0-9]|50)$'
        else false end) then raise exception 'invalid'; end if;
    end loop;
    if p_day>current_sunday then
      -- The live announcement sheet cannot be attributed to another week.
      if p_materials ?| array['sheetError','sheetId','sheetIssue','digest','count'] then raise exception 'invalid'; end if;
      snapshot:=p_materials || '{"sheetPending":true}'::jsonb;
    else
      if not (p_materials ? 'sheetError' or p_materials ?& array['digest','count']) then raise exception 'invalid'; end if;
      snapshot:=p_materials;
    end if;
    -- Failed checks retain prior evidence, visibly flagged as unverified.
    if snapshot ? 'sheetError' then
      snapshot:=snapshot || jsonb_build_object('digest',src.snapshot->'digest','count',src.snapshot->'count',
        'sheetId',coalesce(snapshot->'sheetId',src.snapshot->'sheetId'));
    end if;
    if snapshot ? 'docsError' then snapshot:=snapshot || jsonb_build_object('tab',src.snapshot->'tab'); end if;
    if snapshot ? 'driveError' then
      snapshot:=snapshot || jsonb_build_object('folder',src.snapshot->'folder',
        'sermonZip',src.snapshot->'sermonZip','adsZip',src.snapshot->'adsZip');
    end if;
    insert into app_private.worship_materials(sunday,revision,snapshot)
      values(p_day,p_revision+1,jsonb_strip_nulls(snapshot))
      on conflict(sunday) do update set revision=excluded.revision,snapshot=excluded.snapshot,checked_at=now()
      returning * into src;
    perform public.record_audit_log('worship.sync','worship_materials',null,null,null,
      jsonb_build_object('sunday',p_day,'revision',src.revision));
  end if;
  snapshot:=src.snapshot;
  if p_team is null or p_team='service' then
    select state,id::text||':'||version,
      case when editor and (actor.role in ('owner','admin') or 'sermons'=any(permissions))
        then jsonb_build_object('title',data->>'title','passage',data->>'passage') end
      into sermon,sermon_ref,sermon_info
      from public.sermon_materials where data->>'date'=to_char(p_day,'YYYY-MM-DD')
      order by (state='ready') desc,updated_at desc,id limit 1;
    select case when published and (draft_content is null or
      (draft_content=content and draft_title is not distinct from title)) then 'published' else 'draft' end,
      version::text into issue,issue_ref from public.bulletin where event_date=p_day;
  end if;
  refs:=jsonb_strip_nulls(jsonb_build_object(
    'sermon',md5(sermon_ref),'music',snapshot->>'tab','ads',snapshot->>'digest',
    'script',md5(jsonb_build_array(p_day,sermon_ref,snapshot->>'digest')::text),
    'sermonSlides',md5(jsonb_build_array(sermon_ref,snapshot->>'sermonZip')::text),
    'adSlides',md5(jsonb_build_array(snapshot->>'digest',snapshot->>'adsZip')::text),
    'bulletin',md5(jsonb_build_array(sermon_ref,issue_ref,snapshot->>'tab',snapshot->>'digest')::text)));
  if p_step is not null then
    if not editor and p_step in ('sermonSlides','adSlides') and p_state='done'
      and (snapshot is null or snapshot ? 'driveError' or
        nullif(snapshot->>(case p_step when 'sermonSlides' then 'sermonZip' else 'adsZip' end),'') is null)
      then raise exception 'file_required'; end if;
    if p_state='done' and p_basis is distinct from refs->>p_step then raise exception 'changed'; end if;
    if p_state='done' and ((p_step='ads' and snapshot->>'digest' is null)
      or (p_day>current_sunday and p_step in ('ads','adSlides','script','bulletin'))) then
      raise exception 'check_ads';
    end if;
    if p_host is not null and (p_step<>'script' or jsonb_typeof(p_host)<>'object'
      or octet_length(p_host::text)>20000) then raise exception 'invalid'; end if;
    if p_state='done' and p_step in ('ads','adSlides','script','bulletin') and snapshot is not null and
      (snapshot ? 'sheetError' or (p_step<>'ads' and not exists (
        select from app_private.worship_tasks where sunday=p_day and step='ads' and state='done' and basis=snapshot->>'digest'
      ))) then raise exception 'check_ads'; end if;
    if p_step='script' and p_state='done' then
      if not import_allowed or p_day not between local_day and local_day+6 or snapshot->>'digest' is null
        or not exists (select from app_private.worship_tasks t where t.sunday=p_day and t.step='script'
          and t.revision=p_revision and t.state='review' and t.review_id=p_review and t.reviewer=auth.uid()
          and t.reviewed_at>now()-interval '60 seconds' and t.host=p_host and t.script=p_script
          and t.host->>'source'=refs->>'script' and t.script like '할렐루야!%')
        then raise exception 'review_required'; end if;
    end if;
    if p_revision=0 then
      insert into app_private.worship_tasks(sunday,step,state,assignee,note,updated_by,script,basis)
      values(p_day,p_step,p_state,trim(p_assignee),trim(p_note),actor.id,p_script,refs->>p_step)
      on conflict do nothing returning * into saved;
    else
      update app_private.worship_tasks set state=p_state,assignee=trim(p_assignee),note=trim(p_note),
        revision=revision+1,updated_at=now(),updated_by=actor.id,script=p_script,basis=refs->>p_step
      where sunday=p_day and step=p_step and revision=p_revision returning * into saved;
    end if;
    if not found then raise exception 'changed'; end if;
    if p_step='script' then
      update app_private.worship_tasks set host=p_host,review_id=null,reviewer=null,reviewed_at=null,
        published=case when p_state='done' then p_script else published end,
        published_basis=case when p_state='done' then refs->>'script' else published_basis end
        where sunday=p_day and step='script';
      insert into app_private.worship_script_versions(sunday,revision,state,script,host,edited_by,edited_at)
        values(p_day,saved.revision,p_state,p_script,p_host,actor.id,saved.updated_at);
    end if;
    perform public.record_audit_log('worship.update','worship_tasks',null,null,null,
      jsonb_build_object('sunday',p_day,'step',p_step,'state',saved.state,'revision',saved.revision));
  end if;
  -- Share readiness, not sheet IDs, Drive folders, unrelated notes or drafts.
  if limited and snapshot is not null then
    material_keys:=array['digest','managedAds','sheetError','sheetPending','driveError','sermonZip','adsZip'];
    if 'music'=any(teams) then material_keys:=array_append(material_keys,'tab'); end if;
    if 'service'=any(teams) then material_keys:=array_append(material_keys,'folder'); end if;
    snapshot:=(select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) from jsonb_each(snapshot) where key=any(material_keys));
    if not ('music'=any(teams)) then refs:=refs-'music'; end if;
  end if;
  return jsonb_build_object('day',p_day,'editableSteps',writable,
    'overviewTeams',case when limited then teams end,'dutySteps',duties,
    'editor',editor and p_day>=current_sunday,
    'canManageOpening',p_team is null and actor.role in ('owner','admin'),'nextOpen',next_open,
    'canSermon',p_team is null and (actor.role in ('owner','admin') or 'sermons'=any(permissions)),
    'canBulletin',p_team is null and (actor.role in ('owner','admin') or permissions && array['bulletin','publish']),
    'canImport',import_allowed and p_day=current_sunday,'sermonInfo',sermon_info,
    'versions',case when p_history and editor then (select coalesce(jsonb_agg(jsonb_build_object(
      'revision',v.revision,'script',coalesce(v.script,''),'host',v.host,'state',v.state,
      'who',m.name,'at',v.edited_at) order by v.revision desc),'[]'::jsonb)
      from (select * from app_private.worship_script_versions where sunday=p_day
        and (p_before is null or revision<p_before) order by revision desc limit 10) v
      left join public.members m on m.id=v.edited_by) else '[]'::jsonb end,
    'sermon',case when p_team is null then sermon end,
    'bulletin',case when p_team is null or p_team='service' then issue end,
    'basis',case when p_team is null then refs else
      (select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) from jsonb_each(refs) where key=any(team_steps)) end,
    'materials',case when p_team is null or snapshot is null then snapshot else
      (select jsonb_object_agg(key,value) from jsonb_each(snapshot) where key=any(material_keys)) end,
    'advertisementsConfirmed',case when p_team='service' then
      coalesce(not (snapshot ? 'sheetError') and exists(select from app_private.worship_tasks a
        where a.sunday=p_day and a.step='ads' and a.state='done' and a.basis=snapshot->>'digest'),false) end,
    'checked',src.checked_at,'sourceRevision',case when p_team is null then coalesce(src.revision,0) end,'tasks',coalesce((
    select jsonb_object_agg(t.step,jsonb_strip_nulls(jsonb_build_object('state',t.state,'assignee',t.assignee,
      'note',case when not limited or t.step=any(detail_steps) then t.note else '' end,
      'revision',t.revision,'at',t.updated_at,'who',case when not limited or t.step=any(detail_steps) then m.name end,
      'basis',case when not limited or t.step<>'music' or t.basis like 'native-music:%' then t.basis end,
      'script',case when editor or (t.step='script' and t.step=any(writable)) then t.script end,
      'host',case when editor or (t.step='script' and t.step=any(writable)) then t.host end,
      'published',case when (not limited or 'script'=any(duties)) and t.published_basis=refs->>'script' and not (snapshot ? 'sheetError')
        and exists(select from app_private.worship_tasks a where a.sunday=p_day and a.step='ads'
          and a.state='done' and a.basis=snapshot->>'digest') then t.published end)))
    from app_private.worship_tasks t left join public.members m on m.id=t.updated_by where t.sunday=p_day and (p_team is null or t.step=any(team_steps))
  ),'{}'::jsonb));
end $$;
revoke all on function app_private.worship_week_for_viewer(date,text,integer,text,text,text,text,jsonb,text,jsonb,uuid,boolean,integer,text) from public,anon,authenticated,service_role;

create or replace function app_private.worship_cue_editor()
returns uuid language sql stable set search_path='' as $$
  select m.id from app_private.worship_assignment_actor() m
  where m.role in ('owner','admin') or 'ministryLead'=any(public.my_individual_permissions())
    or exists(select from app_private.worship_team_assignments a where a.member_id=m.id and a.team='service')
$$;
revoke all on function app_private.worship_cue_editor() from public,anon,authenticated,service_role;

-- The date-free actor still exclusively controls the song archive.
create function app_private.worship_music_editor_id(p_day date)
returns uuid language sql stable set search_path='' as $$
  select coalesce((app_private.worship_music_actor()).id,(
    select m.id from app_private.worship_assignment_actor() m
    where exists(select from app_private.active_worship_duties(m) d where d.task='music' and d.day=p_day)))
$$;
revoke all on function app_private.worship_music_editor_id(date) from public,anon,authenticated,service_role;

create or replace function public.read_worship_music_plan(p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date := (now() at time zone 'America/Los_Angeles')::date;
begin
  if app_private.worship_music_editor_id(p_day) is null then raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 then raise exception 'invalid_day'; end if;
  if p_day>today+(7-extract(isodow from today)::int) and not app_private.bulletin_worship_sync_open(p_day)
    then raise exception 'week_locked'; end if;
  return app_private.worship_music_view(p_day);
end $$;
revoke all on function public.read_worship_music_plan(date) from public,anon,authenticated,service_role;
grant execute on function public.read_worship_music_plan(date) to authenticated;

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

  perform pg_advisory_xact_lock_shared(84002,1);
  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  -- Assignment changes lock the same member row. Recheck after acquiring it.
  perform 1 from public.members where id=actor for share;
  if app_private.worship_music_editor_id(p_day) is distinct from actor then raise exception 'forbidden' using errcode='42501'; end if;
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

create or replace function public.worship_music_editors(p_day date,p_session uuid,p_active boolean)
returns text[] language plpgsql security definer set search_path='' as $$
declare actor uuid := app_private.worship_music_editor_id(p_day);
begin
  if actor is null then raise exception 'forbidden' using errcode='42501'; end if;
  if p_session is null or p_active is null or app_private.bulletin_worship_sync_open(p_day) is not true
    then raise exception 'week_read_only'; end if;

  delete from app_private.worship_music_editors where expires_at<=now();
  if not p_active then
    delete from app_private.worship_music_editors
      where sunday=p_day and member_id=actor and session_id=p_session;
    return '{}'::text[];
  end if;
  insert into app_private.worship_music_editors(sunday,member_id,session_id,expires_at)
    values(p_day,actor,p_session,now()+interval '60 seconds')
    on conflict(sunday,member_id) do update
      set session_id=excluded.session_id,expires_at=excluded.expires_at;
  return array(
    select m.name from app_private.worship_music_editors e
    join public.members m on m.id=e.member_id
    where e.sunday=p_day and e.member_id<>actor and e.expires_at>now()
      and m.status in ('active','care') and m.auth_user_id is not null
      and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
      and (m.role in ('owner','admin')
        or exists(select from app_private.worship_team_assignments a where a.member_id=m.id and a.team='music')
        or exists(select from app_private.active_worship_duties(m) d where d.day=p_day and d.task='music')
        or exists(select from public.individual_permissions p
          where p.member_id=m.id and p.account_id=m.auth_user_id and p.capability='ministryLead'
            and p.status='granted' and (p.expires_on is null or p.expires_on>=(now() at time zone 'America/Los_Angeles')::date)))
    order by m.name,m.id
  );
end $$;
revoke all on function public.worship_music_editors(date,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.worship_music_editors(date,uuid,boolean) to authenticated;
