-- Newavely migration 146: 146_staff_attendance_delete_visibility.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 146';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 146) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 146';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 146) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 146';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 146';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '146_' or m.version = '146'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 146: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 146';
  end if;
end $newavely_once$;

-- Only return the staff member's own eligibility, never other groups' data.
-- delete_attendance_session (143) rechecks under lock, even after a positive result.
create function public.staff_can_delete_attendance_session(p_event_id uuid)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare
  actor public.members%rowtype;
  pair uuid[];
  lab boolean := to_regclass('role_lab_sync.applied') is not null;
begin
  select * into actor from public.members where auth_user_id=auth.uid()
    and role='staff' and status in ('active','care');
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
          or exists(select from public.groups where id=m.group_id and leader_member_id=actor.id))
      )
    );
end $$;
revoke all on function public.staff_can_delete_attendance_session(uuid) from public,anon,authenticated,service_role;
grant execute on function public.staff_can_delete_attendance_session(uuid) to authenticated;
