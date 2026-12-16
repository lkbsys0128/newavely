-- Assign attendance duties per prayer meeting without changing the member's app role.
create table app_private.prayer_attendance_delegates (
  prayer_id uuid not null references public.prayer_meetings on delete cascade,
  member_id uuid not null references public.members on delete cascade,
  account_id uuid not null references auth.users on delete cascade,
  primary key (prayer_id, member_id)
);

-- Unlinked members belong on the attendance roster without gaining account-based sharing access.
create table app_private.prayer_attendance_unlinked (
  session_id uuid not null references app_private.gatherings on delete cascade,
  member_id uuid not null references public.members on delete cascade,
  primary key (session_id, member_id)
);

alter table app_private.prayer_attendance_delegates enable row level security;
alter table app_private.prayer_attendance_unlinked enable row level security;
revoke all on app_private.prayer_attendance_delegates, app_private.prayer_attendance_unlinked
  from public, anon, authenticated, service_role;

-- A change of meeting date must not move past attendance or sharing into the new date.
alter table app_private.gatherings drop constraint gatherings_prayer_id_key;
alter table app_private.gatherings add unique (prayer_id, event_date);

alter function public.my_gatherings(uuid, uuid, text, jsonb) set schema app_private;
revoke all on function app_private.my_gatherings(uuid, uuid, text, jsonb) from public, anon, authenticated, service_role;

create function public.my_gatherings(expected_account uuid, expected_member uuid, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  payload jsonb;
  upcoming jsonb;
begin
  -- Keep the published RPC for group, worship and prayer sharing. Old clients cannot use prayer codes.
  if op in ('open', 'check', 'rotate', 'roster', 'revoke', 'cancel', 'candidates', 'confirm_prayer') then
    perform app_private.space_actor(expected_account, expected_member);
    if op in ('candidates', 'confirm_prayer') or (op='open' and exists (
      select from public.prayer_meetings where id=(args->>'source')::uuid
    )) or exists (
      select from app_private.gatherings where id=(args->>'session')::uuid and prayer_id is not null
    ) then return null; end if;
  end if;
  payload := app_private.my_gatherings(expected_account, expected_member, op, args);
  if op='sessions' and args->'includeUpcomingPrayers'='true'::jsonb then
    select coalesce(jsonb_agg(jsonb_build_object('source', p.id, 'kind', 'prayer', 'scope', null,
      'date', p.event_date, 'session', null, 'today', false, 'eligible', true,
      'manager', false, 'confirmed', false, 'state', 'waiting') order by p.event_date), '[]'::jsonb)
    into upcoming from public.prayer_meetings p
    where p.event_date>(statement_timestamp() at time zone 'America/Los_Angeles')::date;
    payload := jsonb_set(payload, '{items}', (payload->'items') || upcoming);
  end if;
  return payload;
end; $$;

create function public.my_prayer_attendance(expected_account uuid, expected_member uuid, op text, args jsonb)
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
  marking boolean := op='prayer_attendance_mark';
  roster jsonb;
  delegates jsonb;
  removed_linked integer;
begin
  if op in ('prayer_attendance_grant', 'prayer_attendance_revoke', 'prayer_attendance_mark', 'prayer_attendance_remove') then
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

  if op='prayer_attendance_view' then
    if can_record or me.role in ('owner', 'admin') then
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'group', t.name)
        order by m.name, m.id), '[]'::jsonb) into roster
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
      'canAssign', can_assign, 'canRecord', can_record, 'cancelled', coalesce(gathering.cancelled, false),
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
    or (op in ('prayer_attendance_mark', 'prayer_attendance_remove') and can_record)) is not true then return null; end if;

  select * into target from public.members m where m.id=(args->>'member')::uuid and m.id<>me.id for share;
  if not found then return null; end if;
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
      insert into app_private.self_checkins as c(session_id, account, member, confirmed_at)
      values(gathering.id, target.auth_user_id, target.id, now_at)
      on conflict(session_id, account, member) do update set confirmed_at=excluded.confirmed_at, revoked_at=null
      where c.confirmed_at is null or c.revoked_at is not null;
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
    'gatherings', gathering.id, null, null, jsonb_build_object('member', target.id));
  return '{"ok":true}';
end; $$;

revoke all on function public.my_gatherings(uuid, uuid, text, jsonb), public.my_prayer_attendance(uuid, uuid, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.my_gatherings(uuid, uuid, text, jsonb), public.my_prayer_attendance(uuid, uuid, text, jsonb)
  to authenticated;
