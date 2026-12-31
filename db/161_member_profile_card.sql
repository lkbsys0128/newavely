-- Newavely migration 161: 161_member_profile_card.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 161';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 161) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 161';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 161) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 161';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 161';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '161_' or m.version = '161'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 161: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 161';
  end if;
end $newavely_once$;

-- Return one small public-to-members projection, never a list or arbitrary custom fields.
create function public.member_profile_card(p_id uuid default null, p_name text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  if auth.uid() is null or public.is_registered_member() is not true
    or exists (select 1 from public.deleted_auth_users where auth_user_id = auth.uid()) then
    raise exception 'profile_card_forbidden' using errcode = '42501';
  end if;
  if (p_id is null) = (p_name is null) or length(btrim(p_name)) not between 1 and 100 then
    return null;
  end if;

  -- Some existing screens have names only. Never use the first of two namesakes.
  with candidates as (
    select m.id, m.name, m.group_id, m.custom_fields as fields, m.auth_user_id
    from public.members m
    where m.status in ('active', 'care') and coalesce(m.email, '') not ilike '%@merged.local'
      and (m.id = p_id or (p_id is null and m.name = btrim(p_name)))
    limit 2
  )
  select jsonb_build_object(
    'name', c.name, 'group', g.name,
    'avatar', jsonb_build_object('kind', 'preset', 'preset',
      case when c.fields->'profile_avatar'->>'kind' = 'preset'
        and app_private.is_member_avatar_preset(c.fields->'profile_avatar'->>'preset')
      then c.fields->'profile_avatar'->>'preset' else 'default' end),
    'ministries', coalesce((
      select jsonb_agg(value order by ordinal)
      from jsonb_array_elements(
        (case when jsonb_typeof(c.fields->'ministries') = 'array' then c.fields->'ministries'
          else jsonb_build_array(c.fields->'ministries') end)
        || jsonb_build_array(c.fields->'ministry_1', c.fields->'ministry_2')
      ) with ordinality as ministry(value, ordinal)
      where jsonb_typeof(value) = 'string' and length(value #>> '{}') between 1 and 80
    ), '[]'::jsonb),
    'message', n.message
  ) into result
  from candidates c
    left join public.groups g on g.id = c.group_id
    left join public.member_status_messages n on n.member_id = c.id
  where (select count(*) from candidates) = 1
    and not (coalesce(c.fields, '{}'::jsonb) @> '{"test_account":true}')
    and not exists (select 1 from public.deleted_auth_users d where d.auth_user_id = c.auth_user_id);
  return result;
end;
$$;
revoke all on function public.member_profile_card(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.member_profile_card(uuid,text) to authenticated;
