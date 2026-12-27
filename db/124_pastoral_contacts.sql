-- 124: summary returns counts only; the detail view pages by person, not follow-up.
-- Leave pastoral_followups() intact for clients still running the previous release.
create or replace function public.pastoral_contacts(p_page integer default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor_id uuid := (app_private.worship_assignment_actor()).id;
  result jsonb;
begin
  if actor_id is null or ('pastoral'=any(public.my_individual_permissions())) is not true then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_page < 1 then raise exception 'invalid page' using errcode='22023'; end if;

  with assigned as (
    select f.id, f.member_id, f.status, f.created_at
    from public.care_followups f join public.members m on m.id=f.member_id
    where f.assigned_to_member_id=actor_id and f.status<>'resolved' and m.status in ('active','care')
  )
  select case when p_page is null then (
    select jsonb_build_object('total', count(distinct member_id),
      'needed', count(distinct member_id) filter (where status='needed'))
    from assigned
  ) else (
    -- A pending contact takes precedence, even if a different task is newer.
    with people as (
      select distinct on (member_id) * from assigned
      order by member_id, (status='needed') desc, created_at desc, id
    ), page as (
      select * from people order by (status='needed') desc, created_at desc, id
      limit 51 offset (p_page::bigint-1)*50
    )
    select jsonb_build_object('hasNext', (select count(*)>50 from page),
      'items', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', m.name, 'phone', m.phone, 'status', p.status)
        order by (p.status='needed') desc, p.created_at desc, p.id)
        from (select * from page order by (status='needed') desc, created_at desc, id limit 50) p
        join public.members m on m.id=p.member_id), '[]'::jsonb))
  ) end into result;
  return result;
end $$;
revoke all on function public.pastoral_contacts(integer) from public,anon,authenticated,service_role;
grant execute on function public.pastoral_contacts(integer) to authenticated;
