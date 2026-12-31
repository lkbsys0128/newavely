-- Newavely migration 157: 157_member_rotations.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 157';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 157) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 157';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 157) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 157';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 157';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '157_' or m.version = '157'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 157: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 157';
  end if;
end $newavely_once$;

-- Member rotations. A list is independent of public bulletin names and preparation roles.
create table app_private.rotations (
  kind text primary key check (kind in ('prayer','qt')),
  starts date not null,
  revision integer not null,
  size integer not null check (size between 2 and 100)
);
create table app_private.rotation_seats (
  kind text references app_private.rotations, pos integer not null,
  member uuid not null, account uuid not null,
  primary key(kind,pos), unique(kind,member), unique(kind,account)
);
create table app_private.rotation_exceptions (
  kind text, day date, pos integer not null,
  primary key(kind,day), foreign key(kind,pos) references app_private.rotation_seats on delete cascade
);
-- Only pending requests are actionable. A decision consumes the request under the roster lock.
create table app_private.rotation_requests (
  id uuid primary key default gen_random_uuid(),
  kind text not null, requester integer not null, partner integer not null,
  original date not null, proposed date not null, created_at timestamptz not null default now(),
  foreign key(kind,requester) references app_private.rotation_seats on delete cascade,
  foreign key(kind,partner) references app_private.rotation_seats on delete cascade,
  check (requester<>partner and original<>proposed)
);
create index rotation_pending on app_private.rotation_requests(kind,requester);
alter table app_private.rotation_requests enable row level security;
revoke all on app_private.rotation_requests from public,anon,authenticated,service_role;

create table app_private.rotation_updates (
  declined boolean not null default false,
  event_id uuid primary key default gen_random_uuid(), kind text not null,
  member uuid not null, account uuid not null, day date, occurred_at timestamptz not null default now(),
  foreign key(kind,member) references app_private.rotation_seats(kind,member) on delete cascade
);
create index rotation_update_recipient on app_private.rotation_updates(member,account,occurred_at);
alter table app_private.rotations enable row level security;
alter table app_private.rotation_seats enable row level security;
alter table app_private.rotation_exceptions enable row level security;
alter table app_private.rotation_updates enable row level security;
revoke all on app_private.rotations,app_private.rotation_seats,app_private.rotation_exceptions,
  app_private.rotation_updates from public,anon,authenticated,service_role;

-- A relink or a withdrawn account cannot inherit a seat.
create function app_private.rotation_people()
returns table(member uuid,account uuid,label text,manager boolean,scope text)
language sql stable set search_path='' as $$
  select m.id,m.auth_user_id,m.name::text,m.role in ('owner','admin'),
    case when to_regclass('role_lab_sync.applied') is null then 'app'
      else m.custom_fields->>'role_lab_run' end
  from public.members m where m.status in ('active','care') and m.auth_user_id is not null
    and exists(select from app_private.space_policy where enabled)
    and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
    and (to_regclass('role_lab_sync.applied') is null or
      (m.custom_fields->>'role_lab'='true' and nullif(m.custom_fields->>'role_lab_run','') is not null))
$$;
revoke all on function app_private.rotation_people() from public,anon,authenticated,service_role;

-- After setup, even admins must have an active seat to manage or review this list.
create function app_private.rotation_editor(p_kind text)
returns boolean language sql stable set search_path='' as $$
  select exists(select from app_private.rotation_people() p where p.account=auth.uid() and p.manager and (
    not exists(select from app_private.rotations where kind=p_kind) or
    exists(select from app_private.rotation_seats s where s.kind=p_kind and s.member=p.member and s.account=p.account)))
$$;
revoke all on function app_private.rotation_editor(text) from public,anon,authenticated,service_role;

create function public.rotation_candidates(p_kind text,p_query text) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if p_kind is null or p_kind not in ('prayer','qt') or app_private.rotation_editor(p_kind) is not true
    or coalesce(length(btrim(p_query)),0) not between 2 and 60 then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return (select coalesce(jsonb_agg(row_to_json(t)),'[]') from (
    select p.member as id,p.label as name,p.manager,g.name as "group"
    from app_private.rotation_people() p join public.members m on m.id=p.member
    left join public.groups g on g.id=m.group_id
    where p.scope=(select scope from app_private.rotation_people() where account=auth.uid())
      and strpos(lower(p.label),lower(btrim(p_query)))>0
    order by p.label,p.member limit 15
  ) t);
end $$;
revoke all on function public.rotation_candidates(text,text) from public,anon,authenticated,service_role;
grant execute on function public.rotation_candidates(text,text) to authenticated;

create function app_private.rotation_position(r app_private.rotations,d date)
returns integer language sql stable set search_path='' as $$
  select case when d>=r.starts and (d-r.starts)%7=0 then
    coalesce((select e.pos from app_private.rotation_exceptions e where e.kind=r.kind and e.day=d),
      1+((d-r.starts)/7)%r.size) end
$$;
revoke all on function app_private.rotation_position(app_private.rotations,date) from public,anon,authenticated,service_role;

create function public.member_rotations(p_summary boolean default false) returns jsonb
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
    left join app_private.rotation_people() p using(member,account);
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
          'manager',viewer_manager and p.manager) order by s.pos)
          from app_private.rotation_seats s left join app_private.rotation_people() p using(member,account)
          where s.kind=r.kind)));
    end if;
  end loop;
  return jsonb_build_object('today',today,'lists',result,'setup',setup);
end $$;
revoke all on function public.member_rotations(boolean) from public,anon,authenticated,service_role;
grant execute on function public.member_rotations(boolean) to authenticated;

create function public.save_rotation(p_kind text,p_revision integer,p_start date,p_members uuid[],p_consent boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
  today date := (now() at time zone 'America/Los_Angeles')::date;
  r app_private.rotations;
  n integer := cardinality(p_members);
  actor_scope text;
begin
  if p_kind is null or p_kind not in ('prayer','qt') or n is null or n not between 2 and 100
    or n<>(select count(distinct id) from unnest(p_members) id)
    or p_start is null or p_start not between today and today+365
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
    join app_private.rotation_people() p on p.member=x.id and p.scope=actor_scope;
  if (select count(*) from app_private.rotation_seats where kind=p_kind)<>n then raise exception 'invalid participant'; end if;
  if not exists(select from app_private.rotation_seats s join app_private.rotation_people() p using(member,account)
    where s.kind=p_kind and p.manager) then raise exception 'manager required'; end if;
  insert into app_private.rotation_updates(kind,member,account,day)
    select kind,member,account,p_start+7*(pos-1) from app_private.rotation_seats where kind=p_kind;
  perform public.record_audit_log('rotation.save','rotations',null,null,null,'{}');
end $$;
revoke all on function public.save_rotation(text,integer,date,uuid[],boolean) from public,anon,authenticated,service_role;
grant execute on function public.save_rotation(text,integer,date,uuid[],boolean) to authenticated;

create function public.request_rotation_exchange(p_kind text,p_revision integer,p_mine date,p_other date,p_consent boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
  today date := (now() at time zone 'America/Los_Angeles')::date;
  r app_private.rotations;
  mine integer;
  other_pos integer;
begin
  if not exists(select from app_private.rotation_seats where kind=p_kind and account=auth.uid())
    then raise exception 'forbidden' using errcode='42501'; end if;
  select * into r from app_private.rotations where kind=p_kind for update;
  select s.pos into mine from app_private.rotation_seats s join app_private.rotation_people() p using(member,account)
    where s.kind=p_kind and s.account=auth.uid();
  if mine is null then raise exception 'forbidden' using errcode='42501'; end if;
  if r.revision is distinct from p_revision then raise exception 'stale'; end if;
  if p_consent is not true then raise exception 'consent required'; end if;
  other_pos := app_private.rotation_position(r,p_other);
  if app_private.rotation_position(r,p_mine) is distinct from mine or other_pos is null or mine=other_pos
    or p_mine not between today and today+364 or p_other not between today and today+364
    or not exists(select from app_private.rotation_seats s join app_private.rotation_people() p using(member,account)
      where s.kind=p_kind and s.pos=other_pos) then raise exception 'invalid turn'; end if;
  if not exists(select from app_private.rotation_seats s join app_private.rotation_people() p using(member,account)
    where s.kind=p_kind and s.pos<>mine and p.manager) then raise exception 'reviewer required'; end if;
  delete from app_private.rotation_requests where kind=p_kind and least(original,proposed)<today;
  if exists(select from app_private.rotation_requests where kind=p_kind and
      (requester=mine or original in (p_mine,p_other) or proposed in (p_mine,p_other))) then raise exception 'pending'; end if;
  insert into app_private.rotation_requests(kind,requester,partner,original,proposed)
    values(p_kind,mine,other_pos,p_mine,p_other);
  perform public.record_audit_log('rotation.request','rotation_requests',null,null,null,'{}');
end $$;
revoke all on function public.request_rotation_exchange(text,integer,date,date,boolean) from public,anon,authenticated,service_role;
grant execute on function public.request_rotation_exchange(text,integer,date,date,boolean) to authenticated;

create function public.review_rotation_exchange(p_kind text,p_revision integer,p_request uuid,p_decision text)
returns void language plpgsql security definer set search_path='' as $$
declare
  today date := (now() at time zone 'America/Los_Angeles')::date;
  r app_private.rotations;
  q app_private.rotation_requests;
  mine integer;
begin
  if p_decision is null or p_decision not in ('approve','decline','cancel') then raise exception 'invalid decision'; end if;
  if not exists(select from app_private.rotation_seats where kind=p_kind and account=auth.uid())
    then raise exception 'forbidden' using errcode='42501'; end if;
  select * into r from app_private.rotations where kind=p_kind for update;
  select s.pos into mine from app_private.rotation_seats s join app_private.rotation_people() p using(member,account)
    where s.kind=p_kind and s.account=auth.uid();
  select * into q from app_private.rotation_requests where kind=p_kind and id=p_request;
  if mine is null or (p_decision='cancel' and q.requester is distinct from mine)
    or (p_decision<>'cancel' and (q.requester=mine or not app_private.rotation_editor(p_kind)))
    then raise exception 'forbidden' using errcode='42501'; end if;
  if q.id is null or r.revision is distinct from p_revision or least(q.original,q.proposed)<today
    then raise exception 'stale'; end if;
  if p_decision='approve' then
    if app_private.rotation_position(r,q.original) is distinct from q.requester
      or app_private.rotation_position(r,q.proposed) is distinct from q.partner
      or (select count(*) from app_private.rotation_seats s join app_private.rotation_people() p using(member,account)
          where s.kind=p_kind and s.pos in (q.requester,q.partner))<>2 then raise exception 'stale'; end if;
    -- Keep the previous 52 QT handoffs accurate even after another approval.
    delete from app_private.rotation_exceptions where kind=p_kind and day<today-(case when p_kind='qt' then 364 else 0 end);
    insert into app_private.rotation_exceptions(kind,day,pos)
      values(p_kind,q.original,q.partner),(p_kind,q.proposed,q.requester)
      on conflict(kind,day) do update set pos=excluded.pos;
    update app_private.rotations set revision=revision+1 where kind=p_kind;
    insert into app_private.rotation_updates(kind,member,account,day)
      select kind,member,account,case when pos=q.requester then q.proposed else q.original end
      from app_private.rotation_seats where kind=p_kind and pos in (q.requester,q.partner);
  elsif p_decision='decline' then
    insert into app_private.rotation_updates(kind,member,account,day,declined)
      select kind,member,account,q.original,true from app_private.rotation_seats where kind=p_kind and pos=q.requester;
  end if;
  delete from app_private.rotation_requests where id=q.id;
  delete from app_private.rotation_updates where occurred_at<now()-interval '30 days';
  perform public.record_audit_log('rotation.'||p_decision,'rotation_requests',null,null,null,'{}');
end $$;
revoke all on function public.review_rotation_exchange(text,integer,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.review_rotation_exchange(text,integer,uuid,text) to authenticated;

create function app_private.rotation_notices(p_member uuid,p_account uuid,p_now timestamptz)
returns table(event_key text,kind text,at_time timestamptz,event_date date)
language sql stable set search_path='' as $$
  with local as (select (p_now at time zone 'America/Los_Angeles')::date as today),
  mine as materialized (
    select s.kind,s.pos,p.manager from app_private.rotation_seats s join app_private.rotation_people() p using(member,account)
      where s.member=p_member and s.account=p_account
  )
  select 'turnRequest:'||q.id,case when q.kind='prayer' then 'prayerTurnRequest' else 'qtTurnRequest' end,
    q.created_at,q.original from app_private.rotation_requests q join mine s using(kind) cross join local
    where s.manager and s.pos<>q.requester and least(q.original,q.proposed)>=today
  union all
  select 'turn:'||u.event_id,case
    when u.declined then case when u.kind='prayer' then 'prayerTurnDeclined' else 'qtTurnDeclined' end
    when u.kind='prayer' then 'prayerTurnChanged' else 'qtTurnChanged' end,
    u.occurred_at,u.day from app_private.rotation_updates u join mine using(kind)
    where u.member=p_member and u.account=p_account and u.occurred_at between p_now-interval '30 days' and p_now
  union all
  select 'tomorrow:'||r.kind||':'||(today+1),case when r.kind='prayer' then 'prayerTurn' else 'qtTurn' end,
    (today+time '09:00') at time zone 'America/Los_Angeles',today+1
  from local cross join app_private.rotations r join mine s using(kind)
  where p_now >= ((today+time '09:00') at time zone 'America/Los_Angeles')
    and app_private.rotation_position(r,today+1)=s.pos
$$;
revoke all on function app_private.rotation_notices(uuid,uuid,timestamptz) from public,anon,authenticated,service_role;

create or replace function public.member_inbox_v2(p_read text[] default '{}', p_muted text[] default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  account uuid := auth.uid();
  actor uuid;
  actor_role public.member_role;
  actor_group uuid;
  full_name text;
  teams jsonb;
  capabilities text[];
  manager boolean;
  can_edit boolean;
  can_prepare boolean;
  can_import boolean;
  operations boolean;
  group_lead boolean;
  welcome boolean;
  seattle date := (now() at time zone 'America/Los_Angeles')::date;
  week_day date := seattle + (7-extract(isodow from seattle)::int);
  extra_topics text[] := array['group','family','worship','system'];
  available text[];
  muted_extra text[];
  base jsonb;
  items jsonb;
begin
  if p_muted is not null and (cardinality(p_muted)>9 or
     not (p_muted <@ (array['bulletin','prayer','duty','access','admin'] || extra_topics))) then
    raise exception 'invalid topics';
  end if;
  -- 106 validates registration, including deleted accounts, before any reads or writes.
  base := public.member_inbox(p_read,case when p_muted is not null then
    array(select k from unnest(p_muted) k where not k=any(extra_topics)) end);
  select m.id,m.role,m.group_id,btrim(m.name),
    coalesce(m.custom_fields->'ministries','[]'::jsonb) ||
    jsonb_build_array(m.custom_fields->>'ministry_1',m.custom_fields->>'ministry_2')
    into strict actor,actor_role,actor_group,full_name,teams
    from public.members m where m.auth_user_id=account and m.status in ('active','care');

  capabilities := public.my_individual_permissions();
  manager := actor_role in ('owner','admin');
  can_edit := manager or 'ministryLead'=any(capabilities);
  can_prepare := can_edit or actor_role='leader' or capabilities && array['sermons','bulletin','publish','sheetSync'];
  can_import := can_edit and (manager or 'sheetSync'=any(capabilities));
  operations := manager or capabilities && array['bulletin','publish','sheetSync']
    or teams ?| array['예배운영팀','예배 진행팀'];
  welcome := manager or actor_role='welcome' or 'newFamily'=any(capabilities);
  group_lead := (actor_role='assistant' and actor_group is not null) or
    (actor_role in ('owner','admin','leader','staff') and exists(select from public.groups where leader_member_id=actor));
  available := array_remove(array[case when group_lead then 'group' end, case when welcome then 'family' end,
    case when can_prepare then 'worship' end,case when actor_role='owner' then 'system' end],null);
  if p_muted is not null then
    update app_private.inbox_preferences set ministry_muted=array(select k from unnest(p_muted) k where k=any(extra_topics))
      where account_id=account and member_id=actor;
  end if;
  select ministry_muted into muted_extra from app_private.inbox_preferences where account_id=account and member_id=actor;
  muted_extra := coalesce(muted_extra,'{}');

  with assignments as materialized (
    select step,state,updated_at,basis,
      case when btrim(assignee)='' then null else
        regexp_replace(btrim(assignee),'[[:space:]]+(형제|자매|목사|장로|집사|간사|순장|팀장)님?$','')=full_name
        and full_name not in ('','미정','다 함께','다같이','사회자')
        and not exists(select from public.members where status in ('active','care') and id<>actor and btrim(name)=full_name)
      end as mine
    from app_private.worship_tasks where can_prepare and sunday=week_day
  ), materials as materialized (
    select snapshot,checked_at from app_private.worship_materials
    where can_prepare and sunday=week_day
  ), confirmed as (
    select a.updated_at from assignments a cross join materials m where a.step='ads'
      and a.state='done' and a.basis=m.snapshot->>'digest' and not (m.snapshot ?| array['sheetError','sheetPending'])
  ), events(topic,kind,event_key,at_time,event_date) as (
    select 'duty',n.kind,n.event_key,n.at_time,n.event_date
    from app_private.rotation_notices(actor,account,now()) n
    where not ((base->'muted') ? 'duty')
    union all
    select 'group','groupArrival','group:'||a.id,a.occurred_at,null::date
    from app_private.inbox_arrivals a join public.groups g on g.id=a.group_id
    join public.members m on m.id=a.member_id and m.group_id=a.group_id
    where group_lead and m.id<>actor and m.status in ('active','care','new')
      and m.custom_fields->>'test_account' is distinct from 'true' and m.name<>'알 수 없음'
      and coalesce(btrim(m.email),'') not ilike '%@merged.local' and g.name not like '%공동체 리더%'
      and ((actor_role='assistant' and actor_group=a.group_id) or (actor_role<>'assistant' and g.leader_member_id=actor))
    union all
    select 'family','familyArrival','family:'||a.id,a.occurred_at,null
    from app_private.inbox_arrivals a join public.new_family_applicants f on f.id=a.applicant_id
    where welcome and f.status='new' and f.converted_member_id is null
    union all
    select 'worship','sermonReady','sermon:'||week_day,max(s.updated_at),week_day
    from public.sermon_materials s where can_prepare and s.state='ready' and s.data->>'date'=week_day::text
      and (operations or exists(select from assignments where mine and step in ('sermonSlides','bulletin')))
    having count(*)>0
    union all
    select 'worship','musicNeeded','music:'||week_day,m.checked_at,week_day from materials m
    left join assignments t on t.step='music'
    where not (m.snapshot ?| array['docsError','tab']) and t.state is distinct from 'done'
      and coalesce(t.mine,teams ? '찬양팀')
    union all
    select 'worship','adsReady','ads:'||week_day,c.updated_at,week_day from confirmed c
    where (operations or exists(select from assignments where mine and step in ('adSlides','bulletin','script')))
      and not exists(select from assignments where step='script' and mine and state<>'done' and can_import)
    union all
    select 'worship','scriptReady','script:'||week_day,greatest(c.updated_at,t.updated_at),week_day
    from confirmed c join assignments t on t.step='script' and t.mine
    where can_import and t.state<>'done'
    union all
    select 'system','sourceError','source:'||week_day,m.checked_at,week_day from materials m
    where actor_role='owner' and m.snapshot ?| array['docsError','driveError','sheetError']
    union all
    select 'system','prayerFailed','prayerFail:'||seattle,max(updated_at),null
    from public.prayer_generation_requests where actor_role='owner' and status='failed'
      and updated_at >= (seattle::timestamp at time zone 'America/Los_Angeles') having count(*)>0
    union all
    select 'system','bulletinFailed','bulletinFail:'||seattle,max(updated_at),null
    from public.bulletin_generation_runs where actor_role='owner' and state='failed'
      and updated_at >= (seattle::timestamp at time zone 'America/Los_Angeles') having count(*)>0
    union all
    select 'system','prayerUsage','usage:'||to_char(seattle,'YYYY-MM'),max(u.created_at),null
    from public.prayer_api_usage u join public.prayer_generation_requests r on r.id=u.request_id
    where actor_role='owner' and r.created_at>=now()-interval '30 days' having sum(u.estimated_usd)>=5
  ), visible as materialized (
    select * from events where at_time>now()-interval '30 days' and (topic='duty' or topic=any(available)) and not topic=any(muted_extra)
  ), marked as (
    insert into app_private.inbox_reads(account_id,member_id,event_key,occurred_at)
      select account,actor,event_key,at_time from visible where event_key=any(p_read)
      on conflict do nothing returning event_key
  ), combined as (
    select item from jsonb_array_elements(base->'items') item
    union all
    select jsonb_build_object('id',v.event_key,'kind',v.kind,'at',v.at_time,'date',v.event_date,
      'important',false,'prayerId',null,'read',r.event_key is not null or k.event_key is not null)
    from visible v left join app_private.inbox_reads r
      on r.account_id=account and r.member_id=actor and r.event_key=v.event_key
    left join marked k on k.event_key=v.event_key
  )
  select coalesce(jsonb_agg(item order by (item->>'at')::timestamptz desc,item->>'id'),'[]'::jsonb)
    into items from combined;
  return base || jsonb_build_object('items',items,'available',available,'muted',(base->'muted')||to_jsonb(muted_extra));
end $$;
revoke all on function public.member_inbox_v2(text[],text[]) from public,anon,authenticated,service_role;
grant execute on function public.member_inbox_v2(text[],text[]) to authenticated;

create or replace function public.web_push_claim() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  batch jsonb;
begin
  if not exists(select from app_private.push_devices) then return '[]'; end if;
  delete from app_private.push_devices d where not exists (
    select from auth.sessions s join public.members m on m.auth_user_id=s.user_id
    where s.id=d.session_id and s.user_id=d.account_id and (s.not_after is null or s.not_after>now())
      and m.id=d.member_id and m.status in ('active','care')
      and not exists(select from public.deleted_auth_users where auth_user_id=d.account_id)
  );
  delete from app_private.push_deliveries where created_at<now()-interval '1 day';
  with devices as materialized (
    select d.*,m.role,m.group_id,m.custom_fields,coalesce(p.muted,'{}') muted
    from app_private.push_devices d
    join public.members m on m.id=d.member_id and m.auth_user_id=d.account_id and m.status in ('active','care')
    left join app_private.inbox_preferences p using(account_id,member_id)
  ), candidates as materialized (
    select d.id device_id,e.* from devices d cross join lateral (
      select i.id::text event_key,i.kind,i.occurred_at at_time,
        case when i.member_id is null then i.kind else 'duty' end topic
      from app_private.inbox_events i
      where (i.account_id is null or (i.member_id=d.member_id and i.account_id=d.account_id))
        and ((i.kind in ('bulletin','worshipDuty') and exists (
          select from public.bulletin b where b.edition_id=i.source_id and b.published
            and b.event_date=(select max(event_date) from public.bulletin where published)))
          or (i.kind in ('prayer','prayerDuty') and exists (select from public.prayer_meetings p where p.id=i.source_id)))
      union all
      select n.event_key,n.kind,n.at_time,'duty' from app_private.rotation_notices(d.member_id,d.account_id,now()) n
      union all
      select 'group:'||g.id,'group',g.opened_at,'group'
      from app_private.gatherings g join public.groups t on t.id=g.group_id
      join public.attendance_events a on a.id=g.event_id and a.title='순모임'
      where d.groups and g.group_id=d.group_id and t.name not like '%공동체 리더%'
        and not (d.custom_fields @> '{"test_account":true}')
        and not g.cancelled and least(g.closes_at,g.expires_at)>now()
        and not exists(select from app_private.self_checkins c where c.session_id=g.id
          and c.account=d.account_id and c.member=d.member_id and (c.confirmed_at is not null or c.revoked_at is not null))
      union all
      select 'music:'||w.sunday||':'||extract(epoch from w.push_confirmed_at),'music',w.push_confirmed_at,'music'
      from app_private.worship_music_plans w where d.music and w.ready and exists (
        select from app_private.worship_team_assignments where member_id=d.member_id and team='music')
      union all
      select 'request:'||r.id,'request',r.created_at,'admin' from public.permission_requests r
        where d.role in ('admin','owner') and r.member_id<>d.member_id and r.status='pending'
          and (d.role='owner' or (r.previous_role<>'owner' and r.requested_role<>'owner'))
      union all
      select 'grant:'||i.id,'request',i.created_at,'admin' from public.individual_permissions i
        join public.members m on m.id=i.member_id and m.auth_user_id=i.account_id
        where d.role in ('admin','owner') and i.member_id<>d.member_id and i.status='pending'
          and (d.role='owner' or m.role<>'owner')
      union all
      select 'link:'||l.id,'link',l.created_at,'admin' from public.member_link_requests l
        join public.members m on m.id=l.requester_member_id
        where d.role in ('admin','owner') and l.status='pending' and m.status='new' and m.name<>'알 수 없음'
    ) e
    left join app_private.push_deliveries prev on prev.device_id=d.id and prev.event_key=e.event_key
    where e.at_time>d.created_at and e.at_time between now()-interval '2 hours' and now()
      and not (e.topic=any(d.muted))
      and not exists(select from app_private.inbox_reads r where r.member_id=d.member_id
        and r.account_id=d.account_id and r.event_key=e.event_key)
      and (prev.claim is null or (not prev.finished and prev.leased_until<=now() and prev.attempts<3))
    order by e.at_time,d.id,e.event_key limit 100
  ), claimed as (
    insert into app_private.push_deliveries as q(device_id,event_key)
    select device_id,event_key from candidates
    on conflict(device_id,event_key) do update set claim=excluded.claim,
      leased_until=excluded.leased_until,attempts=q.attempts+1
    where not q.finished and q.leased_until<=now() and q.attempts<3
    returning device_id,event_key,claim
  )
  select coalesce(jsonb_agg(jsonb_build_object('claim',c.claim,'locale',d.locale,'kind',e.kind,
    'tag',md5(c.device_id::text||c.event_key),'endpoint',d.endpoint,'keys',d.keys)),'[]')
    into batch from claimed c join candidates e using(device_id,event_key) join devices d on d.id=c.device_id;
  return batch;
end $$;
revoke all on function public.web_push_claim() from public,anon,authenticated,service_role;
grant execute on function public.web_push_claim() to service_role;
