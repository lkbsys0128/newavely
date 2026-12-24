-- Capture these changes in the same transaction as the existing writes.
-- A blocked account has no roster member, so record its authenticated actor directly.
create or replace function app_private.audit_deleted_account_restore_request()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is distinct from old.auth_user_id then
    return new;
  end if;

  insert into public.audit_logs (actor_auth_user_id, action, target_table, target_id, after_data)
  values (auth.uid(), 'member.restore_deleted_auth_user.request', 'members', old.deleted_member_id,
    jsonb_build_object('name', old.deleted_member_name, 'restore_requested_at', new.restore_requested_at));
  return new;
end;
$$;

revoke all on function app_private.audit_deleted_account_restore_request() from public, anon, authenticated, service_role;

-- A requester can only edit the request fields on their own block.
revoke update on public.deleted_auth_users from authenticated;
grant update (restore_requested_at, restore_request_note) on public.deleted_auth_users to authenticated;

drop trigger if exists audit_deleted_account_restore_request on public.deleted_auth_users;
create trigger audit_deleted_account_restore_request
after update of restore_requested_at, restore_request_note on public.deleted_auth_users
for each row when (
  new.restore_requested_at is not null and (
    old.restore_requested_at is distinct from new.restore_requested_at or
    old.restore_request_note is distinct from new.restore_request_note
  )
)
execute function app_private.audit_deleted_account_restore_request();

create or replace function app_private.audit_member_status_message()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  subject uuid := coalesce(new.member_id, old.member_id);
begin
  -- Cascade cleanup is part of member deletion, which has its own audit event.
  if subject is distinct from public.current_member_id() then
    return null;
  end if;
  if tg_op = 'UPDATE' and old.message is not distinct from new.message then
    return null;
  end if;

  perform public.record_audit_log(
    case tg_op
      when 'INSERT' then 'member.status_message.create'
      when 'UPDATE' then 'member.status_message.update'
      else 'member.status_message.delete'
    end,
    'members', subject,
    case when tg_op <> 'INSERT' then jsonb_build_object('updated_at', old.updated_at) end,
    case when tg_op <> 'DELETE' then jsonb_build_object('updated_at', new.updated_at) end
  );
  return null;
end;
$$;

revoke all on function app_private.audit_member_status_message() from public, anon, authenticated, service_role;

drop trigger if exists audit_member_status_message on public.member_status_messages;
create trigger audit_member_status_message
after insert or update or delete on public.member_status_messages
for each row execute function app_private.audit_member_status_message();
