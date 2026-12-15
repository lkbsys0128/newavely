-- Extend private notes and same-session attendance. Do not backfill older sharing circles.
alter table app_private.sermon_notes add column if not exists prayer boolean not null default false;
alter table app_private.gatherings add column if not exists prayer_board boolean not null default false;
alter table app_private.shared_prayers add column if not exists managed boolean not null default false;
alter table app_private.shared_prayers add column if not exists hidden boolean not null default false;

create or replace function public.my_sermon_notes(expected_account uuid, expected_member uuid, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account,expected_member);
  latest public.bulletin;
  n app_private.sermon_notes;
  eid uuid := (args->>'edition')::uuid;
  rev uuid := (args->>'revision')::uuid;
  term text := left(trim(coalesce(args->>'query','')),150);
  note_title text;
  meeting public.prayer_meetings;
begin
  select * into latest from public.bulletin where published order by event_date desc limit 1;
  if not exists(select from jsonb_array_elements(latest.content->'sections') s
    where s->>'title'='말씀노트' and s->>'visible'='true') then latest.edition_id := null; end if;
  if op='reflection' or (op='save' and args->'prayer'='true'::jsonb) then
    select * into meeting from public.prayer_meetings where id=eid;
    if op='reflection' and meeting.id is null then return null; end if;
  end if;
  if op in ('recent','archive') then
    return coalesce((select jsonb_agg(r) from (
      select edition,event_date as date,title,prayer,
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
      if args->'prayer'='true'::jsonb then
        if meeting.id is null then return null; end if;
        select nullif(trim(split_part(entry->>'detail', E'\n', 1)), '') into note_title
          from jsonb_array_elements(meeting.entries) entry where entry->>'title'='묵상/나눔' limit 1;
        insert into app_private.sermon_notes(account,member,edition,event_date,title,body,prayer)
          values(auth.uid(),me.id,eid,meeting.event_date,coalesce(note_title,'묵상노트'),args->>'body',true) returning * into n;
      else
        if eid is null or eid is distinct from latest.edition_id then return null; end if;
        select nullif(trim(r->>'body'),'') into note_title
          from jsonb_array_elements(latest.content->'sections') s,
            lateral jsonb_array_elements(s->'rows') r
          where s->>'title'='예배 순서' and s->>'visible'='true' and r->>'title'='말씀' limit 1;
        insert into app_private.sermon_notes(account,member,edition,event_date,title,body)
          values(auth.uid(),me.id,eid,latest.event_date,coalesce(note_title,latest.title),args->>'body') returning * into n;
      end if;
    else
      update app_private.sermon_notes set body=args->>'body',revision=gen_random_uuid(),updated_at=now()
        where account=auth.uid() and member=me.id and edition=eid returning * into n;
    end if;
    return jsonb_build_object('revision',n.revision);
  elsif op in ('current','reflection') or (op='note' and n.revision is not null) then
    return jsonb_build_object('edition',eid,'date',coalesce(n.event_date,meeting.event_date,latest.event_date),
      'prayer',coalesce(n.prayer,op='reflection'),
      'title',n.title,'body',coalesce(n.body,''),'revision',n.revision,
      'current',case when n.prayer or op='reflection' then exists(select from public.prayer_meetings where id=eid)
        else coalesce(latest.edition_id=eid,false) end);
  end if;
  return null;
end; $$;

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
    select p.id,'prayer',null::uuid,null::text,p.event_date,me.role in ('owner','admin','leader','staff')
    from public.prayer_meetings p
  )
  select e.source,e.kind,e.scope,e.label,e.meeting_day,
    e.manager and (e.kind<>'prayer' or g.id is null or g.prayer_board
      or (g.opened_by=me.id and me.role in ('owner','admin')))
  from events e left join app_private.gatherings g on
    coalesce(g.event_id,g.prayer_id)=e.source and g.group_id is not distinct from e.scope and g.event_date=e.meeting_day
  where e.meeting_day=(statement_timestamp() at time zone 'America/Los_Angeles')::date
    or (g.expires_at>statement_timestamp() and (app_private.attended(g,me.id,auth.uid())
      or (e.manager and (e.kind='group' or (e.kind='prayer' and g.prayer_board) or g.opened_by=me.id))));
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
  target_account uuid;
  prior app_private.shared_prayers;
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
        'manager',e.manager and (s.id is null or e.kind in ('group','prayer') or s.opened_by=me.id),
        'board',coalesce(s.prayer_board,false),'canCancel',e.kind<>'prayer' or s.opened_by=me.id,'closesAt',s.closes_at,
        'eligible',e.kind in ('prayer','worship') or e.scope=me.group_id,
        'restoreAvailable',coalesce(e.kind='group' and e.manager and e.meeting_day=today
          and s.cancelled and s.expires_at>at_time,false),
        'attendanceClosed',coalesce(s.closes_at<=at_time,false),
        'sharingClosed',coalesce(s.prayer_sharing_closed,false),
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
    insert into app_private.gatherings(id,event_id,group_id,prayer_id,event_date,opened_by,closes_at,expires_at,code_hash,prayer_board)
      values(sid,case when ev.kind in ('group','worship') then ev.source end,ev.scope,case when ev.kind='prayer' then ev.source end,
        today,me.id,deadline,case when ev.kind='worship' then (today+1)::timestamp at time zone 'America/Los_Angeles'
          else deadline+(select access_days from app_private.space_policy)*interval '24 hours' end,
        sha256(convert_to(sid::text||token,'UTF8')),ev.kind='prayer' and coalesce(args->'board'='true'::jsonb,false)) on conflict do nothing;
    if not found then return '{"error":"changed"}'; end if;
    perform public.record_audit_log('checkin.open','gatherings',sid);
    return jsonb_build_object('code',token,'session',sid);
  end if;

  -- No expired session list, content, or count is returned.
  if op='erase_closed' then
    delete from app_private.shared_prayers p using app_private.gatherings s
      where s.id=p.session_id and p.member=me.id and p.account=auth.uid()
        and (p.hidden or s.prayer_sharing_closed or not app_private.attended(s,me.id,auth.uid()));
    return '{"ok":true}';
  end if;
  -- Withdrawal is deletion. The owner can erase even after the sharing deadline.
  if op='withdraw' then
    delete from app_private.shared_prayers where session_id=sid and account=auth.uid() and member=me.id
      and revision=(args->>'revision')::uuid;
    if not found then return '{"error":"changed"}'; end if;
    return '{"ok":true}';
  end if;
  if op in ('prayers','roster','board','candidates') then
    select * into g from app_private.gatherings where id=sid;
  else
    select * into g from app_private.gatherings where id=sid for update;
  end if;
  if not found or g.expires_at<=at_time or (g.cancelled and op is distinct from 'restore_group') then
    return null;
  end if;
  select * into ev from app_private.space_sessions(me) e where e.source=coalesce(g.event_id,g.prayer_id)
    and e.scope is not distinct from g.group_id and e.meeting_day=g.event_date;
  if not found then return null; end if;
  if op='restore_group' then
    if ev.kind<>'group' or not ev.manager or not g.cancelled or g.event_date<>today then return null; end if;
    update app_private.gatherings
    set cancelled=false, closes_at=least(g.closes_at,at_time), prayer_sharing_closed=true
    where id=sid;
    perform public.record_audit_log('checkin.cancel_corrected','gatherings',sid,
      jsonb_build_object('cancelled',true,'closes_at',g.closes_at),
      jsonb_build_object('cancelled',false,'closes_at',least(g.closes_at,at_time),'prayer_sharing_closed',true),
      jsonb_build_object('group_id',g.group_id));
    return '{"ok":true}';
  end if;
  -- A worship check-in cannot create or unlock a prayer circle. Correct official
  -- attendance through the existing audited attendance tools, not a sharing revoke.
  if ev.kind='worship' and op not in ('check','cancel','rotate','roster') then return null; end if;
  -- Only today's prayer roster can be supplemented; never grant yourself access.
  if op in ('candidates','confirm_prayer') then
    if ev.kind<>'prayer' or not ev.manager or not g.prayer_board or g.event_date<>today then return null; end if;
    if op='candidates' then
      if nullif(trim(args->>'query'),'') is null then return '[]'; end if;
      return coalesce((select jsonb_agg(candidate) from (
        select m.id member,m.name,d.group_name from public.get_member_profile_directory() d
          join public.members m on m.id=d.id
          where m.id<>me.id and m.auth_user_id is not null
            and not exists(select from public.deleted_auth_users where auth_user_id=m.auth_user_id)
            and not app_private.attended(g,m.id,m.auth_user_id)
            and strpos(lower(m.name),lower(trim(args->>'query')))=1
          order by m.name,m.id limit 10
      ) candidate),'[]');
    end if;
    target := (args->>'member')::uuid;
    select m.auth_user_id into target_account from public.members m
      where m.id=target and m.id<>me.id and m.status in ('active','care')
        and coalesce(lower(trim(m.email)),'') not like '%@merged.local'
        and not exists(select from public.deleted_auth_users where auth_user_id=m.auth_user_id)
      for share;
    if target_account is null then return null; end if;
    insert into app_private.self_checkins as a(session_id,account,member,confirmed_at)
      values(sid,target_account,target,now())
      on conflict(session_id,account,member) do update set confirmed_at=now(),revoked_at=null
      where a.confirmed_at is null or a.revoked_at is not null;
    if not found then return '{"error":"changed"}'; end if;
    perform public.record_audit_log('checkin.add','gatherings',sid,null,null,jsonb_build_object('member',target));
    return '{"ok":true}';
  end if;
  if op in ('cancel','rotate','roster','revoke') then
    if not ev.manager or (ev.kind='worship' and g.opened_by is distinct from me.id) then return null; end if;
    if ev.kind='prayer' and op='cancel' and g.opened_by is distinct from me.id then return null; end if;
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
      if g.prayer_board then
        -- Restoring attendance must not silently republish the person's previous words.
        update app_private.shared_prayers set hidden=true,revision=gen_random_uuid()
          where session_id=sid and member=target;
      end if;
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
  if not confirmed or g.prayer_sharing_closed then return null; end if;
  if op='board' and g.prayer_board and ev.kind='prayer' then
    return coalesce((select jsonb_agg(jsonb_build_object(
      'name',m.name,'mine',m.id=me.id,'member',case when ev.manager then m.id end,
      'body',p.body,'revision',p.revision,'managed',coalesce(p.managed,false))
      order by (m.id=me.id) desc,m.name,m.id)
      from app_private.self_checkins a join public.members m on m.id=a.member
      left join app_private.shared_prayers p on p.session_id=a.session_id and p.member=a.member
        and p.account=a.account and not p.hidden
      where a.session_id=sid and app_private.attended(g,m.id,a.account)),'[]');
  end if;
  if op='prayers' then
    return coalesce((select jsonb_agg(jsonb_build_object('name',m.name,'body',p.body,'mine',p.account=auth.uid(),
        'revision',p.revision) order by p.consent_at)
      from app_private.shared_prayers p join public.members m on m.id=p.member
      where p.session_id=sid and not p.hidden and app_private.attended(g,p.member,p.account)),'[]');
  elsif op in ('share','share_for') and args->'consent'='true'::jsonb and length(trim(args->>'body')) between 1 and 1500 then
    target := me.id;
    target_account := auth.uid();
    if op='share_for' then
      if ev.kind<>'prayer' or not g.prayer_board or not ev.manager then return null; end if;
      target := (args->>'member')::uuid;
      select account into target_account from app_private.self_checkins a
        where a.session_id=sid and a.member=target and a.member<>me.id
          and app_private.attended(g,a.member,a.account);
      if not found then return null; end if;
    end if;
    select * into prior from app_private.shared_prayers
      where session_id=sid and account=target_account and member=target for update;
    if (args->>'revision')::uuid is distinct from (case when not prior.hidden then prior.revision end)
      then return '{"error":"changed"}'; end if;
    insert into app_private.shared_prayers(session_id,account,member,body,managed)
      values(sid,target_account,target,trim(args->>'body'),op='share_for')
      on conflict(session_id,account,member) do update set body=excluded.body,managed=excluded.managed,
        consent_at=now(),revision=gen_random_uuid(),hidden=false;
    if op='share_for' then
      perform public.record_audit_log('prayer.edit_for','gatherings',sid,null,null,jsonb_build_object('member',target));
    end if;
    return '{"ok":true}';
  end if;
  return null;
end; $$;

revoke all on function public.my_gatherings(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.my_gatherings(uuid,uuid,text,jsonb) to authenticated;
