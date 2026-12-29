-- 129 moved the transition implementation to app_private. Keep its public recovery wrapper intact.
-- A welcome member can be a group's leader without changing their protected account role.
-- Draft rows may still lack a group or leader. Applying requires complete, explicit decisions.
create or replace function app_private.manage_group_year(p_year int,p_revision uuid,p_basis text,p_operation text,
  p_rows jsonb default null,p_confirm text default null,p_names text[] default null) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='5s' as $$
declare manager public.member_role:=app_private.year_manager();
  plan app_private.group_year_plan; live jsonb; new_groups jsonb;
begin
  select * into strict plan from app_private.group_year_plan for update;
  if p_year is distinct from plan.active_year+1 or p_revision is distinct from plan.revision then
    raise exception 'stale' using errcode='40001';
  end if;
  if p_operation='activate' then
    -- Block concurrent inserts, movements, renames and role changes until commit.
    lock table public.groups,public.members in share row exclusive mode;
    manager:=app_private.year_manager();
  end if;
  live:=app_private.year_roster();
  if p_basis is distinct from md5(live::text) then raise exception 'stale' using errcode='40001'; end if;
  if p_operation='save' then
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
    update app_private.group_year_plan set draft=p_rows,names=p_names,basis=p_basis,revision=gen_random_uuid(),saved_at=now();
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
    update app_private.group_year_plan set active_year=p_year,draft=null,names=null,basis=null,revision=gen_random_uuid(),saved_at=null;
  else raise exception 'invalid' using errcode='22023';
  end if;
  perform public.record_audit_log('groups.year.'||p_operation,'groups',null,null,null,
    jsonb_build_object('year',p_year,'revision',plan.revision,'count',jsonb_array_length(coalesce(p_rows,plan.draft))));
  return public.read_group_year();
end $$;
revoke all on function app_private.manage_group_year(int,uuid,text,text,jsonb,text,text[]) from public,anon,authenticated,service_role;
