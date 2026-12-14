-- Renew only the attendance window. Preserve confirmations and the original sharing deadline.
create or replace function public.reopen_group_checkin(expected_account uuid, expected_member uuid, session_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me public.members := app_private.space_actor(expected_account, expected_member);
  gathering app_private.gatherings;
  at_time timestamptz := statement_timestamp();
  today date := app_private.worship_seattle_date();
  deadline timestamptz;
  token text;
  token_hash bytea;
begin
  select g.* into gathering from app_private.gatherings g
  where g.id = session_id and g.event_date = today and g.group_id is not null
    and g.prayer_id is null and not g.cancelled and g.expires_at > at_time
    and g.closes_at <= at_time
    and exists (
      select 1 from app_private.space_sessions(me) e
      where e.kind = 'group' and e.manager and e.source = g.event_id
        and e.scope = g.group_id and e.meeting_day = g.event_date
    )
  for update of g;
  if not found then return null; end if;

  deadline := least(at_time + interval '90 minutes', gathering.expires_at,
    (today + 1)::timestamp at time zone 'America/Los_Angeles');
  loop
    token := upper(left(gen_random_uuid()::text, 6));
    token_hash := sha256(convert_to(gathering.id::text || token, 'UTF8'));
    exit when token_hash is distinct from gathering.code_hash;
  end loop;
  update app_private.gatherings set closes_at = deadline, code_hash = token_hash
  where id = gathering.id;
  perform public.record_audit_log('checkin.reopen', 'gatherings', gathering.id,
    null, null, jsonb_build_object('group_id', gathering.group_id, 'closes_at', deadline));
  return jsonb_build_object('code', token, 'session', gathering.id);
end;
$$;
revoke all on function public.reopen_group_checkin(uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.reopen_group_checkin(uuid, uuid, uuid) to authenticated;
