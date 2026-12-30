-- Newavely migration 139: 139_revise_group_year.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 139';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 139) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 139';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 139) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 139';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 139';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '139_' or m.version = '139'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 139: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 139';
  end if;
end $newavely_once$;

-- Revise the live roster without rotating the year, copying groups or consuming a future draft.
create function public.revise_group_year(p_year int,p_revision uuid,p_basis text,p_confirm text,
  p_groups jsonb,p_rows jsonb) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='5s' as $$
declare
  plan app_private.group_year_plan;
  manager public.member_role;
  live jsonb;
  targets jsonb;
  changed int;
begin
  perform app_private.year_manager();
  select * into strict plan from app_private.group_year_plan where singleton for update;
  lock table public.groups,public.members in share row exclusive mode;
  manager:=app_private.year_manager();
  if exists(select from public.members where custom_fields->>'role_lab'='true') then
    raise exception 'lab protected' using errcode='42501';
  end if;
  live:=app_private.year_roster();
  if p_year is distinct from plan.active_year or p_revision is distinct from plan.revision
    or p_basis is distinct from md5(live::text) then
    raise exception 'stale' using errcode='40001';
  end if;
  if p_confirm is distinct from plan.active_year::text
    or jsonb_typeof(p_groups) is distinct from 'array' or jsonb_typeof(p_rows) is distinct from 'array'
    or jsonb_array_length(p_groups) not between 1 and 100 or jsonb_array_length(p_rows)>1500
    or octet_length(p_rows::text)>400000 or octet_length(p_groups::text)>50000
    or jsonb_array_length(p_rows)<>jsonb_array_length(live->'members') then
    raise exception 'invalid' using errcode='22023';
  end if;

  -- Existing IDs must be active and unique. Only the server allocates new IDs.
  if exists (select from jsonb_array_elements(p_groups) g
    where jsonb_typeof(g->'name') is distinct from 'string' or not (g ? 'id')
      or jsonb_typeof(g->'id') not in ('null','string') or g-'name'-'id'<>'{}'::jsonb
      or length(g->>'name') not between 1 and 60 or g->>'name'<>btrim(g->>'name')
      or g->>'name' ~ '[[:cntrl:]]'
      or lower(regexp_replace(g->>'name','[[:space:]]','','g')) in ('','미배정','보류','#hold')
      or regexp_replace(g->>'name','[[:space:]]','','g') like '%공동체리더%'
      or (g->>'id' is not null and not exists(select from jsonb_array_elements(live->'groups') x where x->>'id'=g->>'id')))
    or exists(select from jsonb_array_elements(p_groups) g where g->>'id' is not null group by g->>'id' having count(*)>1)
    or (select count(distinct lower(regexp_replace(g->>'name','[[:space:]]','','g')))
      from jsonb_array_elements(p_groups) g)<>jsonb_array_length(p_groups)
    or exists(select from jsonb_array_elements(p_rows) a
      where jsonb_typeof(a->'id') is distinct from 'string' or jsonb_typeof(a->'group') is distinct from 'string'
        or a-'id'-'group'-'duty'<>'{}'::jsonb or a->>'duty' is null or a->>'duty' not in ('staff','assistant','member','hold')
        or (a->>'group'='')<>(a->>'duty'='hold')
        or (a->>'group'<>'' and not exists(select from jsonb_array_elements(p_groups) g where g->>'name'=a->>'group')))
    or (select count(distinct a.id) from jsonb_to_recordset(p_rows) a(id uuid)
      join jsonb_to_recordset(live->'members') m(id uuid) using(id))<>jsonb_array_length(p_rows)
    or exists(select from jsonb_to_recordset(p_rows) a(id uuid,duty text) join public.members m on m.id=a.id
      where (a.duty in ('staff','assistant') and m.status='new')
        or (a.duty='assistant' and m.role in ('owner','admin','leader','welcome'))) then
    raise exception 'invalid' using errcode='22023';
  end if;
  select jsonb_object_agg(g.name,coalesce(g.id,gen_random_uuid())) into targets
    from jsonb_to_recordset(p_groups) g(id uuid,name text);
  if exists(select from jsonb_object_keys(targets) n where
    (select count(*) from jsonb_array_elements(p_rows) a where a->>'group'=n and a->>'duty'='staff')<>1) then
    raise exception 'invalid leader' using errcode='22023';
  end if;
  if manager<>'owner' and exists(
    select from jsonb_to_recordset(p_rows) a(id uuid,"group" text,duty text)
      join public.members m on m.id=a.id left join public.groups g on g.id=m.group_id
    where m.role='owner' and (m.group_id is distinct from (targets->>a."group")::uuid
      or coalesce(g.leader_member_id=m.id,false)<>(a.duty='staff'))) then
    raise exception 'owner required' using errcode='42501';
  end if;

  -- Never silently detach excluded accounts or replace an excluded leader.
  if exists(select from jsonb_to_recordset(live->'groups') g(id uuid,"leaderId" uuid)
    join public.members m on m.id=g."leaderId" or (m.group_id=g.id and not exists(
      select from jsonb_each_text(targets) t where t.value=m.group_id::text))
    where not exists(select from jsonb_to_recordset(p_rows) a(id uuid) where a.id=m.id)) then
    raise exception 'excluded members' using errcode='22023';
  end if;

  update public.groups g set archived_year=p_year,leader_member_id=null,updated_at=now()
    where g.id in (select id from jsonb_to_recordset(live->'groups') x(id uuid))
      and not exists(select from jsonb_each_text(targets) t where t.value=g.id::text);
  insert into public.groups as g(id,name,leader_member_id,target_size)
    select (targets->>a."group")::uuid,a."group",a.id,12
    from jsonb_to_recordset(p_rows) a(id uuid,"group" text,duty text) where duty='staff'
    on conflict(id) do update set name=excluded.name,leader_member_id=excluded.leader_member_id,updated_at=now()
    where (g.name,g.leader_member_id) is distinct from (excluded.name,excluded.leader_member_id);

  with assignments as (
    select m.id,(targets->>a."group")::uuid gid,
      case when m.role in ('owner','admin','leader','welcome') then m.role
           when a.duty='hold' then 'member'::public.member_role else a.duty::public.member_role end as next_role
    from jsonb_to_recordset(p_rows) a(id uuid,"group" text,duty text) join public.members m on m.id=a.id
  )
  update public.members m set group_id=a.gid,role=a.next_role,updated_at=now()
    from assignments a where m.id=a.id and (m.group_id,m.role) is distinct from (a.gid,a.next_role);
  get diagnostics changed=row_count;
  update app_private.group_year_plan set revision=gen_random_uuid() where singleton and revision=p_revision;
  perform public.record_audit_log('groups.year.revise','groups',null,null,null,
    jsonb_build_object('year',p_year,'revision',p_revision,'changed',changed,'groups',jsonb_array_length(p_groups)));
  return public.read_group_year();
end $$;
revoke all on function public.revise_group_year(int,uuid,text,text,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.revise_group_year(int,uuid,text,text,jsonb,jsonb) to authenticated;
