-- Newavely migration 167: 167_member_team_batch.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 167';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 167) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 167';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 167) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 167';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 167';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '167_' or m.version = '167'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 167: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 167';
  end if;
end $newavely_once$;

-- Read selected assignments once, then compare the entire selection on save.
-- The caller keeps RLS. Only the existing single-member setter writes grants and audit rows.
create function public.member_team_batch(p_members jsonb, p_changes jsonb default null, p_expected jsonb default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  lab boolean := to_regnamespace('role_lab_sync') is not null;
  actor record;
  item record;
  snapshot jsonb := '{}';
  previous text[];
  requested text[];
  labels text[];
  removed_label boolean;
  keep_labels text[];
  combined text[];
  matched integer := 0;
  changed integer := 0;
begin
  if p_changes is not null and not lab then
    perform 1 from public.members where auth_user_id=auth.uid() and role in ('owner','admin') for share;
    if not found then raise exception 'forbidden' using errcode='42501'; end if;
  end if;
  select m.id, m.custom_fields->>'role_lab_run' as run into actor
    from public.members m where m.auth_user_id=auth.uid() and m.status in ('active','care')
      and m.role in ('owner','admin')
      and not exists (select from public.deleted_auth_users where auth_user_id=auth.uid())
      and (not lab or m.custom_fields->>'role_lab'='true');
  if not found then raise exception 'forbidden' using errcode='42501'; end if;
  if jsonb_typeof(p_members) is distinct from 'array' or jsonb_array_length(p_members) not between 1 and 200
    or jsonb_array_length(p_members)<>(select count(distinct (v->>'id')::uuid) from jsonb_array_elements(p_members) v)
    or (p_changes is null)<>(p_expected is null)
    or (p_changes is not null and (jsonb_typeof(p_expected)<>'object' or jsonb_typeof(p_changes)<>'object'
      or p_changes='{}' or p_changes-array['music','service','welcome','groups','admin']<>'{}'
      or exists(select from jsonb_each(p_changes) where value not in ('true'::jsonb,'false'::jsonb))))
  then raise exception 'bulk_invalid'; end if;

  -- Lock in a stable order before re-reading. A preview takes no write locks.
  if p_changes is not null then
    perform m.id from public.members m join jsonb_array_elements(p_members) v on m.id=(v->>'id')::uuid
      where m.role not in ('admin','owner') order by m.id for update of m;
    get diagnostics matched = row_count;
    if matched<>jsonb_array_length(p_members) then raise exception 'bulk_changed'; end if;
  end if;
  matched:=0;
  for item in
    select m.id,m.name,m.role,m.status,m.auth_user_id,m.group_id,m.custom_fields as fields,v as expected
    from public.members m join jsonb_array_elements(p_members) v on m.id=(v->>'id')::uuid
    where m.role not in ('admin','owner') and m.status in ('active','care')
      and lower(btrim(coalesce(m.email,''))) not like '%@merged.local'
      and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
      and (not lab or (m.custom_fields->>'role_lab'='true' and m.custom_fields->>'role_lab_run'=actor.run))
    order by m.id
  loop
    if item.expected<>jsonb_build_object('id',item.id,'name',item.name,'role',item.role,
       'status',item.status,'authUserId',item.auth_user_id,'groupId',item.group_id)
    then raise exception 'bulk_changed'; end if;
    matched:=matched+1;
    previous:=public.worship_team_assignments(item.id);
    -- Historical labels alone never confer team workspace permissions.
    labels:=array(select distinct btrim(entry) from unnest(
      case when jsonb_typeof(item.fields->'ministries')='array'
        then array(select jsonb_array_elements_text(item.fields->'ministries'))
        else array[item.fields->>'ministries'] end ||
        array[item.fields->>'ministry_1',item.fields->>'ministry_2']) l(entry)
      where btrim(entry) in ('찬양팀','예배운영팀','예배 진행팀','웰컴팀','순팀','행정팀') order by btrim(entry));
    snapshot:=snapshot||jsonb_build_object(item.id,jsonb_build_object('teams',previous,'labels',labels));
    if p_changes is null then continue; end if;
    if p_expected->item.id::text is distinct from snapshot->item.id::text then raise exception 'bulk_changed'; end if;
    requested:=array(select team from unnest(array['music','service','welcome','groups','admin']) team
      where coalesce((p_changes->>team)::boolean,team=any(previous)) order by team);
    -- The single-member setter synchronizes all supported labels. Preserve old
    -- labels for untouched teams without granting their workspace permissions.
    select bool_or(p_changes->team='false'::jsonb),
      array_agg(label order by team) filter(where not (p_changes ? team))
      into removed_label,keep_labels
      from (values ('music','찬양팀'),('service','예배운영팀'),('welcome','웰컴팀'),
        ('groups','순팀'),('admin','행정팀')) l(team,label)
      where label=any(array_replace(labels,'예배 진행팀','예배운영팀')) and not (team=any(previous));
    if requested=previous and removed_label is not true then continue; end if;
    perform public.set_worship_team_assignments(item.id,requested,previous);
    if cardinality(keep_labels)>0 then
      select array(select jsonb_array_elements_text(m.custom_fields->'ministries')) || keep_labels
        into combined from public.members m where m.id=item.id;
      update public.members set custom_fields=custom_fields || jsonb_build_object(
        'ministries',combined,'ministry_1',combined[1],'ministry_2',combined[2])
        where id=item.id;
      if not found then raise exception 'bulk_changed'; end if;
    end if;
    changed:=changed+1;
  end loop;
  if matched<>jsonb_array_length(p_members) then raise exception 'bulk_changed'; end if;
  if p_changes is null then return snapshot; end if;
  return jsonb_build_object('count',changed);
end $$;
revoke all on function public.member_team_batch(jsonb,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.member_team_batch(jsonb,jsonb,jsonb) to authenticated;
