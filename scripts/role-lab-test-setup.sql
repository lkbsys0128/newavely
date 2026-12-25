-- Dedicated synthetic-data test project ONLY. Never apply to production.
-- This server-only identity projection avoids granting service_role raw roster access.
create or replace function public.role_lab_read_identity(p_auth_user_id uuid)
returns table(id uuid, auth_user_id uuid, role text, status text, group_id uuid, custom_fields jsonb)
language sql stable security definer set search_path = ''
as $$
  select m.id, m.auth_user_id, m.role::text, m.status::text, m.group_id,
    jsonb_build_object('role_lab', coalesce(m.custom_fields->>'role_lab' = 'true', false))
  from public.members m join auth.users u on u.id = m.auth_user_id
  where m.auth_user_id = p_auth_user_id
    and (
      (m.custom_fields->>'role_lab' = 'true' and u.raw_app_meta_data->>'newavely_role_lab' = 'true')
      or (m.role::text = 'owner' and m.status::text in ('active', 'care')
        and m.custom_fields->>'test_account' = 'true'
        and coalesce(m.custom_fields->>'role_lab', 'false') <> 'true')
    );
$$;
revoke all on function public.role_lab_read_identity(uuid) from public, anon, authenticated;
grant execute on function public.role_lab_read_identity(uuid) to service_role;
