-- Newavely migration 172: 172_worship_prayer_rotation.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 172';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 172) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 172';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 172) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 172';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 172';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '172_' or m.version = '172'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 172: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 172';
  end if;
end $newavely_once$;

-- Project one turn only, after the existing viewer and week gates. No key means
-- no applicable roster. A missing/ineligible seat must not revive an old name.
create function app_private.worship_prayer_rotation(p_day date)
returns jsonb language sql stable set search_path='' as $$
  select coalesce((
    select jsonb_build_object('rosterPrayer',coalesce(btrim(p.label),''))
    from app_private.rotations r
    left join app_private.rotation_seats s
      on s.kind=r.kind and s.pos=app_private.rotation_position(r,p_day)
    left join app_private.rotation_roster_people() p
      on p.member=s.member and (s.account is null or p.account=s.account)
      and (p.scope='app' or p.scope=(select v.scope from app_private.rotation_people() v where v.account=auth.uid()))
    where r.kind='prayer' and r.starts<=p_day and p_day>=app_private.duty_sunday()
  ),'{}'::jsonb)
$$;
revoke all on function app_private.worship_prayer_rotation(date) from public,anon,authenticated,service_role;

create or replace function public.worship_week(p_day date,p_step text default null,
  p_revision integer default null,p_state text default null,p_assignee text default '',p_note text default '',
  p_script text default null,p_materials jsonb default null,p_basis text default null,p_host jsonb default null,
  p_review uuid default null,p_history boolean default false,p_before integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare board jsonb;
begin
  if p_step='ads' and p_day between date '2000-01-01' and date '2099-12-31' then
    perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
    if exists(select from app_private.announcement_weeks where sunday=p_day) then
      if not ('edit'=any(app_private.announcement_permissions(app_private.worship_assignment_actor()))) then
        raise exception 'forbidden' using errcode='42501';
      end if;
      raise exception 'check_ads' using errcode='42501';
    end if;
  end if;
  board:=app_private.worship_week_for_viewer(p_day,p_step,p_revision,p_state,p_assignee,p_note,p_script,
    p_materials,p_basis,p_host,p_review,p_history,p_before,null);
  if (board->>'canBulletin')::boolean then
    board:=board || app_private.worship_prayer_rotation(p_day);
  end if;
  return board;
end $$;
revoke all on function public.worship_week(date,text,integer,text,text,text,text,jsonb,text,jsonb,uuid,boolean,integer) from public,anon,authenticated,service_role;
grant execute on function public.worship_week(date,text,integer,text,text,text,text,jsonb,text,jsonb,uuid,boolean,integer) to authenticated;

create or replace function public.read_worship_cue(p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  cue jsonb;
  saved app_private.worship_cue_edits;
begin
  -- The existing function enforces the account, publication, team and date boundaries.
  cue:=app_private.read_worship_cue_materials(p_day);
  select * into saved from app_private.worship_cue_edits where sunday=p_day;
  return cue || app_private.worship_prayer_rotation(p_day) || jsonb_build_object('cueSettings',jsonb_build_object(
    'version',coalesce(saved.revision,0), 'edits',coalesce(saved.edits,'{}'::jsonb),
    'editable',app_private.bulletin_worship_sync_open(p_day) and app_private.worship_cue_editor() is not null));
end $$;
revoke all on function public.read_worship_cue(date) from public,anon,authenticated,service_role;
grant execute on function public.read_worship_cue(date) to authenticated;
