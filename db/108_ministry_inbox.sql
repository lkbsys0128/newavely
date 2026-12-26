-- Keep 106 available to older clients: they cannot render the new event kinds.
alter table app_private.inbox_preferences add column ministry_muted text[] not null default '{}';

-- Only new arrivals. A move replaces the old assignment, not the member's profile.
create table app_private.inbox_arrivals (
  id uuid primary key default gen_random_uuid(),
  member_id uuid unique references public.members(id) on delete cascade,
  group_id uuid references public.groups(id) on delete cascade,
  applicant_id uuid unique references public.new_family_applicants(id) on delete cascade,
  occurred_at timestamptz not null default now(),
  check ((member_id is not null and group_id is not null and applicant_id is null)
    or (member_id is null and group_id is null and applicant_id is not null))
);
create index inbox_arrivals_recent on app_private.inbox_arrivals(occurred_at);
alter table app_private.inbox_arrivals enable row level security;
revoke all on app_private.inbox_arrivals from public,anon,authenticated,service_role;

create function app_private.capture_ministry_arrival() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='members' then
    if tg_op='UPDATE' and old.group_id is not distinct from new.group_id then return new; end if;
    delete from app_private.inbox_arrivals where member_id=new.id;
    if new.group_id is not null and new.status in ('active','care','new') then
      insert into app_private.inbox_arrivals(member_id,group_id) values(new.id,new.group_id);
    end if;
  elsif new.status='new' then
    insert into app_private.inbox_arrivals(applicant_id) values(new.id);
  end if;
  delete from app_private.inbox_arrivals where occurred_at<=now()-interval '30 days';
  return new;
end $$;
revoke all on function app_private.capture_ministry_arrival() from public,anon,authenticated,service_role;
create trigger inbox_group_arrival after insert or update of group_id on public.members
  for each row execute function app_private.capture_ministry_arrival();
create trigger inbox_new_family after insert on public.new_family_applicants
  for each row execute function app_private.capture_ministry_arrival();

-- No caller-supplied identity, team or permission. Team labels can narrow, never grant access.
create function public.member_inbox_v2(p_read text[] default '{}', p_muted text[] default null)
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
    select * from events where at_time>now()-interval '30 days' and topic=any(available) and not topic=any(muted_extra)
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
