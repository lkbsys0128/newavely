-- Align older schema.sql installs with 031 without replacing any policy.
do $rename$
declare
  action_name text;
  expected_cmd text;
  old_name text;
  new_name text;
  existing pg_catalog.pg_policies%rowtype;
begin
  for action_name, expected_cmd in
    values ('read', 'SELECT'), ('create', 'INSERT'), ('update', 'UPDATE')
  loop
    old_name := format('owners and admins can %s new family applicants', action_name);
    new_name := format('owners admins and welcome can %s new family applicants', action_name);

    -- Require exactly one known name. A missing or duplicate pair aborts the whole block.
    select * into strict existing from pg_catalog.pg_policies
    where schemaname = 'public' and tablename = 'new_family_applicants'
      and policyname in (old_name, new_name);
    if existing.cmd <> expected_cmd or existing.permissive <> 'PERMISSIVE'
       or existing.roles is distinct from array['authenticated']::name[] then
      raise exception 'Unexpected new family policy: %', existing.policyname;
    end if;
    if existing.policyname = old_name then
      execute format('alter policy %I on public.new_family_applicants rename to %I', old_name, new_name);
    end if;
  end loop;
end $rename$;
