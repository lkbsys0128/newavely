-- Opt in separately after reviewing retention and check-in policy. No attendance backfill.
alter table public.bulletin add column edition_id uuid not null default gen_random_uuid() unique;
create table app_private.space_policy (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  access_days integer not null default 7 check (access_days between 1 and 14)
);
insert into app_private.space_policy default values;

-- An edition snapshot deliberately survives deletion/replacement of the publication.
create table app_private.sermon_notes (
  account uuid not null references auth.users on delete cascade,
  member uuid not null references public.members on delete cascade,
  edition uuid not null,
  event_date date not null,
  title text not null,
  body text not null check (length(body) between 1 and 10000),
  revision uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(account,member,edition)
);
create index notes_by_date on app_private.sermon_notes(account,member,event_date desc,edition);

create table app_private.gatherings (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.attendance_events on delete cascade,
  group_id uuid references public.groups on delete cascade,
  prayer_id uuid unique references public.prayer_meetings on delete cascade,
  event_date date not null,
  opened_by uuid references public.members on delete set null,
  opened_at timestamptz not null default now(),
  closes_at timestamptz not null,
  expires_at timestamptz not null,
  code_hash bytea not null,
  cancelled boolean not null default false,
  check ((prayer_id is null and event_id is not null and group_id is not null)
    or (prayer_id is not null and event_id is null and group_id is null)),
  unique(event_id,group_id)
);
create index gatherings_date on app_private.gatherings(event_date desc);
create table app_private.self_checkins (
  session_id uuid references app_private.gatherings on delete cascade,
  account uuid references auth.users on delete cascade,
  member uuid not null references public.members on delete cascade,
  attempts integer not null default 0,
  confirmed_at timestamptz,
  revoked_at timestamptz,
  primary key(session_id,account,member)
);
create index checkins_by_member on app_private.self_checkins(member,account);
create table app_private.shared_prayers (
  session_id uuid,
  account uuid,
  member uuid,
  body text not null check(length(body) between 1 and 1500),
  consent_at timestamptz not null default now(),
  revision uuid not null default gen_random_uuid(),
  primary key(session_id,account,member),
  foreign key(session_id,account,member) references app_private.self_checkins on delete cascade
);

alter table app_private.space_policy enable row level security;
alter table app_private.sermon_notes enable row level security;
alter table app_private.gatherings enable row level security;
alter table app_private.self_checkins enable row level security;
alter table app_private.shared_prayers enable row level security;
revoke all on app_private.space_policy,app_private.sermon_notes,app_private.gatherings,
  app_private.self_checkins,app_private.shared_prayers from public,anon,authenticated,service_role;

create function app_private.space_actor(expected_account uuid, expected_member uuid)
returns public.members language plpgsql stable set search_path='' as $$
declare me public.members;
begin
  select m.* into me from public.members m where m.auth_user_id=auth.uid()
    and m.auth_user_id=expected_account and m.id=expected_member and m.status in ('active','care')
    and coalesce(lower(trim(m.email)),'') not like '%@merged.local'
    and not exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
    and exists(select from app_private.space_policy where enabled);
  if not found then raise exception 'unavailable' using errcode='42501'; end if;
  return me;
end; $$;

create function public.my_sermon_notes(expected_account uuid, expected_member uuid, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account,expected_member);
  latest public.bulletin;
  n app_private.sermon_notes;
  eid uuid := (args->>'edition')::uuid;
  rev uuid := (args->>'revision')::uuid;
  term text := left(trim(coalesce(args->>'query','')),150);
  note_title text;
begin
  select * into latest from public.bulletin where published order by event_date desc limit 1;
  if not exists(select from jsonb_array_elements(latest.content->'sections') s
    where s->>'title'='말씀노트' and s->>'visible'='true') then latest.edition_id := null; end if;
  if op in ('recent','archive') then
    return coalesce((select jsonb_agg(r) from (
      select edition,event_date as date,title,
        case when op='archive' then left(body,95) end as excerpt
      from app_private.sermon_notes where member=me.id and account=auth.uid()
        and (op='recent' or term='' or strpos(lower(title),lower(term))>0 or strpos(lower(body),lower(term))>0)
      order by event_date desc,edition limit case when op='recent' then 3 else 12 end
      offset case when op='archive' then greatest(0,(args->>'offset')::integer) else 0 end
    ) r),'[]');
  end if;
  if op='current' then
    if latest.event_date is distinct from (args->>'date')::date or latest.edition_id is null then return null; end if;
    eid := latest.edition_id;
  end if;
  if op in ('save','delete') then
    -- Serialize create as well as update. A deleted note's revision can never match a new one.
    perform pg_advisory_xact_lock(hashtextextended(me.id::text||eid::text,0));
  end if;
  select * into n from app_private.sermon_notes where account=auth.uid() and member=me.id and edition=eid;
  if op in ('delete','save') and rev is distinct from n.revision then return '{"error":"conflict"}'; end if;
  if op='delete' and n.revision is not null then
    delete from app_private.sermon_notes where account=auth.uid() and member=me.id and edition=eid;
    return '{"ok":true}';
  elsif op='save' and length(trim(args->>'body')) between 1 and 10000 then
    if n.revision is null then
      if eid is null or eid is distinct from latest.edition_id then return null; end if;
      select nullif(trim(r->>'body'),'') into note_title
        from jsonb_array_elements(latest.content->'sections') s,
          lateral jsonb_array_elements(s->'rows') r
        where s->>'title'='예배 순서' and s->>'visible'='true' and r->>'title'='말씀' limit 1;
      insert into app_private.sermon_notes(account,member,edition,event_date,title,body)
        values(auth.uid(),me.id,eid,latest.event_date,coalesce(note_title,latest.title),args->>'body') returning * into n;
    else
      update app_private.sermon_notes set body=args->>'body',revision=gen_random_uuid(),updated_at=now()
        where account=auth.uid() and member=me.id and edition=eid returning * into n;
    end if;
    return jsonb_build_object('revision',n.revision);
  elsif op='current' or (op='note' and n.revision is not null) then
    return jsonb_build_object('edition',eid,'date',coalesce(n.event_date,latest.event_date),
      'title',n.title,'body',coalesce(n.body,''),'revision',n.revision,
      'current',coalesce(latest.edition_id=eid,false));
  end if;
  return null;
end; $$;

-- Invalidate old proof permanently, even if an administrative correction is later undone.
create function app_private.correct_checkin() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='attendance_records' then
    update app_private.self_checkins c set revoked_at=now() from app_private.gatherings g
      where g.event_id=old.event_id and c.session_id=g.id and c.member=old.member_id
      and c.confirmed_at is not null and c.revoked_at is null;
  elsif tg_table_name='members' then
    update app_private.self_checkins c set revoked_at=now() from app_private.gatherings g
      where c.member=old.id and c.session_id=g.id and c.revoked_at is null
        and (new.auth_user_id is distinct from old.auth_user_id or new.status not in ('active','care')
          or (g.group_id is not null and new.group_id is distinct from old.group_id));
  end if;
  return null;
end; $$;
create trigger correct_group_checkin after update of status,member_id,event_id on public.attendance_records
  for each row when (old.status='present' and (new.status<>'present' or old.member_id<>new.member_id or old.event_id<>new.event_id))
  execute function app_private.correct_checkin();
create trigger remove_group_checkin after delete on public.attendance_records
  for each row when (old.status='present') execute function app_private.correct_checkin();
create trigger correct_member_checkin after update of auth_user_id,status,group_id on public.members
  for each row execute function app_private.correct_checkin();

-- This predicate applies independently to the reader AND to each consenting author.
create function app_private.attended(g app_private.gatherings, person uuid, identity_id uuid)
returns boolean language sql stable set search_path='' as $$
  select not g.cancelled and g.expires_at>statement_timestamp() and exists (
    select from app_private.self_checkins c join public.members m on m.id=c.member and m.auth_user_id=c.account
    where c.session_id=g.id and c.member=person and c.account=identity_id
      and c.confirmed_at is not null and c.revoked_at is null and m.status in ('active','care')
      and coalesce(lower(trim(m.email)),'') not like '%@merged.local'
      and not exists(select from public.deleted_auth_users where auth_user_id=c.account)
      and (exists(select from public.prayer_meetings p where p.id=g.prayer_id and p.event_date=g.event_date)
        or (m.group_id=g.group_id and exists(select from public.attendance_events e
          join public.attendance_records r on r.event_id=e.id
          where e.id=g.event_id and e.event_date=g.event_date and e.title='순모임'
            and r.member_id=person and r.status='present')))
  );
$$;

-- Only today's eligible sources, current management windows and personally verified sessions.
create function app_private.space_sessions(me public.members)
returns table(source uuid,kind text,scope uuid,label text,meeting_day date,manager boolean)
language sql stable set search_path='' as $$
  with events as (
    select e.id source, 'group' kind, t.id scope,t.name label,e.event_date meeting_day,
      coalesce(t.leader_member_id=me.id and me.role in ('owner','admin','leader','staff'),false) manager
    from public.attendance_events e cross join public.groups t
    where e.title='순모임' and t.name not like '%공동체 리더%'
      and not (me.custom_fields @> '{"test_account":true}')
      and (t.id=me.group_id or (t.leader_member_id=me.id and me.role in ('owner','admin','leader','staff')))
    union all
    select p.id,'prayer',null::uuid,null::text,p.event_date,me.role in ('owner','admin')
    from public.prayer_meetings p
  )
  select e.* from events e left join app_private.gatherings g on
    coalesce(g.event_id,g.prayer_id)=e.source and g.group_id is not distinct from e.scope and g.event_date=e.meeting_day
  where e.meeting_day=(statement_timestamp() at time zone 'America/Los_Angeles')::date
    or (g.expires_at>statement_timestamp() and (app_private.attended(g,me.id,auth.uid())
      or (e.manager and (e.kind='group' or g.opened_by=me.id))));
$$;

create function public.my_gatherings(expected_account uuid,expected_member uuid,op text,args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account,expected_member);
  g app_private.gatherings;
  c app_private.self_checkins;
  ev record;
  token text;
  sid uuid := (args->>'session')::uuid;
  deadline timestamptz;
  target uuid;
  present_id uuid;
  sharing boolean;
  at_time timestamptz := statement_timestamp();
  today date := (at_time at time zone 'America/Los_Angeles')::date;
begin
  if op='history' then
    return coalesce((select jsonb_agg(h) from (
      select e.event_date as date,e.title,r.status::text status from public.attendance_records r
        join public.attendance_events e on e.id=r.event_id where r.member_id=me.id
      union all
      select s.event_date,null,'present' from app_private.self_checkins a join app_private.gatherings s on s.id=a.session_id
        join public.prayer_meetings p on p.id=s.prayer_id and p.event_date=s.event_date
        where a.member=me.id and a.account=auth.uid() and a.confirmed_at is not null and a.revoked_at is null and not s.cancelled
      order by date desc,title limit 24 offset greatest(0,(args->>'offset')::integer)
    ) h),'[]');
  end if;
  if op='sessions' then
    return jsonb_build_object('groupName',(select name from public.groups where id=me.group_id),
      'items',coalesce((select jsonb_agg(jsonb_build_object('source',e.source,'kind',e.kind,'scope',e.scope,
        'label',e.label,'date',e.meeting_day,'session',s.id,'today',e.meeting_day=today,'until',s.expires_at,
        'manager',e.manager and (s.id is null or e.kind='group' or s.opened_by=me.id),
        'eligible',e.kind='prayer' or e.scope=me.group_id,
        'confirmed',coalesce(app_private.attended(s,me.id,auth.uid()),false),
        'state',case when s.id is null then 'waiting' when s.cancelled then 'cancelled'
          when a.revoked_at is not null then 'revoked' when s.closes_at<=at_time then 'closed'
          when a.attempts>=5 and a.confirmed_at is null then 'limited' else 'open' end)
        order by e.meeting_day desc,e.kind,e.source,e.scope)
        from app_private.space_sessions(me) e left join app_private.gatherings s
          on coalesce(s.event_id,s.prayer_id)=e.source and s.group_id is not distinct from e.scope and s.event_date=e.meeting_day
        left join app_private.self_checkins a on a.session_id=s.id and a.member=me.id and a.account=auth.uid()),'[]'));
  end if;
  if op='open' then
    select * into ev from app_private.space_sessions(me) e where e.source=(args->>'source')::uuid
      and e.scope is not distinct from (args->>'scope')::uuid and e.manager and e.meeting_day=today;
    if not found then return null; end if;
    sid := gen_random_uuid();
    token := upper(left(gen_random_uuid()::text,6));
    deadline := least(at_time+interval '90 minutes',(today+1)::timestamp at time zone 'America/Los_Angeles');
    insert into app_private.gatherings(id,event_id,group_id,prayer_id,event_date,opened_by,closes_at,expires_at,code_hash)
      values(sid,case when ev.kind='group' then ev.source end,ev.scope,case when ev.kind='prayer' then ev.source end,
        today,me.id,deadline,deadline+(select access_days from app_private.space_policy)*interval '24 hours',
        sha256(convert_to(sid::text||token,'UTF8'))) on conflict do nothing;
    if not found then return '{"error":"changed"}'; end if;
    perform public.record_audit_log('checkin.open','gatherings',sid);
    return jsonb_build_object('code',token,'session',sid);
  end if;

  -- No expired session list, content, or count is returned.
  if op='erase_closed' then
    delete from app_private.shared_prayers p using app_private.gatherings s
      where s.id=p.session_id and p.member=me.id and p.account=auth.uid()
        and not app_private.attended(s,me.id,auth.uid());
    return '{"ok":true}';
  end if;
  -- Withdrawal is deletion. The owner can erase even after the sharing deadline.
  if op='withdraw' then
    delete from app_private.shared_prayers where session_id=sid and account=auth.uid() and member=me.id
      and revision=(args->>'revision')::uuid;
    if not found then return '{"error":"changed"}'; end if;
    return '{"ok":true}';
  end if;
  if op in ('prayers','roster') then
    select * into g from app_private.gatherings where id=sid;
  else
    select * into g from app_private.gatherings where id=sid for update;
  end if;
  if not found or g.cancelled or g.expires_at<=at_time then return null; end if;
  select * into ev from app_private.space_sessions(me) e where e.source=coalesce(g.event_id,g.prayer_id)
    and e.scope is not distinct from g.group_id and e.meeting_day=g.event_date;
  if not found then return null; end if;
  if op in ('cancel','rotate','roster','revoke') then
    if not ev.manager or (g.prayer_id is not null and g.opened_by is distinct from me.id) then return null; end if;
    if op='roster' then
      return coalesce((select jsonb_agg(jsonb_build_object('member',m.id,'name',m.name) order by m.name)
        from app_private.self_checkins a join public.members m on m.id=a.member
        where a.session_id=sid and app_private.attended(g,m.id,a.account)),'[]');
    elsif op='rotate' and g.closes_at>at_time and today=g.event_date then
      token := upper(left(gen_random_uuid()::text,6));
      update app_private.gatherings set code_hash=sha256(convert_to(sid::text||token,'UTF8')) where id=sid;
    elsif op='cancel' then
      update app_private.gatherings set cancelled=true where id=sid;
    elsif op='revoke' then
      target := (args->>'member')::uuid;
      update app_private.self_checkins set revoked_at=now() where session_id=sid and member=target
        and confirmed_at is not null and revoked_at is null;
      if not found then return null; end if;
    else return null;
    end if;
    perform public.record_audit_log('checkin.'||op,'gatherings',sid,null,null,jsonb_build_object('member',target));
    return jsonb_build_object('ok',true,'code',token);
  end if;

  sharing := app_private.attended(g,me.id,auth.uid());
  if op='check' then
    if sharing then return '{"ok":true}'; end if;
    if g.event_date<>today or at_time<g.opened_at or at_time>=g.closes_at
      or (g.group_id is not null and me.group_id is distinct from g.group_id) then return null; end if;
    insert into app_private.self_checkins(session_id,account,member) values(sid,auth.uid(),me.id) on conflict do nothing;
    select * into c from app_private.self_checkins where session_id=sid and account=auth.uid() and member=me.id for update;
    if c.revoked_at is not null or c.confirmed_at is not null then return null; end if;
    if c.attempts>=5 then return '{"error":"limited"}'; end if;
    if g.code_hash is distinct from sha256(convert_to(sid::text||upper(trim(args->>'code')),'UTF8')) then
      update app_private.self_checkins set attempts=attempts+1 where session_id=sid and account=auth.uid() and member=me.id;
      return jsonb_build_object('error',case when c.attempts>=4 then 'limited' else 'invalid' end);
    end if;
    if g.event_id is not null then
      -- Never overwrite administrative decisions, notes, or checker identity.
      insert into public.attendance_records(event_id,member_id,status,checked_by_member_id,checked_at)
        values(g.event_id,me.id,'present',me.id,now()) on conflict(event_id,member_id) do nothing returning id into present_id;
      if present_id is null then
        perform 1 from public.attendance_records where event_id=g.event_id and member_id=me.id and status='present' for update;
        if not found then return '{"error":"correction"}'; end if;
      end if;
    end if;
    update app_private.self_checkins set confirmed_at=now() where session_id=sid and account=auth.uid() and member=me.id;
    perform public.record_audit_log('checkin.confirm','gatherings',sid,null,null,jsonb_build_object('attendance',present_id));
    return '{"ok":true}';
  end if;
  if not sharing then return null; end if;
  if op='prayers' then
    return coalesce((select jsonb_agg(jsonb_build_object('name',m.name,'body',p.body,'mine',p.account=auth.uid(),
        'revision',p.revision) order by p.consent_at)
      from app_private.shared_prayers p join public.members m on m.id=p.member
      where p.session_id=sid and app_private.attended(g,p.member,p.account)),'[]');
  elsif op='share' and args->'consent'='true'::jsonb and length(trim(args->>'body')) between 1 and 1500 then
    if (args->>'revision')::uuid is distinct from (select revision from app_private.shared_prayers
      where session_id=sid and account=auth.uid() and member=me.id) then return '{"error":"changed"}'; end if;
    insert into app_private.shared_prayers(session_id,account,member,body) values(sid,auth.uid(),me.id,trim(args->>'body'))
      on conflict(session_id,account,member) do update set body=excluded.body,consent_at=now(),revision=gen_random_uuid();
    return '{"ok":true}';
  end if;
  return null;
end; $$;

revoke all on function app_private.space_actor(uuid,uuid),app_private.space_sessions(public.members),
  app_private.attended(app_private.gatherings,uuid,uuid),app_private.correct_checkin(),
  public.my_sermon_notes(uuid,uuid,text,jsonb),public.my_gatherings(uuid,uuid,text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.my_sermon_notes(uuid,uuid,text,jsonb),public.my_gatherings(uuid,uuid,text,jsonb)
  to authenticated;
