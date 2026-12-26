-- In-app only. No message bodies, member names or free-form destinations are stored.
create table app_private.inbox_events (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null,
  kind text not null check (kind in ('bulletin','prayer','worshipDuty','prayerDuty')),
  member_id uuid references public.members(id) on delete cascade,
  account_id uuid references auth.users(id) on delete cascade,
  important boolean not null default false,
  version int not null,
  occurred_at timestamptz not null default now(),
  check ((member_id is null and account_id is null and kind in ('bulletin','prayer'))
    or (member_id is not null and account_id is not null and kind in ('worshipDuty','prayerDuty'))),
  unique nulls not distinct(source_id,kind,account_id)
);
create index inbox_events_recent on app_private.inbox_events(occurred_at);
create table app_private.inbox_reads (
  account_id uuid not null references auth.users(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  event_key text not null, occurred_at timestamptz not null,
  primary key(account_id,member_id,event_key)
);
create index inbox_reads_expiry on app_private.inbox_reads(occurred_at);
create table app_private.inbox_preferences (
  account_id uuid not null references auth.users(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  muted text[] not null default '{}',
  primary key(account_id,member_id)
);
alter table app_private.inbox_events enable row level security;
alter table app_private.inbox_reads enable row level security;
alter table app_private.inbox_preferences enable row level security;
revoke all on app_private.inbox_events, app_private.inbox_reads, app_private.inbox_preferences
  from public, anon, authenticated, service_role;

create function app_private.capture_publication() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  is_sheet boolean := tg_table_name = 'bulletin';
  source uuid;
  topic text;
  duty text;
  first_publish boolean := tg_op = 'INSERT';
  names text[];
  recipients uuid[];
begin
  if is_sheet then
    if not new.published then return new; end if;
    if tg_op = 'UPDATE' then
      first_publish := not old.published;
      if old.published and old.content is not distinct from new.content then return new; end if;
    end if;
    if exists (select from public.bulletin where published and event_date > new.event_date) then return new; end if;
    source := new.edition_id; topic := 'bulletin'; duty := 'worshipDuty';
    select array_agg(r->>'person') into names
    from jsonb_array_elements(new.content->'sections') s
    cross join lateral jsonb_array_elements(s->'rows') r
    where s->>'visible'='true' and s->>'title'='예배 순서'
      and regexp_replace(r->>'title','[[:space:]]','','g') in ('기도','대표기도','환영및광고','예배후광고','말씀','성경봉독','인도','축도');
  else
    source := new.id; topic := 'prayer'; duty := 'prayerDuty';
    if exists (select from public.prayer_meetings where event_date > new.event_date) then
      delete from app_private.inbox_events where source_id=source and kind=duty;
      return new;
    end if;
    select array_agg(regexp_replace(btrim(line),'^((시작|릴레이|통성|마무리|대표|오프닝) ?)?기도[[:space:]]*[-:：][[:space:]]*',''))
    into names from jsonb_array_elements(new.entries) e
    cross join lateral regexp_split_to_table(e->>'detail', E'\n') line
    where e->>'title'='기도';
  end if;
  -- Ignore backfills. Edits do not change the broadcast's identity or read status.
  if first_publish and new.event_date >= (now() at time zone 'America/Los_Angeles')::date then
    insert into app_private.inbox_events(source_id,kind,version) values(source,topic,new.version)
      on conflict do nothing;
  end if;
  -- Only an unambiguous full name on a visible order may identify an assignment.
  with matched as (
    select m.id, m.auth_user_id, count(*) over(partition by btrim(m.name)) as matches
    from public.members m where m.status in ('active','care')
      and btrim(m.name) in (select regexp_replace(btrim(n),'[[:space:]]+(형제|자매|목사|장로|집사|간사|순장|팀장)님?$','') from unnest(names) n)
      and btrim(m.name) not in ('','다 함께','다같이','인도자','미정')
      and new.event_date >= (now() at time zone 'America/Los_Angeles')::date
  )
  select coalesce(array_agg(auth_user_id),'{}') into recipients from matched
    where matches=1 and auth_user_id is not null;
  delete from app_private.inbox_events e where e.source_id=source and e.kind=duty
    and not exists (select from public.members m where m.id=e.member_id and m.auth_user_id=e.account_id and m.auth_user_id=any(recipients));
  insert into app_private.inbox_events(source_id,kind,member_id,account_id,version)
    select source,duty,m.id,m.auth_user_id,new.version from public.members m
    where m.auth_user_id=any(recipients) on conflict do nothing;

  -- Physical pruning piggybacks on publishing; the read boundary is always exactly 30 days.
  delete from app_private.inbox_events where occurred_at <= now()-interval '30 days';
  delete from app_private.inbox_reads where occurred_at <= now()-interval '30 days';
  return new;
end $$;
revoke all on function app_private.capture_publication() from public, anon, authenticated, service_role;
create trigger inbox_bulletin after insert or update of published,content on public.bulletin
  for each row execute function app_private.capture_publication();
create trigger inbox_prayer after insert or update of entries,event_date on public.prayer_meetings
  for each row execute function app_private.capture_publication();

-- Re-alert only for an administrator-confirmed, current, saved revision.
create function public.announce_important_change(p_kind text,p_date date,p_version int)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  source uuid;
  resource text;
begin
  if auth.uid() is null or public.is_registered_member() is not true
    or coalesce(public.current_member_role() in ('owner','admin'),false) is not true
    or exists(select from public.deleted_auth_users where auth_user_id=auth.uid()) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_kind='bulletin' then
    resource := 'bulletin';
    select edition_id into source from public.bulletin where published and event_date=p_date
      and version=p_version and (draft_content is null or draft_content=content)
      and (draft_title is null or draft_title=title)
      and event_date=(select max(event_date) from public.bulletin where published) for update;
  elsif p_kind='prayer' then
    resource := 'prayer_meetings';
    select id into source from public.prayer_meetings where event_date=p_date and version=p_version
      and event_date=(select max(event_date) from public.prayer_meetings) for update;
  end if;
  if source is null or p_version<2 or p_date < (now() at time zone 'America/Los_Angeles')::date then return false; end if;
  insert into app_private.inbox_events as e(source_id,kind,version,important)
    values(source,p_kind,p_version,true)
    on conflict(source_id,kind,account_id) do update
    set id=gen_random_uuid(),important=true,version=excluded.version,occurred_at=now()
    where e.version < excluded.version;
  if not found then return false; end if;
  perform public.record_audit_log('notification.important',resource,source,null,null,
    jsonb_build_object('version',p_version,'date',p_date));
  return true;
end $$;
revoke all on function public.announce_important_change(text,date,int) from public,anon,authenticated,service_role;
grant execute on function public.announce_important_change(text,date,int) to authenticated;

-- Re-evaluate authorization on every read, never copy request details into the inbox.
create function public.member_inbox(p_read text[] default '{}',p_muted text[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  account uuid := auth.uid();
  actor uuid;
  actor_role public.member_role;
  manager boolean;
  muted_topics text[];
  result jsonb;
begin
  select m.id,m.role into actor,actor_role from public.members m
    where m.auth_user_id=account and m.status in ('active','care')
    and not exists(select from public.deleted_auth_users where auth_user_id=account);
  if actor is null then raise exception 'forbidden' using errcode='42501'; end if;
  manager := actor_role in ('owner','admin');
  if p_muted is not null then
    if cardinality(p_muted)>5 or not (p_muted <@ array['bulletin','prayer','duty','access','admin']) then
      raise exception 'invalid topics';
    end if;
    insert into app_private.inbox_preferences(account_id,member_id,muted) values(account,actor,p_muted)
      on conflict(account_id,member_id) do update set muted=excluded.muted;
  end if;
  select muted into muted_topics from app_private.inbox_preferences where account_id=account and member_id=actor;
  muted_topics := coalesce(muted_topics,'{}');
  with events as (
    select e.id::text as key, e.kind, e.occurred_at as at_time,e.important,
      coalesce(b.event_date,p.event_date) as event_date,p.id as prayer_id,
      case when e.member_id is null then e.kind else 'duty' end as topic
    from app_private.inbox_events e
    left join public.bulletin b on e.kind in ('bulletin','worshipDuty') and b.edition_id=e.source_id and b.published
      and b.event_date=(select max(event_date) from public.bulletin where published)
    left join public.prayer_meetings p on e.kind in ('prayer','prayerDuty') and p.id=e.source_id
    where (b.edition_id is not null or p.id is not null)
      and (e.account_id is null or (e.member_id=actor and e.account_id=account))
    union all
    select 'role:'||r.id,r.status,r.resolved_at,false,null,null,'access' from public.permission_requests r
      where r.member_id=actor and r.requester_id=account and r.status in ('approved','rejected')
    union all
    select 'access:'||i.id||':'||i.status,i.status,i.updated_at,false,null,null,'access' from public.individual_permissions i
      where i.member_id=actor and i.account_id=account and i.status in ('granted','rejected','revoked')
    union all
    select 'request:'||r.id,'request',r.created_at,false,null,null,'admin' from public.permission_requests r
      where manager and r.member_id<>actor and r.status='pending' and (actor_role='owner' or (r.previous_role<>'owner' and r.requested_role<>'owner'))
    union all
    select 'grant:'||i.id,'request',i.created_at,false,null,null,'admin' from public.individual_permissions i
      join public.members m on m.id=i.member_id and m.auth_user_id=i.account_id
      where manager and i.member_id<>actor and i.status='pending' and (actor_role='owner' or m.role<>'owner')
    union all
    select 'link:'||l.id,'link',l.created_at,false,null,null,'admin' from public.member_link_requests l
      join public.members m on m.id=l.requester_member_id
      where manager and l.status='pending' and m.status='new' and m.name<>'알 수 없음'
    union all
    select 'feedback:'||f.id,'feedback',f.created_at,false,null,null,'admin' from public.admin_feedback_messages f
      where manager and f.status in ('open','reviewing')
  ), visible as materialized (
    select * from events where at_time > now()-interval '30 days' and not (topic=any(muted_topics))
  ), marked as (
    insert into app_private.inbox_reads(account_id,member_id,event_key,occurred_at)
      select account,actor,key,at_time from visible where key=any(p_read)
      on conflict do nothing returning event_key
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',v.key,'kind',v.kind,'important',v.important,'at',v.at_time,'date',v.event_date,'prayerId',v.prayer_id,
    'read',r.event_key is not null or k.event_key is not null
  ) order by v.at_time desc,v.key),'[]'::jsonb) into result from visible v
  left join app_private.inbox_reads r on r.account_id=account and r.member_id=actor and r.event_key=v.key
  left join marked k on k.event_key=v.key;
  return jsonb_build_object('items',result,'muted',muted_topics,'manager',manager);
end $$;
revoke all on function public.member_inbox(text[],text[]) from public,anon,authenticated,service_role;
grant execute on function public.member_inbox(text[],text[]) to authenticated;
