-- One-time bootstrap, ONLY in the isolated role lab, after verifying the 074 baseline.
-- This is not part of db/schema.sql or the application's numbered migrations.
do $setup$
begin
  if to_regprocedure('public.role_lab_read_identity(uuid)') is null
    or to_regclass('public.permission_requests') is null
    or to_regclass('public.individual_permissions') is null
    or not exists (select from public.members where custom_fields->>'role_lab'='true')
    or (select count(*) from pg_catalog.pg_policies where schemaname='public'
        and policyname in ('lab_member_edits','lab_attendance_insert','lab_attendance_update','lab_family_view')
        and permissive='RESTRICTIVE') <> 4 then
    raise exception 'Not a provisioned role lab';
  end if;
  create schema role_lab_sync;
  revoke all on schema role_lab_sync from public, anon, authenticated, service_role;
  create table role_lab_sync.applied (
    version integer primary key check (version >= 74),
    filename text not null unique,
    sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
    applied_at timestamptz not null default now()
  );
  revoke all on role_lab_sync.applied from public, anon, authenticated, service_role;
  alter table role_lab_sync.applied enable row level security;
  insert into role_lab_sync.applied(version, filename, sha256)
    values (74, 'baseline_074', 'c57a80e05ed500693286bac0e836027b034d942f5af303c7d0f7828b6d293ae6');
end $setup$;
