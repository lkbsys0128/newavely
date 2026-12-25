-- Look up a member's retained contributions without scanning other members' posts.
create index if not exists shared_prayers_personal_history_idx
  on app_private.shared_prayers(account, member) where not hidden and not managed;

create or replace function public.my_shared_prayer_history(
  expected_account uuid, expected_member uuid, p_kind text, p_offset integer
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account, expected_member);
  result jsonb;
begin
  if p_kind is null or p_kind not in ('prayer','group')
    or p_offset is null or p_offset < 0 then
    raise exception 'invalid prayer history filter' using errcode='22023';
  end if;

  -- The board still uses attended(), including its sharing deadline. Only this
  -- identity-bound read can retrieve the author's own retained past posts.
  with mine as materialized (
    select p.session_id, g.event_date, t.name as group_name,
      case when g.prayer_id is not null then 'prayer' else 'group' end as kind
    from app_private.shared_prayers p
    join app_private.gatherings g on g.id=p.session_id
    join app_private.self_checkins c on (c.session_id,c.account,c.member)=(p.session_id,p.account,p.member)
    left join public.groups t on t.id=g.group_id
    where p.account=auth.uid() and p.member=me.id and not p.hidden and not p.managed
      and not g.cancelled and not g.prayer_sharing_closed
      and c.confirmed_at is not null and c.revoked_at is null and not c.self_reported
      and (
        exists (select from public.prayer_meetings m where m.id=g.prayer_id and m.event_date=g.event_date)
        or (g.group_id=me.group_id and exists (
          select from public.attendance_events e join public.attendance_records a on a.event_id=e.id
          where e.id=g.event_id and e.event_date=g.event_date and e.title='순모임'
            and a.member_id=me.id and a.status='present'
        ))
      )
  ), counts as (
    select count(*) filter (where kind='prayer') as prayer,
      count(*) filter (where kind='group') as groups,
      count(*) filter (where kind=p_kind) as selected
    from mine
  ), page as (
    select * from mine where kind=p_kind
    order by event_date desc, session_id desc limit 8 offset p_offset
  )
  select jsonb_build_object(
    'counts', jsonb_build_object('prayer', counts.prayer, 'group', counts.groups),
    'more', counts.selected > p_offset::bigint + 8,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('session', page.session_id, 'date', page.event_date,
        'groupName', page.group_name, 'body', p.body) order by page.event_date desc, page.session_id desc)
      from page join app_private.shared_prayers p
        on p.session_id=page.session_id and p.account=auth.uid() and p.member=me.id
    ), '[]'::jsonb)
  ) into result from counts;
  return result;
end; $$;
revoke all on function public.my_shared_prayer_history(uuid,uuid,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.my_shared_prayer_history(uuid,uuid,text,integer) to authenticated;
