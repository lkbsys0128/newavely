-- Newavely migration 156: 156_bulk_edit_members.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 156';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 156) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 156';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 156) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 156';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 156';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '156_' or m.version = '156'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 156: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 156';
  end if;
end $newavely_once$;

-- Each selected record must still match the values reviewed by the administrator.
create function public.bulk_edit_members(p_members jsonb, p_patch jsonb)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  actor record;
  item record;
  dest uuid;
  next_status public.member_status;
  saved_status public.member_status;
  next_group uuid;
  next_baptism text;
  before_fields jsonb;
  after_fields jsonb;
  batch uuid := gen_random_uuid();
  matched integer := 0;
  changed integer := 0;
  lab boolean := to_regnamespace('role_lab_sync') is not null;
begin
  -- Lock the production actor before reading privileges. Lab admins are read-only fixtures:
  -- a row lock would require UPDATE visibility, even though only targets are editable.
  if not lab then
    perform 1 from public.members where auth_user_id=auth.uid() and role in ('owner','admin') for share;
    if not found then raise exception 'bulk_denied' using errcode='42501'; end if;
  end if;
  select m.id, m.custom_fields->>'role_lab_run' as run into actor
    from public.members m where m.auth_user_id = auth.uid()
      and m.role in ('owner','admin') and m.status in ('active','care')
      and not exists (select from public.deleted_auth_users where auth_user_id = auth.uid())
      and (not lab or m.custom_fields->>'role_lab' = 'true');
  if not found then raise exception 'bulk_denied' using errcode='42501'; end if;

  if jsonb_typeof(p_members) is distinct from 'array' or jsonb_array_length(p_members) not between 1 and 200
     or jsonb_typeof(p_patch) is distinct from 'object' or p_patch = '{}'
     or p_patch - array['status','groupId','baptismStatus'] <> '{}'
     or (p_patch ? 'status' and not coalesce(p_patch->>'status' in ('active','care','new','inactive'),false))
     or (p_patch ? 'baptismStatus' and not coalesce(p_patch->>'baptismStatus' in ('세례/입교','유아세례','교회 처음'),false))
     or jsonb_array_length(p_members) <> (select count(distinct (v->>'id')::uuid) from jsonb_array_elements(p_members) v)
  then raise exception 'bulk_invalid'; end if;

  dest := (p_patch->>'groupId')::uuid;
  if dest is not null then
    -- check_group_year locks the destination at write time; callers only need SELECT here.
    perform 1 from public.groups where id=dest;
    if not found then raise exception 'bulk_changed'; end if;
  end if;

  for item in
    select m.id, m.name, m.auth_user_id, m.role, m.status, m.group_id, m.baptism_status, v as expected
    from jsonb_array_elements(p_members) v join public.members m on m.id=(v->>'id')::uuid
    where m.id <> actor.id and m.role not in ('owner','admin')
      and not (m.status='new' and m.auth_user_id is not null)
      and lower(btrim(coalesce(m.email,''))) not like '%@merged.local'
      and (not lab or (m.custom_fields->>'role_lab'='true' and m.custom_fields->>'role_lab_run'=actor.run))
    order by m.id for update of m
  loop
    if item.expected <> jsonb_build_object('id',item.id,'name',item.name,'role',item.role,
      'authUserId',item.auth_user_id,'status',item.status,'groupId',item.group_id,
      'baptismStatus',coalesce(item.baptism_status,'미입력'))
    then raise exception 'bulk_changed'; end if;
    matched := matched + 1;
    next_status := coalesce((p_patch->>'status')::public.member_status,item.status);
    next_group := case when p_patch ? 'groupId' then dest else item.group_id end;
    next_baptism := coalesce(p_patch->>'baptismStatus',item.baptism_status);
    if (next_group is distinct from item.group_id or (next_status <> item.status and next_status in ('new','inactive')))
      and exists(select from public.groups where leader_member_id=item.id)
    then raise exception 'bulk_leader'; end if;

    before_fields := jsonb_build_object('status',item.status,'group_id',item.group_id,'baptism_status',item.baptism_status);
    after_fields := jsonb_build_object('status',next_status,'group_id',next_group,'baptism_status',next_baptism);
    if before_fields = after_fields then continue; end if;
    -- UPDATE OF status can revoke individual grants. Do not fire it for profile-only edits.
    if next_status <> item.status then
      update public.members set status=next_status, group_id=next_group, baptism_status=next_baptism,
        updated_at=clock_timestamp() where id=item.id returning status into saved_status;
    elsif next_group is distinct from item.group_id then
      update public.members set group_id=next_group, baptism_status=next_baptism,
        updated_at=clock_timestamp() where id=item.id returning status into saved_status;
    else
      update public.members set baptism_status=next_baptism, updated_at=clock_timestamp()
        where id=item.id returning status into saved_status;
    end if;
    if not found then raise exception 'bulk_changed'; end if;
    -- A completed newcomer may be activated by the existing group assignment trigger.
    if saved_status is distinct from next_status then raise exception 'bulk_activation'; end if;
    perform public.record_audit_log('member.update','members',item.id,before_fields,after_fields,
      jsonb_build_object('batchId',batch,'bulk',true));
    changed := changed + 1;
  end loop;
  if matched <> jsonb_array_length(p_members) then raise exception 'bulk_changed'; end if;
  return changed;
end $$;
revoke all on function public.bulk_edit_members(jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.bulk_edit_members(jsonb,jsonb) to authenticated;
