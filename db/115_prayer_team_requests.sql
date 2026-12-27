-- Prayer team access is explicitly assigned by an owner and is independent of role.
alter table public.individual_permissions drop constraint individual_permissions_capability_check;
alter table public.individual_permissions add constraint individual_permissions_capability_check
  check (capability in ('bulletin','publish','sheetSync','sermons','calendar','attendanceCheck','attendanceManage','newFamily','linkManage','ministryLead','pastoral','prayerTeam'));

create or replace function public.manage_individual_permission(
  p_operation text,p_member_id uuid,p_capability text,p_expected_role public.member_role,
  p_id uuid default null,p_reason text default null,p_expires_on date default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  actor public.members%rowtype;
  target public.members%rowtype;
  ticket public.individual_permissions%rowtype;
  today date := (now() at time zone 'America/Los_Angeles')::date;
  note text := nullif(btrim(p_reason),'');
  outcome text;
begin
  if p_capability is null or p_capability not in ('bulletin','publish','sheetSync','sermons','calendar','attendanceCheck','attendanceManage','newFamily','linkManage','ministryLead','pastoral','prayerTeam')
    or p_operation is null or p_operation not in ('request','cancel','approve','reject','grant','revoke')
    or (p_operation='request' and note is null) or length(note)>400
    or (p_expires_on is not null and (p_operation not in ('grant','approve') or not isfinite(p_expires_on) or p_expires_on<today))
    then raise exception 'invalid_transition'; end if;

  perform pg_advisory_xact_lock(hashtextextended('newavely:permissions',0));
  select * into actor from public.members where auth_user_id=auth.uid() and status in ('active','care') for update;
  if not found or exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
    then raise exception 'access_denied'; end if;
  if p_operation in ('request','cancel') then
    if actor.id is distinct from p_member_id then raise exception 'access_denied'; end if;
  elsif actor.id=p_member_id or actor.role not in ('admin','owner')
    or (p_capability in ('pastoral','prayerTeam') and actor.role<>'owner') then
    raise exception 'access_denied';
  end if;
  select * into target from public.members where id=p_member_id and status in ('active','care') for update;
  if not found or target.role is distinct from p_expected_role or target.auth_user_id is null
    or exists(select from public.deleted_auth_users where auth_user_id=target.auth_user_id)
    then raise exception 'stale_request'; end if;
  if (target.role in ('owner','admin') and p_capability not in ('pastoral','prayerTeam')) or (target.role='leader' and p_capability='attendanceCheck')
    or (target.role='welcome' and p_capability='newFamily') then raise exception 'access_denied'; end if;
  update public.individual_permissions set status='expired',updated_at=now()
    where member_id=target.id and capability=p_capability and status='granted' and expires_on<today;

  if p_operation in ('request','grant') then
    if p_id is not null then raise exception 'invalid_transition'; end if;
    insert into public.individual_permissions(member_id,account_id,capability,status,reason,decision,expires_on)
    values(target.id,target.auth_user_id,p_capability,case when p_operation='request' then 'pending' else 'granted' end,
      case when p_operation='request' then note end,case when p_operation='grant' then note end,p_expires_on)
    returning * into ticket;
  else
    outcome := case p_operation when 'cancel' then 'cancelled' when 'approve' then 'granted'
      when 'reject' then 'rejected' when 'revoke' then 'revoked' end;
    update public.individual_permissions set status=outcome,updated_at=now(),decision=note,
      expires_on=case when p_operation='approve' then p_expires_on else expires_on end
    where id=p_id and member_id=target.id and account_id=target.auth_user_id and capability=p_capability
      and status=case when p_operation='revoke' then 'granted' else 'pending' end
    returning * into ticket;
    if not found then raise exception 'stale_request'; end if;
  end if;
  perform public.record_audit_log('permission.individual.'||p_operation,'individual_permissions',ticket.id,null,
    jsonb_build_object('member_id',target.id,'capability',ticket.capability,'status',ticket.status,'expires_on',ticket.expires_on),
    jsonb_build_object('actor_id',actor.id));
end $$;

-- Preserve explicitly assigned pastoral and prayer team access across role changes.
create or replace function app_private.close_individual_permissions()
returns trigger language plpgsql security definer set search_path='' as $$
declare item record;
begin
  for item in
    update public.individual_permissions set updated_at=now(),
      status=case status when 'pending' then 'cancelled' else 'revoked' end
    where member_id=new.id and (status='pending' or (status='granted' and (
      new.auth_user_id is distinct from old.auth_user_id or new.status not in ('active','care')
      or (new.role in ('owner','admin') and capability not in ('pastoral','prayerTeam'))
      or (new.role='leader' and capability='attendanceCheck') or (new.role='welcome' and capability='newFamily')
    ))) returning id,capability,status
  loop
    perform public.record_audit_log('permission.individual.close','individual_permissions',item.id,null,
      jsonb_build_object('member_id',new.id,'capability',item.capability,'status',item.status),'{}'::jsonb);
  end loop;
  return new;
end $$;

-- Keep the request body separate from member records and audit events.
create table app_private.prayer_team_requests (
  id uuid primary key,
  received_at timestamptz not null default now(),
  requester_name text check (requester_name is null or char_length(requester_name) between 1 and 80),
  message text not null check (char_length(message) between 1 and 1200 and message ~ '[^[:space:]]')
);
create index prayer_team_requests_latest on app_private.prayer_team_requests(received_at desc, id desc);
alter table app_private.prayer_team_requests enable row level security;
revoke all on table app_private.prayer_team_requests from public, anon, authenticated, service_role;

-- The site handles anonymous intake through a write-only server call. The public
-- intake is bounded without retaining IP addresses or linking requests to accounts.
create function public.submit_prayer_team_request(
  p_id uuid, p_named boolean, p_name text, p_message text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  submitted_name text := case when p_named then nullif(btrim(p_name, E' \t\n\r'), '') end;
  submitted_message text := btrim(p_message, E' \t\n\r');
  existing app_private.prayer_team_requests%rowtype;
begin
  if p_id is null or p_named is null or submitted_message is null
    or char_length(submitted_message) not between 1 and 1200 or submitted_message !~ '[^[:space:]]'
    or (p_named and (submitted_name is null or char_length(submitted_name) > 80 or submitted_name !~ '[^[:space:]]'))
    then raise exception 'invalid_request' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('newavely:prayer-team-intake', 0));
  select * into existing from app_private.prayer_team_requests where id = p_id;
  if found then
    if existing.requester_name is distinct from submitted_name or existing.message is distinct from submitted_message
      then raise exception 'invalid_request' using errcode = '22023';
    end if;
    return;
  end if;

  if (select count(*) from (
    select 1 from app_private.prayer_team_requests
    where received_at >= now() - interval '1 hour' limit 120
  ) recent) >= 120 then raise exception 'intake_limit'; end if;

  insert into app_private.prayer_team_requests (id, requester_name, message)
  values (p_id, submitted_name, submitted_message);
end $$;
revoke all on function public.submit_prayer_team_request(uuid, boolean, text, text) from public, anon, authenticated, service_role;
grant execute on function public.submit_prayer_team_request(uuid, boolean, text, text) to service_role;

create function public.read_prayer_team_requests(p_before uuid default null)
returns table (id uuid, received_at timestamptz, requester_name text, message text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce('prayerTeam' = any(public.my_individual_permissions()), false)
    then raise exception 'access_denied' using errcode = '42501';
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
revoke all on function public.read_prayer_team_requests(uuid) from public, anon, authenticated, service_role;
grant execute on function public.read_prayer_team_requests(uuid) to authenticated;
