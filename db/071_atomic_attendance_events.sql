-- Apply before the app switches automatic and manual event creation to this RPC.
-- 069/070 are reserved by separate, not-yet-deployed audit branches.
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
      or actor.role not in ('owner', 'admin', 'leader', 'staff')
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
