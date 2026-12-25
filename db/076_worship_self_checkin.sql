-- Worship is an attendance event without a group. Only one code window per Seattle date.
alter table app_private.gatherings drop constraint gatherings_check,
  add constraint gatherings_source_check check (
    (event_id is not null and prayer_id is null)
    or (prayer_id is not null and event_id is null and group_id is null)
  );
create unique index gatherings_worship_day on app_private.gatherings(event_date)
  where event_id is not null and group_id is null;

-- This predicate applies independently to the reader AND to each consenting author.
create or replace function app_private.attended(g app_private.gatherings, person uuid, identity_id uuid)
returns boolean language sql stable set search_path='' as $$
  select not g.cancelled and g.expires_at>statement_timestamp() and exists (
    select from app_private.self_checkins c join public.members m on m.id=c.member and m.auth_user_id=c.account
    where c.session_id=g.id and c.member=person and c.account=identity_id
      and c.confirmed_at is not null and c.revoked_at is null and m.status in ('active','care')
      and coalesce(lower(trim(m.email)),'') not like '%@merged.local'
      and not exists(select from public.deleted_auth_users where auth_user_id=c.account)
      and (exists(select from public.prayer_meetings p where p.id=g.prayer_id and p.event_date=g.event_date)
        or exists(select from public.attendance_events e
          join public.attendance_records r on r.event_id=e.id
          where e.id=g.event_id and e.event_date=g.event_date and (
              (g.group_id is not null and m.group_id=g.group_id and e.title='순모임')
              or (g.group_id is null and e.title='주일 예배'))
            and r.member_id=person and r.status='present'))
  );
$$;

-- Only today's eligible sources, current management windows and personally verified sessions.
create or replace function app_private.space_sessions(me public.members)
returns table(source uuid,kind text,scope uuid,label text,meeting_day date,manager boolean)
language sql stable set search_path='' as $$
  with worship as (
    -- Prefer an already opened event if a legacy import duplicated today's service.
    select e.id,e.event_date
    from public.attendance_events e
    left join app_private.gatherings w on w.event_id=e.id and w.group_id is null
    where e.title='주일 예배' and e.event_date=(statement_timestamp() at time zone 'America/Los_Angeles')::date
      and not (me.custom_fields @> '{"test_account":true}')
    order by (w.id is not null) desc,e.created_at,e.id limit 1
  ), events as (
    select e.id source, 'group' kind, t.id scope,t.name label,e.event_date meeting_day,
      coalesce(t.leader_member_id=me.id and me.role in ('owner','admin','leader','staff'),false) manager
    from public.attendance_events e cross join public.groups t
    where e.title='순모임' and t.name not like '%공동체 리더%'
      and not (me.custom_fields @> '{"test_account":true}')
      and (t.id=me.group_id or (t.leader_member_id=me.id and me.role in ('owner','admin','leader','staff')))
    union all
    select w.id,'worship',null::uuid,null::text,w.event_date,me.role in ('owner','admin')
    from worship w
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

create or replace function public.my_gatherings(expected_account uuid,expected_member uuid,op text,args jsonb)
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
  confirmed boolean;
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
    -- Membership is independent of check-in. Never take a group id from the client.
    return (case when args->'includeGroup'='true'::jsonb and me.group_id is not null then
      jsonb_build_object('groupMembers',coalesce((
        select jsonb_agg(jsonb_build_object(
          'name',d.name,'avatar',d.profile_avatar,'self',d.id=me.id,
          'leader',coalesce(d.id=t.leader_member_id,false)
        ) order by (d.id=t.leader_member_id) desc,d.name,d.id)
        from public.get_member_profile_directory() d
        join public.groups t on t.id=d.group_id
        join public.members m on m.id=d.id
        where d.group_id=me.group_id and not (m.custom_fields @> '{"test_account":true}')
      ),'[]'::jsonb))
    else '{}'::jsonb end) || jsonb_build_object('groupName',(select name from public.groups where id=me.group_id),
      'items',coalesce((select jsonb_agg(jsonb_build_object('source',e.source,'kind',e.kind,'scope',e.scope,
        'label',e.label,'date',e.meeting_day,'session',s.id,'today',e.meeting_day=today,'until',s.expires_at,
        'manager',e.manager and (s.id is null or e.kind='group' or s.opened_by=me.id),
        'eligible',e.kind in ('prayer','worship') or e.scope=me.group_id,
        'confirmed',coalesce(app_private.attended(s,me.id,auth.uid()),false),
        'state',case when s.id is null then 'waiting' when s.cancelled then 'cancelled'
          when a.revoked_at is not null then 'revoked' when s.closes_at<=at_time then 'closed'
          when a.attempts>=5 and a.confirmed_at is null then 'limited' else 'open' end)
        order by e.meeting_day desc,(e.kind='worship') desc,e.kind,e.source,e.scope)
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
      values(sid,case when ev.kind in ('group','worship') then ev.source end,ev.scope,case when ev.kind='prayer' then ev.source end,
        today,me.id,deadline,case when ev.kind='worship' then (today+1)::timestamp at time zone 'America/Los_Angeles'
          else deadline+(select access_days from app_private.space_policy)*interval '24 hours' end,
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
  -- A worship check-in cannot create or unlock a prayer circle. Correct official
  -- attendance through the existing audited attendance tools, not a sharing revoke.
  if ev.kind='worship' and op not in ('check','cancel','rotate','roster') then return null; end if;
  if op in ('cancel','rotate','roster','revoke') then
    if not ev.manager or (g.group_id is null and g.opened_by is distinct from me.id) then return null; end if;
    if op='roster' then
      return coalesce((select jsonb_agg(jsonb_build_object('member',m.id,'name',m.name) order by m.name)
        from app_private.self_checkins a join public.members m on m.id=a.member
        where a.session_id=sid and app_private.attended(g,m.id,a.account)),'[]');
    elsif op='rotate' and g.closes_at>at_time and today=g.event_date then
      loop
        token := upper(left(gen_random_uuid()::text,6));
        exit when g.code_hash is distinct from sha256(convert_to(sid::text||token,'UTF8'));
      end loop;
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

  confirmed := app_private.attended(g,me.id,auth.uid());
  if op='check' then
    if confirmed then return '{"ok":true}'; end if;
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
  if not confirmed then return null; end if;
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
