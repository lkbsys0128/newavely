-- A grant applies to one Sunday, never to the week that follows it.
create table app_private.worship_early_openings (
  sunday date primary key check (extract(isodow from sunday)=7),
  opened_at timestamptz not null default now()
);
alter table app_private.worship_early_openings enable row level security;
revoke all on app_private.worship_early_openings from public,anon,authenticated,service_role;

create function public.set_worship_week_open(p_day date,p_open boolean)
returns void language plpgsql security definer set search_path='' as $$
declare today date := (now() at time zone 'America/Los_Angeles')::date;
begin
  if not exists (
    select from public.members m where m.auth_user_id=auth.uid()
      and m.status in ('active','care') and m.role in ('owner','admin')
      and not exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
  ) then raise exception 'forbidden' using errcode='42501'; end if;
  if p_open is null or p_day is distinct from today+(14-extract(isodow from today)::integer)
    then raise exception 'invalid_day'; end if;
  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  if p_open then
    insert into app_private.worship_early_openings(sunday) values(p_day) on conflict do nothing;
  else
    delete from app_private.worship_early_openings where sunday=p_day;
  end if;
  if found then
    perform public.record_audit_log('worship.opening','worship_early_openings',null,null,null,
      jsonb_build_object('sunday',p_day,'open',p_open));
  end if;
end $$;
revoke all on function public.set_worship_week_open(date,boolean) from public,anon,authenticated,service_role;
grant execute on function public.set_worship_week_open(date,boolean) to authenticated;

create or replace function public.review_worship_script(p_day date,p_revision integer,p_user uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare token uuid; today date := (now() at time zone 'America/Los_Angeles')::date;
begin
  if p_day not between today and today+6 then raise exception 'week_locked'; end if;
  update app_private.worship_tasks set review_id=gen_random_uuid(),reviewer=p_user,reviewed_at=now()
    where sunday=p_day and step='script' and revision=p_revision and state='review'
    returning review_id into token;
  return token;
end $$;
revoke all on function public.review_worship_script(date,integer,uuid) from public,anon,authenticated;
grant execute on function public.review_worship_script(date,integer,uuid) to service_role;

create or replace function public.worship_week(p_day date, p_step text default null,
  p_revision integer default null, p_state text default null,
  p_assignee text default '', p_note text default '', p_script text default null,
  p_materials jsonb default null, p_basis text default null, p_host jsonb default null,
  p_review uuid default null, p_history boolean default false, p_before integer default null)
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
begin
  select * into actor from public.members where auth_user_id=auth.uid() and status in ('active','care')
    and not exists(select from public.deleted_auth_users where auth_user_id=auth.uid());
  if not found then raise exception 'forbidden' using errcode='42501'; end if;
  editor := actor.role in ('owner','admin') or 'ministryLead'=any(permissions);
  import_allowed := editor and (actor.role in ('owner','admin') or 'sheetSync'=any(permissions));
  if not editor and actor.role<>'leader' and not (permissions && array['sermons','bulletin','publish','sheetSync'])
    then raise exception 'forbidden' using errcode='42501'; end if;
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
  select state,id::text||':'||version,
    case when editor and (actor.role in ('owner','admin') or 'sermons'=any(permissions))
      then jsonb_build_object('title',data->>'title','passage',data->>'passage') end
    into sermon,sermon_ref,sermon_info
    from public.sermon_materials where data->>'date'=to_char(p_day,'YYYY-MM-DD')
    order by (state='ready') desc,updated_at desc,id limit 1;
  select case when published and (draft_content is null or
    (draft_content=content and draft_title is not distinct from title)) then 'published' else 'draft' end,
    version::text into issue,issue_ref from public.bulletin where event_date=p_day;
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
    'canManageOpening',actor.role in ('owner','admin'),'nextOpen',next_open,
    'canSermon',actor.role in ('owner','admin') or 'sermons'=any(permissions),
    'canBulletin',actor.role in ('owner','admin') or permissions && array['bulletin','publish'],
    'canImport',import_allowed and p_day=current_sunday,'sermonInfo',sermon_info,
    'versions',case when p_history and editor then (select coalesce(jsonb_agg(jsonb_build_object(
      'revision',v.revision,'script',coalesce(v.script,''),'host',v.host,'state',v.state,
      'who',m.name,'at',v.edited_at) order by v.revision desc),'[]'::jsonb)
      from (select * from app_private.worship_script_versions where sunday=p_day
        and (p_before is null or revision<p_before) order by revision desc limit 10) v
      left join public.members m on m.id=v.edited_by) else '[]'::jsonb end,
    'sermon',sermon,'bulletin',issue,'basis',refs,'materials',snapshot,
    'checked',src.checked_at,'sourceRevision',coalesce(src.revision,0),'tasks',coalesce((
    select jsonb_object_agg(t.step,jsonb_strip_nulls(jsonb_build_object('state',t.state,'assignee',t.assignee,'note',t.note,
      'revision',t.revision,'at',t.updated_at,'who',m.name,'basis',t.basis,
      'script',case when editor then t.script end,'host',case when editor then t.host end,
      'published',case when t.published_basis=refs->>'script' and not (snapshot ? 'sheetError')
        and exists(select from app_private.worship_tasks a where a.sunday=p_day and a.step='ads'
          and a.state='done' and a.basis=snapshot->>'digest') then t.published end)))
    from app_private.worship_tasks t left join public.members m on m.id=t.updated_by where t.sunday=p_day
  ),'{}'::jsonb));
end $$;
revoke all on function public.worship_week(date,text,integer,text,text,text,text,jsonb,text,jsonb,uuid,boolean,integer) from public,anon,authenticated,service_role;
grant execute on function public.worship_week(date,text,integer,text,text,text,text,jsonb,text,jsonb,uuid,boolean,integer) to authenticated;
