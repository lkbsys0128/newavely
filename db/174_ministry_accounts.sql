-- Newavely migration 174: 174_ministry_accounts.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 174';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 174) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 174';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 174) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 174';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 174';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '174_' or m.version = '174'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 174: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 174';
  end if;
end $newavely_once$;

-- Keep account classification independent of roles, team grants and Auth IDs.
-- Existing members, test accounts and attendance records are not rewritten.

create or replace function app_private.guard_member_test_account() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  previous_flag jsonb;
  previous_ministry jsonb;
  actor_id uuid;
  db_role text;
begin
  if tg_op='UPDATE' then
    previous_flag:=old.custom_fields->'test_account';
    previous_ministry:=old.custom_fields->'ministry_account';
  end if;
  if new.custom_fields->'test_account' is not distinct from previous_flag
     and new.custom_fields->'ministry_account' is not distinct from previous_ministry then
    return new;
  end if;

  if (new.custom_fields ? 'ministry_account' and jsonb_typeof(new.custom_fields->'ministry_account') <> 'boolean')
    or (new.custom_fields->>'ministry_account'='true' and new.custom_fields->>'test_account'='true') then
    raise exception 'Invalid account classification' using errcode='22023';
  end if;
  actor_id:=auth.uid();
  if actor_id is not null then
    if exists(select from public.members m where m.auth_user_id=actor_id
      and m.status in ('active','care') and m.role in ('owner','admin')
      and not exists(select from public.deleted_auth_users d where d.auth_user_id=actor_id)) then
      return new;
    end if;
  else
    -- Server-only maintenance/fixtures retain their existing trusted access.
    -- SECURITY DEFINER changes current_user, not the caller's SET ROLE setting.
    db_role:=coalesce(nullif(current_setting('role',true),'none'),session_user::text);
    if db_role in ('postgres','supabase_admin','service_role') then return new; end if;
  end if;
  raise exception 'Only registered administrators may change account classification' using errcode='42501';
end $$;

-- Approve only the pending Google registration itself. Never locate/merge a
-- member by email, copy a personal role, or grant team access implicitly.
create function public.approve_ministry_account(p_request uuid, p_name text)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor public.members := app_private.worship_assignment_actor();
  req public.member_link_requests;
  profile public.members;
begin
  if actor.id is null or actor.role not in ('owner','admin') then
    raise exception '관리자 권한이 필요합니다.' using errcode='42501';
  end if;
  if coalesce(length(btrim(p_name)),0) not between 1 and 80 or p_name !~ '[^[:space:]]' then
    raise exception '팀 표시 이름을 확인해주세요.' using errcode='22023';
  end if;
  select * into req from public.member_link_requests
    where id=p_request and status='pending' and target_member_id is null for update;
  if not found then raise exception '승인 가능한 신규 요청이 아닙니다.'; end if;
  select * into profile from public.members m
    where m.id=req.requester_member_id and m.status='new' and m.role='member'
      and m.group_id is null and m.custom_fields->>'onboarding_status'='profile_link_required'
      and m.custom_fields->>'test_account' is distinct from 'true'
      and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
      and exists(select from auth.users u where u.id=m.auth_user_id and nullif(lower(btrim(u.email)),'')=m.email)
    for update;
  if not found then raise exception '신규 로그인 계정과 이메일을 확인해주세요. 기존 계정은 멤버 관리에서 유형을 변경하세요.'; end if;

  update public.members set name=btrim(p_name),status='active',updated_at=now(),
    custom_fields=(custom_fields-'onboarding_status') || '{"ministry_account":true}'::jsonb
    where id=profile.id;
  update public.member_link_requests set status='approved',resolved_at=now(),resolved_by_member_id=actor.id
    where id=req.id;
  perform public.record_audit_log('member_link_request.approve','member_link_requests',req.id,null,
    jsonb_build_object('status','approved','member_id',profile.id),jsonb_build_object('account_kind','ministry'));
end $$;
revoke all on function public.approve_ministry_account(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.approve_ministry_account(uuid,text) to authenticated;

create or replace function public.get_public_dashboard_members()
returns table (
  id uuid,
  name text,
  group_id uuid,
  group_name text,
  status member_status,
  custom_fields jsonb,
  is_merged_placeholder boolean,
  attendance_records jsonb
)
language sql
stable
security definer
set search_path = public
as $$
  select
    m.id,
    m.name,
    m.group_id,
    coalesce(g.name, '미배정') as group_name,
    m.status,
    jsonb_strip_nulls(
      jsonb_build_object(
        'english_name', m.custom_fields -> 'english_name',
        'gender', m.custom_fields -> 'gender',
        'birthdate', m.custom_fields -> 'birthdate',
        'age', m.custom_fields -> 'age',
        'job', m.custom_fields -> 'job',
        'ministry_account', m.custom_fields -> 'ministry_account',
        'test_account', m.custom_fields -> 'test_account',
        'community_leader_role', m.custom_fields -> 'community_leader_role',
        'ministries', m.custom_fields -> 'ministries',
        'ministry_1', m.custom_fields -> 'ministry_1',
        'ministry_2', m.custom_fields -> 'ministry_2'
      )
    ) as custom_fields,
    coalesce(m.email, '') ilike '%@merged.local' as is_merged_placeholder,
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'event_id', ar.event_id,
          'status', ar.status
        )
      ) filter (where ar.id is not null),
      '[]'::jsonb
    ) as attendance_records
  from members m
  left join groups g on g.id = m.group_id
  left join attendance_records ar on ar.member_id = m.id
  where public.is_registered_member()
  group by m.id, g.name
  order by m.name;
$$;

create or replace function public.get_public_permission_role_counts()
returns table (
  role member_role,
  member_count bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    m.role,
    count(*) as member_count
  from members m
  where public.is_registered_member() and m.status <> 'inactive'
    and coalesce(m.email, '') not ilike '%@merged.local'
    and coalesce((m.custom_fields ->> 'test_account')::boolean, false) = false
    and m.custom_fields->>'ministry_account' is distinct from 'true'
  group by m.role
  order by m.role;
$$;

create or replace function app_private.checklist_member(p_id uuid) returns boolean
language sql stable set search_path='' as $$
  select exists(select from public.members m left join public.groups g on g.id=m.group_id
    where m.id=p_id and (m.status in ('active','care') or (m.status='new' and m.group_id is not null))
      and (m.custom_fields->'test_account') is distinct from 'true'::jsonb
      and m.custom_fields->>'ministry_account' is distinct from 'true'
      and coalesce(trim(m.email),'') not ilike '%@merged.local'
      and coalesce(g.name,'') not like '%공동체 리더%')
$$;

create or replace function public.get_dashboard_birthdays()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  current_month integer := extract(month from now() at time zone 'America/Los_Angeles');
  birthdays jsonb;
begin
  if auth.uid() is null or public.is_registered_member() is not true
    or exists (select from public.deleted_auth_users d where d.auth_user_id = auth.uid()) then
    raise exception 'dashboard_birthdays_forbidden' using errcode = '42501';
  end if;

  select jsonb_agg(
    jsonb_build_object('name', m.name, 'day', split_part(b.birthdate, '-', 3)::integer)
    order by split_part(b.birthdate, '-', 3)::integer, m.name, m.id
  ) into birthdays
  from public.members m
  cross join lateral (values (btrim(m.custom_fields->>'birthdate'))) b(birthdate)
  where m.status in ('active', 'care')
    and coalesce(m.email, '') not ilike '%@merged.local'
    and not (coalesce(m.custom_fields, '{}'::jsonb) @> '{"test_account":true}')
    and m.custom_fields->>'ministry_account' is distinct from 'true'
    and not exists (select from public.deleted_auth_users d where d.auth_user_id = m.auth_user_id)
    and lpad(split_part(b.birthdate, '-', 2), 2, '0') = lpad(current_month::text, 2, '0')
    and b.birthdate ~ '^[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}$'
    and pg_input_is_valid(b.birthdate, 'date');

  return jsonb_build_object('month', current_month, 'members', coalesce(birthdays, '[]'::jsonb));
end;
$$;

create or replace function app_private.year_roster() returns jsonb language sql stable set search_path='' as $$
  with live as (
    select g.id,g.name,g.leader_member_id as "leaderId",l.name as "leaderName",g.target_size as capacity
    from public.groups g left join public.members l on l.id=g.leader_member_id
    where g.archived_year is null and g.name not like '%공동체 리더%'
  ), people as (
    select m.id,m.name,m.group_id as "groupId",m.role,m.status
    from public.members m left join live g on g.id=m.group_id
    where ((g.id is not null and m.status<>'inactive') or (m.group_id is null and m.status in ('active','care')))
      and coalesce(m.email,'') not ilike '%@merged.local'
      and m.custom_fields->>'test_account' is distinct from 'true'
      and m.custom_fields->>'ministry_account' is distinct from 'true'
      and m.custom_fields->>'role_lab' is distinct from 'true'
      and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
  )
  select jsonb_build_object(
    'groups',coalesce((select jsonb_agg(g order by g.name,g.id) from live g),'[]'),
    'members',coalesce((select jsonb_agg(p order by p.name,p.id) from people p),'[]'),
    'excluded', (select count(*) from public.members m join live g on m.group_id=g.id
      where not exists(select from people p where p.id=m.id)))
$$;

create or replace function public.read_announcement_birthdays(p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  week jsonb := public.read_weekly_announcements(p_day);
  names jsonb;
begin
  if coalesce((week->>'editor')::boolean,false) is not true then
    raise exception 'forbidden' using errcode='42501';
  end if;

  select jsonb_agg(btrim(regexp_replace(m.name,'[[:space:]]+',' ','g'))
    order by split_part(b.birthdate,'-',3)::integer,m.name,m.id) into names
  from public.members m
  cross join lateral (values (btrim(m.custom_fields->>'birthdate'))) b(birthdate)
  where m.status='active' and m.name ~ '[^[:space:]]'
    and coalesce(m.email,'') not ilike '%@merged.local'
    and not (coalesce(m.custom_fields,'{}'::jsonb) @> '{"test_account":true}')
    and m.custom_fields->>'ministry_account' is distinct from 'true'
    and not exists (select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
    and b.birthdate ~ '^[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}$'
    and pg_input_is_valid(b.birthdate,'date')
    and lpad(split_part(b.birthdate,'-',2),2,'0')=to_char(p_day,'MM');

  return jsonb_build_object('month',to_char(p_day,'YYYY-MM'),'names',coalesce(names,'[]'::jsonb));
end $$;

create or replace function public.my_sunday_worship(expected_account uuid, expected_member uuid, op text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me public.members := app_private.space_actor(expected_account, expected_member);
  today date := app_private.worship_seattle_date();
  event public.attendance_events;
  existing_status public.attendance_records.status%type;
  inserted_id uuid;
begin
  if op is null or op not in ('worship_status', 'worship_check') then return null; end if;
  if me.custom_fields->>'ministry_account'='true' or coalesce(me.custom_fields @> '{"test_account":true}', false) then return '{"state":"unavailable"}'; end if;
  if extract(isodow from today) <> 7 then return '{"state":"closed"}'; end if;

  if op = 'worship_check' then
    -- Coordinate lazy event creation with the existing cron and manager RPC.
    perform pg_advisory_xact_lock(hashtextextended('newavely:attendance-event-provisioning', 0));
  end if;

  -- A legacy duplicate event must not allow a second check-in or bypass a correction.
  select r.status into existing_status
  from public.attendance_records r join public.attendance_events e on e.id = r.event_id
  where r.member_id = me.id and e.event_date = today and e.title = '주일 예배'
  order by (r.status <> 'present') desc limit 1;
  if found then
    return jsonb_build_object('state', case when existing_status = 'present' then 'confirmed' else 'correction' end);
  end if;
  if op = 'worship_status' then return '{"state":"open"}'; end if;

  select e.* into event from public.attendance_events e
  where e.event_date = today and e.title = '주일 예배'
  order by exists (
    select 1 from app_private.gatherings g where g.event_id = e.id and g.group_id is null
  ) desc, e.created_at, e.id limit 1 for key share;
  if not found then
    insert into public.attendance_events(event_date, title, created_by_member_id)
    values(today, '주일 예배', me.id) returning * into event;
    perform public.record_audit_log('attendance_event.create', 'attendance_events', event.id,
      null, to_jsonb(event), '{"source":"sunday_self_checkin"}');
  end if;

  insert into public.attendance_records(event_id, member_id, status, checked_by_member_id, checked_at)
  values(event.id, me.id, 'present', me.id, now())
  on conflict(event_id, member_id) do nothing returning id into inserted_id;
  if inserted_id is null then
    -- A concurrent administrator write wins and remains untouched.
    select r.status into existing_status from public.attendance_records r
    where r.event_id = event.id and r.member_id = me.id;
    return jsonb_build_object('state', case when existing_status = 'present' then 'confirmed' else 'correction' end);
  end if;

  perform public.record_audit_log('checkin.confirm', 'attendance_records', inserted_id,
    null, null, jsonb_build_object('source', 'sunday_self_checkin', 'event', event.id));
  return '{"state":"confirmed"}';
end;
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
  is_admin boolean := coalesce(me.role in ('owner', 'admin'), false);
  can_assign boolean;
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

  can_record := prayer.event_date<=today and not coalesce(gathering.cancelled, false)
    and (is_admin or (prayer.event_date=today and exists (
    select from app_private.prayer_attendance_delegates d
    where d.prayer_id=prayer.id and d.member_id=me.id and d.account_id=auth.uid()
  )));
  can_assign := is_admin and prayer.event_date>=today and not coalesce(gathering.cancelled, false);
  can_self_record := can_record and me.custom_fields->>'ministry_account' is distinct from 'true'
    and not (coalesce(me.custom_fields, '{}'::jsonb) @> '{"test_account":true}');

  if op='prayer_attendance_view' then
    if can_record or is_admin then
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'group', t.name,
        'selfReported', exists (
          select from app_private.self_checkins c
          where c.session_id=gathering.id and c.member=m.id and c.account=m.auth_user_id
            and c.confirmed_at is not null and c.revoked_at is null and c.self_reported
        )) order by m.name, m.id), '[]'::jsonb) into roster
      from public.members m left join public.groups t on t.id=m.group_id
      where m.custom_fields->>'ministry_account' is distinct from 'true'
        and m.custom_fields->>'test_account' is distinct from 'true'
        and (exists (select from app_private.prayer_attendance_unlinked a
        where a.session_id=gathering.id and a.member_id=m.id)
        or exists (select from app_private.self_checkins c
          where c.session_id=gathering.id and c.member=m.id and c.confirmed_at is not null and c.revoked_at is null));
    end if;
    if can_assign then
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'group', t.name)
        order by m.name, m.id), '[]'::jsonb) into delegates
      from app_private.prayer_attendance_delegates d join public.members m on m.id=d.member_id
      left join public.groups t on t.id=m.group_id where d.prayer_id=prayer.id;
    end if;
    return jsonb_build_object('date', prayer.event_date, 'upcoming', prayer.event_date>today,
      'canAssign', can_assign, 'canRecord', can_record, 'canSelfRecord', can_self_record,
      'canConfirmSelf', is_admin and can_self_record,
      'canRemoveSelf', is_admin and can_record,
      'past', prayer.event_date<today,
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
        and (args->>'purpose'='delegate' or m.custom_fields->>'ministry_account' is distinct from 'true')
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
    and (self_reporting or m.id<>me.id or (is_admin and op='prayer_attendance_remove')) for share;
  if not found or (self_reporting and target.auth_user_id is distinct from auth.uid()) then return null; end if;
  if op<>'prayer_attendance_remove' and (target.status not in ('active','care')
    or (op<>'prayer_attendance_grant' and target.custom_fields->>'ministry_account'='true')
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
    deadline := (prayer.event_date+1)::timestamp at time zone 'America/Los_Angeles';
    insert into app_private.gatherings(prayer_id, event_date, opened_by, closes_at, expires_at, code_hash, prayer_board)
    values (prayer.id, prayer.event_date, me.id, deadline, deadline+(select access_days from app_private.space_policy)*interval '24 hours',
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
      values(gathering.id, target.auth_user_id, target.id, now_at, self_reporting and not is_admin)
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
    'gatherings', gathering.id, null, null, jsonb_build_object('member', target.id, 'event_date', prayer.event_date,
      'retroactive', prayer.event_date<today, 'self_check', self_reporting) ||
      case when marking then jsonb_build_object('self_reported', self_reporting and not is_admin) else '{}'::jsonb end);
  return '{"ok":true}';
end; $$;

create or replace function app_private.my_gatherings(expected_account uuid,expected_member uuid,op text,args jsonb)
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
  removed_session uuid;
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
        where d.group_id=me.group_id and m.custom_fields->>'ministry_account' is distinct from 'true'
          and not (m.custom_fields @> '{"test_account":true}')
      ),'[]'::jsonb))
    else '{}'::jsonb end) || jsonb_build_object('groupName',(select name from public.groups where id=me.group_id),
      'items',coalesce((select jsonb_agg(jsonb_build_object('source',e.source,'kind',e.kind,'scope',e.scope,
        'label',e.label,'date',e.meeting_day,'session',s.id,'today',e.meeting_day=today,'until',s.expires_at,
        'manager',e.manager and (s.id is null or e.kind in ('group','prayer') or s.opened_by=me.id),
        'board',coalesce(s.prayer_board,false),'canCancel',e.kind<>'prayer' or s.opened_by=me.id,'closesAt',s.closes_at,
        'eligible',me.custom_fields->>'ministry_account' is distinct from 'true'
          and (e.kind in ('prayer','worship') or e.scope=me.group_id),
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
    for removed_session in
      delete from app_private.shared_prayers p using app_private.gatherings s
        where s.id=p.session_id and p.member=me.id and p.account=auth.uid()
          and (p.hidden or s.prayer_sharing_closed or not app_private.attended(s,me.id,auth.uid()))
      returning p.session_id
    loop
      perform app_private.audit_shared_prayer('prayer.share.withdraw', removed_session, me.id);
    end loop;
    return '{"ok":true}';
  end if;
  -- Withdrawal is deletion. The owner can erase even after the sharing deadline.
  if op='withdraw' then
    delete from app_private.shared_prayers where session_id=sid and account=auth.uid() and member=me.id
      and revision=(args->>'revision')::uuid;
    if not found then return '{"error":"changed"}'; end if;
    perform app_private.audit_shared_prayer('prayer.share.withdraw', sid, me.id);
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
            and m.custom_fields->>'ministry_account' is distinct from 'true'
            and not exists(select from public.deleted_auth_users where auth_user_id=m.auth_user_id)
            and not app_private.attended(g,m.id,m.auth_user_id)
            and strpos(lower(m.name),lower(trim(args->>'query')))=1
          order by m.name,m.id limit 10
      ) candidate),'[]');
    end if;
    target := (args->>'member')::uuid;
    select m.auth_user_id into target_account from public.members m
      where m.id=target and m.id<>me.id and m.status in ('active','care')
        and m.custom_fields->>'ministry_account' is distinct from 'true'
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
          and m.custom_fields->>'ministry_account' is distinct from 'true'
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
    if me.custom_fields->>'ministry_account'='true' then return null; end if;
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
      'avatar',jsonb_build_object('kind','preset','preset',
        case when m.custom_fields->'profile_avatar'->>'kind'='preset'
          and app_private.is_member_avatar_preset(m.custom_fields->'profile_avatar'->>'preset')
        then m.custom_fields->'profile_avatar'->>'preset' else 'default' end),
      'name',m.name,'mine',m.id=me.id,'member',case when ev.manager then m.id end,
      'body',p.body,'revision',p.revision,'managed',coalesce(p.managed,false))
      order by coalesce(p.first_shared_at,p.consent_at) asc nulls last,m.name,m.id)
      from app_private.self_checkins a join public.members m on m.id=a.member
          and m.custom_fields->>'ministry_account' is distinct from 'true'
      left join app_private.shared_prayers p on p.session_id=a.session_id and p.member=a.member
        and p.account=a.account and not p.hidden
      where a.session_id=sid and app_private.attended(g,m.id,a.account)),'[]');
  end if;
  if op='prayers' then
    return coalesce((select jsonb_agg(jsonb_build_object(
      'avatar',jsonb_build_object('kind','preset','preset',
        case when m.custom_fields->'profile_avatar'->>'kind'='preset'
          and app_private.is_member_avatar_preset(m.custom_fields->'profile_avatar'->>'preset')
        then m.custom_fields->'profile_avatar'->>'preset' else 'default' end),
      'name',m.name,'body',p.body,'mine',p.account=auth.uid(),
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
    insert into app_private.shared_prayers as previous(session_id,account,member,body,managed)
      values(sid,target_account,target,trim(args->>'body'),op='share_for')
      on conflict(session_id,account,member) do update set body=excluded.body,managed=excluded.managed,
        first_shared_at=case when previous.hidden then excluded.consent_at
          else coalesce(previous.first_shared_at,previous.consent_at) end,
        consent_at=now(),revision=gen_random_uuid(),hidden=false;
    perform app_private.audit_shared_prayer(
      case when op='share_for' then
        case when prior.revision is null or prior.hidden then 'prayer.share_for.create' else 'prayer.share_for.update' end
      else
        case when prior.revision is null or prior.hidden then 'prayer.share.create' else 'prayer.share.update' end
      end,
      sid, target
    );
    return '{"ok":true}';
  end if;
  return null;
end; $$;
