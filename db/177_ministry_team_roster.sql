-- Newavely migration 177: 177_ministry_team_roster.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 177';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 177) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 177';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 177) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 177';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 177';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '177_' or m.version = '177'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 177: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 177';
  end if;
end $newavely_once$;

-- Names only, scoped to the requested ministry. Historical labels may describe
-- confirmed roster members but must never grant the viewer team access.
create function public.read_ministry_team_roster(p_team text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor public.members := app_private.worship_assignment_actor();
  labels text[];
begin
  labels := case p_team
    when 'music' then array['찬양팀']
    when 'service' then array['예배운영팀','예배 진행팀']
    when 'welcome' then array['웰컴팀']
    when 'groups' then array['순팀']
    when 'admin' then array['행정팀']
    else null end;
  if actor.id is null or labels is null or not (
    actor.role in ('owner','admin','leader')
    or coalesce(public.my_individual_permissions(),'{}') && array['ministryLead','sermons','bulletin','publish','sheetSync']
    or exists(select from app_private.worship_team_assignments a where a.member_id=actor.id and a.team=p_team)
  ) then raise exception 'forbidden' using errcode='42501'; end if;

  return coalesce((
    select jsonb_agg(m.name order by m.name,m.id)
    from public.members m
    where m.status in ('active','care')
      and m.custom_fields->>'test_account' is distinct from 'true'
      and m.custom_fields->>'ministry_account' is distinct from 'true'
      and coalesce(btrim(m.email),'') not ilike '%@merged.local'
      and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
      and (
        exists(select from app_private.worship_team_assignments a where a.member_id=m.id and a.team=p_team)
        or (exists(select from app_private.worship_shared_roster r where r.member_id=m.id)
          and exists(select from unnest(
            case when jsonb_typeof(m.custom_fields->'ministries')='array'
              then array(select jsonb_array_elements_text(m.custom_fields->'ministries'))
              else array[m.custom_fields->>'ministries'] end
            || array[m.custom_fields->>'ministry_1',m.custom_fields->>'ministry_2']
          ) as label(value) where btrim(label.value)=any(labels)))
      )
  ), '[]'::jsonb);
end $$;
revoke all on function public.read_ministry_team_roster(text) from public,anon,authenticated,service_role;
grant execute on function public.read_ministry_team_roster(text) to authenticated;
