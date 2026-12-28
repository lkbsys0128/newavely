-- One person per task per Sunday. A transfer never changes team membership or the task revision.
create table app_private.worship_duties (
  sunday date not null check (sunday between date '2000-01-01' and date '2099-12-31' and extract(isodow from sunday)=7),
  step text not null check (step in ('sermon','music','ads','sermonSlides','adSlides','bulletin','script')),
  member_id uuid not null references public.members(id) on delete cascade,
  account uuid not null references auth.users(id) on delete cascade,
  token uuid not null default gen_random_uuid(),
  primary key (sunday,step)
);
create index worship_person_week on app_private.worship_duties(member_id,sunday);
alter table app_private.worship_duties enable row level security;
revoke all on app_private.worship_duties from public,anon,authenticated,service_role;

create function app_private.duty_sunday() returns date language sql stable set search_path='' as $$
  select d + (7-extract(isodow from d)::int) from (select (now() at time zone 'America/Los_Angeles')::date d) x
$$;
revoke all on function app_private.duty_sunday() from public,anon,authenticated,service_role;

create function app_private.duty_account(m public.members) returns boolean language sql stable set search_path='' as $$
  select m.auth_user_id is not null and m.status in ('active','care')
    and coalesce(m.email,'') not ilike '%@merged.local' and m.custom_fields->>'test_account' is distinct from 'true'
    and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
$$;
revoke all on function app_private.duty_account(public.members) from public,anon,authenticated,service_role;

-- Use the same local week and optional early opening for discovery and for every read.
create function app_private.active_worship_duties(m public.members) returns table(day date,task text)
language sql stable set search_path='' as $$
  select d.sunday,d.step from app_private.worship_duties d
  where d.member_id=m.id and d.account=m.auth_user_id and app_private.duty_account(m)
    and (d.sunday=app_private.duty_sunday() or (d.sunday=app_private.duty_sunday()+7
      and exists(select from app_private.worship_early_openings o where o.sunday=d.sunday)))
$$;
revoke all on function app_private.active_worship_duties(public.members) from public,anon,authenticated,service_role;

create function public.my_worship_access() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor public.members:=app_private.worship_assignment_actor();
begin
  if actor.id is null then raise exception 'forbidden' using errcode='42501'; end if;
  return jsonb_build_object('teams',public.worship_team_assignments(),
    'duties',coalesce((select jsonb_agg(to_jsonb(a) order by day,task) from app_private.active_worship_duties(actor) a),'[]'));
end $$;

-- No member directory in the layout. Only managers can search for eligible linked accounts.
create function public.worship_duty_roster(p_search text default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor public.members:=app_private.worship_assignment_actor();
  first_day date:=app_private.duty_sunday();
begin
  if actor.id is null or actor.role not in ('owner','admin') then raise exception 'forbidden' using errcode='42501'; end if;
  if p_search is not null then
    if length(btrim(p_search)) not between 1 and 60 then raise exception 'invalid'; end if;
    return coalesce((select jsonb_agg(to_jsonb(c)) from (
      select m.id,m.name,g.name as community from public.members m left join public.groups g on g.id=m.group_id
      where app_private.duty_account(m) and (actor.role='owner' or m.role<>'owner')
        and strpos(lower(m.name),lower(btrim(p_search)))>0
      order by m.name,g.name,m.id limit 20) c),'[]');
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('day',d.sunday,'task',d.step,'token',d.token,
    'name',m.name,'community',g.name,'eligible',app_private.duty_account(m) and d.account=m.auth_user_id)
    order by d.sunday,d.step) from app_private.worship_duties d
    join public.members m on m.id=d.member_id left join public.groups g on g.id=m.group_id
    where d.sunday between first_day and first_day+357),'[]');
end $$;

create function public.set_worship_duty(p_step text,p_first date,p_weeks integer,p_member uuid,p_expected uuid[])
returns void language plpgsql security definer set search_path='' as $$
declare actor public.members:=app_private.worship_assignment_actor();
  target public.members;
  first_day date:=app_private.duty_sunday();
  last_day date;
  previous uuid[];
  replaced jsonb;
begin
  if actor.id is null or actor.role not in ('owner','admin') then raise exception 'forbidden' using errcode='42501'; end if;
  if p_step is null or p_step not in ('sermon','music','ads','sermonSlides','adSlides','bulletin','script')
    or p_first is null or p_first not between first_day and first_day+357 or extract(isodow from p_first)<>7
    or p_weeks is null or p_weeks not between 1 and 52 or p_expected is null then raise exception 'invalid'; end if;
  last_day:=p_first+7*(p_weeks-1);
  if last_day>first_day+357 then raise exception 'invalid'; end if;
  perform pg_advisory_xact_lock(84002,1);
  if p_member is not null then
    select * into target from public.members where id=p_member for update;
    if not found or not app_private.duty_account(target) or (target.role='owner' and actor.role<>'owner')
      then raise exception 'forbidden' using errcode='42501'; end if;
  end if;
  if actor.role<>'owner' and exists(select from app_private.worship_duties d join public.members m on m.id=d.member_id
    where d.step=p_step and d.sunday between p_first and last_day and m.role='owner')
    then raise exception 'forbidden' using errcode='42501'; end if;
  select coalesce(array_agg(token order by sunday),'{}'),
    jsonb_agg(jsonb_build_object('day',sunday,'member',member_id) order by sunday)
    into previous,replaced from app_private.worship_duties where step=p_step and sunday between p_first and last_day;
  if previous is distinct from p_expected or (p_member is null and cardinality(previous)=0)
    then raise exception 'changed' using errcode='40001'; end if;
  delete from app_private.worship_duties where step=p_step and sunday between p_first and last_day;
  if p_member is not null then
    insert into app_private.worship_duties(sunday,step,member_id,account)
      select p_first+7*i,p_step,target.id,target.auth_user_id from generate_series(0,p_weeks-1) i;
  end if;
  perform public.record_audit_log('worship.duty','worship_duties',null,null,null,
    jsonb_build_object('task',p_step,'first',p_first,'last',last_day,'member',p_member,'previous',replaced));
end $$;

-- Match the publication gate in worship_week_for_viewer. Neither drafts nor past edits are an archive.
create function app_private.duty_script(p_day date) returns text language sql stable set search_path='' as $$
  select t.published from app_private.worship_tasks t
  join app_private.worship_materials m on m.sunday=t.sunday
  join app_private.worship_tasks a on a.sunday=t.sunday and a.step='ads'
  where t.sunday=p_day and t.step='script' and a.state='done' and a.basis=m.snapshot->>'digest'
    and not (m.snapshot ? 'sheetError') and t.published_basis=md5(jsonb_build_array(p_day,
      (select s.id::text||':'||s.version from public.sermon_materials s where s.data->>'date'=to_char(p_day,'YYYY-MM-DD')
        order by (s.state='ready') desc,s.updated_at desc,s.id limit 1),m.snapshot->>'digest')::text)
$$;
revoke all on function app_private.duty_script(date) from public,anon,authenticated,service_role;

create function public.read_worship_duty(p_day date,p_step text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor public.members:=app_private.worship_assignment_actor();
  first_day date:=app_private.duty_sunday();
  assigned date[];
  item app_private.worship_tasks;
  final_text text;
  history date[];
  approved jsonb;
  music jsonb;
begin
  if actor.id is null or p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 then raise exception 'forbidden' using errcode='42501'; end if;
  assigned:=array(select day from app_private.active_worship_duties(actor) where task=p_step order by day);
  if cardinality(assigned)=0 or (not (p_day=any(assigned)) and not (p_step='script' and p_day<first_day))
    then raise exception 'forbidden' using errcode='42501'; end if;
  if p_step='script' then
    final_text:=app_private.duty_script(p_day);
    history:=array(select t.sunday from app_private.worship_tasks t where t.step='script' and t.sunday<first_day
      and t.published is not null and app_private.duty_script(t.sunday) is not null order by t.sunday desc);
    return jsonb_build_object('day',p_day,'task',p_step,'assigned',assigned,'published',final_text,'history',history);
  end if;
  select * into item from app_private.worship_tasks where sunday=p_day and step=p_step;
  if p_step='music' then
    select jsonb_build_object('songs',songs,'version',revision,'day',p_day,'ready',true,'editable',false,'memo','','task',null)
      into music from app_private.worship_music_plans where sunday=p_day and ready;
  elsif p_step='ads' then
    select a.rows into approved from app_private.announcement_approvals a join app_private.announcement_weeks w
      on w.sunday=a.sunday and w.revision=a.revision where a.sunday=p_day and item.state='done' and a.digest=item.basis;
  end if;
  return jsonb_build_object('day',p_day,'task',p_step,'assigned',assigned,'state',coalesce(item.state,'todo'),
    'note',item.note,'music',music,'approved',approved);
end $$;

revoke all on function public.my_worship_access(),public.worship_duty_roster(text),
  public.set_worship_duty(text,date,integer,uuid,uuid[]),public.read_worship_duty(date,text) from public,anon,authenticated,service_role;
grant execute on function public.my_worship_access(),public.worship_duty_roster(text),
  public.set_worship_duty(text,date,integer,uuid,uuid[]),public.read_worship_duty(date,text) to authenticated;
