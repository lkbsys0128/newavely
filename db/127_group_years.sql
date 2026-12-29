-- Keep original IDs for gatherings and private prayers. No in-place recycling of groups.
alter table public.groups add column archived_year integer;
create policy active_groups_only on public.groups as restrictive for all to authenticated
  using (archived_year is null) with check (archived_year is null);

create or replace function public.get_public_dashboard_groups()
returns table(id uuid,name text,leader_member_id uuid,leader_name text)
language sql stable security definer set search_path='' as $$
  select g.id,g.name,g.leader_member_id,coalesce(l.name,'미배정')
  from public.groups g left join public.members l on l.id=g.leader_member_id
  where public.is_registered_member() and g.archived_year is null order by g.name
$$;
revoke all on function public.get_public_dashboard_groups() from public,anon,authenticated,service_role;
grant execute on function public.get_public_dashboard_groups() to authenticated;

-- A stale form or privileged assignment RPC must not reconnect an archived group.
create function app_private.check_group_year() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.group_id is not null then
    perform 1 from public.groups where id=new.group_id and archived_year is null for share;
    if not found then raise exception 'obsolete group' using errcode='23503'; end if;
  end if;
  return new;
end $$;
revoke all on function app_private.check_group_year() from public,anon,authenticated,service_role;
create trigger check_group_year before insert or update of group_id on public.members
  for each row execute function app_private.check_group_year();

create table app_private.group_year_plan (
  singleton boolean primary key default true check(singleton),
  active_year int not null default 2026,
  revision uuid not null default gen_random_uuid(),
  basis text,
  draft jsonb,
  names text[],
  saved_at timestamptz
);
insert into app_private.group_year_plan default values;
create table app_private.group_year_history (
  id uuid primary key default gen_random_uuid(),
  season int not null,
  captured_at timestamptz not null default now(),
  final boolean not null,
  roster jsonb not null,
  unique(season,final)
);
alter table app_private.group_year_history enable row level security;
alter table app_private.group_year_plan enable row level security;
revoke all on app_private.group_year_history,app_private.group_year_plan from public,anon,authenticated,service_role;

-- Only the roster needed for planning. Unassigned newcomers stay in the welcome workflow.
create function app_private.year_roster() returns jsonb language sql stable set search_path='' as $$
  with live as (
    select g.id,g.name,g.leader_member_id as "leaderId",l.name as "leaderName",g.target_size as capacity
    from public.groups g left join public.members l on l.id=g.leader_member_id
    where g.archived_year is null and g.name not like '%공동체 리더%'
  ), people as (
    select m.id,m.name,m.group_id as "groupId",m.role,m.status
    from public.members m left join live g on g.id=m.group_id
    where ((g.id is not null and m.status<>'inactive') or (m.group_id is null and m.status in ('active','care')))
      and coalesce(m.email,'') not ilike '%@merged.local'
      and m.custom_fields->>'test_account' is distinct from 'true'
      and m.custom_fields->>'role_lab' is distinct from 'true'
      and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
  )
  select jsonb_build_object(
    'groups',coalesce((select jsonb_agg(g order by g.name,g.id) from live g),'[]'),
    'members',coalesce((select jsonb_agg(p order by p.name,p.id) from people p),'[]'),
    'excluded', (select count(*) from public.members m join live g on m.group_id=g.id
      where not exists(select from people p where p.id=m.id)))
$$;
revoke all on function app_private.year_roster() from public,anon,authenticated,service_role;

-- Year-end roster, not a reconstruction of membership on each meeting day.
create function app_private.capture_group_year(y int, live jsonb, closing boolean)
returns void language sql set search_path='' as $$
  with people as (
    select * from jsonb_to_recordset(live->'members') as p(id uuid,name text,"groupId" uuid,role text)
    where "groupId" is not null
  ), events as (
    select id,event_date from public.attendance_events where title='순모임'
      and event_date between make_date(y,1,1) and least(make_date(y,12,31),(now() at time zone 'America/Los_Angeles')::date)
  ), rates as (
    select p."groupId",round(100.0 * count(distinct (p.id,e.event_date)) filter(where r.status='present')
      / nullif(count(distinct p.id)*(select count(distinct event_date) from events),0)) as rate
    from people p left join public.attendance_records r on r.member_id=p.id and r.event_id in (select id from events)
    left join events e on e.id=r.event_id group by p."groupId"
  )
  insert into app_private.group_year_history(season,final,roster)
    select y,closing,jsonb_build_object(
      'groups',coalesce((select jsonb_agg(g || jsonb_build_object('rate',r.rate) order by g->>'name',g->>'id')
        from jsonb_array_elements(live->'groups') g left join rates r on r."groupId"=(g->>'id')::uuid),'[]'),
      'members',coalesce((select jsonb_agg(p order by p.name,p.id) from people p),'[]'))
    where jsonb_array_length(live->'groups')>0
$$;
revoke all on function app_private.capture_group_year(int,jsonb,boolean) from public,anon,authenticated,service_role;
-- Preserve the 2026 roster at installation. No changes to current membership.
select app_private.capture_group_year(2026,app_private.year_roster(),false);

create function app_private.year_manager() returns public.member_role
language plpgsql stable set search_path='' as $$
declare manager public.member_role;
begin
  select role into manager from public.members m where m.auth_user_id=auth.uid()
    and app_private.duty_account(m) and role in ('owner','admin')
    and m.custom_fields->>'role_lab' is distinct from 'true';
  if manager is null then raise exception 'forbidden' using errcode='42501'; end if;
  return manager;
end $$;
revoke all on function app_private.year_manager() from public,anon,authenticated,service_role;

create function public.read_group_year(p_archive uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare manager public.member_role:=app_private.year_manager();
  plan app_private.group_year_plan; live jsonb; fingerprint text;
begin
  if p_archive is not null then
    return (select roster from app_private.group_year_history where id=p_archive);
  end if;
  select * into strict plan from app_private.group_year_plan;
  live:=app_private.year_roster();
  fingerprint:=md5(live::text);
  return live || jsonb_build_object('year',plan.active_year,'revision',plan.revision,'basis',fingerprint,
    'draft',plan.draft,'names',plan.names,'savedAt',plan.saved_at,'stale',coalesce(plan.basis<>fingerprint,false),
    'owner',manager='owner','archives',coalesce((select jsonb_agg(jsonb_build_object('id',id,'year',season,
       'date',captured_at,'final',final) order by season desc,final desc) from app_private.group_year_history),'[]'));
end $$;
revoke all on function public.read_group_year(uuid) from public,anon,authenticated,service_role;
grant execute on function public.read_group_year(uuid) to authenticated;

-- Draft rows may still lack a group or leader. Applying requires complete, explicit decisions.
create function public.manage_group_year(p_year int,p_revision uuid,p_basis text,p_operation text,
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
          or (a.duty in ('staff','assistant') and (m.status='new' or m.role='welcome'))
          or (a.duty='assistant' and m.role in ('owner','admin','leader'))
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
revoke all on function public.manage_group_year(int,uuid,text,text,jsonb,text,text[]) from public,anon,authenticated,service_role;
grant execute on function public.manage_group_year(int,uuid,text,text,jsonb,text,text[]) to authenticated;
