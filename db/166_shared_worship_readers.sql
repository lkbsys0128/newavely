-- Newavely migration 166: 166_shared_worship_readers.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 166';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 166) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 166';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 166) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 166';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 166';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '166_' or m.version = '166'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 166: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 166';
  end if;
end $newavely_once$;

-- Legacy roster confirmation grants ONLY the two shared read views.
-- Never convert historical profile labels into team-workspace/edit permissions.
create table app_private.worship_shared_roster (
  member_id uuid primary key references public.members(id) on delete cascade
);
alter table app_private.worship_shared_roster enable row level security;
revoke all on app_private.worship_shared_roster from public,anon,authenticated,service_role;

create function app_private.has_supported_ministry(fields jsonb)
returns boolean language sql immutable set search_path='' as $$
  select exists(select from unnest(
    case when jsonb_typeof(fields->'ministries')='array'
      then array(select jsonb_array_elements_text(fields->'ministries'))
      else array[fields->>'ministries'] end
    || array[fields->>'ministry_1',fields->>'ministry_2']) label
    where btrim(label) in ('찬양팀','예배운영팀','예배 진행팀','웰컴팀','순팀','행정팀'))
$$;
revoke all on function app_private.has_supported_ministry(jsonb) from public,anon,authenticated,service_role;

create function app_private.has_shared_worship_access(actor public.members)
returns boolean language sql stable set search_path='' as $$
  select actor.id is not null and (
    exists(select from app_private.worship_team_assignments a where a.member_id=actor.id)
    or (actor.custom_fields->>'test_account' is distinct from 'true'
      and coalesce(btrim(actor.email),'') not ilike '%@merged.local'
      and app_private.has_supported_ministry(actor.custom_fields)
      and exists(select from app_private.worship_shared_roster r where r.member_id=actor.id)))
$$;
revoke all on function app_private.has_shared_worship_access(public.members) from public,anon,authenticated,service_role;

-- Initial roster is explicitly confirmed by the operator reviewing this migration.
-- Eligibility and existing team/workspace grants are not changed.
insert into app_private.worship_shared_roster(member_id)
select m.id from public.members m
where m.status in ('active','care')
  and m.custom_fields->>'test_account' is distinct from 'true'
  and coalesce(btrim(m.email),'') not ilike '%@merged.local'
  and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
  and app_private.has_supported_ministry(m.custom_fields)
on conflict do nothing;
insert into public.audit_logs(action,target_table,after_data,metadata)
select 'worship.shared_roster.backfill','worship_shared_roster',
  jsonb_build_object('count',count(*)),jsonb_build_object('migration','166')
from app_private.worship_shared_roster
having count(*)>0;

-- The existing guard blocks untrusted profile edits. Grant only on real admin
-- membership-field changes; remove stale grants even when a server import clears them.
create function app_private.sync_shared_worship_roster()
returns trigger language plpgsql security definer set search_path='' as $$
declare previous jsonb;
begin
  previous:=case when tg_op='UPDATE' then old.custom_fields else '{}'::jsonb end;
  if not app_private.has_supported_ministry(new.custom_fields) then
    delete from app_private.worship_shared_roster where member_id=new.id;
    if found and auth.uid() is not null
      and coalesce((app_private.worship_assignment_actor()).role in ('owner','admin'),false) then
      perform public.record_audit_log('worship.shared_roster.revoke','members',new.id,
        '{"shared":true}'::jsonb,'{"shared":false}'::jsonb,'{}'::jsonb);
    end if;
  elsif (new.custom_fields->'ministries' is distinct from previous->'ministries'
    or new.custom_fields->'ministry_1' is distinct from previous->'ministry_1'
    or new.custom_fields->'ministry_2' is distinct from previous->'ministry_2')
    and auth.uid() is not null
    and coalesce((app_private.worship_assignment_actor()).role in ('owner','admin'),false)
    and new.custom_fields->>'test_account' is distinct from 'true'
    and coalesce(btrim(new.email),'') not ilike '%@merged.local' then
    insert into app_private.worship_shared_roster(member_id) values(new.id) on conflict do nothing;
    if found then
      perform public.record_audit_log('worship.shared_roster.grant','members',new.id,
        '{"shared":false}'::jsonb,'{"shared":true}'::jsonb,'{}'::jsonb);
    end if;
  end if;
  return new;
end $$;
revoke all on function app_private.sync_shared_worship_roster() from public,anon,authenticated,service_role;
create trigger sync_shared_worship_roster
after insert or update of custom_fields on public.members
for each row execute function app_private.sync_shared_worship_roster();

create or replace function public.my_worship_access() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor public.members:=app_private.worship_assignment_actor();
begin
  if actor.id is null then raise exception 'forbidden' using errcode='42501'; end if;
  return jsonb_build_object('teams',public.worship_team_assignments(),
    'shared',app_private.has_shared_worship_access(actor),
    'duties',coalesce((select jsonb_agg(to_jsonb(a) order by day,task) from app_private.active_worship_duties(actor) a),'[]'));
end $$;
revoke all on function public.my_worship_access() from public,anon,authenticated,service_role;
grant execute on function public.my_worship_access() to authenticated;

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
  -- Only the narrow, private shared-read calls may use this scope.
  -- Existing public team and editor paths remain unchanged.
  if p_team='shared' then
    if not app_private.has_shared_worship_access(actor) or p_step is not null
      or p_materials is not null or p_history then
      raise exception 'forbidden' using errcode='42501';
    end if;
    if p_day is distinct from current_sunday then raise exception 'week_locked'; end if;
    p_team:=null;
    editor:=false;
    import_allowed:=false;
  elsif p_team is null and not editor then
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

-- Status-only projection; never return notes, identities, drafts, hashes or URLs.
create function public.read_shared_worship_dashboard()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  day date:=app_private.duty_sunday();
  w jsonb:=app_private.worship_week_for_viewer(day,p_team=>'shared');
  confirmed boolean:=coalesce((w->>'advertisementsConfirmed')::boolean,
    w#>>'{materials,digest}' is not null and not coalesce((w#>>'{materials,sheetError}')::boolean,false)
    and w#>>'{tasks,ads,state}'='done' and w#>>'{tasks,ads,basis}'=w#>>'{materials,digest}',false);
  progress jsonb;
begin
  select jsonb_object_agg(k,case
    when k='ads' then case when confirmed then 'done' else 'review' end
    when k='music' then case when w#>>'{tasks,music,basis}' ~ '^native-music:[1-9][0-9]*$'
      then coalesce(w#>>'{tasks,music,state}','todo') else 'todo' end
    when k='bulletin' then case w->>'bulletin' when 'published' then 'done' when 'draft' then 'review' else 'todo' end
    when w#>>array['tasks',k,'state']='done' and (
      w#>>array['tasks',k,'basis'] is distinct from w#>>array['basis',k]
      or (k='script' and w#>>'{materials,digest}' is not null and not confirmed)
      or (k in ('sermonSlides','adSlides') and (
        coalesce((w#>>'{materials,driveError}')::boolean,false)
        or w#>>array['materials',case when k='sermonSlides' then 'sermonZip' else 'adsZip' end] is null
        or (k='adSlides' and not confirmed)))) then 'review'
    else coalesce(w#>>array['tasks',k,'state'],'todo') end)
  into progress from unnest(array['sermon','music','ads','sermonSlides','adSlides','bulletin','script']) k;
  return jsonb_build_object('day',day,'progress',progress);
end $$;
revoke all on function public.read_shared_worship_dashboard() from public,anon,authenticated,service_role;
grant execute on function public.read_shared_worship_dashboard() to authenticated;

create or replace function app_private.read_worship_cue_materials(p_day date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.members := app_private.worship_assignment_actor();
  grants text[] := coalesce(public.my_individual_permissions(),'{}');
  teams text[];
  scope text;
  w jsonb;
  issue jsonb;
  draft boolean;
  lineup jsonb;
  announcements jsonb;
  piano_slots jsonb;
  can_ads boolean;
  can_music boolean;
  digest text;
  song_titles jsonb;
  pastor jsonb;
  host_name text;
  prayer text;
begin
  if auth.uid() is null or actor.id is null then raise exception 'forbidden' using errcode='42501'; end if;
  select array(select a.team from app_private.worship_team_assignments a where a.member_id=actor.id) into teams;
  if actor.role not in ('owner','admin','leader') and not (grants && array['sermons','bulletin','publish','sheetSync','ministryLead']) then
    if 'service'=any(teams) then scope:='service';
    elsif 'music'=any(teams) then scope:='music';
    elsif app_private.has_shared_worship_access(actor) then scope:='shared';
    else raise exception 'forbidden' using errcode='42501'; end if;
  end if;
  -- Reuse the board's account, assignment and Seattle week gates. Do not return the board payload.
  w:=app_private.worship_week_for_viewer(p_day,p_team=>scope);
  can_ads:='read'=any(app_private.announcement_permissions(actor));
  can_music:=actor.role in ('owner','admin') or 'ministryLead'=any(grants) or teams && array['service','music'] or scope='shared';
  select case when scope is distinct from 'shared' and (w->>'canBulletin')::boolean then coalesce(b.draft_content,b.content)
      when b.published then b.content end,
    (w->>'canBulletin')::boolean and b.draft_content is not null and b.draft_content is distinct from b.content
    into issue,draft from public.bulletin b where b.event_date=p_day;
  if issue#>>'{sections,0,visible}'='true' then
    select jsonb_agg(jsonb_build_object('title',r->>'title','person',r->>'person','body',r->>'body') order by i)
      into lineup from jsonb_array_elements(issue#>'{sections,0,rows}') with ordinality a(r,i)
      where regexp_replace(r->>'title','[[:space:]]','','g') in
        ('환영및광고','예배시작광고','인도','사회','경배와찬양','찬양과경배','찬양','기도','대표기도',
         '성경봉독','말씀','설교','결단찬양','축도','파송찬양','예배후광고');
  end if;
  if actor.role in ('owner','admin') or 'bulletin'=any(grants) then
    select r.names[1+((p_day-r.start_date)/7)%cardinality(r.names)] into prayer
      from public.bulletin_prayer_roster r where r.start_date<=p_day and cardinality(r.names)>0;
  end if;
  if actor.role in ('owner','admin') then
    select m.name into host_name from app_private.worship_duties d join public.members m on m.id=d.member_id
      where d.step='script' and d.sunday=p_day and d.account=m.auth_user_id and app_private.duty_account(m);
  end if;
  if scope is distinct from 'shared' and ((w->>'canSermon')::boolean or (w->>'canBulletin')::boolean) then
    select jsonb_build_object('title',s.data->>'title','passage',s.data->>'passage','preacher',s.data->>'preacher')
      into pastor from public.sermon_materials s where s.state='ready' and s.data->>'date'=to_char(p_day,'YYYY-MM-DD')
      order by s.updated_at desc,s.id limit 1;
  end if;
  if can_music then
    select case when p.ready then (select jsonb_agg(song->>'title' order by pos)
      from jsonb_array_elements(p.songs) with ordinality a(song,pos)) else '[]'::jsonb end
      into song_titles from app_private.worship_music_plans p where p.sunday=p_day;
  end if;
  if can_ads and (w#>>'{tasks,ads,state}')='done'
    and w#>>'{tasks,ads,basis}'=w#>>'{materials,digest}'
    and not ((w->'materials') ?| array['sheetError','sheetPending']) then
    digest:=w#>>'{materials,digest}';
    select jsonb_agg(jsonb_build_object('phase',r->>'phase','title',r->>'title','body',r->>'body','url',r->>'url',
        'piano',r->'piano','playback',r->'playback') order by i)
      into announcements from app_private.announcement_weeks a,
        lateral jsonb_array_elements(a.rows) with ordinality e(r,i)
      where a.sunday=p_day and a.digest=w#>>'{materials,digest}';
  elsif not can_ads and 'music'=any(teams) then
    -- Music-only readers never receive ad content, links, counts or playback cues.
    -- Number the entire confirmed phase before selecting just the piano slots.
    select jsonb_agg(jsonb_build_object('phase',phase,'number',position_in_phase) order by i)
    into piano_slots from (
      select r->>'phase' as phase, row_number() over(partition by r->>'phase' order by i) as position_in_phase,
        i, r->'piano' as piano
      from app_private.announcement_weeks a
      join app_private.worship_tasks t on t.sunday=a.sunday and t.step='ads' and t.state='done' and t.basis=a.digest
      join app_private.worship_materials m on m.sunday=a.sunday and m.snapshot->>'digest'=a.digest
      cross join lateral jsonb_array_elements(a.rows) with ordinality e(r,i)
      where a.sunday=p_day and a.digest is not null and not (m.snapshot ?| array['sheetError','sheetPending'])
    ) slots where piano='true'::jsonb;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('day',p_day,'current',app_private.duty_sunday(),
    'early',case when scope='shared' then false else (w->>'nextOpen')::boolean end,
    'team',nullif(scope,'shared'),'shared',case when scope='shared' then true end,'time',issue->>'time','draft',draft,'order',lineup,
    'publishedOnly',coalesce(scope='shared',false) or not ((w->>'canSermon')::boolean or (w->>'canBulletin')::boolean),
    'prayer',prayer,'host',case when scope is distinct from 'shared' then coalesce(host_name,nullif(w#>>'{tasks,script,assignee}','')) end,
    'sermon',pastor,'songs',song_titles,'canAds',can_ads,'ads',announcements,'pianoSlots',piano_slots,
    'legacyDigest',case when (w->>'canImport')::boolean and not coalesce((w#>>'{materials,managedAds}')::boolean,false)
      and not exists(select from app_private.announcement_weeks a where a.sunday=p_day) then digest end,
    'hasClosing',case when scope='shared' then exists(
      select from app_private.announcement_weeks a
      join app_private.worship_tasks t on t.sunday=a.sunday and t.step='ads' and t.state='done' and t.basis=a.digest
      join app_private.worship_materials m on m.sunday=a.sunday and m.snapshot->>'digest'=a.digest
      cross join lateral jsonb_array_elements(a.rows) r
      where a.sunday=p_day and a.digest is not null and not (m.snapshot ?| array['sheetError','sheetPending'])
        and r->>'phase'='end') end,
    'script',case when scope is null then (w#>>'{tasks,script,published}') is not null end,
    'slides',case when scope is distinct from 'music' and scope is distinct from 'shared' then
      (select jsonb_object_agg(k,coalesce(w#>>array['tasks',k,'state']='done'
        and (w#>>array['tasks',k,'basis'])=(w#>>array['basis',k])
        and not coalesce((w#>>'{materials,driveError}')::boolean,false),false))
       from unnest(array['sermonSlides','adSlides']) k) end));
end $$;
revoke all on function app_private.read_worship_cue_materials(date) from public,anon,authenticated,service_role;
