-- Newavely migration 155: 155_leader_attendance.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 155';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 155) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 155';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 155) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 155';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 155';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '155_' or m.version = '155'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 155: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 155';
  end if;
end $newavely_once$;

-- Write one leader's worship attendance without granting roster or record access.
create function public.set_leader_attendance(p_member_id uuid, p_event_id uuid, p_present boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor record;
  prior public.attendance_records%rowtype;
  saved public.attendance_records%rowtype;
  lab boolean := to_regclass('role_lab_sync.applied') is not null;
begin
  select id, custom_fields->>'role_lab_run' as lab_run into actor
    from public.members m where m.auth_user_id=auth.uid() and m.status in ('active','care')
      and m.role in ('welcome','owner','admin')
      and not exists (select from public.deleted_auth_users d where d.auth_user_id=auth.uid())
      and (not lab or m.custom_fields->>'role_lab'='true')
    for share;
  if not found or p_present is null then raise exception 'attendance_denied' using errcode='42501'; end if;

  perform 1 from public.members m where m.id=p_member_id and m.status in ('active','care')
    and m.custom_fields->>'community_leader_role' in ('clergy','team_leader','elder','deaconess')
    and (not lab or (m.custom_fields->>'role_lab'='true' and m.custom_fields->>'role_lab_run'=actor.lab_run))
    for share;
  if not found then raise exception 'attendance_denied' using errcode='42501'; end if;
  perform 1 from public.attendance_events where id=p_event_id and title='주일 예배' for share;
  if not found then raise exception 'attendance_denied' using errcode='42501'; end if;

  -- Serialize with the normal checklist and preserve private reasons without returning them.
  perform pg_advisory_xact_lock(hashtextextended(p_member_id::text || ':' || p_event_id::text,0));
  select * into prior from public.attendance_records where event_id=p_event_id and member_id=p_member_id for update;
  insert into public.attendance_records(event_id,member_id,status,checked_by_member_id,checked_at)
    values(p_event_id,p_member_id,case when p_present then 'present' else 'absent' end::public.attendance_status,
      actor.id,clock_timestamp())
    on conflict(event_id,member_id) do update set status=excluded.status,
      checked_by_member_id=actor.id,checked_at=excluded.checked_at returning * into saved;
  perform public.record_audit_log('attendance.extra_leader.toggle','attendance_records',saved.id,
    case when prior.id is not null then jsonb_build_object('status',prior.status) end,
    jsonb_build_object('status',saved.status),
    jsonb_build_object('memberId',p_member_id,'eventId',p_event_id,'nextPresent',p_present));
end $$;
revoke all on function public.set_leader_attendance(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.set_leader_attendance(uuid,uuid,boolean) to authenticated;
