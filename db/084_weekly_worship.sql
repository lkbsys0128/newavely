-- Extend the existing request/decision lifecycle; never assign a role or backfill grants.
alter table public.individual_permissions drop constraint individual_permissions_capability_check;
alter table public.individual_permissions add constraint individual_permissions_capability_check
  check (capability in ('bulletin','publish','sheetSync','sermons','calendar','attendanceCheck','attendanceManage','newFamily','linkManage','ministryLead'));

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
  if p_capability is null or p_capability not in ('bulletin','publish','sheetSync','sermons','calendar','attendanceCheck','attendanceManage','newFamily','linkManage','ministryLead')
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
  elsif actor.id=p_member_id or actor.role not in ('admin','owner') then
    raise exception 'access_denied';
  end if;
  select * into target from public.members where id=p_member_id and status in ('active','care') for update;
  if not found or target.role is distinct from p_expected_role or target.auth_user_id is null
    or exists(select from public.deleted_auth_users where auth_user_id=target.auth_user_id)
    then raise exception 'stale_request'; end if;
  if target.role in ('owner','admin') or (target.role='leader' and p_capability='attendanceCheck')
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

-- Keep one revision per step, so independent teams can save concurrently.
create table app_private.worship_tasks (
  sunday date not null check (isfinite(sunday) and extract(isodow from sunday)=7),
  step text not null check (step in ('sermon','music','ads','sermonSlides','adSlides','bulletin','script')),
  state text not null check (state in ('todo','working','review','done')),
  assignee text not null check (length(assignee)<=60),
  note text not null check (length(note)<=500),
  revision integer not null default 1,
  updated_by uuid references public.members(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (sunday,step)
);
alter table app_private.worship_tasks enable row level security;
revoke all on app_private.worship_tasks from public,anon,authenticated,service_role;

-- Supplying a step requests a write. Never take the actor or permission from the client.
create function public.worship_week(p_day date, p_step text default null,
  p_revision integer default null, p_state text default null,
  p_assignee text default '', p_note text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.members;
  permissions text[] := coalesce(public.my_individual_permissions(),'{}');
  editor boolean;
  saved app_private.worship_tasks;
begin
  select * into actor from public.members where auth_user_id=auth.uid() and status in ('active','care')
    and not exists(select from public.deleted_auth_users where auth_user_id=auth.uid());
  if not found then raise exception 'forbidden' using errcode='42501'; end if;
  editor := actor.role in ('owner','admin') or 'ministryLead'=any(permissions);
  if not editor and actor.role<>'leader' and not (permissions && array['sermons','bulletin','publish','sheetSync'])
    then raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 then raise exception 'invalid_day'; end if;

  if p_step is not null then
    if not editor then raise exception 'forbidden' using errcode='42501'; end if;
    if p_revision=0 then
      insert into app_private.worship_tasks(sunday,step,state,assignee,note,updated_by)
      values(p_day,p_step,p_state,trim(p_assignee),trim(p_note),actor.id)
      on conflict do nothing returning * into saved;
    else
      update app_private.worship_tasks set state=p_state,assignee=trim(p_assignee),note=trim(p_note),
        revision=revision+1,updated_at=now(),updated_by=actor.id
      where sunday=p_day and step=p_step and revision=p_revision returning * into saved;
    end if;
    if not found then raise exception 'changed'; end if;
    perform public.record_audit_log('worship.update','worship_tasks',null,null,null,
      jsonb_build_object('sunday',p_day,'step',p_step,'state',saved.state,'revision',saved.revision));
  end if;
  return jsonb_build_object('day',p_day,'editor',editor,'tasks',coalesce((
    select jsonb_object_agg(t.step,jsonb_build_object('state',t.state,'assignee',t.assignee,'note',t.note,
      'revision',t.revision,'at',t.updated_at,'who',m.name))
    from app_private.worship_tasks t left join public.members m on m.id=t.updated_by where t.sunday=p_day
  ),'{}'::jsonb));
end $$;
revoke all on function public.worship_week(date,text,integer,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.worship_week(date,text,integer,text,text,text) to authenticated;
