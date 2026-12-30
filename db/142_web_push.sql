-- Newavely migration 142: 142_web_push.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 142';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 142) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 142';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 142) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 142';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 142';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '142_' or m.version = '142'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 142: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 142';
  end if;
end $newavely_once$;

-- Only the server may access browser subscription secrets.
create table app_private.push_devices (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users on delete cascade,
  member_id uuid not null references public.members on delete cascade,
  session_id uuid not null,
  endpoint text unique not null check(length(endpoint) between 15 and 2048),
  keys jsonb not null,
  locale text not null check(locale in ('ko','en')),
  groups boolean not null default true,
  music boolean not null default true,
  created_at timestamptz not null default now()
);
create index push_account on app_private.push_devices(account_id, member_id);
create table app_private.push_deliveries (
  device_id uuid references app_private.push_devices on delete cascade,
  event_key text,
  claim uuid unique not null default gen_random_uuid(),
  attempts smallint not null default 1,
  leased_until timestamptz not null default now()+interval '3 minutes',
  finished boolean not null default false,
  created_at timestamptz not null default now(),
  primary key(device_id,event_key)
);
alter table app_private.push_devices enable row level security;
alter table app_private.push_deliveries enable row level security;
revoke all on app_private.push_devices,app_private.push_deliveries from public,anon,authenticated,service_role;

-- Never backfill older plans. Saving the same confirmed set list is not a new event.
alter table app_private.worship_music_plans add column push_confirmed_at timestamptz;
create function app_private.push_music_confirmation() returns trigger
language plpgsql set search_path='' as $$
begin
  if not new.ready then new.push_confirmed_at:=null;
  elsif tg_op='INSERT' or not old.ready or old.songs is distinct from new.songs then
    new.push_confirmed_at:=clock_timestamp();
  end if;
  return new;
end $$;
revoke all on function app_private.push_music_confirmation() from public,anon,authenticated,service_role;
create trigger music_confirmation before insert or update of ready,songs on app_private.worship_music_plans
for each row execute function app_private.push_music_confirmation();

create function public.web_push_device(p_account uuid,p_session uuid,p_action text,p_endpoint text,
  p_keys jsonb,p_locale text,p_groups boolean,p_music boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor uuid;
  device app_private.push_devices;
begin
  select m.id into actor from public.members m
    join auth.sessions s on s.id=p_session and s.user_id=m.auth_user_id
    where m.auth_user_id=p_account and m.status in ('active','care')
      and (s.not_after is null or s.not_after>now())
      and not exists(select from public.deleted_auth_users where auth_user_id=p_account);
  if actor is null then raise exception 'forbidden'; end if;
  if p_action='enable' then
    perform pg_advisory_xact_lock(hashtextextended(p_account::text, 142));
    if (select count(*) from app_private.push_devices where account_id=p_account and endpoint<>p_endpoint)>=10 then
      raise exception 'device limit';
    end if;
    insert into app_private.push_devices as d(account_id,member_id,session_id,endpoint,keys,locale)
    values(p_account,actor,p_session,p_endpoint,p_keys,p_locale)
    on conflict(endpoint) do update set session_id=p_session,locale=p_locale,
      created_at=case when d.session_id=p_session then d.created_at else now() end
    where d.account_id=p_account and d.member_id=actor and d.keys=p_keys;
    if not found then raise exception 'device in use'; end if;
  elsif p_action='disable' then
    delete from app_private.push_devices where endpoint=p_endpoint and keys=p_keys and account_id=p_account and member_id=actor;
  elsif p_action='settings' then
    update app_private.push_devices set groups=p_groups,music=p_music,locale=p_locale
      where endpoint=p_endpoint and keys=p_keys and account_id=p_account and member_id=actor and session_id=p_session;
    if not found then raise exception 'not registered'; end if;
  elsif p_action<>'status' then raise exception 'unknown action';
  end if;
  select * into device from app_private.push_devices
    where endpoint=p_endpoint and keys=p_keys and account_id=p_account and member_id=actor and session_id=p_session;
  return jsonb_build_object('enabled',found,'groups',coalesce(device.groups,true),'music',coalesce(device.music,true));
end $$;
revoke all on function public.web_push_device(uuid,uuid,text,text,jsonb,text,boolean,boolean) from public,anon,authenticated,service_role;
grant execute on function public.web_push_device(uuid,uuid,text,text,jsonb,text,boolean,boolean) to service_role;

create function public.web_push_claim() returns jsonb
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

create function public.web_push_finish(p_results jsonb) returns void
language plpgsql security definer set search_path='' as $$
begin
  delete from app_private.push_devices d using app_private.push_deliveries q,
    jsonb_to_recordset(p_results) r(claim uuid, result text)
    where d.id=q.device_id and q.claim=r.claim and r.result='expired';
  update app_private.push_deliveries q set finished=true
    from jsonb_to_recordset(p_results) r(claim uuid, result text)
    where r.claim=q.claim and r.result in ('accepted','invalid');
end $$;
revoke all on function public.web_push_finish(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.web_push_finish(jsonb) to service_role;
