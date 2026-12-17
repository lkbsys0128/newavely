-- A coordinator can record their own attendance. Another coordinator confirms it for prayer sharing.
alter table app_private.self_checkins add column self_reported boolean not null default false;

-- A self report counts in attendance and history before it qualifies for prayer sharing.
create or replace function app_private.attended(g app_private.gatherings, person uuid, identity_id uuid)
returns boolean language sql stable set search_path='' as $$
  select not g.cancelled and g.expires_at>statement_timestamp() and exists (
    select from app_private.self_checkins c join public.members m on m.id=c.member and m.auth_user_id=c.account
    where c.session_id=g.id and c.member=person and c.account=identity_id
      and c.confirmed_at is not null and c.revoked_at is null and not c.self_reported
      and m.status in ('active','care')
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

create or replace function public.my_prayer_attendance(expected_account uuid, expected_member uuid, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account, expected_member);
  prayer public.prayer_meetings;
  gathering app_private.gatherings;
  target public.members;
  now_at timestamptz := statement_timestamp();
  today date := (now_at at time zone 'America/Los_Angeles')::date;
  deadline timestamptz;
  can_assign boolean := me.role in ('owner', 'admin');
  can_record boolean;
  can_self_record boolean;
  self_reporting boolean := op='prayer_attendance_self';
  marking boolean := op in ('prayer_attendance_mark', 'prayer_attendance_self');
  roster jsonb;
  delegates jsonb;
  removed_linked integer;
begin
  if op in ('prayer_attendance_grant', 'prayer_attendance_revoke', 'prayer_attendance_remove') or marking then
    -- Serialize grants, attendance writes and date edits for this meeting.
    select * into prayer from public.prayer_meetings where id=(args->>'prayer')::uuid for update;
  else
    select * into prayer from public.prayer_meetings where id=(args->>'prayer')::uuid;
  end if;
  if not found then return null; end if;
  select * into gathering from app_private.gatherings where prayer_id=prayer.id and event_date=prayer.event_date;

  can_record := prayer.event_date=today and not coalesce(gathering.cancelled, false) and (can_assign or exists (
    select from app_private.prayer_attendance_delegates d
    where d.prayer_id=prayer.id and d.member_id=me.id and d.account_id=auth.uid()
  ));
  can_assign := can_assign and prayer.event_date>=today and not coalesce(gathering.cancelled, false);
  can_self_record := can_record and not (coalesce(me.custom_fields, '{}'::jsonb) @> '{"test_account":true}');

  if op='prayer_attendance_view' then
    if can_record or me.role in ('owner', 'admin') then
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'group', t.name,
        'selfReported', exists (
          select from app_private.self_checkins c
          where c.session_id=gathering.id and c.member=m.id and c.account=m.auth_user_id
            and c.confirmed_at is not null and c.revoked_at is null and c.self_reported
        )) order by m.name, m.id), '[]'::jsonb) into roster
      from public.members m left join public.groups t on t.id=m.group_id
      where exists (select from app_private.prayer_attendance_unlinked a
        where a.session_id=gathering.id and a.member_id=m.id)
        or exists (select from app_private.self_checkins c
          where c.session_id=gathering.id and c.member=m.id and c.confirmed_at is not null and c.revoked_at is null);
    end if;
    if can_assign then
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'group', t.name)
        order by m.name, m.id), '[]'::jsonb) into delegates
      from app_private.prayer_attendance_delegates d join public.members m on m.id=d.member_id
      left join public.groups t on t.id=m.group_id where d.prayer_id=prayer.id;
    end if;
    return jsonb_build_object('date', prayer.event_date, 'upcoming', prayer.event_date>today,
      'canAssign', can_assign, 'canRecord', can_record, 'canSelfRecord', can_self_record,
      'cancelled', coalesce(gathering.cancelled, false),
      'selfReported', coalesce(not gathering.cancelled and exists (
        select from app_private.self_checkins c
        where c.session_id=gathering.id and c.member=me.id and c.account=auth.uid()
          and c.confirmed_at is not null and c.revoked_at is null and c.self_reported
      ), false),
      'confirmed', coalesce(not gathering.cancelled and (exists (select from app_private.self_checkins c
        where c.session_id=gathering.id and c.account=auth.uid() and c.member=me.id
          and c.confirmed_at is not null and c.revoked_at is null) or exists (
        select from app_private.prayer_attendance_unlinked a where a.session_id=gathering.id and a.member_id=me.id
      )), false),
      'canShare', coalesce(app_private.attended(gathering, me.id, auth.uid()) and not gathering.prayer_sharing_closed, false),
      'roster', roster, 'delegates', delegates);
  end if;

  if op='prayer_attendance_revoke' and can_assign then
    delete from app_private.prayer_attendance_delegates
    where prayer_id=prayer.id and member_id=(args->>'member')::uuid returning member_id into target.id;
    if found then
      perform public.record_audit_log('permission.prayer_attendance.revoke', 'prayer_meetings', prayer.id,
        jsonb_build_object('member_id', target.id));
    end if;
    return '{"ok":true}';
  end if;

  if op='prayer_attendance_find' then
    if (args->>'purpose'='delegate' and not can_assign)
      or (args->>'purpose'='attendance' and not can_record)
      or coalesce(args->>'purpose','') not in ('delegate', 'attendance') then return null; end if;
    if nullif(trim(args->>'query'), '') is null then return '[]'; end if;
    return coalesce((select jsonb_agg(row) from (
      select m.id, m.name, t.name as "group" from public.members m left join public.groups t on t.id=m.group_id
      where m.id<>me.id and m.status in ('active','care')
        and not (coalesce(m.custom_fields, '{}'::jsonb) @> '{"test_account":true}')
        and coalesce(lower(trim(m.email)),'') not like '%@merged.local'
        and not exists (select from public.deleted_auth_users u where u.auth_user_id=m.auth_user_id)
        and strpos(lower(m.name), lower(trim(args->>'query')))>0
        and (args->>'purpose'<>'delegate' or (m.auth_user_id is not null and m.role not in ('owner', 'admin')
          and not exists (select from app_private.prayer_attendance_delegates d
            where d.prayer_id=prayer.id and d.member_id=m.id and d.account_id=m.auth_user_id)))
      order by m.name, m.id limit 12
    ) row), '[]'::jsonb);
  end if;

  if ((op='prayer_attendance_grant' and can_assign)
    or (op in ('prayer_attendance_mark', 'prayer_attendance_remove') and can_record)
    or (self_reporting and can_self_record and not (args ? 'member'))) is not true then return null; end if;

  -- A self check targets only the caller's current linked roster entry.
  select * into target from public.members m
  where m.id=case when self_reporting then me.id else (args->>'member')::uuid end
    and (self_reporting or m.id<>me.id) for share;
  if not found or (self_reporting and target.auth_user_id is distinct from auth.uid()) then return null; end if;
  if op<>'prayer_attendance_remove' and (target.status not in ('active','care')
    or coalesce(target.custom_fields, '{}'::jsonb) @> '{"test_account":true}'
    or coalesce(lower(trim(target.email)),'') like '%@merged.local'
    or exists (select from public.deleted_auth_users u where u.auth_user_id=target.auth_user_id)) then return null; end if;

  if op='prayer_attendance_grant' then
    if target.auth_user_id is null or target.role in ('owner', 'admin') then return null; end if;
    insert into app_private.prayer_attendance_delegates as d(prayer_id, member_id, account_id)
    values (prayer.id, target.id, target.auth_user_id)
    on conflict (prayer_id, member_id) do update set account_id=excluded.account_id
    where d.account_id<>excluded.account_id;
    if found then
      perform public.record_audit_log('permission.prayer_attendance.grant', 'prayer_meetings', prayer.id,
        null, jsonb_build_object('member_id', target.id));
    end if;
    return '{"ok":true}';
  end if;

  if marking and gathering.id is null then
    deadline := (today+1)::timestamp at time zone 'America/Los_Angeles';
    insert into app_private.gatherings(prayer_id, event_date, opened_by, closes_at, expires_at, code_hash, prayer_board)
    values (prayer.id, today, me.id, deadline, deadline+(select access_days from app_private.space_policy)*interval '24 hours',
      sha256(convert_to(gen_random_uuid()::text, 'UTF8')), true) returning * into gathering;
  end if;
  if gathering.id is null then return '{"ok":true}'; end if;

  if marking then
    if target.auth_user_id is null then
      insert into app_private.prayer_attendance_unlinked(session_id, member_id) values (gathering.id, target.id)
      on conflict do nothing;
    else
      delete from app_private.prayer_attendance_unlinked where session_id=gathering.id and member_id=target.id;
      insert into app_private.self_checkins as c(session_id, account, member, confirmed_at, self_reported)
      values(gathering.id, target.auth_user_id, target.id, now_at, self_reporting)
      on conflict(session_id, account, member) do update set
        confirmed_at=case when c.revoked_at is null then coalesce(c.confirmed_at, excluded.confirmed_at)
          else excluded.confirmed_at end,
        revoked_at=null, self_reported=excluded.self_reported
      where c.confirmed_at is null or c.revoked_at is not null or (c.self_reported and not excluded.self_reported);
    end if;
    if not found then return '{"ok":true}'; end if;
  else
    update app_private.self_checkins set revoked_at=now_at where session_id=gathering.id and member=target.id
      and confirmed_at is not null and revoked_at is null;
    get diagnostics removed_linked = row_count;
    delete from app_private.prayer_attendance_unlinked where session_id=gathering.id and member_id=target.id;
    if removed_linked>0 then
      update app_private.shared_prayers set hidden=true, revision=gen_random_uuid()
      where session_id=gathering.id and member=target.id;
    elsif not found then return '{"ok":true}'; end if;
  end if;
  perform public.record_audit_log(case when marking then 'checkin.add' else 'checkin.revoke' end,
    'gatherings', gathering.id, null, null, jsonb_build_object('member', target.id) ||
      case when marking then jsonb_build_object('self_reported', self_reporting) else '{}'::jsonb end);
  return '{"ok":true}';
end; $$;
