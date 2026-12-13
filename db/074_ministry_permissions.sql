-- Extend the existing request/decision lifecycle; never assign a role or backfill grants.
alter table public.individual_permissions drop constraint individual_permissions_capability_check;
alter table public.individual_permissions add constraint individual_permissions_capability_check
  check (capability in ('bulletin','publish','sheetSync','sermons','calendar','attendanceCheck','attendanceManage','newFamily','linkManage'));

create or replace function public.manage_individual_permission(
  p_operation text,p_member_id uuid,p_capability text,p_expected_role public.member_role,
  p_id uuid default null,p_reason text default null,p_expires_on date default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  actor public.members%rowtype;
  target public.members%rowtype;
  ticket public.individual_permissions%rowtype;
  today date := (now() at time zone 'America/Los_Angeles')::date;
  note text := nullif(btrim(p_reason),'');
  outcome text;
begin
  if p_capability is null or p_capability not in ('bulletin','publish','sheetSync','sermons','calendar','attendanceCheck','attendanceManage','newFamily','linkManage')
    or p_operation is null or p_operation not in ('request','cancel','approve','reject','grant','revoke')
    or (p_operation='request' and note is null) or length(note)>400
    or (p_expires_on is not null and (p_operation not in ('grant','approve') or not isfinite(p_expires_on) or p_expires_on<today))
    then raise exception 'invalid_transition'; end if;

  perform pg_advisory_xact_lock(hashtextextended('newavely:permissions',0));
  select * into actor from public.members where auth_user_id=auth.uid() and status in ('active','care') for update;
  if not found or exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
    then raise exception 'access_denied'; end if;
  if p_operation in ('request','cancel') then
    if actor.id is distinct from p_member_id then raise exception 'access_denied'; end if;
  elsif actor.id=p_member_id or actor.role not in ('admin','owner') then
    raise exception 'access_denied';
  end if;
  select * into target from public.members where id=p_member_id and status in ('active','care') for update;
  if not found or target.role is distinct from p_expected_role or target.auth_user_id is null
    or exists(select from public.deleted_auth_users where auth_user_id=target.auth_user_id)
    then raise exception 'stale_request'; end if;
  if target.role in ('owner','admin') or (target.role='leader' and p_capability='attendanceCheck')
    or (target.role='welcome' and p_capability='newFamily') then raise exception 'access_denied'; end if;
  update public.individual_permissions set status='expired',updated_at=now()
    where member_id=target.id and capability=p_capability and status='granted' and expires_on<today;

  if p_operation in ('request','grant') then
    if p_id is not null then raise exception 'invalid_transition'; end if;
    insert into public.individual_permissions(member_id,account_id,capability,status,reason,decision,expires_on)
    values(target.id,target.auth_user_id,p_capability,case when p_operation='request' then 'pending' else 'granted' end,
      case when p_operation='request' then note end,case when p_operation='grant' then note end,p_expires_on)
    returning * into ticket;
  else
    outcome := case p_operation when 'cancel' then 'cancelled' when 'approve' then 'granted'
      when 'reject' then 'rejected' when 'revoke' then 'revoked' end;
    update public.individual_permissions set status=outcome,updated_at=now(),decision=note,
      expires_on=case when p_operation='approve' then p_expires_on else expires_on end
    where id=p_id and member_id=target.id and account_id=target.auth_user_id and capability=p_capability
      and status=case when p_operation='revoke' then 'granted' else 'pending' end
    returning * into ticket;
    if not found then raise exception 'stale_request'; end if;
  end if;
  perform public.record_audit_log('permission.individual.'||p_operation,'individual_permissions',ticket.id,null,
    jsonb_build_object('member_id',target.id,'capability',ticket.capability,'status',ticket.status,'expires_on',ticket.expires_on),
    jsonb_build_object('actor_id',actor.id));
end $$;
create or replace function app_private.close_individual_permissions()
returns trigger language plpgsql security definer set search_path='' as $$
declare item record;
begin
  for item in
    update public.individual_permissions set updated_at=now(),
      status=case status when 'pending' then 'cancelled' else 'revoked' end
    where member_id=new.id and (status='pending' or (status='granted' and (
      new.auth_user_id is distinct from old.auth_user_id or new.status not in ('active','care') or new.role in ('owner','admin')
      or (new.role='leader' and capability='attendanceCheck') or (new.role='welcome' and capability='newFamily')
    ))) returning id,capability,status
  loop
    perform public.record_audit_log('permission.individual.close','individual_permissions',item.id,null,
      jsonb_build_object('member_id',new.id,'capability',item.capability,'status',item.status),'{}'::jsonb);
  end loop;
  return new;
end $$;

-- Managers can provision events and record visitor/newcomer counts, not remove events or check members.
grant select, insert, update on public.attendance_extra_counts to authenticated;
create policy "individual event creation" on public.attendance_events for insert to authenticated
  with check ('attendanceManage'=any(public.my_individual_permissions()) and created_by_member_id=public.current_member_id()
    and title in ('주일 예배','순모임'));
create policy "individual extra read" on public.attendance_extra_counts for select to authenticated
  using ('attendanceManage'=any(public.my_individual_permissions()));
create policy "individual extra insert" on public.attendance_extra_counts for insert to authenticated
  with check ('attendanceManage'=any(public.my_individual_permissions()) and updated_by_member_id=public.current_member_id()
    and clergy_count=0 and team_leader_count=0);
create policy "individual extra update" on public.attendance_extra_counts for update to authenticated
  using ('attendanceManage'=any(public.my_individual_permissions()))
  with check ('attendanceManage'=any(public.my_individual_permissions()) and updated_by_member_id=public.current_member_id()
    and clergy_count=0 and team_leader_count=0);

create or replace function public.ensure_attendance_events(
  p_event_date date,
  p_titles text[] default array['주일 예배', '순모임'],
  p_only_if_empty boolean default false
) returns text[]
language plpgsql security invoker set search_path = ''
as $$
declare
  actor public.members%rowtype;
  inserted public.attendance_events%rowtype;
  event_title text;
  created_titles text[] := '{}';
  cron_actor boolean := current_user = 'service_role';
begin
  if not cron_actor then
    select * into actor from public.members where auth_user_id = auth.uid();
    if actor.id is null or actor.status not in ('active', 'care')
      or (actor.role not in ('owner', 'admin', 'leader', 'staff') and not ('attendanceManage'=any(public.my_individual_permissions())))
      or exists(select 1 from public.deleted_auth_users where auth_user_id = auth.uid()) then
      raise exception 'Attendance event creation is not permitted' using errcode = '42501';
    end if;
  end if;
  if p_event_date is null or not isfinite(p_event_date) or p_only_if_empty is null
    or p_titles is null or cardinality(p_titles) not between 1 and 2
    or array_position(p_titles, null) is not null
    or not p_titles <@ array['주일 예배', '순모임']::text[]
    or (select count(distinct t) from unnest(p_titles) t) <> cardinality(p_titles) then
    raise exception 'Invalid attendance event input' using errcode = '22023';
  end if;

  -- The shared creation lock also covers the legacy empty-database bootstrap.
  -- Attendance recording itself is not serialized by this lock.
  perform pg_advisory_xact_lock(hashtextextended('newavely:attendance-event-provisioning', 0));
  if p_only_if_empty and exists(select 1 from public.attendance_events) then
    return created_titles;
  end if;
  foreach event_title in array p_titles loop
    if exists(select 1 from public.attendance_events e
      where e.event_date = p_event_date and e.title = event_title) then continue; end if;
    insert into public.attendance_events(event_date, title, created_by_member_id)
      values(p_event_date, event_title, actor.id) returning * into inserted;
    if cron_actor then
      insert into public.audit_logs(action, target_table, target_id, after_data, metadata)
        values('attendance_event.create', 'attendance_events', inserted.id, to_jsonb(inserted),
          jsonb_build_object('source', 'scheduled_attendance'));
    else
      perform public.record_audit_log('attendance_event.create', 'attendance_events', inserted.id,
        null, to_jsonb(inserted), jsonb_build_object('source', 'attendance_provisioning'));
    end if;
    created_titles := array_append(created_titles, event_title);
  end loop;
  return created_titles;
end;
$$;
revoke all on function public.ensure_attendance_events(date,text[],boolean) from public, anon;
grant execute on function public.ensure_attendance_events(date,text[],boolean) to authenticated, service_role;

grant select,insert,delete on public.important_links to authenticated;
create policy "individual link insert" on public.important_links for insert to authenticated
  with check ('linkManage'=any(public.my_individual_permissions()) and created_by_member_id=public.current_member_id()
    and url ~* '^https?://');
create policy "individual link delete" on public.important_links for delete to authenticated
  using ('linkManage'=any(public.my_individual_permissions()));

grant select,insert,update on public.new_family_applicants to authenticated;
create policy "individual newcomer read" on public.new_family_applicants for select to authenticated
  using ('newFamily'=any(public.my_individual_permissions()));
create policy "individual newcomer sync" on public.new_family_applicants for insert to authenticated
  with check ('newFamily'=any(public.my_individual_permissions()) and converted_member_id is null and converted_at is null);
create policy "individual newcomer update" on public.new_family_applicants for update to authenticated
  using ('newFamily'=any(public.my_individual_permissions()))
  with check ('newFamily'=any(public.my_individual_permissions()));

-- An ordinary sheet upsert or edit cannot relink a conversion.
create function app_private.protect_newcomer_conversion()
returns trigger language plpgsql set search_path='' as $$
begin
  if current_user='authenticated' and (new.converted_member_id is distinct from old.converted_member_id
    or new.converted_at is distinct from old.converted_at)
    and 'newFamily'=any(public.my_individual_permissions()) then raise exception 'use_conversion_rpc'; end if;
  return new;
end $$;
revoke all on function app_private.protect_newcomer_conversion() from public,anon,authenticated;
create trigger protect_newcomer_conversion before update of converted_member_id,converted_at on public.new_family_applicants
  for each row execute function app_private.protect_newcomer_conversion();

-- One locked conversion, with no general INSERT/SELECT permission on members.
create function public.convert_new_family_applicant(
  p_applicant_id uuid, p_group_id uuid, p_updated_at timestamptz, p_address text, p_baptism text, p_fields jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  prior public.new_family_applicants%rowtype;
  saved public.new_family_applicants%rowtype;
  member uuid;
  fields jsonb;
begin
  if not coalesce(public.is_registered_member(),false)
    or exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
    or not (coalesce(public.current_member_role() in ('owner','admin','welcome'),false)
      or 'newFamily'=any(public.my_individual_permissions())) then raise exception 'access_denied'; end if;
  select * into prior from public.new_family_applicants where id=p_applicant_id for update;
  if not found or prior.converted_member_id is not null or prior.updated_at is distinct from p_updated_at
    then raise exception 'stale_application'; end if;
  select coalesce(jsonb_object_agg(key,value),'{}') into fields from jsonb_each(p_fields)
  where key in ('source','expected_group','gender','birthdate','age','new_family_assignee',
    'new_family_week_2_attendance_date','new_family_week_3_attendance_date','new_family_completion_due_date',
    'new_family_first_visit_date','new_family_visit_purpose','new_family_visit_path','new_family_referrer_name',
    'new_family_preferred_language','new_family_privacy_consent','new_family_ride_needed')
    and jsonb_typeof(value) in ('string','number','null');
  insert into public.members(name,email,phone,group_id,role,status,address,baptism_status,care_notes,custom_fields)
    values(prior.name,coalesce(nullif(prior.email,''),'new-family-'||prior.id||'@placeholder.local'),
      coalesce(nullif(prior.phone,''),'미입력'),p_group_id,'member','new',p_address,p_baptism,
      coalesce(nullif(prior.memo,''),'새가족 신청에서 멤버로 등록됨'),
      fields || jsonb_build_object('new_family_applicant_id',prior.id,'group_interest',prior.group_interest))
    returning id into member;
  update public.new_family_applicants set status='completed',converted_member_id=member,converted_at=now(),updated_at=now()
    where id=prior.id returning * into saved;
  perform public.record_audit_log('new_family.convert_to_member','new_family_applicants',prior.id,
    to_jsonb(prior),to_jsonb(saved),jsonb_build_object('memberId',member));
  return member;
end $$;
revoke all on function public.convert_new_family_applicant(uuid,uuid,timestamptz,text,text,jsonb) from public,anon;
grant execute on function public.convert_new_family_applicant(uuid,uuid,timestamptz,text,text,jsonb) to authenticated;

-- Mirror the checklist roster. No grants on members or attendance_records.
create function app_private.checklist_member(p_id uuid) returns boolean
language sql stable set search_path='' as $$
  select exists(select from public.members m left join public.groups g on g.id=m.group_id
    where m.id=p_id and (m.status in ('active','care') or (m.status='new' and m.group_id is not null))
      and (m.custom_fields->'test_account') is distinct from 'true'::jsonb
      and coalesce(trim(m.email),'') not ilike '%@merged.local'
      and coalesce(g.name,'') not like '%공동체 리더%')
$$;
revoke all on function app_private.checklist_member(uuid) from public,anon,authenticated;

create function public.delegated_attendance_notes(p_event_id uuid)
returns table(member_id uuid,event_id uuid,note text,excuse_start_date date,excuse_end_date date)
language sql stable security definer set search_path='' as $$
  select r.member_id,r.event_id,r.note,r.excuse_start_date,r.excuse_end_date
  from public.attendance_events e join public.attendance_records r on e.id=r.event_id
  where 'attendanceCheck'=any(public.my_individual_permissions())
    and e.event_date=(select event_date from public.attendance_events where id=p_event_id)
    and (r.note is not null or r.excuse_start_date is not null or r.excuse_end_date is not null)
    and app_private.checklist_member(r.member_id)
$$;

-- The native group-scoped path remains invoker-only. Delegation uses the same lock order
-- and preserves notes on toggles. A null present flag denotes a reason update.
create function public.set_delegated_attendance(
  p_member_id uuid,p_event_ids uuid[],p_present boolean,p_note text default null,
  p_start date default null,p_end date default null
) returns void language plpgsql security definer set search_path='' as $$
declare
  actor uuid := public.current_member_id();
  event uuid;
  prior public.attendance_records%rowtype;
  saved public.attendance_records%rowtype;
  n integer := cardinality(p_event_ids);
begin
  if actor is null or not ('attendanceCheck'=any(public.my_individual_permissions()))
    or not app_private.checklist_member(p_member_id) then raise exception 'access_denied'; end if;
  if n is null or n=0 or (select count(*) from public.attendance_events where id=any(p_event_ids))<>n
    or (p_start is not null and p_end is not null and p_start>p_end)
    then raise exception 'invalid_attendance'; end if;
  if p_present is not null and (n>2 or (n=2 and not (
    select count(distinct event_date)=1 and count(distinct title)=2 and bool_and(title in ('주일 예배','순모임'))
    from public.attendance_events where id=any(p_event_ids)
  ))) then raise exception 'invalid_pair'; end if;

  for event in select id from unnest(p_event_ids) id order by id loop
    perform pg_advisory_xact_lock(hashtextextended(p_member_id::text || ':' || event::text,0));
    select * into prior from public.attendance_records where member_id=p_member_id and event_id=event for update;
    insert into public.attendance_records as r(event_id,member_id,status,note,excuse_start_date,excuse_end_date,checked_by_member_id,checked_at)
    values(event,p_member_id,case when p_present is null then 'excused'::public.attendance_status
        when p_present then 'present'::public.attendance_status else 'absent'::public.attendance_status end,
      case when p_present is null then p_note end,case when p_present is null then p_start end,
      case when p_present is null then p_end end,actor,clock_timestamp())
    on conflict(event_id,member_id) do update set
      status=case when p_present=false and (coalesce(r.note,'')<>'' or r.excuse_start_date is not null or r.excuse_end_date is not null)
        then 'excused'::public.attendance_status else excluded.status end,
      note=case when p_present is null then excluded.note else r.note end,
      excuse_start_date=case when p_present is null then excluded.excuse_start_date else r.excuse_start_date end,
      excuse_end_date=case when p_present is null then excluded.excuse_end_date else r.excuse_end_date end,
      checked_by_member_id=actor,checked_at=excluded.checked_at returning * into saved;
    perform public.record_audit_log(case when p_present is null then 'attendance.reason.update' else 'attendance.toggle' end,
      'attendance_records',saved.id,case when prior.id is not null then to_jsonb(prior) end,to_jsonb(saved),
      jsonb_build_object('memberId',p_member_id,'eventId',event,'nextPresent',p_present,'combined',n=2,'delegated',true));
  end loop;
end $$;
revoke all on function public.delegated_attendance_notes(uuid),public.set_delegated_attendance(uuid,uuid[],boolean,text,date,date)
  from public,anon;
grant execute on function public.delegated_attendance_notes(uuid),public.set_delegated_attendance(uuid,uuid[],boolean,text,date,date)
  to authenticated;
