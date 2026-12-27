-- Include registered site owners in the existing inbox RPC while retaining its execute privileges.
create or replace function public.read_prayer_team_requests(p_before uuid default null)
returns table (id uuid, received_at timestamptz, requester_name text, message text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null
    or exists (select 1 from public.deleted_auth_users where auth_user_id = auth.uid())
    or not (
      coalesce(public.current_member_role() = 'owner', false)
      or coalesce('prayerTeam' = any(public.my_individual_permissions()), false)
    ) then
    raise exception 'access_denied' using errcode = '42501';
  end if;

  return query
    select r.id, r.received_at, r.requester_name, r.message
    from app_private.prayer_team_requests r
    where p_before is null or (r.received_at, r.id) < (
      select cursor.received_at, cursor.id from app_private.prayer_team_requests cursor where cursor.id = p_before
    )
    order by r.received_at desc, r.id desc
    limit 21;
end $$;
