-- Newavely migration 151: 151_member_participation.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 151';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 151) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 151';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 151) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 151';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 151';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '151_' or m.version = '151'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 151: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 151';
  end if;
end $newavely_once$;

-- Participation is independent of membership status/group and never rewrites attendance.
create table public.member_participation_history (
  revision bigint generated always as identity primary key,
  member_id uuid not null references public.members(id) on delete cascade,
  effective_from date not null,
  kind text not null check (kind in ('regular','occasional','seasonal','away')),
  season_start date,
  season_end date,
  check (isfinite(effective_from)),
  check ((kind='seasonal' and season_start is not null and season_end is not null
    and isfinite(season_start) and isfinite(season_end) and season_start>=effective_from and season_end>=season_start)
    or (kind<>'seasonal' and season_start is null and season_end is null))
);
create index member_participation_history_member_idx on public.member_participation_history(member_id, effective_from desc, revision desc);
alter table public.member_participation_history enable row level security;
revoke all on public.member_participation_history from public,anon,authenticated,service_role;
grant select on public.member_participation_history to authenticated,service_role;

-- Explicit actor scope (including role-lab isolation); a directory entry is not permission.
create function app_private.can_read_member_participation(p_member_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select from public.members a join public.members t on t.id=p_member_id
    where a.auth_user_id=auth.uid() and a.status in ('active','care')
      and not exists(select from public.deleted_auth_users d where d.auth_user_id=auth.uid())
      and (a.id=t.id or a.role in ('owner','admin','leader')
        or (a.role in ('staff','assistant') and (
          coalesce(a.group_id=t.group_id,false)
          or (a.role='staff' and exists(select from public.groups g where g.id=t.group_id and g.leader_member_id=a.id)))))
      and (to_regclass('role_lab_sync.applied') is null or
        (a.custom_fields->>'role_lab'='true' and t.custom_fields->>'role_lab'='true'
          and (a.role not in ('staff','assistant') or a.group_id is not distinct from t.group_id)))
  );
$$;
revoke all on function app_private.can_read_member_participation(uuid) from public,anon,authenticated,service_role;
grant execute on function app_private.can_read_member_participation(uuid) to authenticated;
create policy "scoped participation history" on public.member_participation_history
for select to authenticated using (app_private.can_read_member_participation(member_id));

create function public.save_member_participation(p_member_id uuid, p_kind text, p_start date, p_end date, p_expected_revision bigint)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor public.members%rowtype;
  target public.members%rowtype;
  prior public.member_participation_history%rowtype;
  saved public.member_participation_history%rowtype;
  today date := (statement_timestamp() at time zone 'America/Los_Angeles')::date;
begin
  select * into actor from public.members where auth_user_id=auth.uid() for share;
  if actor.id is null or actor.role not in ('owner','admin','leader','staff')
    or not app_private.can_read_member_participation(p_member_id)
  then raise exception 'participation_denied' using errcode='42501'; end if;
  select * into target from public.members where id=p_member_id for update;
  if target.id is null or target.status='inactive' or (target.role='owner' and actor.role<>'owner')
    or not app_private.can_read_member_participation(p_member_id)
  then raise exception 'participation_denied' using errcode='42501'; end if;
  if p_kind is null or p_kind not in ('regular','occasional','seasonal','away')
    or (p_kind='seasonal' and (p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end) or p_start<today or p_end<p_start))
    or (p_kind<>'seasonal' and (p_start is not null or p_end is not null))
  then raise exception 'invalid_participation'; end if;
  select * into prior from public.member_participation_history where member_id=target.id order by revision desc limit 1;
  if prior.revision is distinct from p_expected_revision then raise exception 'participation_conflict' using errcode='40001'; end if;
  insert into public.member_participation_history(member_id,effective_from,kind,season_start,season_end)
    values(target.id,today,p_kind,p_start,p_end) returning * into saved;
  insert into public.audit_logs(actor_member_id,actor_auth_user_id,action,target_table,target_id,before_data,after_data)
    values(actor.id,auth.uid(),'member.participation.update','members',target.id,
      case when prior.revision is null then null else to_jsonb(prior) end,to_jsonb(saved));
end $$;
revoke all on function public.save_member_participation(uuid,text,date,date,bigint) from public,anon,authenticated,service_role;
grant execute on function public.save_member_participation(uuid,text,date,date,bigint) to authenticated;
