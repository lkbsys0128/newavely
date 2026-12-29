-- One recovery point per active plan. Old snapshots have no complete assignment backup.
alter table app_private.group_year_plan add column recovery jsonb;
alter table app_private.group_year_history
  drop constraint group_year_history_season_final_key,
  add column reversed_at timestamptz,
  add column before_restore boolean not null default false;
-- Keep every attempt. Only the latest unreversed closing can be a restore target.
create unique index group_year_current_closing on app_private.group_year_history(season,final)
  where reversed_at is null and not before_restore;

-- Detect a changed account, role or group even for excluded and formerly unassigned people.
-- Only the digest, not account identifiers, is kept on the recovery point.
create function app_private.group_restore_basis(prior jsonb, live jsonb) returns text
language sql stable set search_path='' as $$
  select md5(jsonb_build_array(live,
    (select jsonb_agg(jsonb_build_array(m.id,m.group_id,m.role,m.status,m.auth_user_id,
       m.custom_fields->>'test_account',m.custom_fields->>'role_lab',coalesce(m.email,'') ilike '%@merged.local',
       exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)) order by m.id)
      from public.members m where m.id in (select (a->>'id')::uuid from jsonb_array_elements(prior) a)
        or m.group_id in (select (g->>'id')::uuid from jsonb_array_elements(live->'groups') g)))::text)
$$;
revoke all on function app_private.group_restore_basis(jsonb,jsonb) from public,anon,authenticated,service_role;

-- Recovery data stays private. Only owners see the target, conflict state and access changes.
create or replace function public.read_group_year(p_archive uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare manager public.member_role:=app_private.year_manager();
  plan app_private.group_year_plan; live jsonb; fingerprint text; info jsonb; prior jsonb;
begin
  if p_archive is not null then
    return (select roster from app_private.group_year_history where id=p_archive);
  end if;
  select * into strict plan from app_private.group_year_plan;
  live:=app_private.year_roster();
  fingerprint:=md5(live::text);
  if manager='owner' and plan.recovery is not null then
    prior:=plan.recovery->'people';
    info:=jsonb_build_object('archive',plan.recovery->'archive','excluded',plan.recovery->'excluded',
      'blocked',case when plan.draft is not null then 'draft'
        when plan.recovery->>'after' is distinct from app_private.group_restore_basis(prior,live) then 'changed' end,
      'unassigned',(select count(*) from jsonb_array_elements(prior) a where a->>'group_id' is null),
      'changes',coalesce((select jsonb_agg(jsonb_build_object('name',m.name,'from',m.role,'to',a.role) order by m.name,m.id)
        from jsonb_to_recordset(prior) a(id uuid,role public.member_role)
        join public.members m on a.id=m.id where m.role<>a.role and m.role in ('staff','assistant','member')
          and a.role in ('staff','assistant','member')),'[]'));
  end if;
  return live || jsonb_build_object('year',plan.active_year,'revision',plan.revision,'basis',fingerprint,
    'draft',plan.draft,'names',plan.names,'savedAt',plan.saved_at,'stale',coalesce(plan.basis<>fingerprint,false),
    'restore',info,'owner',manager='owner','archives',coalesce((select jsonb_agg(jsonb_build_object(
      'id',id,'year',season,'date',captured_at,'final',final,'beforeRestore',before_restore,'reversed',reversed_at is not null)
      order by captured_at desc,id) from app_private.group_year_history),'[]'));
end $$;
revoke all on function public.read_group_year(uuid) from public,anon,authenticated,service_role;
grant execute on function public.read_group_year(uuid) to authenticated;

-- Wrap 127 without copying the activation rules. The old implementation cannot be called directly.
alter function public.manage_group_year(int,uuid,text,text,jsonb,text,text[]) set schema app_private;
revoke all on function app_private.manage_group_year(int,uuid,text,text,jsonb,text,text[]) from public,anon,authenticated,service_role;

create function public.manage_group_year(p_year int,p_revision uuid,p_basis text,p_operation text,
  p_rows jsonb default null,p_confirm text default null,p_names text[] default null) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='5s' as $$
declare plan app_private.group_year_plan; prior jsonb; closing uuid; live jsonb;
begin
  perform app_private.year_manager();
  if p_operation is distinct from 'activate' then
    return app_private.manage_group_year(p_year,p_revision,p_basis,p_operation,p_rows,p_confirm,p_names);
  end if;
  select * into strict plan from app_private.group_year_plan for update;
  lock table public.groups,public.members in share row exclusive mode;
  live:=app_private.year_roster();
  select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'group_id',m.group_id,'role',m.role) order by m.id),'[]')
    into prior from public.members m
    where m.group_id in (select (g->>'id')::uuid from jsonb_array_elements(live->'groups') g)
       or m.id in (select (r->>'id')::uuid from jsonb_array_elements(plan.draft) r);
  perform app_private.manage_group_year(p_year,p_revision,p_basis,p_operation,p_rows,p_confirm,p_names);
  select id into closing from app_private.group_year_history
    where season=plan.active_year and final and reversed_at is null and not before_restore;
  update app_private.group_year_plan set recovery=case when closing is not null then jsonb_build_object(
    'archive',closing,'people',prior,'draft',plan.draft,'names',plan.names,'before',plan.basis,
    'excluded',live->'excluded','after',app_private.group_restore_basis(prior,app_private.year_roster())) end;
  return public.read_group_year();
end $$;
revoke all on function public.manage_group_year(int,uuid,text,text,jsonb,text,text[]) from public,anon,authenticated,service_role;
grant execute on function public.manage_group_year(int,uuid,text,text,jsonb,text,text[]) to authenticated;

-- No client-supplied assignments. Consume the exact recovery point once, in one transaction.
create function public.restore_group_year(p_archive uuid,p_revision uuid,p_confirm text) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='5s' as $$
declare plan app_private.group_year_plan; snapshot app_private.group_year_history;
  live jsonb; prior jsonb; target int; restored int;
begin
  if app_private.year_manager()<>'owner' then raise exception 'owner required' using errcode='42501'; end if;
  select * into strict plan from app_private.group_year_plan for update;
  target:=plan.active_year-1;
  if plan.recovery is null or plan.draft is not null or p_revision is distinct from plan.revision
    or p_archive is distinct from (plan.recovery->>'archive')::uuid then
    raise exception 'stale' using errcode='40001';
  end if;
  if p_confirm is distinct from target::text then raise exception 'invalid' using errcode='22023'; end if;
  lock table public.groups,public.members in share row exclusive mode;
  if app_private.year_manager()<>'owner' or exists(select from public.members where custom_fields->>'role_lab'='true')
    then raise exception 'forbidden' using errcode='42501'; end if;
  live:=app_private.year_roster();
  prior:=plan.recovery->'people';
  select * into snapshot from app_private.group_year_history
    where id=p_archive and season=target and final and not before_restore and reversed_at is null for update;
  if not found or plan.recovery->>'after' is distinct from app_private.group_restore_basis(prior,live)
    then raise exception 'stale' using errcode='40001'; end if;

  perform app_private.capture_group_year(plan.active_year,live,true);
  update app_private.group_year_history set before_restore=true
    where season=plan.active_year and final and reversed_at is null and not before_restore;
  update public.groups set archived_year=plan.active_year,leader_member_id=null,updated_at=now()
    where id in (select (g->>'id')::uuid from jsonb_array_elements(live->'groups') g);
  update public.groups g set archived_year=null,leader_member_id=s."leaderId",updated_at=now()
    from jsonb_to_recordset(snapshot.roster->'groups') s(id uuid,"leaderId" uuid)
    where g.id=s.id and g.archived_year=target;
  get diagnostics restored=row_count;
  if restored<>jsonb_array_length(snapshot.roster->'groups') then raise exception 'stale' using errcode='40001'; end if;

  -- Run normal privacy and session triggers. Never re-open old consent or check-ins.
  update public.members m set group_id=a.group_id,updated_at=now(),
    role=case when m.role in ('staff','assistant','member') and a.role in ('staff','assistant','member')
      then a.role else m.role end
    from jsonb_to_recordset(prior) a(id uuid,group_id uuid,role public.member_role)
    where m.id=a.id and (m.group_id,m.role) is distinct from (a.group_id,a.role);
  delete from app_private.inbox_arrivals where group_id in
    (select (g->>'id')::uuid from jsonb_array_elements(snapshot.roster->'groups') g);
  if md5(app_private.year_roster()::text) is distinct from plan.recovery->>'before'
    then raise exception 'stale' using errcode='40001'; end if;

  update app_private.group_year_history set reversed_at=now() where id=p_archive;
  update app_private.group_year_plan set active_year=target,revision=gen_random_uuid(),saved_at=now(),
    draft=plan.recovery->'draft',names=array(select jsonb_array_elements_text(plan.recovery->'names')),
    basis=plan.recovery->>'before',recovery=null;
  perform public.record_audit_log('groups.year.restore','groups',null,null,null,
    jsonb_build_object('from',plan.active_year,'to',target,'archive',p_archive,'groups',restored));
  return public.read_group_year();
end $$;
revoke all on function public.restore_group_year(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.restore_group_year(uuid,uuid,text) to authenticated;
