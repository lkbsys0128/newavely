-- Newavely migration 150: 150_group_year_transition_guard.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 150';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 150) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 150';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 150) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 150';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 150';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '150_' or m.version = '150'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 150: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 150';
  end if;
end $newavely_once$;

-- Guard each year-plan write without changing the permissions introduced in 149.
do $require_editor$
begin
  if pg_catalog.to_regprocedure('app_private.year_editor()') is null then
    raise exception 'Apply 149_staff_group_year_drafts before 150';
  end if;
end $require_editor$;

create or replace function app_private.manage_group_year(p_year int,p_revision uuid,p_basis text,p_operation text,
  p_rows jsonb default null,p_confirm text default null,p_names text[] default null) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='5s' as $$
declare manager public.member_role:=case when p_operation='save' then app_private.year_editor() else app_private.year_manager() end;
  plan app_private.group_year_plan; live jsonb; new_groups jsonb;
begin
  select * into strict plan from app_private.group_year_plan for update;
  if p_year is distinct from plan.active_year+1 or p_revision is distinct from plan.revision then
    raise exception 'stale' using errcode='40001';
  end if;
  if p_operation='activate' then
    -- Block concurrent inserts, movements, renames and role changes until commit.
    lock table public.groups,public.members in share row exclusive mode;
    manager:=case when p_operation='save' then app_private.year_editor() else app_private.year_manager() end;
  end if;
  live:=app_private.year_roster();
  if p_basis is distinct from md5(live::text) then raise exception 'stale' using errcode='40001'; end if;
  if p_operation='save' then
    manager:=app_private.year_editor();
    if p_names is null or cardinality(p_names)>100 or coalesce(array_ndims(p_names),1)<>1
      or exists(select from unnest(p_names) n where n is null or length(n) not between 1 and 60 or n<>btrim(n)
        or n ~ '[[:cntrl:]]' or lower(regexp_replace(n,'[[:space:]]','','g')) in ('','미배정','보류','#hold')
        or regexp_replace(n,'[[:space:]]','','g') like '%공동체리더%')
      or (select count(distinct lower(regexp_replace(n,'[[:space:]]','','g'))) from unnest(p_names) n)<>cardinality(p_names)
      or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)>1500
      or octet_length(p_rows::text)>400000 or exists (
        select from jsonb_array_elements(p_rows) item
        where jsonb_typeof(item->'id') is distinct from 'string' or jsonb_typeof(item->'group') is distinct from 'string'
          or item->>'duty' is null or item->>'duty' not in ('member','staff','assistant','hold')
          or item - 'id' - 'group' - 'duty' <> '{}'::jsonb
          or (item->>'group'<>'' and not (item->>'group'=any(p_names)))
          or not exists(select from jsonb_array_elements(live->'members') m where m->>'id'=item->>'id'))
      or (select count(distinct item->>'id') from jsonb_array_elements(p_rows) item)<>jsonb_array_length(p_rows)
    then raise exception 'invalid' using errcode='22023'; end if;
    update app_private.group_year_plan set draft=p_rows,names=p_names,basis=p_basis,revision=gen_random_uuid(),saved_at=now()
      where singleton = true and revision = p_revision;
  elsif p_operation='activate' and p_rows is null and p_confirm=p_year::text then
    if plan.basis is distinct from p_basis or plan.draft is null then raise exception 'stale' using errcode='40001'; end if;
    if manager<>'owner' and exists(select from public.members m join public.groups g on m.group_id=g.id
      where g.archived_year is null and g.name not like '%공동체 리더%' and m.role='owner') then
      raise exception 'owner required' using errcode='42501';
    end if;
    if exists(select from public.members where custom_fields->>'role_lab'='true') then
      raise exception 'lab protected' using errcode='42501';
    end if;
    if jsonb_array_length(plan.draft)<>jsonb_array_length(live->'members')
      or cardinality(plan.names)=0 or exists(select from unnest(plan.names) n where
         (select count(*) from jsonb_array_elements(plan.draft) item where item->>'group'=n and item->>'duty'='staff')<>1)
      or exists (
        select from jsonb_to_recordset(plan.draft) a(id uuid,"group" text,duty text)
        join public.members m on m.id=a.id
        where (a."group"='')<>(a.duty='hold') or (a."group"<>'' and btrim(a."group")='')
          or (a.duty in ('staff','assistant') and m.status='new')
          or (a.duty='assistant' and m.role in ('owner','admin','leader','welcome'))
          or (manager<>'owner' and m.role='owner' and a.duty<>'hold'))
    then raise exception 'invalid' using errcode='22023'; end if;

    perform app_private.capture_group_year(plan.active_year,live,true);
    update public.groups set archived_year=plan.active_year,leader_member_id=null,updated_at=now()
      where archived_year is null and name not like '%공동체 리더%';
    with added as (
      insert into public.groups(name,leader_member_id,target_size)
        select a."group",a.id,coalesce((select (g->>'capacity')::int from jsonb_array_elements(live->'groups') g
          where g->>'name'=a."group" limit 1),12)
        from jsonb_to_recordset(plan.draft) a(id uuid,"group" text,duty text) where a.duty='staff'
        returning id,name
    ) select jsonb_object_agg(name,id) into new_groups from added;

    -- Detach excluded records without changing their role/status. Run existing privacy triggers.
    update public.members m set group_id=null,updated_at=now()
      from public.groups g where m.group_id=g.id and g.archived_year=plan.active_year
      and not exists(select from jsonb_array_elements(plan.draft) a where a->>'id'=m.id::text);
    update public.members m set group_id=(new_groups->>a."group")::uuid,
      role=case when m.role in ('owner','admin','leader','welcome') then m.role
        when a.duty='hold' then 'member'::public.member_role else a.duty::public.member_role end,
      updated_at=now()
      from jsonb_to_recordset(plan.draft) a(id uuid,"group" text,duty text)
      where m.id=a.id and (a.duty<>'hold' or m.group_id is not null or m.role in ('staff','assistant'));
    -- A whole-year reassignment is not a new arrival.
    delete from app_private.inbox_arrivals where group_id in
      (select value::uuid from jsonb_each_text(new_groups));
    update app_private.group_year_plan set active_year=p_year,draft=null,names=null,basis=null,revision=gen_random_uuid(),saved_at=null
      where singleton = true and active_year=plan.active_year and revision=p_revision;
    if not found then raise exception 'stale' using errcode='40001'; end if;
  else raise exception 'invalid' using errcode='22023';
  end if;
  perform public.record_audit_log('groups.year.'||p_operation,'groups',null,null,null,
    jsonb_build_object('year',p_year,'revision',plan.revision,'count',jsonb_array_length(coalesce(p_rows,plan.draft))));
  return public.read_group_year();
end $$;
revoke all on function app_private.manage_group_year(int,uuid,text,text,jsonb,text,text[]) from public,anon,authenticated,service_role;

create or replace function public.manage_group_year(p_year int,p_revision uuid,p_basis text,p_operation text,
  p_rows jsonb default null,p_confirm text default null,p_names text[] default null) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='5s' as $$
declare plan app_private.group_year_plan; prior jsonb; closing uuid; live jsonb; activated_revision uuid;
begin
  if p_operation='save' then
    perform app_private.year_editor();
  else
    perform app_private.year_manager();
  end if;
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
  -- Activation rotates the revision; only attach recovery to that exact result.
  activated_revision:=(app_private.manage_group_year(p_year,p_revision,p_basis,p_operation,p_rows,p_confirm,p_names)->>'revision')::uuid;
  select id into closing from app_private.group_year_history
    where season=plan.active_year and final and reversed_at is null and not before_restore;
  update app_private.group_year_plan set recovery=case when closing is not null then jsonb_build_object(
    'archive',closing,'people',prior,'draft',plan.draft,'names',plan.names,'before',plan.basis,
    'excluded',live->'excluded','after',app_private.group_restore_basis(prior,app_private.year_roster())) end
    where singleton = true and active_year=p_year and revision=activated_revision;
  if not found then raise exception 'stale' using errcode='40001'; end if;
  return public.read_group_year();
end $$;
revoke all on function public.manage_group_year(int,uuid,text,text,jsonb,text,text[]) from public,anon,authenticated,service_role;
grant execute on function public.manage_group_year(int,uuid,text,text,jsonb,text,text[]) to authenticated;

create or replace function public.restore_group_year(p_archive uuid,p_revision uuid,p_confirm text) returns jsonb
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
    basis=plan.recovery->>'before',recovery=null
    where singleton = true and active_year=plan.active_year and revision=p_revision;
  if not found then raise exception 'stale' using errcode='40001'; end if;
  perform public.record_audit_log('groups.year.restore','groups',null,null,null,
    jsonb_build_object('from',plan.active_year,'to',target,'archive',p_archive,'groups',restored));
  return public.read_group_year();
end $$;
revoke all on function public.restore_group_year(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.restore_group_year(uuid,uuid,text) to authenticated;
