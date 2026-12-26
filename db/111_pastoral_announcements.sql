-- Pastoral access is explicitly assigned by an owner; it is never inherited by a role.
alter table public.individual_permissions drop constraint individual_permissions_capability_check;
alter table public.individual_permissions add constraint individual_permissions_capability_check
  check (capability in ('bulletin','publish','sheetSync','sermons','calendar','attendanceCheck','attendanceManage','newFamily','linkManage','ministryLead','pastoral'));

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
  if p_capability is null or p_capability not in ('bulletin','publish','sheetSync','sermons','calendar','attendanceCheck','attendanceManage','newFamily','linkManage','ministryLead','pastoral')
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
    or (p_capability='pastoral' and actor.role<>'owner') then
    raise exception 'access_denied';
  end if;
  select * into target from public.members where id=p_member_id and status in ('active','care') for update;
  if not found or target.role is distinct from p_expected_role or target.auth_user_id is null
    or exists(select from public.deleted_auth_users where auth_user_id=target.auth_user_id)
    then raise exception 'stale_request'; end if;
  if (target.role in ('owner','admin') and p_capability<>'pastoral') or (target.role='leader' and p_capability='attendanceCheck')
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

-- Preserve explicitly assigned pastoral access across a role change.
create or replace function app_private.close_individual_permissions()
returns trigger language plpgsql security definer set search_path='' as $$
declare item record;
begin
  for item in
    update public.individual_permissions set updated_at=now(),
      status=case status when 'pending' then 'cancelled' else 'revoked' end
    where member_id=new.id and (status='pending' or (status='granted' and (
      new.auth_user_id is distinct from old.auth_user_id or new.status not in ('active','care')
      or (new.role in ('owner','admin') and capability<>'pastoral')
      or (new.role='leader' and capability='attendanceCheck') or (new.role='welcome' and capability='newFamily')
    ))) returning id,capability,status
  loop
    perform public.record_audit_log('permission.individual.close','individual_permissions',item.id,null,
      jsonb_build_object('member_id',new.id,'capability',item.capability,'status',item.status),'{}'::jsonb);
  end loop;
  return new;
end $$;

create table app_private.announcement_weeks (
  sunday date primary key check (sunday between date '2000-01-01' and date '2099-12-31' and extract(isodow from sunday)=7),
  revision integer not null check (revision>0),
  source text not null check (source in ('sheet','app')),
  rows jsonb not null,
  digest text,
  updated_at timestamptz not null default now()
);
create table app_private.announcement_approvals (
  sunday date not null references app_private.announcement_weeks(sunday),
  revision integer not null,
  source text not null,
  rows jsonb not null,
  digest text not null,
  approved_by uuid references public.members(id) on delete set null,
  approved_at timestamptz not null default now(),
  primary key(sunday,revision)
);
create table app_private.announcement_templates (
  id uuid primary key default gen_random_uuid(),
  revision integer not null default 1,
  row_data jsonb not null,
  content_key text not null unique,
  archive_row integer check (archive_row between 2 and 500),
  updated_at timestamptz not null default now()
);
alter table app_private.announcement_weeks enable row level security;
alter table app_private.announcement_approvals enable row level security;
alter table app_private.announcement_templates enable row level security;
revoke all on app_private.announcement_weeks,app_private.announcement_approvals,app_private.announcement_templates from public,anon,authenticated,service_role;

create function app_private.announcement_permissions(actor public.members)
returns text[] language sql stable security definer set search_path='' as $$
  with grants as (select coalesce(public.my_individual_permissions(),'{}') as keys)
  select case when actor.id is null then '{}'::text[] else array_remove(array[
    case when 'pastoral'=any(keys) then 'approve' end,
    case when actor.role in ('owner','admin') or keys && array['pastoral','ministryLead'] then 'edit' end,
    case when actor.role in ('owner','admin','leader') or keys && array['pastoral','ministryLead']
      or exists(select from app_private.worship_team_assignments a where a.member_id=actor.id and a.team in ('service','admin'))
      then 'read' end
  ],null) end from grants;
$$;
revoke all on function app_private.announcement_permissions(public.members) from public,anon,authenticated,service_role;

create function app_private.valid_announcement_row(r jsonb)
returns boolean language sql immutable set search_path='' as $$
  select case when jsonb_typeof(r)='object' then
    (r - array['title','body','phase','url','category'])='{}'::jsonb
    and jsonb_typeof(r->'title')='string' and char_length(btrim(r->>'title')) between 1 and 120
    and jsonb_typeof(r->'body')='string' and char_length(btrim(r->>'body')) between 1 and 10000
    and r->>'phase' in ('start','end','other')
    and jsonb_typeof(r->'category')='string' and char_length(r->>'category')<=60
    and jsonb_typeof(r->'url')='string' and char_length(r->>'url')<=2000
    and (r->>'url'='' or r->>'url' ~ '^https://[^/[:space:]@?#]+([/?#][^[:space:]]*)?$')
    else false end;
$$;
revoke all on function app_private.valid_announcement_row(jsonb) from public,anon,authenticated,service_role;

create function public.read_weekly_announcements(p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  access text[] := app_private.announcement_permissions(app_private.worship_assignment_actor());
  edition app_private.announcement_weeks;
  approved app_private.announcement_approvals;
  current_sunday date := (now() at time zone 'America/Los_Angeles')::date;
begin
  if not ('read'=any(access)) then raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31' or extract(isodow from p_day)<>7
    then raise exception 'invalid' using errcode='22023'; end if;
  current_sunday:=current_sunday+(7-extract(isodow from current_sunday)::integer);
  select * into edition from app_private.announcement_weeks where app_private.announcement_weeks.sunday=p_day;
  select * into approved from app_private.announcement_approvals where app_private.announcement_approvals.sunday=p_day order by revision desc limit 1;
  return jsonb_build_object('day',p_day,'revision',coalesce(edition.revision,0),'source',edition.source,
    'rows',coalesce(edition.rows,'[]'::jsonb),'approvedAt',approved.approved_at,
    'approved',edition.digest is not null,'editor','edit'=any(access) and (p_day=current_sunday or
      (p_day=current_sunday+7 and exists(select from app_private.worship_early_openings where app_private.worship_early_openings.sunday=p_day))),
    'approver','approve'=any(access) and p_day=current_sunday);
end $$;
revoke all on function public.read_weekly_announcements(date) from public,anon,authenticated,service_role;
grant execute on function public.read_weekly_announcements(date) to authenticated;

-- Legacy music/slide checks can still run, but they cannot replace the ads
-- for a managed week. Only metadata enters the shared worship snapshot.
create function app_private.apply_managed_announcements()
returns trigger language plpgsql security definer set search_path='' as $$
declare edition app_private.announcement_weeks;
begin
  select * into edition from app_private.announcement_weeks where sunday=new.sunday;
  if found then
    new.snapshot:=(new.snapshot - array['digest','count','sheetId','sheetError','sheetIssue','sheetPending'])
      || jsonb_build_object('managedAds',true)
      || case when edition.digest is null then '{"sheetError":true}'::jsonb
        else jsonb_build_object('digest',edition.digest,'count',jsonb_array_length(edition.rows)) end;
  end if;
  return new;
end $$;
revoke all on function app_private.apply_managed_announcements() from public,anon,authenticated,service_role;
create trigger apply_managed_announcements before insert or update of snapshot on app_private.worship_materials
for each row execute function app_private.apply_managed_announcements();

create function public.manage_weekly_announcements(p_day date,p_operation text,p_expected integer,
  p_source text default null,p_rows jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.members := app_private.worship_assignment_actor();
  access text[] := app_private.announcement_permissions(actor);
  edition app_private.announcement_weeks;
  current_sunday date := (now() at time zone 'America/Los_Angeles')::date;
  fingerprint text;
begin
  if not ('edit'=any(access)) then raise exception 'forbidden' using errcode='42501'; end if;
  current_sunday:=current_sunday+(7-extract(isodow from current_sunday)::integer);
  if p_day is null or (p_day<>current_sunday and not (p_day=current_sunday+7 and exists(
    select from app_private.worship_early_openings where app_private.worship_early_openings.sunday=p_day)))
    then raise exception 'closed' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  if p_day<>current_sunday and not exists(select from app_private.worship_early_openings where app_private.worship_early_openings.sunday=p_day)
    then raise exception 'closed' using errcode='22023'; end if;
  select * into edition from app_private.announcement_weeks where app_private.announcement_weeks.sunday=p_day;
  if p_expected is distinct from coalesce(edition.revision,0) then raise exception 'changed' using errcode='40001'; end if;

  if p_operation='save' then
    if p_source is null or p_source not in ('sheet','app') or jsonb_typeof(p_rows) is distinct from 'array'
      or octet_length(p_rows::text)>131072 then raise exception 'invalid' using errcode='22023'; end if;
    if jsonb_array_length(p_rows)>50 or exists(select from jsonb_array_elements(p_rows) row
      where app_private.valid_announcement_row(row) is not true) then raise exception 'invalid' using errcode='22023'; end if;
    if edition.source=p_source and edition.rows=p_rows then return public.read_weekly_announcements(p_day); end if;
    insert into app_private.announcement_weeks(sunday,revision,source,rows)
      values(p_day,1,p_source,p_rows) on conflict(sunday) do update set
      revision=edition.revision+1,source=excluded.source,rows=excluded.rows,digest=null,updated_at=now()
      returning * into edition;
  elsif p_operation='approve' then
    if not ('approve'=any(access)) or p_day<>current_sunday then raise exception 'forbidden' using errcode='42501'; end if;
    if p_source is not null or p_rows is not null or edition.sunday is null or not exists(
      select from jsonb_array_elements(edition.rows) r where r->>'phase'='start')
      then raise exception 'invalid' using errcode='22023'; end if;
    if edition.digest is not null then return public.read_weekly_announcements(p_day); end if;
    fingerprint:=encode(sha256(convert_to(jsonb_build_array(p_day,edition.revision+1,edition.source,edition.rows)::text,'UTF8')),'hex');
    update app_private.announcement_weeks set revision=edition.revision+1,digest=fingerprint,updated_at=now()
      where app_private.announcement_weeks.sunday=p_day returning * into edition;
    insert into app_private.announcement_approvals(sunday,revision,source,rows,digest,approved_by)
      values(p_day,edition.revision,edition.source,edition.rows,fingerprint,actor.id);
    insert into app_private.worship_tasks as t(sunday,step,state,assignee,note,basis,updated_by)
      values(p_day,'ads','done','','',fingerprint,actor.id) on conflict(sunday,step) do update set
      state='done',basis=excluded.basis,revision=t.revision+1,updated_by=excluded.updated_by,updated_at=now();
  else
    raise exception 'invalid' using errcode='22023';
  end if;
  insert into app_private.worship_materials as m(sunday,revision,snapshot) values(p_day,1,'{}')
    on conflict(sunday) do update set snapshot=m.snapshot,revision=m.revision+1;
  perform public.record_audit_log('worship.announcements.'||p_operation,'worship_tasks',null,null,null,
    jsonb_build_object('sunday',p_day,'source',edition.source,'revision',edition.revision));
  return public.read_weekly_announcements(p_day);
end $$;
revoke all on function public.manage_weekly_announcements(date,text,integer,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.manage_weekly_announcements(date,text,integer,text,jsonb) to authenticated;

-- All approved consumers read the exact immutable revision. Null means a
-- legacy week. A managed draft returns an object without approved content.
create function public.read_managed_announcement_snapshot(p_day date)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('source',w.source,'digest',a.digest,'rows',a.rows)
  from app_private.announcement_weeks w left join app_private.announcement_approvals a
    on a.sunday=w.sunday and a.revision=w.revision and a.digest=w.digest
  where w.sunday=p_day;
$$;
revoke all on function public.read_managed_announcement_snapshot(date) from public,anon,authenticated,service_role;
grant execute on function public.read_managed_announcement_snapshot(date) to service_role;

-- Keep the existing RPC signature and old behavior for weeks still using the
-- legacy process. A managed week has one approval surface.
create or replace function public.worship_week(p_day date,p_step text default null,
  p_revision integer default null,p_state text default null,p_assignee text default '',p_note text default '',
  p_script text default null,p_materials jsonb default null,p_basis text default null,p_host jsonb default null,
  p_review uuid default null,p_history boolean default false,p_before integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if p_step='ads' and p_day between date '2000-01-01' and date '2099-12-31' then
    perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
    if exists(select from app_private.announcement_weeks where sunday=p_day) then
      if not ('edit'=any(app_private.announcement_permissions(app_private.worship_assignment_actor()))) then
        raise exception 'forbidden' using errcode='42501';
      end if;
      raise exception 'check_ads' using errcode='42501';
    end if;
  end if;
  return app_private.worship_week_for_viewer(p_day,p_step,p_revision,p_state,p_assignee,p_note,p_script,
    p_materials,p_basis,p_host,p_review,p_history,p_before,null);
end $$;

create function public.read_announcement_templates(p_query text default '')
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare access text[] := app_private.announcement_permissions(app_private.worship_assignment_actor());
begin
  if not ('read'=any(access)) then raise exception 'forbidden' using errcode='42501'; end if;
  if p_query is null or length(p_query)>120 then raise exception 'invalid' using errcode='22023'; end if;
  return jsonb_build_object('editor','edit'=any(access),'templates',coalesce((
    select jsonb_agg(to_jsonb(t) - 'content_key' order by t.updated_at desc,t.id)
    from (select * from app_private.announcement_templates where p_query=''
      or strpos(lower(row_data->>'title'),lower(p_query))>0 or strpos(lower(row_data->>'category'),lower(p_query))>0
      order by updated_at desc,id limit 150) t
  ),'[]'::jsonb));
end $$;
revoke all on function public.read_announcement_templates(text) from public,anon,authenticated,service_role;
grant execute on function public.read_announcement_templates(text) to authenticated;

create function public.save_announcement_template(p_row jsonb,p_id uuid default null,p_expected integer default 0,
  p_archive_row integer default null,p_reviewed boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
declare access text[] := app_private.announcement_permissions(app_private.worship_assignment_actor());
  saved uuid;
  fingerprint text;
begin
  if not ('edit'=any(access)) then raise exception 'forbidden' using errcode='42501'; end if;
  if app_private.valid_announcement_row(p_row) is not true or
    (p_archive_row is not null and (p_archive_row not between 2 and 500 or p_reviewed is distinct from true or p_id is not null))
    then raise exception 'invalid' using errcode='22023'; end if;
  fingerprint:=encode(sha256(convert_to(jsonb_build_array(lower(btrim(p_row->>'title')),btrim(p_row->>'body'),p_row->>'phase',
    btrim(p_row->>'category'),p_row->>'url')::text,'UTF8')),'hex');
  if p_id is null and p_expected=0 then
    insert into app_private.announcement_templates(row_data,content_key,archive_row) values(p_row,fingerprint,p_archive_row)
      on conflict(content_key) do nothing returning id into saved;
    if saved is null then
      select id into saved from app_private.announcement_templates where content_key=fingerprint;
      return saved;
    end if;
  else
    update app_private.announcement_templates set row_data=p_row,content_key=fingerprint,
      revision=revision+1,updated_at=now() where id=p_id and revision=p_expected returning id into saved;
    if saved is null then raise exception 'changed' using errcode='40001'; end if;
  end if;
  perform public.record_audit_log('worship.announcements.template','announcement_templates',saved,null,null,
    jsonb_build_object('archive_row',p_archive_row));
  return saved;
end $$;
revoke all on function public.save_announcement_template(jsonb,uuid,integer,integer,boolean) from public,anon,authenticated,service_role;
grant execute on function public.save_announcement_template(jsonb,uuid,integer,integer,boolean) to authenticated;

create function public.pastoral_followups()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor public.members := app_private.worship_assignment_actor();
begin
  if actor.id is null or not ('pastoral'=any(public.my_individual_permissions()))
    then raise exception 'forbidden' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id) from (
    select f.id,m.name,m.phone,f.status,f.created_at from public.care_followups f
    join public.members m on m.id=f.member_id
    where f.assigned_to_member_id=actor.id and f.status<>'resolved' and m.status in ('active','care')
    order by f.created_at desc,f.id limit 50
  ) x),'[]'::jsonb);
end $$;
revoke all on function public.pastoral_followups() from public,anon,authenticated,service_role;
grant execute on function public.pastoral_followups() to authenticated;
