-- Invoked only by the role lab synchronizer. Input is hex, never raw SQL to psql.
do $sync$
declare
  plan jsonb := convert_from(decode('__PLAN_HEX__', 'hex'), 'UTF8')::jsonb;
  item jsonb;
  history jsonb;
  expected jsonb;
  before_state jsonb;
  state_now jsonb;
  step integer;
begin
  perform set_config('lock_timeout', '5s', true);
  lock table role_lab_sync.applied in exclusive mode;
  select jsonb_agg(jsonb_build_array(version,filename,sha256) order by version)
    into history from role_lab_sync.applied;
  select jsonb_agg(jsonb_build_array(v->'version',v->'filename',v->'sha256') order by i)
    into expected from jsonb_array_elements(plan) with ordinality as t(v,i);
  if history is null or jsonb_array_length(history) > jsonb_array_length(expected)
    or exists (select from jsonb_array_elements(history) with ordinality as t(v,i)
               where v is distinct from expected->(i::int - 1)) then
    raise exception 'LAB_HISTORY_MISMATCH';
  end if;

  -- Both the preflight and postflight are in the same transaction as all pending DDL.
  for step in 1..2 loop
    select jsonb_build_object(
      'guards', (select jsonb_agg(to_jsonb(p) order by p.policyname)
        from pg_catalog.pg_policies p join pg_catalog.pg_class c
          on c.oid = to_regclass('public.' || quote_ident(p.tablename)) and c.relrowsecurity
        where p.schemaname='public' and p.permissive='RESTRICTIVE'
          and p.policyname in ('lab_member_edits','lab_attendance_insert','lab_attendance_update','lab_family_view')),
      'fixtures', (select jsonb_agg(jsonb_build_array(id,auth_user_id,role,status,group_id) order by id)
        from public.members where custom_fields->>'role_lab'='true'),
      'identity', pg_get_functiondef('public.role_lab_read_identity(uuid)'::regprocedure)
    ) into state_now;
    if jsonb_array_length(nullif(state_now->'guards','null'::jsonb)) is distinct from 4
      or coalesce(jsonb_array_length(nullif(state_now->'fixtures','null'::jsonb)),0) = 0
      or has_function_privilege('anon','public.role_lab_read_identity(uuid)','execute')
      or has_function_privilege('authenticated','public.role_lab_read_identity(uuid)','execute')
      or not has_function_privilege('service_role','public.role_lab_read_identity(uuid)','execute')
      or has_schema_privilege('authenticated','role_lab_sync','usage')
      or has_schema_privilege('anon','role_lab_sync','usage')
      or (step = 2 and before_state is distinct from state_now) then
      raise exception 'LAB_GUARD_FAILED';
    end if;
    exit when step = 2;
    before_state := state_now;
    for item in select value from jsonb_array_elements(plan) with ordinality
      where ordinality > jsonb_array_length(history) order by ordinality loop
      if (item->>'approved') is distinct from 'true' then
        raise exception 'LAB_REVIEW_REQUIRED %', item->>'filename';
      end if;
      begin
        execute item->>'sql';
      exception when others then
        raise exception 'LAB_SQL_FAILED % %', item->>'filename', sqlstate;
      end;
      insert into role_lab_sync.applied(version,filename,sha256)
        values ((item->>'version')::integer,item->>'filename',item->>'sha256');
    end loop;
  end loop;
end $sync$;
