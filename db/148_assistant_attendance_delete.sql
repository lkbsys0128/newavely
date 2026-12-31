-- Newavely migration 148: 148_assistant_attendance_delete.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 148';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 148) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 148';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 148) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 148';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 148';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '148_' or m.version = '148'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 148: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 148';
  end if;
end $newavely_once$;

-- A group assistant can remove only their own session within their own group.
create or replace function public.staff_can_delete_attendance_session(p_event_id uuid)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare
  actor public.members%rowtype;
  pair uuid[];
  lab boolean := to_regclass('role_lab_sync.applied') is not null;
begin
  select * into actor from public.members where auth_user_id=auth.uid()
    and role in ('staff','assistant') and status in ('active','care');
  if actor.id is null or exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
    or (lab and actor.custom_fields->>'role_lab' is distinct from 'true')
  then return false; end if;

  select array_agg(e.id) into pair
  from public.attendance_events chosen
  join public.attendance_events e on e.event_date=chosen.event_date
  where chosen.id=p_event_id and chosen.title in ('주일 예배','순모임')
    and e.title in ('주일 예배','순모임')
  having bool_and(e.created_by_member_id is not distinct from actor.id);

  return pair is not null
    and not exists(select from app_private.gatherings where event_id=any(pair))
    and not exists(
      select from public.attendance_records r join public.members m on m.id=r.member_id
      where r.event_id=any(pair) and (
        (lab and m.custom_fields->>'role_lab' is distinct from 'true') or
        not (coalesce(m.group_id=actor.group_id,false)
          or (actor.role='staff' and exists(select from public.groups where id=m.group_id and leader_member_id=actor.id)))
      )
    );
end $$;

create or replace function public.delete_attendance_session(p_event_id uuid)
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
    or actor.role not in ('owner','admin','leader','staff','assistant')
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
  -- Recheck the same eligibility as the UI after locking both events.
  if actor.role in ('staff','assistant') then
    if public.staff_can_delete_attendance_session(p_event_id) is not true
    then raise exception 'attendance_denied' using errcode='42501'; end if;
  elsif lab and (
    exists(select from public.attendance_events e left join public.members m on m.id=e.created_by_member_id
      where e.id=any(pair) and m.custom_fields->>'role_lab' is distinct from 'true')
    or exists(select from public.attendance_records r join public.members m on m.id=r.member_id
      where r.event_id=any(pair) and m.custom_fields->>'role_lab' is distinct from 'true')
  ) then raise exception 'attendance_denied' using errcode='42501'; end if;
  delete from public.attendance_events where id=any(pair);
  perform public.record_audit_log('attendance_event.delete','attendance_events',p_event_id,to_jsonb(chosen),null,
    jsonb_build_object('eventDate',chosen.event_date,'deletedEventIds',pair,'deletedEventTitles',titles));
end $$;

revoke all on function public.staff_can_delete_attendance_session(uuid),
  public.delete_attendance_session(uuid) from public,anon,authenticated,service_role;
grant execute on function public.staff_can_delete_attendance_session(uuid),
  public.delete_attendance_session(uuid) to authenticated;
