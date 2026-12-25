-- The server picks the Seattle date. Clients cannot choose an event or another member.
create or replace function app_private.worship_seattle_date()
returns date language sql stable set search_path = '' as $$
  select (statement_timestamp() at time zone 'America/Los_Angeles')::date;
$$;
revoke all on function app_private.worship_seattle_date() from public, anon, authenticated, service_role;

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
  if coalesce(me.custom_fields @> '{"test_account":true}', false) then return '{"state":"unavailable"}'; end if;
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
revoke all on function public.my_sunday_worship(uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.my_sunday_worship(uuid, uuid, text) to authenticated;
