-- Extend the existing request/decision lifecycle; never assign a role or backfill grants.
alter table public.individual_permissions drop constraint individual_permissions_capability_check;
alter table public.individual_permissions add constraint individual_permissions_capability_check
  check (capability in ('bulletin','publish','sheetSync','sermons','calendar','attendanceCheck','attendanceManage','newFamily','linkManage','ministryLead'));

create or replace function public.manage_individual_permission(
  p_operation text,p_member_id uuid,p_capability text,p_expected_role public.member_role,
  p_id uuid default null,p_reason text default null,p_expires_on date default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  actor public.members%rowtype;
  target public.members%rowtype;
  ticket public.individual_permissions%rowtype;
  today date := (now() at time zone 'America/Los_Angeles')::date;
  note text := nullif(btrim(p_reason),'');
  outcome text;
begin
  if p_capability is null or p_capability not in ('bulletin','publish','sheetSync','sermons','calendar','attendanceCheck','attendanceManage','newFamily','linkManage','ministryLead')
    or p_operation is null or p_operation not in ('request','cancel','approve','reject','grant','revoke')
    or (p_operation='request' and note is null) or length(note)>400
    or (p_expires_on is not null and (p_operation not in ('grant','approve') or not isfinite(p_expires_on) or p_expires_on<today))
    then raise exception 'invalid_transition'; end if;

  perform pg_advisory_xact_lock(hashtextextended('newavely:permissions',0));
  select * into actor from public.members where auth_user_id=auth.uid() and status in ('active','care') for update;
  if not found or exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
    then raise exception 'access_denied'; end if;
  if p_operation in ('request','cancel') then
    if actor.id is distinct from p_member_id then raise exception 'access_denied'; end if;
  elsif actor.id=p_member_id or actor.role not in ('admin','owner') then
    raise exception 'access_denied';
  end if;
  select * into target from public.members where id=p_member_id and status in ('active','care') for update;
  if not found or target.role is distinct from p_expected_role or target.auth_user_id is null
    or exists(select from public.deleted_auth_users where auth_user_id=target.auth_user_id)
    then raise exception 'stale_request'; end if;
  if target.role in ('owner','admin') or (target.role='leader' and p_capability='attendanceCheck')
    or (target.role='welcome' and p_capability='newFamily') then raise exception 'access_denied'; end if;
  update public.individual_permissions set status='expired',updated_at=now()
    where member_id=target.id and capability=p_capability and status='granted' and expires_on<today;

  if p_operation in ('request','grant') then
    if p_id is not null then raise exception 'invalid_transition'; end if;
    insert into public.individual_permissions(member_id,account_id,capability,status,reason,decision,expires_on)
    values(target.id,target.auth_user_id,p_capability,case when p_operation='request' then 'pending' else 'granted' end,
      case when p_operation='request' then note end,case when p_operation='grant' then note end,p_expires_on)
    returning * into ticket;
  else
    outcome := case p_operation when 'cancel' then 'cancelled' when 'approve' then 'granted'
      when 'reject' then 'rejected' when 'revoke' then 'revoked' end;
    update public.individual_permissions set status=outcome,updated_at=now(),decision=note,
      expires_on=case when p_operation='approve' then p_expires_on else expires_on end
    where id=p_id and member_id=target.id and account_id=target.auth_user_id and capability=p_capability
      and status=case when p_operation='revoke' then 'granted' else 'pending' end
    returning * into ticket;
    if not found then raise exception 'stale_request'; end if;
  end if;
  perform public.record_audit_log('permission.individual.'||p_operation,'individual_permissions',ticket.id,null,
    jsonb_build_object('member_id',target.id,'capability',ticket.capability,'status',ticket.status,'expires_on',ticket.expires_on),
    jsonb_build_object('actor_id',actor.id));
end $$;

-- Keep one revision per step, so independent teams can save concurrently.
create table app_private.worship_tasks (
  sunday date not null check (isfinite(sunday) and extract(isodow from sunday)=7),
  step text not null check (step in ('sermon','music','ads','sermonSlides','adSlides','bulletin','script')),
  state text not null check (state in ('todo','working','review','done')),
  assignee text not null check (length(assignee)<=60),
  note text not null check (length(note)<=500),
  script text check (script is null or (step='script' and length(script)<=30000)),
  host jsonb,
  published text,
  published_basis text,
  review_id uuid,
  reviewer uuid,
  reviewed_at timestamptz,
  basis text,
  revision integer not null default 1,
  updated_by uuid references public.members(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (sunday,step)
);
alter table app_private.worship_tasks enable row level security;
revoke all on app_private.worship_tasks from public,anon,authenticated,service_role;

-- Only metadata. Source documents, raw announcements and credentials never live here.
create table app_private.worship_materials (
  sunday date primary key,
  revision integer not null,
  snapshot jsonb not null,
  checked_at timestamptz not null default now()
);
alter table app_private.worship_materials enable row level security;
revoke all on app_private.worship_materials from public,anon,authenticated,service_role;

create table app_private.worship_script_versions (
  sunday date not null, revision integer not null, state text not null,
  script text, host jsonb, edited_at timestamptz not null,
  edited_by uuid references public.members(id) on delete set null,
  primary key(sunday,revision)
);
alter table app_private.worship_script_versions enable row level security;
revoke all on app_private.worship_script_versions from public,anon,authenticated,service_role;

-- A server check can attest to an existing revision, never write content or publish.
create function public.review_worship_script(p_day date,p_revision integer,p_user uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare token uuid;
begin
  update app_private.worship_tasks set review_id=gen_random_uuid(),reviewer=p_user,reviewed_at=now()
    where sunday=p_day and step='script' and revision=p_revision and state='review'
    returning review_id into token;
  return token;
end $$;
revoke all on function public.review_worship_script(date,integer,uuid) from public,anon,authenticated;
grant execute on function public.review_worship_script(date,integer,uuid) to service_role;

create function public.worship_week(p_day date, p_step text default null,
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
  select * into src from app_private.worship_materials where sunday=p_day;
  if p_materials is not null then
    if p_step is not null or p_day not between local_day and local_day+6 or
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
    if not (p_materials ? 'sheetError' or p_materials ?& array['digest','count']) then raise exception 'invalid'; end if;
    snapshot:=p_materials;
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
    if p_step='ads' and p_state='done' and p_day between local_day and local_day+6
      and snapshot->>'digest' is null then raise exception 'check_ads'; end if;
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
  return jsonb_build_object('day',p_day,'editor',editor,
    'canSermon',actor.role in ('owner','admin') or 'sermons'=any(permissions),
    'canBulletin',actor.role in ('owner','admin') or permissions && array['bulletin','publish'],
    'canImport',import_allowed,'sermonInfo',sermon_info,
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

create function public.claim_worship_edit(p_day date,p_basis text)
returns void language plpgsql security definer set search_path='' as $$
declare board jsonb; today date := (now() at time zone 'America/Los_Angeles')::date;
begin
  perform pg_advisory_xact_lock(hashtextextended('worship-edit:'||auth.uid()::text,0));
  board:=public.worship_week(p_day);
  if p_day not between today and today+6 or not (board->>'canImport')::boolean
    or board#>>'{basis,script}' is distinct from p_basis
    or board#>>'{tasks,ads,state}' is distinct from 'done'
    or board#>>'{tasks,ads,basis}' is distinct from board#>>'{materials,digest}'
    or board#>>'{materials,digest}' is null or board#>>'{materials,sheetError}'='true'
    then raise exception 'forbidden' using errcode='42501'; end if;
  if (select count(*) from public.audit_logs where action='worship.ai.request'
    and actor_auth_user_id=auth.uid() and created_at>now()-interval '1 hour')>=12
    then raise exception 'rate_limit'; end if;
  perform public.record_audit_log('worship.ai.request','worship_tasks',null,null,null,jsonb_build_object('sunday',p_day));
end $$;
revoke all on function public.claim_worship_edit(date,text) from public,anon,authenticated,service_role;
grant execute on function public.claim_worship_edit(date,text) to authenticated;
