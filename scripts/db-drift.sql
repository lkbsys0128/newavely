-- A single read-only catalog snapshot. Only object identifiers and fingerprints leave Postgres.
with rel as (
  select c.*, n.nspname||'.'||c.relname as obj
  from pg_class c join pg_namespace n on c.relnamespace=n.oid
  where n.nspname in ('public','app_private') and c.relkind in ('r','p','v','m','S','f')
), fun as (
  select p.*, n.nspname||'.'||p.proname||'('||oidvectortypes(p.proargtypes)||')' as obj
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('public','app_private') and p.prokind in ('f','p')
), defs(kind,k,v) as (
  select 'relation',obj,jsonb_build_array(relkind,relrowsecurity,relforcerowsecurity,relreplident,
    reloptions,pg_get_userbyid(relowner),case when relkind in ('v','m') then pg_get_viewdef(oid,false) end) from rel
  union all select 'column',obj||'.'||a.attname,jsonb_build_array(format_type(a.atttypid,a.atttypmod),
    a.attnotnull,a.attidentity,a.attgenerated,pg_get_expr(d.adbin,d.adrelid),coll.collname)
    from rel join pg_attribute a on a.attrelid=rel.oid left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
    left join pg_collation coll on coll.oid=a.attcollation where a.attnum>0 and not a.attisdropped and relkind not in ('v','m')
  union all select 'constraint',obj||'.'||co.conname,jsonb_build_array(co.contype,co.convalidated,pg_get_constraintdef(co.oid,false))
    from rel join pg_constraint co on co.conrelid=rel.oid
  union all select 'index',obj||'.'||ic.relname,jsonb_build_array(i.indisvalid,i.indisready,pg_get_indexdef(i.indexrelid))
    from rel join pg_index i on rel.oid=i.indrelid join pg_class ic on ic.oid=i.indexrelid
  union all select 'enum',n.nspname||'.'||t.typname,jsonb_agg(e.enumlabel order by e.enumsortorder)
    from pg_type t join pg_namespace n on t.typnamespace=n.oid join pg_enum e on e.enumtypid=t.oid
    where n.nspname in ('public','app_private') group by 2
  union all select 'policy',schemaname||'.'||tablename||'.'||policyname,jsonb_build_array(cmd,roles,permissive,qual,with_check)
    from pg_policies where schemaname in ('public','app_private','storage')
  union all select 'trigger',n.nspname||'.'||c.relname||'.'||t.tgname,jsonb_build_array(t.tgenabled,pg_get_triggerdef(t.oid,false))
    from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
    where not t.tgisinternal and n.nspname in ('public','app_private','auth')
  union all select 'routine',obj,jsonb_build_array(pg_get_functiondef(oid),pg_get_userbyid(proowner)) from fun
  union all select 'publication',pubname||'.'||schemaname||'.'||tablename,jsonb_build_array(attnames,rowfilter)
    from pg_publication_tables where schemaname in ('public','app_private')
  union all select 'table ACL',obj,to_jsonb(coalesce(relacl,acldefault(case when relkind='S' then 's'::"char" else 'r'::"char" end,relowner))) from rel
  union all select 'column ACL',obj||'.'||a.attname,to_jsonb(a.attacl)
    from rel join pg_attribute a on rel.oid=a.attrelid where a.attnum>0 and not a.attisdropped and a.attacl is not null
  union all select 'routine ACL',obj,to_jsonb(coalesce(proacl,acldefault('f',proowner))) from fun
  union all select 'schema ACL',nspname,to_jsonb(coalesce(nspacl,acldefault('n',nspowner)))
    from pg_namespace where nspname in ('public','app_private')
  union all select 'default ACL',pg_get_userbyid(defaclrole)||'.'||coalesce(nspname,'*')||'.'||defaclobjtype::text,to_jsonb(defaclacl)
    from pg_default_acl left join pg_namespace on pg_namespace.oid=defaclnamespace
    where defaclrole='postgres'::regrole and (defaclnamespace=0 or nspname in ('public','app_private'))
  union all select 'event trigger',evtname,jsonb_build_array(evtevent,evtenabled,evtfoid::regprocedure::text,evttags)
    from pg_event_trigger where evtfoid in (select oid from fun)
  union all select 'bucket',id,jsonb_build_array(public,file_size_limit,allowed_mime_types)
    from storage.buckets where id in ('bulletin-assets','bulletins')
), fingerprints as (
  select kind||':'||k as key,md5(case when kind like '% ACL' then
    (select string_agg(x,',' order by x collate "C") from jsonb_array_elements_text(v) x)
    else v::text end) as digest from defs
)
select jsonb_object_agg(key,digest) as objects,
  (select count(*) from rel where relkind in ('r','p') and (not relrowsecurity or
    has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES,MAINTAIN') or
    has_table_privilege('authenticated',oid,'TRUNCATE,TRIGGER,REFERENCES,MAINTAIN'))) as unsafe_tables,
  (select count(*) from pg_default_acl d cross join lateral aclexplode(d.defaclacl) x
    where d.defaclrole='postgres'::regrole and d.defaclnamespace='public'::regnamespace and d.defaclobjtype in ('r','S','f')
      and x.grantee in (0,'anon'::regrole,'authenticated'::regrole,'service_role'::regrole)) as auto_grants
from fingerprints;
