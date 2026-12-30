-- Newavely migration 142: 142_attendance_reason_delete.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 142';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 142) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 142';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 142) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 142';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 142';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '142_' or m.version = '142'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 142: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 142';
  end if;
end $newavely_once$;

-- Mutations use caller identity, never a client-supplied actor or role.
create function public.save_attendance_reason(
  p_member_id uuid, p_event_ids uuid[], p_note text, p_start date, p_end date
) returns void language plpgsql security definer set search_path='' as $$
declare
  actor public.members%rowtype;
  target public.members%rowtype;
  eid uuid;
  prior public.attendance_records%rowtype;
  saved public.attendance_records%rowtype;
  n int := cardinality(p_event_ids);
  lab boolean := to_regclass('role_lab_sync.applied') is not null;
begin
  select * into actor from public.members where auth_user_id=auth.uid() for share;
  if actor.id is null or actor.status not in ('active','care')
    or actor.role not in ('owner','admin','leader','staff','assistant')
    or exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
  then raise exception 'attendance_denied' using errcode='42501'; end if;

  select * into target from public.members where id=p_member_id for share;
  if target.id is null or not app_private.checklist_member(target.id)
    or (actor.role in ('staff','assistant') and actor.id<>target.id and not (
      coalesce(target.group_id=actor.group_id,false) or
      (actor.role='staff' and exists(select from public.groups where id=target.group_id and leader_member_id=actor.id))
    ))
    or (lab and (actor.custom_fields->>'role_lab' is distinct from 'true'
      or target.custom_fields->>'role_lab' is distinct from 'true'
      or actor.group_id is distinct from target.group_id and actor.role in ('staff','assistant')))
  then raise exception 'attendance_denied' using errcode='42501'; end if;

  if n is null or n=0 or (p_start is null)<>(p_end is null)
    or p_start>p_end or not isfinite(p_start) or not isfinite(p_end)
    or (p_start is null and n<>1) then raise exception 'invalid_attendance'; end if;
  perform 1 from public.attendance_events where id=any(p_event_ids) order by id for share;
  if not (select count(*)=n and count(distinct title)=1
      and bool_and(title in ('주일 예배','순모임') and (p_start is null or event_date between p_start and p_end))
    from public.attendance_events where id=any(p_event_ids))
  then raise exception 'invalid_attendance'; end if;

  -- Same lock key and ordering as set_member_attendance, including first check-in.
  for eid in select id from unnest(p_event_ids) id order by id loop
    perform pg_advisory_xact_lock(hashtextextended(p_member_id::text || ':' || eid::text,0));
    select * into prior from public.attendance_records where event_id=eid and member_id=p_member_id for update;
    insert into public.attendance_records(event_id,member_id,status,note,excuse_start_date,excuse_end_date,checked_by_member_id,checked_at)
      values(eid,p_member_id,'excused',p_note,p_start,p_end,actor.id,clock_timestamp())
    on conflict(event_id,member_id) do update set status=excluded.status,note=excluded.note,
      excuse_start_date=excluded.excuse_start_date,excuse_end_date=excluded.excuse_end_date,
      checked_by_member_id=actor.id,checked_at=excluded.checked_at returning * into saved;
    perform public.record_audit_log('attendance.reason.update','attendance_records',saved.id,
      case when prior.id is not null then to_jsonb(prior) end,to_jsonb(saved),
      jsonb_build_object('memberId',p_member_id,'eventId',eid));
  end loop;
end $$;

create function public.delete_attendance_session(p_event_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor public.members%rowtype;
  chosen public.attendance_events%rowtype;
  pair uuid[];
  titles text[];
  lab boolean := to_regclass('role_lab_sync.applied') is not null;
begin
  select * into actor from public.members where auth_user_id=auth.uid() for share;
  if actor.id is null or actor.status not in ('active','care')
    or actor.role not in ('owner','admin','leader','staff')
    or exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
    or (lab and actor.custom_fields->>'role_lab' is distinct from 'true')
  then raise exception 'attendance_denied' using errcode='42501'; end if;

  perform pg_advisory_xact_lock(hashtextextended('newavely:attendance-event-provisioning',0));
  select * into chosen from public.attendance_events
    where id=p_event_id and title in ('주일 예배','순모임') for update;
  if not found then raise exception 'invalid_attendance'; end if;
  select array_agg(id order by id),array_agg(title order by id) into pair,titles from (
    select id,title from public.attendance_events
    where event_date=chosen.event_date and title in ('주일 예배','순모임') order by id for update
  ) locked;

  -- Do not cascade into private check-ins or shared prayer content.
  if exists(select from app_private.gatherings where event_id=any(pair))
  then raise exception 'attendance_linked_gathering'; end if;
  if (actor.role='staff' or lab) and exists(
    select from public.attendance_events e left join public.members m on m.id=e.created_by_member_id
    where e.id=any(pair) and ((actor.role='staff' and e.created_by_member_id is distinct from actor.id)
      or (lab and m.custom_fields->>'role_lab' is distinct from 'true'))
  ) then raise exception 'attendance_denied' using errcode='42501'; end if;
  if (actor.role='staff' or lab) and exists(
    select from public.attendance_records r join public.members m on m.id=r.member_id
    where r.event_id=any(pair) and (
      (lab and m.custom_fields->>'role_lab' is distinct from 'true') or
      (actor.role='staff' and not (coalesce(m.group_id=actor.group_id,false)
        or exists(select from public.groups where id=m.group_id and leader_member_id=actor.id)))
    )
  ) then raise exception 'attendance_denied' using errcode='42501'; end if;
  delete from public.attendance_events where id=any(pair);
  perform public.record_audit_log('attendance_event.delete','attendance_events',p_event_id,to_jsonb(chosen),null,
    jsonb_build_object('eventDate',chosen.event_date,'deletedEventIds',pair,'deletedEventTitles',titles));
end $$;

revoke all on function public.save_attendance_reason(uuid,uuid[],text,date,date),
  public.delete_attendance_session(uuid) from public,anon,authenticated,service_role;
grant execute on function public.save_attendance_reason(uuid,uuid[],text,date,date),
  public.delete_attendance_session(uuid) to authenticated;
