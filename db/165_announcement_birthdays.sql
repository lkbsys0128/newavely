-- Newavely migration 165: 165_announcement_birthdays.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 165';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 165) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 165';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 165) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 165';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 165';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '165_' or m.version = '165'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 165: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 165';
  end if;
end $newavely_once$;

-- Reuse the weekly editor gate (including early openings). Never return dates or IDs.
create function public.read_announcement_birthdays(p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  week jsonb := public.read_weekly_announcements(p_day);
  names jsonb;
begin
  if coalesce((week->>'editor')::boolean,false) is not true then
    raise exception 'forbidden' using errcode='42501';
  end if;

  select jsonb_agg(btrim(regexp_replace(m.name,'[[:space:]]+',' ','g'))
    order by split_part(b.birthdate,'-',3)::integer,m.name,m.id) into names
  from public.members m
  cross join lateral (values (btrim(m.custom_fields->>'birthdate'))) b(birthdate)
  where m.status='active' and m.name ~ '[^[:space:]]'
    and coalesce(m.email,'') not ilike '%@merged.local'
    and not (coalesce(m.custom_fields,'{}'::jsonb) @> '{"test_account":true}')
    and not exists (select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
    and b.birthdate ~ '^[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}$'
    and pg_input_is_valid(b.birthdate,'date')
    and lpad(split_part(b.birthdate,'-',2),2,'0')=to_char(p_day,'MM');

  return jsonb_build_object('month',to_char(p_day,'YYYY-MM'),'names',coalesce(names,'[]'::jsonb));
end $$;
revoke all on function public.read_announcement_birthdays(date) from public,anon,authenticated,service_role;
grant execute on function public.read_announcement_birthdays(date) to authenticated;
