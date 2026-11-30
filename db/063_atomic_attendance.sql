-- Apply before deploying the optimized attendance actions.
create or replace function public.set_member_attendance(
  p_member_id uuid, p_event_ids uuid[], p_present boolean
) returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  actor members%rowtype;
  target_group uuid;
  event_id_to_save uuid;
  before_row attendance_records%rowtype;
  after_row attendance_records%rowtype;
  inserted_id uuid;
  event_count integer;
begin
  select * into actor from members where auth_user_id = auth.uid();
  if actor.id is null or actor.status not in ('active', 'care')
    or actor.role not in ('owner', 'admin', 'leader', 'staff', 'assistant')
    or exists (select 1 from deleted_auth_users where auth_user_id = auth.uid()) then
    raise exception '출석 변경 권한이 없습니다.' using errcode = '42501';
  end if;
  if p_member_id is null or p_present is null or p_event_ids is null
    or cardinality(p_event_ids) not between 1 and 2
    or array_position(p_event_ids, null) is not null
    or (select count(distinct id) from unnest(p_event_ids) id) <> cardinality(p_event_ids) then
    raise exception '출석 요청이 올바르지 않습니다.';
  end if;
  select group_id into target_group from members where id = p_member_id;
  if not found then raise exception '멤버를 찾을 수 없습니다.'; end if;
  if actor.id <> p_member_id then
    if actor.role = 'staff' and not (
      coalesce(target_group = actor.group_id, false)
      or exists (select 1 from groups where id = target_group and leader_member_id = actor.id)
    ) then raise exception '본인 순의 출석만 변경할 수 있습니다.' using errcode = '42501'; end if;
    if actor.role = 'assistant' and not coalesce(target_group = actor.group_id, false) then
      raise exception '본인 순의 출석만 변경할 수 있습니다.' using errcode = '42501';
    end if;
  end if;
  select count(*) into event_count from attendance_events where id = any(p_event_ids);
  if event_count <> cardinality(p_event_ids) then raise exception '출석 이벤트를 찾을 수 없습니다.'; end if;
  if event_count = 2 and not (
    select count(distinct event_date) = 1 and count(distinct title) = 2
      and bool_and(title in ('주일 예배', '순모임'))
    from attendance_events where id = any(p_event_ids)
  ) then raise exception '같은 날짜의 예배와 순모임만 함께 변경할 수 있습니다.'; end if;

  -- Stable lock order also serializes requests for records that do not yet exist.
  for event_id_to_save in select id from unnest(p_event_ids) id order by id loop
    perform pg_advisory_xact_lock(hashtextextended(p_member_id::text || ':' || event_id_to_save::text, 0));
    inserted_id := null;
    insert into attendance_records(event_id, member_id, status)
    values (event_id_to_save, p_member_id, 'absent')
    on conflict (event_id, member_id) do nothing returning id into inserted_id;
    select * into before_row from attendance_records
      where event_id = event_id_to_save and member_id = p_member_id for update;
    if not found then raise exception '출석 기록에 접근할 수 없습니다.' using errcode = '42501'; end if;
    update attendance_records set
      status = case when p_present then 'present'::attendance_status
        when coalesce(note, '') <> '' or excuse_start_date is not null or excuse_end_date is not null
          then 'excused'::attendance_status else 'absent'::attendance_status end,
      checked_by_member_id = actor.id, checked_at = clock_timestamp()
      where id = before_row.id returning * into after_row;
    if not found then raise exception '출석 기록을 변경할 수 없습니다.' using errcode = '42501'; end if;
    perform record_audit_log('attendance.toggle', 'attendance_records', after_row.id,
      case when inserted_id is null then to_jsonb(before_row) else null end,
      to_jsonb(after_row),
      jsonb_build_object('eventId', event_id_to_save, 'memberId', p_member_id,
        'nextPresent', p_present, 'combined', event_count = 2));
  end loop;
end;
$$;
revoke all on function public.set_member_attendance(uuid, uuid[], boolean) from public, anon;
grant execute on function public.set_member_attendance(uuid, uuid[], boolean) to authenticated;

