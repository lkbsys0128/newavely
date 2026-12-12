-- Catalog-only preflight. Does not call application RPCs or read member/content rows.
-- Run only after checking the selected project. A passing report is not write approval.
begin read only;
set local statement_timeout = '5s';
with function_requirements(scope,migration,signature,definer,anon_execute,service_execute) as (values
  ('account-onboarding','064','public.get_unregistered_accounts()',true,false,false),
  ('baseline','065','public.get_public_bulletin()',true,true,false),
  ('baseline','065','public.get_bulletin_history()',true,false,false),
  ('baseline','065','public.save_web_bulletin(text,date,jsonb,integer,boolean)',true,false,false),
  ('baseline','066','public.get_seasonal_setting()',true,true,false),
  ('baseline','066','public.save_seasonal_setting(text,integer)',true,false,false),
  ('baseline','067','public.delete_bulletin(date,integer)',true,false,false),
  ('baseline','068','public.save_sermon_material(uuid,integer,text,jsonb)',true,false,false),
  ('baseline','068','public.claim_bulletin_generation(uuid,text,jsonb)',true,false,false),
  ('baseline','068','public.finish_bulletin_generation(uuid,text,jsonb,jsonb)',true,false,false),
  ('attendance-proposal','071','public.ensure_attendance_events(date,text[],boolean)',false,false,true),
  ('attendance-toggle','existing','public.set_member_attendance(uuid,uuid[],boolean)',false,false,false)
), table_requirements(scope,migration,relation,authenticated_select) as (values
  ('baseline','065','public.bulletin',false),
  ('baseline','066','public.seasonal_settings',false),
  ('baseline','068','public.sermon_materials',true),
  ('baseline','068','public.sermon_material_revisions',true),
  ('baseline','068','public.bulletin_generation_runs',true)
), privilege_requirements(relation,role_name,privileges) as (values
  ('public.members','authenticated',array['SELECT']),
  ('public.deleted_auth_users','authenticated',array['SELECT']),
  ('public.attendance_events','authenticated',array['SELECT','INSERT']),
  ('public.attendance_events','service_role',array['SELECT','INSERT']),
  ('public.audit_logs','service_role',array['INSERT'])
), page_read_requirements(relation) as (values
  ('public.groups'),
  ('public.attendance_records'),
  ('public.care_followups'),
  ('public.admin_feedback_messages'),
  ('public.member_status_messages')
), checks as (
  select r.scope,r.migration,'function' as object_kind,r.signature as object_name,
    p.oid is not null as present,
    coalesce(p.oid is not null and p.prosecdef=r.definer
      and has_schema_privilege(to_regrole('authenticated'),p.pronamespace,'USAGE')
      and has_function_privilege(to_regrole('authenticated'),p.oid,'EXECUTE')
      and has_function_privilege(to_regrole('anon'),p.oid,'EXECUTE')=r.anon_execute
      and (not r.anon_execute or has_schema_privilege(to_regrole('anon'),p.pronamespace,'USAGE'))
      and (not r.service_execute or (
        has_schema_privilege(to_regrole('service_role'),p.pronamespace,'USAGE')
        and has_function_privilege(to_regrole('service_role'),p.oid,'EXECUTE'))),false) as ready
  from function_requirements r left join pg_proc p on p.oid=to_regprocedure(r.signature)
  union all
  select r.scope,r.migration,'table',r.relation,c.oid is not null,
    coalesce(c.relkind='r' and c.relrowsecurity
      and has_schema_privilege(to_regrole('authenticated'),c.relnamespace,'USAGE')
      and has_table_privilege(to_regrole('authenticated'),c.oid,'SELECT')=r.authenticated_select
      and not has_table_privilege(to_regrole('authenticated'),c.oid,'INSERT,UPDATE,DELETE,TRUNCATE')
      and not has_table_privilege(to_regrole('anon'),c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'),false)
  from table_requirements r left join pg_class c on c.oid=to_regclass(r.relation)
  union all
  select 'attendance-proposal','071','privilege',r.relation || ':' || r.role_name,
    c.oid is not null,
    coalesce(c.relkind='r' and c.relrowsecurity
      and has_schema_privilege(to_regrole(r.role_name),c.relnamespace,'USAGE')
      and not exists(
      select 1 from unnest(r.privileges) required_privilege
      where not coalesce(has_table_privilege(to_regrole(r.role_name),c.oid,required_privilege),false)
    ),false)
  from privilege_requirements r left join pg_class c on c.oid=to_regclass(r.relation)
  union all
  select 'authenticated-page','existing','read-privilege',r.relation,
    c.oid is not null,
    coalesce(c.relkind='r' and c.relrowsecurity
      and has_schema_privilege(to_regrole('authenticated'),c.relnamespace,'USAGE')
      and has_table_privilege(to_regrole('authenticated'),c.oid,'SELECT')
      and not has_table_privilege(to_regrole('anon'),c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
      and exists(select 1 from pg_policy p where p.polrelid=c.oid
        and p.polname='registration boundary' and not p.polpermissive),false)
  from page_read_requirements r left join pg_class c on c.oid=to_regclass(r.relation)
  union all
  select 'attendance-toggle','existing','write-privilege','public.attendance_records:authenticated',
    c.oid is not null,
    coalesce(c.relkind='r' and c.relrowsecurity
      and has_schema_privilege(to_regrole('authenticated'),c.relnamespace,'USAGE')
      and not exists(select 1 from unnest(array['SELECT','INSERT','UPDATE']) privilege
        where not has_table_privilege(to_regrole('authenticated'),c.oid,privilege))
      and not has_table_privilege(to_regrole('anon'),c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
      and exists(select 1 from pg_policy p where p.polrelid=c.oid
        and p.polname='registration boundary' and not p.polpermissive),false)
  from (select to_regclass('public.attendance_records') as oid) r
  left join pg_class c on c.oid=r.oid
)
select scope,migration,object_kind,object_name,present,ready from checks
order by scope,migration,object_kind,object_name;
rollback;
