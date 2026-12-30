-- Keep test-account status under the control of registered administrators.
-- Existing rows and unrelated profile updates are not changed by this migration.
create function app_private.guard_member_test_account() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  previous_flag jsonb;
  actor_id uuid;
  db_role text;
begin
  if tg_op='UPDATE' then previous_flag:=old.custom_fields->'test_account'; end if;
  if new.custom_fields->'test_account' is not distinct from previous_flag then
    return new;
  end if;

  actor_id:=auth.uid();
  if actor_id is not null then
    if exists(select from public.members m where m.auth_user_id=actor_id
      and m.status in ('active','care') and m.role in ('owner','admin')
      and not exists(select from public.deleted_auth_users d where d.auth_user_id=actor_id)) then
      return new;
    end if;
  else
    -- Server-only maintenance/fixtures retain their existing trusted access.
    -- SECURITY DEFINER changes current_user, not the caller's SET ROLE setting.
    db_role:=coalesce(nullif(current_setting('role',true),'none'),session_user::text);
    if db_role in ('postgres','supabase_admin','service_role') then return new; end if;
  end if;
  raise exception 'Only registered administrators may change test-account status' using errcode='42501';
end $$;
revoke all on function app_private.guard_member_test_account() from public,anon,authenticated,service_role;
create trigger guard_member_test_account before insert or update of custom_fields on public.members
for each row execute function app_private.guard_member_test_account();
