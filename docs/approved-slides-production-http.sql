-- Dashboard SQL Editor, as postgres, before/after a separately approved installation.
-- One read-only snapshot. Only VERIFIED_DISABLED passes this HTTP check.
-- An error or a missing result also blocks rollout. See approved-slides-release.md.
with
target as (
  select current_user = 'postgres'
    and pg_catalog.to_regclass('role_lab_sync.applied') is null
    and not pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass)
    and not pg_catalog.row_security_active('nw_slides_v2.route'::regclass)
    and not pg_catalog.row_security_active('public.nw_slide_jobs_v2'::regclass)
    as visible_production,
    (select count(*) = 1 and bool_and(
       cardinality(statements) = 1 and
       encode(sha256(convert_to(statements[1], 'UTF8')), 'hex') =
         'b33c14455a4513feb437136258a333cab89713d809b9648e457feb470e30ad01'
     ) from supabase_migrations.schema_migrations
     where name = '137_approved_slides_gateway_jwt') as exact_137,
    not exists (select from nw_slides_v2.route)
      and not exists (select from public.nw_slide_jobs_v2) as empty_setup
),
ext as (
  select e.oid, e.extversion, e.extowner, e.extnamespace, n.nspname,
         pg_catalog.pg_get_userbyid(e.extowner) as owner_name
  from pg_catalog.pg_extension e
  join pg_catalog.pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'http'
),
-- Identify members by dependency, not by a name prefix or by schema alone.
members as (
  select p.oid, p.proname, p.proargtypes, p.pronargs, p.prorettype, p.proowner, p.proacl,
         p.proowner = e.extowner and p.pronamespace = e.extnamespace
           and p.prokind = 'f' and not p.prosecdef as expected_member
  from ext e
  join pg_catalog.pg_depend d on d.refclassid = 'pg_extension'::regclass
    and d.refobjid = e.oid and d.classid = 'pg_proc'::regclass and d.deptype = 'e'
  join pg_catalog.pg_proc p on p.oid = d.objid
),
-- Use type OIDs, even when the operator has no USAGE on the schema.
http_types as (
  select t.oid, t.typname
  from ext e
  join pg_catalog.pg_depend d on d.refclassid = 'pg_extension'::regclass
    and d.refobjid = e.oid and d.classid = 'pg_type'::regclass and d.deptype = 'e'
  join pg_catalog.pg_type t on t.oid = d.objid
  where t.typnamespace = e.extnamespace and t.typowner = e.extowner
    and ((t.typtype = 'c' and t.typname in ('http_request', 'http_response', 'http_header'))
         or (t.typtype = 'd' and t.typname = 'http_method'))
),
required as (
  select m.oid
  from members m
  where (m.proname = 'http' and m.pronargs = 1
         and m.proargtypes[0] = (select oid from http_types where typname = 'http_request')
         and m.prorettype = (select oid from http_types where typname = 'http_response'))
     or (m.proname = 'http_header' and m.pronargs = 2
         and m.proargtypes[0] = 'varchar'::regtype and m.proargtypes[1] = 'varchar'::regtype
         and m.prorettype = (select oid from http_types where typname = 'http_header'))
),
inventory as (
  select count(*) as function_count, bool_and(expected_member) as members_ok,
    count(*) filter (where pg_catalog.has_function_privilege('anon', oid, 'EXECUTE')) as anon_execute,
    count(*) filter (where pg_catalog.has_function_privilege('authenticated', oid, 'EXECUTE')) as authenticated_execute,
    count(*) filter (where pg_catalog.has_function_privilege('service_role', oid, 'EXECUTE')) as service_execute
  from members
),
-- A NULL proacl is the Postgres default, including PUBLIC EXECUTE.
grants as (
  select count(distinct m.oid) filter (where a.grantee = 0) as public_execute,
    count(distinct m.oid) filter (where a.grantee not in
      (0, m.proowner, 'postgres'::regrole, 'anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole)
    ) as other_execute
  from members m
  cross join lateral pg_catalog.aclexplode(coalesce(m.proacl, pg_catalog.acldefault('f', m.proowner))) a
  where a.privilege_type = 'EXECUTE'
),
operator_access as (
  select count(*) = 2 and (select count(*) = 4 from http_types)
    and not exists (
      select from pg_catalog.pg_proc p join ext e on p.pronamespace = e.extnamespace
      where p.proname in ('http', 'http_header') and p.oid not in (select oid from required)
    ) as signatures_ok,
    count(*) filter (where pg_catalog.has_function_privilege('postgres', oid, 'EXECUTE')) = 2 as calls_ok
  from required
)
select case
  when visible_production is not true then 'BLOCKED_TARGET'
  when exact_137 is not true then 'BLOCKED_MIGRATION'
  when empty_setup is not true then 'BLOCKED_NONEMPTY'
  when e.oid is null then 'NOT_INSTALLED'
  when e.extversion <> '1.6' or e.nspname <> 'extensions' or e.owner_name <> 'supabase_admin'
    or function_count <> 19 or members_ok is not true or signatures_ok is not true
    then 'BLOCKED_EXTENSION'
  when public_execute + anon_execute + authenticated_execute + service_execute + other_execute > 0
    then 'BLOCKED_EXECUTE'
  when pg_catalog.has_schema_privilege('postgres', e.extnamespace, 'USAGE') is not true
    or calls_ok is not true then 'BLOCKED_OPERATOR'
  else 'VERIFIED_DISABLED'
end as verdict,
  e.extversion as http_version, e.nspname as http_schema, e.owner_name as http_owner,
  function_count, members_ok, signatures_ok,
  pg_catalog.has_schema_privilege('postgres', e.extnamespace, 'USAGE') as postgres_usage,
  calls_ok as postgres_execute_both,
  public_execute, anon_execute, authenticated_execute, service_execute, other_execute
from target cross join inventory cross join grants cross join operator_access
left join ext e on true;
