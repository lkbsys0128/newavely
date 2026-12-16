-- Keep 081 clients on the same RLS-bound implementation during rollout.
create or replace function public.search_audit_logs_by_person(
  p_scope text,
  p_name text default '', p_category text default 'all', p_period text default 'all',
  p_start date default null, p_end date default null, p_page integer default 1
) returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  today date := (statement_timestamp() at time zone 'America/Los_Angeles')::date;
  first_day date;
  last_day date;
  term text := lower(btrim(coalesce(p_name,'')));
  people text[];
  result jsonb;
begin
  if not coalesce(public.current_member_role() in ('owner','admin') and public.is_registered_member(),false) then
    raise exception 'unavailable' using errcode='42501';
  end if;
  if p_scope is null or p_scope not in ('all','actor','target')
    or length(term)>80 or p_page is null or p_page<1 or p_period is null
    or p_period not in ('all','today','week','month','custom') then
    raise exception 'invalid filter' using errcode='22023';
  end if;
  if p_period='custom' then
    if p_start is null or p_end is null or p_start>p_end then
      raise exception 'invalid dates' using errcode='22023';
    end if;
    first_day := p_start;
    last_day := p_end;
  elsif p_period<>'all' then
    first_day := today - case p_period when 'week' then 6 when 'month' then 29 else 0 end;
    last_day := today;
  end if;

  -- Match literal names, not wildcard patterns or arbitrary private JSON text.
  if term<>'' then
    people := array(select m.id::text from public.members m where strpos(lower(m.name),term)>0);
  end if;
  with matches as materialized (
    select a.id, a.created_at from public.audit_logs a
    where (first_day is null or a.created_at >= (first_day::timestamp at time zone 'America/Los_Angeles'))
      and (last_day is null or a.created_at < ((last_day+1)::timestamp at time zone 'America/Los_Angeles'))
      and (p_category='all' or p_category=case
        when a.action like 'member.role.%' or split_part(a.action,'.',1) in
          ('permission','role','role_lab','member_link_request','ministry_permission') then 'permissions'
        when split_part(a.action,'.',1) in ('attendance','attendance_event','attendance_extra_counts','checkin') then 'attendance'
        when a.target_table='members' then 'members'
        when a.target_table='groups' then 'groups'
        when a.target_table='new_family_applicants' then 'newcomers'
        when split_part(a.action,'.',1) in ('prayer','prayer_generation','prayer_template') then 'prayer'
        when a.target_table in ('bulletin','bulletin_generation_runs') then 'bulletin'
        when a.target_table='sermon_materials' then 'sermons'
        else 'other' end)
      and (term=''
        or (p_scope in ('all','actor') and a.actor_member_id::text=any(people))
        or (p_scope in ('all','target') and (
          (a.target_table='members' and (a.target_id::text=any(people)
            or strpos(lower(a.before_data->>'name'),term)>0 or strpos(lower(a.after_data->>'name'),term)>0))
          or (a.metadata->'memberIds') ?| people
          or array[a.metadata->>'memberId',a.metadata->>'member',a.metadata->>'targetMemberId',
            a.before_data->>'member_id',a.after_data->>'member_id',
            a.before_data->>'target_member_id',a.after_data->>'target_member_id'] && people
        )))
  ), stats as (
    select count(*) total,least(p_page,greatest(1,(count(*)+14)/15)) page from matches
  ), selected as (
    select id,created_at from matches order by created_at desc,id desc
      limit 15 offset (select (page-1)*15 from stats)
  )
  select jsonb_build_object('total',total,'page',page,'items',coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',a.id,'action',a.action,'target_table',a.target_table,'target_id',a.target_id,
      'actor',jsonb_build_object('name',m.name),'created_at',a.created_at,
      'before_data',a.before_data,'after_data',a.after_data,'metadata',a.metadata
    ) order by a.created_at desc,a.id desc)
    from selected s join public.audit_logs a on a.id=s.id
      left join public.members m on m.id=a.actor_member_id
  ),'[]'::jsonb)) into result from stats;
  return result;
end; $$;
revoke all on function public.search_audit_logs_by_person(text,text,text,text,date,date,integer) from public,anon,service_role;
grant execute on function public.search_audit_logs_by_person(text,text,text,text,date,date,integer) to authenticated;

create or replace function public.search_audit_logs(
  p_name text default '', p_category text default 'all', p_period text default 'all',
  p_start date default null, p_end date default null, p_page integer default 1
) returns jsonb language sql stable security invoker set search_path = '' as $$
  select public.search_audit_logs_by_person('all', p_name, p_category, p_period, p_start, p_end, p_page);
$$;
