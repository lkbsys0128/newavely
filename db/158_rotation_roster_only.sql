-- Newavely migration 158: 158_rotation_roster_only.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 158';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 158) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 158';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 158) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 158';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 158';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '158_' or m.version = '158'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 158: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 158';
  end if;
end $newavely_once$;

-- A name-only turn belongs to a member, never to a login. Access, swaps and
-- notifications continue to use rotation_people and the saved account match.
alter table app_private.rotation_seats alter column account drop not null;

create function app_private.rotation_roster_people()
returns table(member uuid,account uuid,label text,manager boolean,scope text)
language sql stable set search_path='' as $$
  select * from app_private.rotation_people()
  union all
  select m.id,null::uuid,m.name::text,false,
    case when to_regclass('role_lab_sync.applied') is null then 'app'
      else m.custom_fields->>'role_lab_run' end
  from public.members m
  where m.auth_user_id is null and m.status in ('active','care')
    and exists(select from app_private.space_policy where enabled)
    and (to_regclass('role_lab_sync.applied') is null or
      (m.custom_fields->>'role_lab'='true' and nullif(m.custom_fields->>'role_lab_run','') is not null))
$$;
revoke all on function app_private.rotation_roster_people() from public,anon,authenticated,service_role;

create or replace function public.rotation_candidates(p_kind text,p_query text) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if p_kind is null or p_kind not in ('prayer','qt') or app_private.rotation_editor(p_kind) is not true
    or coalesce(length(btrim(p_query)),0) not between 2 and 60 then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return (select coalesce(jsonb_agg(row_to_json(t)),'[]') from (
    select p.member as id,p.label as name,p.manager,p.account is null as "rosterOnly",g.name as "group"
    from app_private.rotation_roster_people() p join public.members m on m.id=p.member
    left join public.groups g on g.id=m.group_id
    where p.scope=(select scope from app_private.rotation_people() where account=auth.uid())
      and strpos(lower(p.label),lower(btrim(p_query)))>0
    order by p.label,p.member limit 15
  ) t);
end $$;
revoke all on function public.rotation_candidates(text,text) from public,anon,authenticated,service_role;
grant execute on function public.rotation_candidates(text,text) to authenticated;

create or replace function public.member_rotations(p_summary boolean default false) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  today date := (now() at time zone 'America/Los_Angeles')::date;
  actor uuid;
  viewer_manager boolean;
  r app_private.rotations;
  start_day date;
  focus_day date;
  summary jsonb;
  mine integer;
  turns jsonb;
  next_day date;
  result jsonb := '[]';
  setup jsonb := '[]';
begin
  select p.member,p.manager into actor,viewer_manager from app_private.rotation_people() p where p.account=auth.uid();
  if actor is null then raise exception 'forbidden' using errcode='42501'; end if;
  if viewer_manager and not p_summary then
    select coalesce(jsonb_agg(k),'[]') into setup from unnest(array['prayer','qt']) k
      where not exists(select from app_private.rotations a where a.kind=k);
  end if;
  for r in select a.* from app_private.rotations a join app_private.rotation_seats s using(kind)
    where s.member=actor and s.account=auth.uid() order by a.kind
  loop
    select pos into mine from app_private.rotation_seats where kind=r.kind and member=actor;
    start_day := r.starts+7*greatest(0,(today-r.starts+6)/7);
    -- Exchanges are bounded to a year. One additional cycle guarantees a next turn.
    select min(d) into next_day from (
      select start_day+7*i d from generate_series(0,52+r.size) i
      where app_private.rotation_position(r,start_day+7*i)=mine order by i limit 1
    ) days;
    -- Prayer changes after Sunday. A QT turn runs through the day before the next handoff.
    focus_day := case when r.kind='qt' and start_day>today and start_day>r.starts
      then start_day-7 else start_day end;
    select jsonb_build_object('kind',r.kind,'next',next_day,
      'upcoming',focus_day>today+(case when r.kind='prayer' then 6 else 0 end),
      'pair',jsonb_agg(jsonb_build_object('day',focus_day+7*i,'name',p.label) order by i))
      into summary
    from generate_series(0,1) i
    join app_private.rotation_seats s on s.kind=r.kind and s.pos=app_private.rotation_position(r,focus_day+7*i)
    left join app_private.rotation_roster_people() p on p.member=s.member and (s.account is null or p.account=s.account);
    if p_summary then
      result := result || summary;
    else
      select jsonb_agg(jsonb_build_object('day',start_day+7*i,'pos',
        app_private.rotation_position(r,start_day+7*i)) order by i) into turns
      from generate_series(case when r.kind='qt' then -least(52,(start_day-r.starts)/7) else 0 end,
        greatest(52,r.size,(next_day-start_day)/7)) i;
      result := result || (summary || jsonb_build_object('mine',mine,
        'revision',r.revision,'turns',turns,'editor',app_private.rotation_editor(r.kind),
        'canRequest',exists(select from app_private.rotation_seats s join app_private.rotation_people() p using(member,account)
          where s.kind=r.kind and s.pos<>mine and p.manager),
        'requests',(select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'requester',q.requester,
          'partner',q.partner,'original',q.original,'proposed',q.proposed) order by q.created_at),'[]')
          from app_private.rotation_requests q where q.kind=r.kind and least(q.original,q.proposed)>=today
          and (viewer_manager or q.requester=mine)),
        'people',(select jsonb_agg(jsonb_build_object('id',s.member,'name',p.label,
          'rosterOnly',s.account is null,'manager',s.account is not null and viewer_manager and p.manager) order by s.pos)
          from app_private.rotation_seats s left join app_private.rotation_roster_people() p on p.member=s.member and (s.account is null or p.account=s.account)
          where s.kind=r.kind)));
    end if;
  end loop;
  return jsonb_build_object('today',today,'lists',result,'setup',setup);
end $$;
revoke all on function public.member_rotations(boolean) from public,anon,authenticated,service_role;
grant execute on function public.member_rotations(boolean) to authenticated;

create or replace function public.save_rotation(p_kind text,p_revision integer,p_start date,p_members uuid[],p_consent boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
  today date := (now() at time zone 'America/Los_Angeles')::date;
  r app_private.rotations;
  n integer := cardinality(p_members);
  actor_scope text;
begin
  if p_kind is null or p_kind not in ('prayer','qt') or n is null or n not between 2 and 100
    or n<>(select count(distinct id) from unnest(p_members) id)
    or p_start is null or p_start not between today-(case when p_kind='qt' and p_revision=0 then 6 else 0 end) and today+365
    or (p_kind='prayer' and extract(isodow from p_start)<>7) then raise exception 'invalid list'; end if;
  if app_private.rotation_editor(p_kind) is not true then raise exception 'forbidden' using errcode='42501'; end if;
  select * into r from app_private.rotations where kind=p_kind for update;
  if app_private.rotation_editor(p_kind) is not true then raise exception 'forbidden' using errcode='42501'; end if;
  if coalesce(r.revision,0) is distinct from p_revision then raise exception 'stale'; end if;
  select scope into actor_scope from app_private.rotation_people() where account=auth.uid();
  if p_revision=0 then
    insert into app_private.rotations values(p_kind,p_start,1,n);
  else
    if p_consent is not true then raise exception 'consent required'; end if;
    if exists(select from app_private.rotation_requests where kind=p_kind and least(original,proposed)>=today)
      then raise exception 'pending'; end if;
    update app_private.rotations set starts=p_start,size=n,revision=revision+1 where kind=p_kind;
    delete from app_private.rotation_seats where kind=p_kind;
  end if;
  insert into app_private.rotation_seats(kind,pos,member,account)
    select p_kind,x.i,p.member,p.account from unnest(p_members) with ordinality x(id,i)
    join app_private.rotation_roster_people() p on p.member=x.id and p.scope=actor_scope;
  if (select count(*) from app_private.rotation_seats where kind=p_kind)<>n then raise exception 'invalid participant'; end if;
  if not exists(select from app_private.rotation_seats s join app_private.rotation_people() p using(member,account)
    where s.kind=p_kind and p.manager) then raise exception 'manager required'; end if;
  insert into app_private.rotation_updates(kind,member,account,day)
    select kind,member,account,p_start+7*(pos-1) from app_private.rotation_seats where kind=p_kind and account is not null;
  perform public.record_audit_log('rotation.save','rotations',null,null,null,'{}');
end $$;
revoke all on function public.save_rotation(text,integer,date,uuid[],boolean) from public,anon,authenticated,service_role;
grant execute on function public.save_rotation(text,integer,date,uuid[],boolean) to authenticated;
