-- Newavely migration 169: 169_legacy_role_helper_execute.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 169';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 169) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 169';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 169) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 169';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 169';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '169_' or m.version = '169'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 169: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 169';
  end if;
end $newavely_once$;

-- These session identity and role helpers are used by authenticated RLS policies.
-- Unauthenticated public content and capability-based prayer RPCs are separate.
-- Preserve the two application roles' existing effective EXECUTE privileges,
-- while removing the inherited PUBLIC and direct anon entry points.
revoke execute on function
  public.current_member_id(),
  public.current_member_role(),
  public.current_member_status(),
  public.current_member_group_id(),
  public.can_manage_attendance(),
  public.can_manage_attendance_events(),
  public.can_manage_members(),
  public.can_read_members()
from public, anon;

grant execute on function
  public.current_member_id(),
  public.current_member_role(),
  public.current_member_status(),
  public.current_member_group_id(),
  public.can_manage_attendance(),
  public.can_manage_attendance_events(),
  public.can_manage_members(),
  public.can_read_members()
to authenticated, service_role;
