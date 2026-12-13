-- Requests describe a role transition, never an independent permission override.
create table public.permission_requests (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  requester_id uuid not null references auth.users(id) on delete cascade,
  previous_role public.member_role not null,
  requested_role public.member_role not null check (requested_role <> previous_role),
  capability text not null,
  reason text not null check (char_length(btrim(reason)) between 1 and 400),
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  reviewer_id uuid references public.members(id) on delete set null
);
create unique index permission_request_pending on public.permission_requests(member_id) where status = 'pending';
create index permission_request_history on public.permission_requests(requester_id, created_at desc);
alter table public.permission_requests enable row level security;
revoke all on public.permission_requests from public, anon, authenticated;
grant select on public.permission_requests to authenticated;
create policy "own history and authorized review queue" on public.permission_requests
for select to authenticated using (
  public.is_registered_member() and (
    (requester_id = auth.uid() and member_id = public.current_member_id())
    or (status = 'pending' and (
      public.current_member_role() = 'owner' or
      (public.current_member_role() = 'admin' and previous_role <> 'owner' and requested_role <> 'owner')
    ))
  )
);

-- Check both the old and new row, including writes made through the member editor.
create policy "protect owner edits" on public.members as restrictive for update to authenticated
using (role <> 'owner' or public.current_member_role() = 'owner')
with check (role <> 'owner' or public.current_member_role() = 'owner');

-- A pending request must never follow a relinked account or survive an intervening role change.
create or replace function app_private.cancel_outdated_permission_request()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.permission_requests set status = 'cancelled', resolved_at = now()
  where member_id = new.id and status = 'pending';
  return new;
end $$;
revoke all on function app_private.cancel_outdated_permission_request() from public, anon, authenticated;
create trigger cancel_outdated_permission_request after update of role, auth_user_id, status on public.members
for each row when (old.role <> new.role or old.auth_user_id is distinct from new.auth_user_id or new.status not in ('active','care'))
execute function app_private.cancel_outdated_permission_request();

create or replace function public.manage_permission_request(
  p_operation text, p_member_id uuid, p_expected_role public.member_role, p_next_role public.member_role,
  p_request_id uuid default null, p_capability text default null, p_reason text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  actor public.members%rowtype;
  target public.members%rowtype;
  ticket public.permission_requests%rowtype;
  eligible public.member_role[];
  outcome text;
begin
  if p_operation is null or p_operation not in ('request','cancel','approve','reject','change')
    or p_expected_role is null or p_next_role is null or p_expected_role = p_next_role then
    raise exception 'invalid_transition';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('newavely:permissions', 0));
  select * into actor from public.members where auth_user_id = auth.uid() and status in ('active','care') for update;
  if not found or exists (select 1 from public.deleted_auth_users where auth_user_id = auth.uid()) then
    raise exception 'access_denied';
  end if;
  select * into target from public.members where id = p_member_id and status <> 'inactive' for update;
  if not found or target.role <> p_expected_role then raise exception 'stale_request'; end if;

  if p_operation in ('request','cancel') then
    if actor.id <> target.id then raise exception 'access_denied'; end if;
  elsif actor.role not in ('admin','owner') then
    if p_operation <> 'change' or actor.role not in ('leader','staff')
      or target.role not in ('member','assistant') or p_next_role not in ('member','assistant') then
      raise exception 'access_denied';
    end if;
    if actor.role = 'staff' then
      perform 1 from public.groups where id = target.group_id and leader_member_id = actor.id for share;
      if not found then raise exception 'access_denied'; end if;
    end if;
  elsif (target.role = 'owner' or p_next_role = 'owner') and actor.role <> 'owner' then
    raise exception 'access_denied';
  end if;

  if p_operation = 'request' then
    eligible := case
      when p_capability in ('members:write','links:write','roster','deputies','events') then array['staff','leader','admin']::public.member_role[]
      when p_capability = 'attendance:read' then array['assistant','welcome','staff','leader','admin']::public.member_role[]
      when p_capability = 'attendance:write' then array['assistant','staff','leader','admin']::public.member_role[]
      when p_capability in ('attendance:extras:read','attendance:extras:write','new-family:read','new-family:write')
        then array['welcome','admin']::public.member_role[]
      when p_capability in ('groups:write','roles:manage','sensitive:read','bulletin','calendar','feedback','audit','accounts','removeLinks')
        then array['admin']::public.member_role[]
      when p_capability = 'owner:manage' then array['owner']::public.member_role[]
    end;
    if eligible is null or not (p_next_role = any(eligible)) or actor.role = any(eligible) or actor.role = 'owner' then
      raise exception 'invalid_transition';
    end if;
    insert into public.permission_requests (member_id,requester_id,previous_role,requested_role,capability,reason)
    values (actor.id,auth.uid(),actor.role,p_next_role,p_capability,btrim(p_reason)) returning * into ticket;
  elsif p_operation <> 'change' then
    select * into ticket from public.permission_requests
    where id = p_request_id and member_id = target.id and requester_id = target.auth_user_id
      and previous_role = target.role and requested_role = p_next_role and status = 'pending' for update;
    if not found or target.status not in ('active','care') then raise exception 'stale_request'; end if;
    if p_operation <> 'cancel' and actor.id = target.id then raise exception 'access_denied'; end if;
    if p_operation = 'approve' and exists (select 1 from public.deleted_auth_users where auth_user_id = ticket.requester_id)
      then raise exception 'stale_request'; end if;
    outcome := case p_operation when 'approve' then 'approved' when 'reject' then 'rejected' else 'cancelled' end;
    update public.permission_requests set status = outcome, resolved_at = now(),
      reviewer_id = case when p_operation <> 'cancel' then actor.id end where id = ticket.id;
  end if;

  if p_operation in ('approve','change') then
    if target.role in ('admin','owner') and p_next_role <> 'owner' and not exists (
      select 1 from public.members where id <> target.id and role = target.role and status in ('active','care')
    ) then raise exception 'last_manager'; end if;
    update public.members set role = p_next_role, updated_at = now() where id = target.id;
    perform public.record_audit_log('member.role.update','members',target.id,
      jsonb_build_object('role',target.role),jsonb_build_object('role',p_next_role),
      jsonb_build_object('request_id',ticket.id));
  end if;
  if ticket.id is not null then
    perform public.record_audit_log('permission.' || p_operation,'permission_requests',ticket.id,
      null,jsonb_build_object('status',coalesce(outcome,'pending')),
      jsonb_build_object('member_id',target.id,'role',p_next_role,'capability',ticket.capability));
  end if;
end $$;
revoke all on function public.manage_permission_request(text,uuid,public.member_role,public.member_role,uuid,text,text) from public, anon, authenticated;
grant execute on function public.manage_permission_request(text,uuid,public.member_role,public.member_role,uuid,text,text) to authenticated;
