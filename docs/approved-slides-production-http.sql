-- Production-only managed extension provisioning proposal, not an app migration.
-- Never run in the role-lab/Preview project, in CI, or as an ordinary operator.
-- A provider-authorized supabase_admin must run this entire single statement
-- on the independently verified production project only, after exact-file approval.
-- No route is inserted or enabled, no HTTP request is made, and no credentials
-- are read. Any failed precondition or effective privilege check rolls it back.
do $production_http$
declare
  http_oid oid;
  member record;
  member_count integer;
  callback_oid oid;
  header_oid oid;
begin
  if current_user <> 'supabase_admin' then
    raise exception 'NW_HTTP_PROVIDER_OWNER_REQUIRED';
  end if;
  perform pg_catalog.set_config('search_path','pg_catalog',true);
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null
     or pg_catalog.to_regclass('nw_slides_v2.route') is null
     or pg_catalog.to_regclass('public.nw_slide_jobs_v2') is null
     or pg_catalog.to_regclass('supabase_migrations.schema_migrations') is null
  then
    raise exception 'NW_HTTP_PRODUCTION_PRECONDITION';
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass)
     or (select count(*) from supabase_migrations.schema_migrations
         where name = '137_approved_slides_gateway_jwt') <> 1
     or not exists (
       select from supabase_migrations.schema_migrations
       where name = '137_approved_slides_gateway_jwt'
         and cardinality(statements) = 1
         and encode(sha256(convert_to(statements[1],'UTF8')),'hex') =
             'b33c14455a4513feb437136258a333cab89713d809b9648e457feb470e30ad01'
     )
  then
    raise exception 'NW_HTTP_MIGRATION_137_NOT_EXACT';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 137) then
    raise exception 'NW_HTTP_BUSY';
  end if;
  lock table nw_slides_v2.route in share row exclusive mode;
  if exists (select from nw_slides_v2.route)
     or exists (select from public.nw_slide_jobs_v2)
     or exists (select from pg_catalog.pg_extension where extname='http')
  then
    raise exception 'NW_HTTP_NOT_FRESH_DISABLED';
  end if;

  -- The managed service is responsible for this extension's ownership.
  -- Do not try SET ROLE, broad schema USAGE revocations, or default ACL edits.
  execute 'create extension http with schema extensions version ''1.6''';
  select e.oid into strict http_oid
  from pg_catalog.pg_extension e
  join pg_catalog.pg_namespace n on n.oid=e.extnamespace
  where e.extname='http' and e.extversion='1.6'
    and n.nspname='extensions' and e.extowner=(select oid from pg_roles where rolname=current_user);
  if not found then
    raise exception 'NW_HTTP_UNEXPECTED_EXTENSION';
  end if;
  -- Revoke only from functions created by this extension, never from other
  -- extensions or schemas. The provider owns all of these members.
  for member in
    select p.oid, p.prokind, p.proowner, p.oid::regprocedure::text as signature,
           n.nspname
    from pg_catalog.pg_depend d
    join pg_catalog.pg_proc p on p.oid=d.objid
    join pg_catalog.pg_namespace n on n.oid=p.pronamespace
    where d.refclassid='pg_extension'::regclass and d.refobjid=http_oid
      and d.classid='pg_proc'::regclass and d.deptype='e'
  loop
    if member.prokind <> 'f' or member.nspname <> 'extensions'
       or member.proowner <> (select oid from pg_roles where rolname=current_user)
    then
      raise exception 'NW_HTTP_UNEXPECTED_MEMBER';
    end if;
    execute format('revoke execute on function %s from public, anon, authenticated, service_role', member.signature);
  end loop;

  select count(*) into member_count
  from pg_catalog.pg_depend d join pg_catalog.pg_proc p on p.oid=d.objid
  where d.refclassid='pg_extension'::regclass and d.refobjid=http_oid
    and d.classid='pg_proc'::regclass and d.deptype='e';
  callback_oid := pg_catalog.to_regprocedure('extensions.http(extensions.http_request)');
  header_oid := pg_catalog.to_regprocedure('extensions.http_header(character varying,character varying)');
  -- Migration 137 needs both functions and access to their schema.
  if member_count <> 19 or callback_oid is null or header_oid is null
     or (select count(distinct d.objid) from pg_catalog.pg_depend d
         where d.refclassid='pg_extension'::regclass and d.refobjid=http_oid
           and d.classid='pg_proc'::regclass and d.objid in (callback_oid,header_oid)
           and d.deptype='e') <> 2
     or not pg_catalog.has_schema_privilege('postgres','extensions','USAGE')
     or not pg_catalog.has_function_privilege('postgres',callback_oid,'EXECUTE')
     or not pg_catalog.has_function_privilege('postgres',header_oid,'EXECUTE')
     or exists (
       select from pg_catalog.pg_depend d join pg_catalog.pg_proc p on p.oid=d.objid
       where d.refclassid='pg_extension'::regclass and d.refobjid=http_oid
         and d.classid='pg_proc'::regclass and d.deptype='e'
         and (pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE')
           or pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE')
           or pg_catalog.has_function_privilege('service_role',p.oid,'EXECUTE')
           or exists (
             select from pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
             where a.privilege_type='EXECUTE' and a.grantee not in
               (p.proowner,(select oid from pg_roles where rolname='postgres'))
           ))
     )
  then
    raise exception 'NW_HTTP_EFFECTIVE_ACL_MISMATCH';
  end if;
  if exists (select from nw_slides_v2.route) or exists (select from public.nw_slide_jobs_v2) then
    raise exception 'NW_HTTP_ROUTE_CHANGED';
  end if;
end $production_http$;
