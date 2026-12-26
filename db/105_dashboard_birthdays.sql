-- The signed-in home only receives this month's names and birthday days.
create or replace function public.get_dashboard_birthdays()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  current_month integer := extract(month from now() at time zone 'America/Los_Angeles');
  birthdays jsonb;
begin
  if auth.uid() is null or public.is_registered_member() is not true
    or exists (select from public.deleted_auth_users d where d.auth_user_id = auth.uid()) then
    raise exception 'dashboard_birthdays_forbidden' using errcode = '42501';
  end if;

  select jsonb_agg(
    jsonb_build_object('name', m.name, 'day', split_part(b.birthdate, '-', 3)::integer)
    order by split_part(b.birthdate, '-', 3)::integer, m.name, m.id
  ) into birthdays
  from public.members m
  cross join lateral (values (btrim(m.custom_fields->>'birthdate'))) b(birthdate)
  where m.status in ('active', 'care')
    and coalesce(m.email, '') not ilike '%@merged.local'
    and not (coalesce(m.custom_fields, '{}'::jsonb) @> '{"test_account":true}')
    and not exists (select from public.deleted_auth_users d where d.auth_user_id = m.auth_user_id)
    and lpad(split_part(b.birthdate, '-', 2), 2, '0') = lpad(current_month::text, 2, '0')
    and b.birthdate ~ '^[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}$'
    and pg_input_is_valid(b.birthdate, 'date');

  return jsonb_build_object('month', current_month, 'members', coalesce(birthdays, '[]'::jsonb));
end;
$$;
revoke all on function public.get_dashboard_birthdays() from public, anon, authenticated, service_role;
grant execute on function public.get_dashboard_birthdays() to authenticated;
