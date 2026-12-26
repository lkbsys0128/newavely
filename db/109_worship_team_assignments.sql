-- Legacy ministry labels could be edited in profiles. Only explicitly confirmed
-- assignments authorize the new read-only team workspaces.
create table app_private.worship_team_assignments (
  member_id uuid not null references public.members(id) on delete cascade,
  team text not null check (team in ('music','service','welcome','groups','admin')),
  primary key (member_id, team)
);
alter table app_private.worship_team_assignments enable row level security;
revoke all on app_private.worship_team_assignments from public, anon, authenticated, service_role;

create function app_private.worship_assignment_actor()
returns public.members language sql stable security definer set search_path='' as $$
  select m from public.members m where m.auth_user_id=auth.uid() and m.status in ('active','care')
    and not exists (select from public.deleted_auth_users d where d.auth_user_id=auth.uid());
$$;
revoke all on function app_private.worship_assignment_actor() from public, anon, authenticated, service_role;

create function public.worship_team_assignments(p_member uuid default null)
returns text[] language plpgsql stable security definer set search_path='' as $$
declare actor public.members := app_private.worship_assignment_actor();
begin
  if actor.id is null or (p_member is not null and p_member<>actor.id and actor.role not in ('owner','admin')) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return array(select a.team from app_private.worship_team_assignments a
    where a.member_id=coalesce(p_member,actor.id) order by a.team);
end $$;
revoke all on function public.worship_team_assignments(uuid) from public, anon, authenticated, service_role;
grant execute on function public.worship_team_assignments(uuid) to authenticated;

create function public.set_worship_team_assignments(p_member uuid,p_teams text[],p_expected text[])
returns void language plpgsql security definer set search_path='' as $$
declare
  actor public.members := app_private.worship_assignment_actor();
  target public.members;
  previous text[];
  requested text[];
  legacy text[];
  labels text[];
  fields jsonb;
begin
  if actor.id is null or actor.role not in ('owner','admin') then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_teams is null or p_expected is null or cardinality(p_teams)>5 or cardinality(p_expected)>5
    or exists (select from unnest(p_teams || p_expected) t(team)
      where t.team is null or t.team not in ('music','service','welcome','groups','admin')) then
    raise exception 'invalid';
  end if;
  select * into target from public.members where id=p_member for update;
  if not found or (target.role='owner' and actor.role<>'owner') then
    raise exception 'forbidden' using errcode='42501';
  end if;
  requested:=array(select distinct t.team from unnest(p_teams) t(team) order by t.team);
  if cardinality(requested)>0 and (target.status not in ('active','care')
    or exists(select from public.deleted_auth_users d where d.auth_user_id=target.auth_user_id)) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  previous:=array(select a.team from app_private.worship_team_assignments a where a.member_id=p_member order by a.team);
  if previous is distinct from array(select distinct t.team from unnest(p_expected) t(team) order by t.team) then
    raise exception 'changed';
  end if;
  -- Keep historical custom labels while synchronizing the five supported teams.
  legacy:=array(select distinct btrim(entry) from unnest(
    case when jsonb_typeof(target.custom_fields->'ministries')='array'
      then array(select jsonb_array_elements_text(target.custom_fields->'ministries'))
      else array[target.custom_fields->>'ministries'] end
      || array[target.custom_fields->>'ministry_1',target.custom_fields->>'ministry_2']) as label(entry)
    where btrim(entry)<>'' and btrim(entry) not in ('찬양팀','예배운영팀','예배 진행팀','웰컴팀','순팀','행정팀')
    order by btrim(entry));
  labels:=array(select l.label from (values (1,'music','찬양팀'),(2,'service','예배운영팀'),(3,'welcome','웰컴팀'),
    (4,'groups','순팀'),(5,'admin','행정팀')) l(position,team,label) where l.team=any(requested) order by l.position) || legacy;
  fields:=case when jsonb_typeof(target.custom_fields)='object' then target.custom_fields else '{}'::jsonb end ||
    jsonb_build_object('ministries',labels,'ministry_1',labels[1],'ministry_2',labels[2]);
  if previous=requested and fields is not distinct from target.custom_fields then return; end if;

  delete from app_private.worship_team_assignments where member_id=p_member and not (team=any(requested));
  insert into app_private.worship_team_assignments(member_id,team)
    select p_member,t.team from unnest(requested) t(team) on conflict do nothing;
  if fields is distinct from target.custom_fields then
    update public.members set custom_fields=fields,updated_at=now() where id=p_member;
  end if;
  perform public.record_audit_log('worship.teams.assign','members',p_member,
    jsonb_build_object('teams',previous),jsonb_build_object('teams',requested),'{}'::jsonb);
end $$;
revoke all on function public.set_worship_team_assignments(uuid,text[],text[]) from public, anon, authenticated, service_role;
grant execute on function public.set_worship_team_assignments(uuid,text[],text[]) to authenticated;

create function app_private.guard_ministry_profile_fields()
returns trigger language plpgsql security definer set search_path='' as $$
declare previous jsonb;
begin
  previous:=case when tg_op='UPDATE' then old.custom_fields else '{}'::jsonb end;
  if (new.custom_fields->'ministries' is distinct from previous->'ministries'
    or new.custom_fields->'ministry_1' is distinct from previous->'ministry_1'
    or new.custom_fields->'ministry_2' is distinct from previous->'ministry_2')
    and auth.uid() is not null
    and not coalesce((app_private.worship_assignment_actor()).role in ('owner','admin'),false) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return new;
end $$;
revoke all on function app_private.guard_ministry_profile_fields() from public, anon, authenticated, service_role;
create trigger guard_ministry_profile_fields
before insert or update of custom_fields on public.members
for each row execute function app_private.guard_ministry_profile_fields();

create function app_private.worship_week_for_viewer(p_day date, p_step text default null,
  p_revision integer default null, p_state text default null,
  p_assignee text default '', p_note text default '', p_script text default null,
  p_materials jsonb default null, p_basis text default null, p_host jsonb default null,
  p_review uuid default null, p_history boolean default false, p_before integer default null,p_team text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.members;
  permissions text[] := coalesce(public.my_individual_permissions(),'{}');
  editor boolean;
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
  if p_team is not null then
    if not exists (select from app_private.worship_team_assignments a where a.member_id=actor.id and a.team=p_team)
      or p_step is not null or p_materials is not null or p_history then
      raise exception 'forbidden' using errcode='42501';
    end if;
    editor:=false;
    import_allowed:=false;
    team_steps:=case p_team when 'music' then array['music'] when 'service' then array['sermonSlides','adSlides','bulletin']
      when 'admin' then array['ads'] else '{}'::text[] end;
    material_keys:=case p_team when 'music' then array['tab','docsError']
      when 'service' then array['folder','sermonZip','adsZip','driveError','digest','sheetPending']
      when 'admin' then array['digest','count','sheetId','sheetError','sheetIssue','sheetPending'] else '{}'::text[] end;
  elsif not editor and actor.role<>'leader' and not (permissions && array['sermons','bulletin','publish','sheetSync'])
    then raise exception 'forbidden' using errcode='42501';
  end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 then raise exception 'invalid_day'; end if;

  if (p_step is not null or p_materials is not null or p_history) and not editor then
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
  return jsonb_build_object('day',p_day,'editor',editor and p_day>=current_sunday,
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
    'advertisementsConfirmed',case when p_team in ('admin','service') then
      coalesce(not (snapshot ? 'sheetError') and exists(select from app_private.worship_tasks a
        where a.sunday=p_day and a.step='ads' and a.state='done' and a.basis=snapshot->>'digest'),false) end,
    'checked',src.checked_at,'sourceRevision',case when p_team is null then coalesce(src.revision,0) end,'tasks',coalesce((
    select jsonb_object_agg(t.step,jsonb_strip_nulls(jsonb_build_object('state',t.state,'assignee',t.assignee,'note',t.note,
      'revision',t.revision,'at',t.updated_at,'who',m.name,'basis',t.basis,
      'script',case when editor then t.script end,'host',case when editor then t.host end,
      'published',case when t.published_basis=refs->>'script' and not (snapshot ? 'sheetError')
        and exists(select from app_private.worship_tasks a where a.sunday=p_day and a.step='ads'
          and a.state='done' and a.basis=snapshot->>'digest') then t.published end)))
    from app_private.worship_tasks t left join public.members m on m.id=t.updated_by where t.sunday=p_day and (p_team is null or t.step=any(team_steps))
  ),'{}'::jsonb));
end $$;

revoke all on function app_private.worship_week_for_viewer(date,text,integer,text,text,text,text,jsonb,text,jsonb,uuid,boolean,integer,text) from public, anon, authenticated, service_role;

-- Preserve the existing API, including its argument defaults and write rules.
create or replace function public.worship_week(p_day date, p_step text default null,
  p_revision integer default null, p_state text default null,
  p_assignee text default '', p_note text default '', p_script text default null,
  p_materials jsonb default null, p_basis text default null, p_host jsonb default null,
  p_review uuid default null, p_history boolean default false, p_before integer default null)
returns jsonb language sql security definer set search_path='' as $$
  select app_private.worship_week_for_viewer(p_day,p_step,p_revision,p_state,p_assignee,p_note,
    p_script,p_materials,p_basis,p_host,p_review,p_history,p_before,null);
$$;
revoke all on function public.worship_week(date,text,integer,text,text,text,text,jsonb,text,jsonb,uuid,boolean,integer) from public, anon, authenticated, service_role;
grant execute on function public.worship_week(date,text,integer,text,text,text,text,jsonb,text,jsonb,uuid,boolean,integer) to authenticated;

create function public.worship_team_week(p_day date,p_team text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if p_team is null or p_team not in ('music','service','welcome','groups','admin') then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return app_private.worship_week_for_viewer(p_day,p_team=>p_team);
end $$;
revoke all on function public.worship_team_week(date,text) from public, anon, authenticated, service_role;
grant execute on function public.worship_team_week(date,text) to authenticated;
