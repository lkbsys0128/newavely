-- Filter the shared board before applying its row limit, across all member roles.
create or replace function public.get_community_notes()
returns table(member_id uuid, member_name text, group_name text, message text, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.is_registered_member() is not true
    or exists (select 1 from public.deleted_auth_users d where d.auth_user_id = auth.uid()) then
    raise exception 'community_notes_forbidden' using errcode = '42501';
  end if;
  return query
    select n.member_id, m.name, g.name, n.message, n.updated_at
    from public.member_status_messages n
    join public.members m on m.id = n.member_id
    left join public.groups g on g.id = m.group_id
    where m.status in ('active','care')
      and coalesce(m.email, '') not ilike '%@merged.local'
      and not (coalesce(m.custom_fields, '{}'::jsonb) @> '{"test_account":true}')
    order by n.updated_at desc, n.member_id
    limit 24;
end;
$$;
revoke all on function public.get_community_notes() from public, anon;
grant execute on function public.get_community_notes() to authenticated;
