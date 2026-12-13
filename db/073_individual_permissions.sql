-- Additive ministry access. No member role or existing request is converted.
create table public.individual_permissions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  account_id uuid not null references auth.users(id) on delete cascade,
  capability text not null check (capability in ('bulletin','publish','sheetSync','sermons','calendar')),
  status text not null check (status in ('pending','granted','cancelled','rejected','revoked','expired')),
  reason text check (char_length(reason) between 1 and 400),
  decision text check (char_length(decision) between 1 and 400),
  expires_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index one_open_permission on public.individual_permissions(member_id,capability)
  where status in ('pending','granted');
create index individual_permission_history on public.individual_permissions(member_id,updated_at desc);
alter table public.individual_permissions enable row level security;
revoke all on public.individual_permissions from public,anon,authenticated;

-- An inclusive Seattle calendar date works across both DST changes without a cron.
create function public.my_individual_permissions() returns text[]
language sql stable security definer set search_path = '' as $$
  select array(
    select p.capability from public.individual_permissions p
    join public.members m on m.id=p.member_id and m.auth_user_id=p.account_id
    where p.account_id=auth.uid() and m.status in ('active','care') and p.status='granted'
      and (p.expires_on is null or p.expires_on >= (now() at time zone 'America/Los_Angeles')::date)
      and not exists (select from public.deleted_auth_users where auth_user_id=auth.uid())
  )
$$;

-- No account IDs in the response. All current records, plus recent history per member.
create function public.individual_permission_overview() returns jsonb
language sql stable security definer set search_path = '' as $$
  with actor as (
    select id,role from public.members where auth_user_id=auth.uid() and status in ('active','care')
      and not exists (select from public.deleted_auth_users where auth_user_id=auth.uid())
  ), visible as (
    select p.id,p.member_id,p.capability,p.reason,p.decision,p.expires_on,p.updated_at,
      case when p.status='granted' and p.expires_on < (now() at time zone 'America/Los_Angeles')::date
        then 'expired' else p.status end as status,
      row_number() over (partition by p.member_id order by p.updated_at desc) as position
    from public.individual_permissions p join public.members m on m.id=p.member_id and m.auth_user_id=p.account_id
    cross join actor a
    where a.id=m.id or a.role='owner' or (a.role='admin' and m.role <> 'owner')
  )
  select coalesce(jsonb_agg(to_jsonb(v)-'position' order by updated_at desc),'[]'::jsonb)
  from visible v where position<=15 or status in ('pending','granted')
$$;

create function public.manage_individual_permission(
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
  if p_capability is null or p_capability not in ('bulletin','publish','sheetSync','sermons','calendar')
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
  -- Both roles have every delegable permission by default.
  if target.role in ('owner','admin') then raise exception 'access_denied'; end if;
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

revoke all on function public.my_individual_permissions(), public.individual_permission_overview(),
  public.manage_individual_permission(text,uuid,text,public.member_role,uuid,text,date) from public,anon;
grant execute on function public.my_individual_permissions(), public.individual_permission_overview(),
  public.manage_individual_permission(text,uuid,text,public.member_role,uuid,text,date) to authenticated;

create function app_private.close_individual_permissions()
returns trigger language plpgsql security definer set search_path='' as $$
declare item record;
begin
  for item in
    update public.individual_permissions set updated_at=now(),
      status=case status when 'pending' then 'cancelled' else 'revoked' end
    where member_id=new.id and (status='pending' or (status='granted' and (
      new.auth_user_id is distinct from old.auth_user_id or new.status not in ('active','care') or new.role in ('owner','admin')
    ))) returning id,capability,status
  loop
    perform public.record_audit_log('permission.individual.close','individual_permissions',item.id,null,
      jsonb_build_object('member_id',new.id,'capability',item.capability,'status',item.status),'{}'::jsonb);
  end loop;
  return new;
end $$;
revoke all on function app_private.close_individual_permissions() from public,anon,authenticated;
create trigger close_individual_permissions after update of auth_user_id,status,role on public.members
for each row when (old.role<>new.role or old.auth_user_id is distinct from new.auth_user_id or new.status not in ('active','care'))
execute function app_private.close_individual_permissions();

-- Keep the 072 role-change checks and historical decisions, but retire new bundled requests.
create function app_private.retire_role_requests() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'role_requests_retired'; end $$;
revoke all on function app_private.retire_role_requests() from public,anon,authenticated;
create trigger retire_role_requests before insert on public.permission_requests
for each statement execute function app_private.retire_role_requests();

-- Some installations do not give authenticated clients any calendar writes.
-- The existing registration boundary and role policies remain in force.
grant insert(event_date,title,description,event_type,created_by_member_id),
  update(event_date,title,description,event_type,updated_at),delete on public.calendar_events to authenticated;
create policy "delegated calendar insert" on public.calendar_events for insert to authenticated
with check ('calendar'=any(public.my_individual_permissions()) and created_by_member_id=public.current_member_id());
create policy "delegated calendar update" on public.calendar_events for update to authenticated
using ('calendar'=any(public.my_individual_permissions())) with check ('calendar'=any(public.my_individual_permissions()));
create policy "delegated calendar delete" on public.calendar_events for delete to authenticated
using ('calendar'=any(public.my_individual_permissions()));
create policy "delegated sermon materials" on public.sermon_materials for select to authenticated
using ('sermons'=any(public.my_individual_permissions()));

create or replace function public.get_bulletin_history()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$ begin
  if not coalesce(public.can_manage_bulletin(),false) and not (public.my_individual_permissions() && array['bulletin','publish'])
    then raise exception 'access_denied'; end if;
  return coalesce((select jsonb_agg(to_jsonb(b) order by event_date desc) from public.bulletin b
    where public.can_manage_bulletin() or b.draft_content is not null or b.content is not null),'[]'::jsonb);
end; $$;

create or replace function public.save_web_bulletin(p_title text,p_date date,p_content jsonb,p_version integer,p_publish boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$ declare prior public.bulletin%rowtype; saved public.bulletin%rowtype; section jsonb; item jsonb; field text; section_index integer := 0;
begin
  if not coalesce(public.can_manage_bulletin(),false) and not (
    (case when p_publish then 'publish' else 'bulletin' end)=any(public.my_individual_permissions())
  ) then raise exception 'access_denied'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 1 and 120 or p_date is null
    or p_version is null or p_version < 0 or p_publish is null or p_content is null
    or jsonb_typeof(p_content) <> 'object' or octet_length(p_content::text)>500000
    or coalesce(p_content->>'time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    or jsonb_typeof(p_content->'sections') is distinct from 'array' then raise exception '주보 입력값을 확인해주세요.'; end if;
  if jsonb_array_length(p_content->'sections') <> 5 then raise exception '주보 영역을 확인해주세요.'; end if;
  for section in select value from jsonb_array_elements(p_content->'sections') loop
    section_index := section_index + 1;
    if section->>'title' is distinct from (array['예배 순서','광고','말씀노트','캘린더','섬기는 사람들'])[section_index] then raise exception '주보 영역을 확인해주세요.'; end if;
    if jsonb_typeof(section->'title') is distinct from 'string' or jsonb_typeof(section->'visible') is distinct from 'boolean'
      or jsonb_typeof(section->'rows') is distinct from 'array' then raise exception '주보 영역을 확인해주세요.'; end if;
    if jsonb_array_length(section->'rows')>50 then raise exception '항목은 영역당 50개까지 가능합니다.'; end if;
    for item in select value from jsonb_array_elements(section->'rows') loop
      if jsonb_typeof(item) <> 'object' or jsonb_typeof(item->'title') is distinct from 'string'
        or jsonb_typeof(item->'body') is distinct from 'string' or length(item->>'title')>120 or length(item->>'body')>10000 then
        raise exception '항목을 확인해주세요.'; end if;
      foreach field in array array['id','person','url','image'] loop
        if jsonb_typeof(item->field) is distinct from 'string' then raise exception '항목을 확인해주세요.'; end if;
      end loop;
      if length(item->>'id') not between 1 and 100 or length(item->>'person')>120
        or jsonb_typeof(item->'standing') is distinct from 'boolean' or length(item->>'url')>2000 or length(item->>'image')>2000 then raise exception '항목을 확인해주세요.'; end if;
    end loop;
    if (select count(*) <> count(distinct r->>'id') from jsonb_array_elements(section->'rows') r) then raise exception '중복 항목입니다.'; end if;
  end loop;
  perform pg_advisory_xact_lock(50050);
  select * into prior from public.bulletin where event_date=p_date;
  if coalesce(prior.version,0) <> p_version then raise exception '주보가 변경되었습니다. 다시 열어주세요.'; end if;
  if not coalesce(public.can_manage_bulletin(),false) then
    if prior.image_path<>'' and prior.content is null then raise exception 'access_denied'; end if;
    if p_publish and not ('bulletin'=any(public.my_individual_permissions())) and
      (prior.draft_content is distinct from p_content or prior.draft_title is distinct from p_title)
      then raise exception 'saved_draft_only'; end if;
  end if;
  insert into public.bulletin(title,event_date,image_path,version,content,draft_content,draft_title,published)
  values(btrim(p_title),p_date,'',p_version+1,case when p_publish then p_content end,p_content,btrim(p_title),p_publish)
  on conflict(event_date) do update set
    title=case when p_publish then excluded.title else bulletin.title end,
    content=case when p_publish then p_content else bulletin.content end,
    image_path=case when p_publish then '' else bulletin.image_path end,
    draft_content=p_content,draft_title=btrim(p_title),version=p_version+1,
    published=bulletin.published or p_publish,updated_at=now() returning * into saved;
  perform public.record_audit_log(case when p_publish then 'bulletin.publish' else 'bulletin.draft' end,'bulletin',null,
    case when prior.version is null then null else to_jsonb(prior) end,to_jsonb(saved));
  return to_jsonb(saved);
end; $$;
revoke all on function public.save_web_bulletin(text,date,jsonb,integer,boolean) from public,anon;
grant execute on function public.save_web_bulletin(text,date,jsonb,integer,boolean) to authenticated;

create or replace function public.save_sermon_material(p_id uuid,p_version integer,p_state text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare prior public.sermon_materials%rowtype; saved public.sermon_materials%rowtype; item jsonb; field text;
begin
  if not coalesce(public.can_manage_bulletin(),false) and not ('sermons'=any(public.my_individual_permissions())) then raise exception 'forbidden' using errcode='42501'; end if;
  if p_version is null or p_version<0 or p_state is null or p_state not in ('draft','ready')
    or jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>200000 then raise exception 'invalid_input'; end if;
  foreach field in array array['date','title','preacher','passage','bibleUrl','manuscript','introduction','applications'] loop
    if jsonb_typeof(p_data->field) is distinct from 'string' then raise exception 'invalid_input'; end if;
  end loop;
  if p_data->>'date' !~ '^\d{4}-\d{2}-\d{2}$' or (p_data->>'date')::date::text<>p_data->>'date'
    or length(btrim(p_data->>'title')) not between 1 and 120 or length(btrim(p_data->>'preacher')) not between 1 and 120
    or length(p_data->>'manuscript')>60000 or length(p_data->>'passage')>200 or length(p_data->>'bibleUrl')>2000
    or length(p_data->>'introduction')>6000 or length(p_data->>'applications')>6000
    or jsonb_typeof(p_data->'reflections') is distinct from 'array' then raise exception 'invalid_input'; end if;
  if jsonb_array_length(p_data->'reflections')>12 then raise exception 'invalid_input'; end if;
  for item in select value from jsonb_array_elements(p_data->'reflections') loop
    if jsonb_typeof(item->'text') is distinct from 'string' or jsonb_typeof(item->'answer') is distinct from 'string'
      or jsonb_typeof(item->'note') is distinct from 'string' or length(item->>'text')>1500
      or length(item->>'answer')>200 or length(item->>'note')>6000 then raise exception 'invalid_input'; end if;
    if p_state='ready' and (btrim(item->>'text')='' or btrim(item->>'note')='' or
      (item->>'answer'<>'' and position(item->>'answer' in item->>'text')=0)) then raise exception 'incomplete'; end if;
  end loop;
  if p_state='ready' and (btrim(p_data->>'passage')='' or btrim(p_data->>'bibleUrl')='' or btrim(p_data->>'manuscript')=''
    or btrim(p_data->>'introduction')='' or btrim(p_data->>'applications')='' or jsonb_array_length(p_data->'reflections')=0) then raise exception 'incomplete'; end if;
  perform pg_advisory_xact_lock(hashtextextended(coalesce(p_id::text,'sermon-new'),0));
  if p_id is not null then select * into prior from public.sermon_materials where id=p_id for update; end if;
  if (p_id is not null and prior.id is null) or coalesce(prior.version,0)<>p_version then raise exception 'conflict' using errcode='40001'; end if;
  insert into public.sermon_materials(id,version,state,data) values(coalesce(p_id,gen_random_uuid()),p_version+1,p_state,p_data)
    on conflict(id) do update set version=p_version+1,state=p_state,data=p_data,updated_at=now() returning * into saved;
  insert into public.sermon_material_revisions(sermon_id,version,data,state) values(saved.id,saved.version,saved.data,saved.state);
  -- Audit metadata, not an additional copy of the private manuscript.
  perform public.record_audit_log('sermon.save','sermon_materials',saved.id,
    case when prior.id is null then null else jsonb_build_object('version',prior.version,'state',prior.state) end,
    jsonb_build_object('version',saved.version,'state',saved.state,'date',p_data->>'date'));
  return to_jsonb(saved);
end; $$;
revoke all on function public.save_sermon_material(uuid,integer,text,jsonb) from public,anon;
grant execute on function public.save_sermon_material(uuid,integer,text,jsonb) to authenticated;
