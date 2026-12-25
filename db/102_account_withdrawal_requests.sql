-- A withdrawal closes app access through the existing inactive-member boundary.
-- It preserves the member row, authentication link, and existing activity records.
create table app_private.account_withdrawal_requests (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  account_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'cancelled', 'approved', 'declined')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  check ((status = 'pending') = (resolved_at is null))
);

alter table app_private.account_withdrawal_requests enable row level security;
revoke all on app_private.account_withdrawal_requests from public, anon, authenticated, service_role;
create unique index account_withdrawal_pending_member on app_private.account_withdrawal_requests(member_id)
where status = 'pending';
create index account_withdrawal_member_history on app_private.account_withdrawal_requests(member_id, created_at desc);

create function app_private.cancel_stale_account_withdrawals()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update app_private.account_withdrawal_requests
  set status = 'cancelled', resolved_at = now()
  where member_id = new.id and status = 'pending';
  return null;
end;
$$;
revoke all on function app_private.cancel_stale_account_withdrawals() from public, anon, authenticated, service_role;

create trigger cancel_stale_account_withdrawals
after update of auth_user_id, status on public.members
for each row when (
  old.auth_user_id is distinct from new.auth_user_id or
  (old.status is distinct from new.status and new.status not in ('active', 'care'))
)
execute function app_private.cancel_stale_account_withdrawals();

-- Authenticated callers use this scoped entry point. The underlying table is private.
create function public.account_withdrawal(p_operation text, p_request_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor public.members%rowtype;
  target public.members%rowtype;
  ticket app_private.account_withdrawal_requests%rowtype;
begin
  if auth.uid() is null then
    raise exception 'access_denied' using errcode = '42501';
  end if;
  if p_operation is null or p_operation not in ('mine', 'queue', 'request', 'cancel', 'approve', 'decline')
    or ((p_operation in ('cancel', 'approve', 'decline')) <> (p_request_id is not null)) then
    raise exception 'invalid_operation' using errcode = '22023';
  end if;
  if p_operation not in ('mine', 'queue') then
    -- Serialize with role changes and recheck the actor and target while locked.
    perform pg_advisory_xact_lock(hashtextextended('newavely:permissions', 0));
    perform 1 from public.members where auth_user_id = auth.uid() for update;
  end if;
  select * into actor from public.members where auth_user_id = auth.uid() and status in ('active', 'care');
  if not found or exists (select 1 from public.deleted_auth_users where auth_user_id = auth.uid()) then
    raise exception 'access_denied' using errcode = '42501';
  end if;

  if p_operation in ('queue', 'approve', 'decline') and actor.role not in ('admin', 'owner') then
    raise exception 'access_denied' using errcode = '42501';
  end if;

  if p_operation = 'mine' then
    select * into ticket from app_private.account_withdrawal_requests
    where member_id = actor.id and account_id = auth.uid()
    order by (status = 'pending') desc, created_at desc, id desc limit 1;
    if not found then return null; end if;
    return jsonb_build_object('id', ticket.id, 'status', ticket.status, 'created_at', ticket.created_at);
  end if;

  if p_operation = 'queue' then
    return (
      select coalesce(jsonb_agg(jsonb_build_object('id', entry.id, 'name', entry.name,
        'created_at', entry.created_at) order by entry.created_at, entry.id), '[]'::jsonb)
      from (
        select request.id, member.name, request.created_at
        from app_private.account_withdrawal_requests request
        join public.members member on member.id = request.member_id and member.auth_user_id = request.account_id
        where request.status = 'pending' and member.status in ('active', 'care') and member.id <> actor.id
          and (actor.role = 'owner' or member.role not in ('owner', 'admin'))
          and not exists (select 1 from public.deleted_auth_users blocked where blocked.auth_user_id = request.account_id)
        order by request.created_at, request.id limit 100
      ) entry
    );
  end if;

  if p_operation = 'request' then
    insert into app_private.account_withdrawal_requests (member_id, account_id)
    values (actor.id, auth.uid())
    on conflict (member_id) where status = 'pending' do nothing
    returning * into ticket;
    if not found then return null; end if;
  elsif p_operation = 'cancel' then
    update app_private.account_withdrawal_requests
    set status = 'cancelled', resolved_at = now()
    where id = p_request_id and member_id = actor.id and account_id = auth.uid() and status = 'pending'
    returning * into ticket;
    if not found then raise exception 'stale_request' using errcode = '40001'; end if;
  else
    select * into ticket from app_private.account_withdrawal_requests where id = p_request_id and status = 'pending';
    if not found then raise exception 'stale_request' using errcode = '40001'; end if;
    select * into target from public.members where id = ticket.member_id
      and auth_user_id = ticket.account_id and status in ('active', 'care') for update;
    if not found or exists (select 1 from public.deleted_auth_users where auth_user_id = ticket.account_id) then
      raise exception 'stale_request' using errcode = '40001';
    end if;
    if actor.id = target.id or (actor.role <> 'owner' and target.role in ('owner', 'admin')) then
      raise exception 'access_denied' using errcode = '42501';
    end if;

    update app_private.account_withdrawal_requests
    set status = case when p_operation = 'approve' then 'approved' else 'declined' end, resolved_at = now()
    where id = ticket.id and status = 'pending' returning * into ticket;
    if not found then raise exception 'stale_request' using errcode = '40001'; end if;
    if p_operation = 'approve' then
      update public.members set status = 'inactive', updated_at = now() where id = target.id;
    end if;
  end if;

  perform public.record_audit_log('member.withdrawal.' || p_operation, 'members', ticket.member_id,
    case when p_operation = 'approve' then jsonb_build_object('member_status', target.status) end,
    jsonb_build_object('request_status', ticket.status) ||
      case when p_operation = 'approve' then jsonb_build_object('member_status', 'inactive') else '{}'::jsonb end,
    jsonb_build_object('request_id', ticket.id));
  return null;
end;
$$;
revoke all on function public.account_withdrawal(text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.account_withdrawal(text, uuid) to authenticated;
