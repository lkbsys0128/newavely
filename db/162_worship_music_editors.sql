-- Newavely migration 162: 162_worship_music_editors.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 162';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 162) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 162';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 162) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 162';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 162';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '162_' or m.version = '162'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 162: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 162';
  end if;
end $newavely_once$;

-- A short lease, never a lock. Only the signed-in editor can announce themselves.
create table app_private.worship_music_editors (
  sunday date not null,
  member_id uuid not null references public.members(id) on delete cascade,
  session_id uuid not null,
  expires_at timestamptz not null,
  primary key (sunday,member_id)
);
alter table app_private.worship_music_editors enable row level security;
revoke all on app_private.worship_music_editors from public,anon,authenticated,service_role;

create function public.worship_music_editors(p_day date,p_session uuid,p_active boolean)
returns text[] language plpgsql security definer set search_path='' as $$
declare actor uuid := (app_private.worship_music_actor()).id;
begin
  if actor is null then raise exception 'forbidden' using errcode='42501'; end if;
  if p_session is null or p_active is null or app_private.bulletin_worship_sync_open(p_day) is not true
    then raise exception 'week_read_only'; end if;

  delete from app_private.worship_music_editors where expires_at<=now();
  if not p_active then
    delete from app_private.worship_music_editors
      where sunday=p_day and member_id=actor and session_id=p_session;
    return '{}'::text[];
  end if;
  insert into app_private.worship_music_editors(sunday,member_id,session_id,expires_at)
    values(p_day,actor,p_session,now()+interval '60 seconds')
    on conflict(sunday,member_id) do update
      set session_id=excluded.session_id,expires_at=excluded.expires_at;
  return array(
    select m.name from app_private.worship_music_editors e
    join public.members m on m.id=e.member_id
    where e.sunday=p_day and e.member_id<>actor and e.expires_at>now()
      and m.status in ('active','care') and m.auth_user_id is not null
      and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
      and (m.role in ('owner','admin')
        or exists(select from app_private.worship_team_assignments a where a.member_id=m.id and a.team='music')
        or exists(select from public.individual_permissions p
          where p.member_id=m.id and p.account_id=m.auth_user_id and p.capability='ministryLead'
            and p.status='granted' and (p.expires_on is null or p.expires_on>=(now() at time zone 'America/Los_Angeles')::date)))
    order by m.name,m.id
  );
end $$;
revoke all on function public.worship_music_editors(date,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.worship_music_editors(date,uuid,boolean) to authenticated;
