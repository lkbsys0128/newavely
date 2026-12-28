-- 125: group-wide consent is separate from attendance-limited session consent.
-- Keep only the current membership boundary; never retain a roster per prayer.
create table app_private.group_prayer_membership (
  member uuid primary key references public.members on delete cascade,
  scope uuid not null default gen_random_uuid(),
  since timestamptz not null default clock_timestamp()
);
create table app_private.group_prayers (
  id uuid primary key default gen_random_uuid(),
  account uuid not null references auth.users on delete cascade,
  member uuid not null references public.members on delete cascade,
  group_id uuid references public.groups on delete set null,
  group_name text not null,
  scope uuid not null,
  shared_at timestamptz not null,
  shared_day date not null,
  body text not null check (length(body) between 1 and 1500 and body ~ '[^[:space:]]'),
  revision uuid not null default gen_random_uuid()
);
create index group_prayers_board on app_private.group_prayers(group_id, shared_at);
create index group_prayers_archive on app_private.group_prayers(account, member, shared_day desc);
alter table app_private.group_prayer_membership enable row level security;
alter table app_private.group_prayers enable row level security;
revoke all on app_private.group_prayer_membership, app_private.group_prayers from public,anon,authenticated,service_role;

create function app_private.reset_group_prayer_membership()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' or new.group_id is distinct from old.group_id
    or new.auth_user_id is distinct from old.auth_user_id
    or (new.status in ('active','care')) is distinct from (old.status in ('active','care'))
    or (new.custom_fields @> '{"test_account":true}') is distinct from (old.custom_fields @> '{"test_account":true}')
    or (coalesce(trim(new.email),'') ilike '%@merged.local') <> (coalesce(trim(old.email),'') ilike '%@merged.local') then
    insert into app_private.group_prayer_membership(member) values(new.id)
    on conflict(member) do update set scope=excluded.scope, since=excluded.since;
  end if;
  return new;
end; $$;
revoke all on function app_private.reset_group_prayer_membership() from public,anon,authenticated,service_role;
create trigger reset_group_prayer_membership after insert or update of group_id,auth_user_id,status,custom_fields,email
  on public.members for each row execute function app_private.reset_group_prayer_membership();
insert into app_private.group_prayer_membership(member) select id from public.members on conflict do nothing;

create function public.my_group_prayers(expected_account uuid, expected_member uuid, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members;
  membership app_private.group_prayer_membership;
  group_name text;
  stamp timestamptz;
  post_id uuid;
  action_name text;
begin
  if op='group_prayer_share' then
    -- Serialize a submission with changes to the writer's group or linked account.
    perform 1 from public.members where id=expected_member and auth_user_id=auth.uid() for share;
  end if;
  me := app_private.space_actor(expected_account,expected_member);
  stamp := clock_timestamp();
  if op='group_prayer_delete' then
    delete from app_private.group_prayers p
      where p.id=(args->>'id')::uuid and p.revision=(args->>'revision')::uuid
        and p.account=auth.uid() and p.member=me.id returning p.id into post_id;
    action_name := 'prayer.share.withdraw';
  else
    select g.name into group_name from public.groups g where g.id=me.group_id
      and g.name not like '%공동체 리더%' and not (me.custom_fields @> '{"test_account":true}');
    if group_name is null then
      if op='group_prayers' then return '{"items":[]}'::jsonb; end if;
      return null;
    end if;
    select * into strict membership from app_private.group_prayer_membership where member=me.id;
    if op='group_prayers' then
      return jsonb_build_object('groupName',group_name,'scope',membership.scope,'now',stamp,'items',coalesce((
        select jsonb_agg(jsonb_build_object('id',p.id,'body',p.body,'name',m.name,
          'avatar',jsonb_build_object('kind','preset','preset',case
            when m.custom_fields->'profile_avatar'->>'kind'='preset'
              and app_private.is_member_avatar_preset(m.custom_fields->'profile_avatar'->>'preset')
            then m.custom_fields->'profile_avatar'->>'preset' else 'default' end),
          'until',p.shared_at+interval '168 hours',
          'revision',case when p.member=me.id and p.account=auth.uid() then p.revision end)
          order by p.shared_at,p.id)
        from app_private.group_prayers p
        join app_private.group_prayer_membership a on a.member=p.member and a.scope=p.scope
        join public.members m on m.id=p.member and m.auth_user_id=p.account and m.group_id=p.group_id
        where p.group_id=me.group_id and p.shared_at>=membership.since and p.shared_at>stamp-interval '168 hours'
          and m.status in ('active','care') and not (m.custom_fields @> '{"test_account":true}')
          and coalesce(trim(m.email),'') not ilike '%@merged.local'
          and not exists(select from public.deleted_auth_users where auth_user_id=p.account)
      ),'[]'::jsonb));
    end if;
    if op is distinct from 'group_prayer_share' or args->>'scope' is distinct from membership.scope::text
      or args->'consent' is distinct from 'true'::jsonb or jsonb_typeof(args->'body') is distinct from 'string'
      or length(args->>'body')>1500 or args->>'body' !~ '[^[:space:]]' then return null; end if;
    if not (args ? 'id' or args ? 'revision') then
      insert into app_private.group_prayers(account,member,group_id,group_name,scope,shared_at,shared_day,body)
        values(auth.uid(),me.id,me.group_id,group_name,membership.scope,stamp,
          (stamp at time zone 'America/Los_Angeles')::date,trim(args->>'body')) returning id into post_id;
      action_name := 'prayer.share.create';
    else
      update app_private.group_prayers p set body=trim(args->>'body'),revision=gen_random_uuid()
        where p.id=(args->>'id')::uuid and p.revision=(args->>'revision')::uuid
          and p.member=me.id and p.account=auth.uid() and p.group_id=me.group_id and p.scope=membership.scope
          and p.shared_at>stamp-interval '168 hours' returning p.id into post_id;
      action_name := 'prayer.share.update';
    end if;
  end if;
  if post_id is null then return '{"error":"changed"}'::jsonb; end if;
  perform public.record_audit_log(action_name,'group_prayers',post_id,null,null,'{}'::jsonb);
  return '{"ok":true}'::jsonb;
end; $$;
revoke all on function public.my_group_prayers(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.my_group_prayers(uuid,uuid,text,jsonb) to authenticated;

create or replace function public.my_shared_prayer_history(
  expected_account uuid, expected_member uuid, p_kind text, p_offset integer, p_month text default null
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account, expected_member);
  month_start date := app_private.space_history_month(p_month);
  result jsonb;
begin
  if p_kind is null or p_kind not in ('prayer','group')
    or p_offset is null or p_offset < 0 then
    raise exception 'invalid prayer history filter' using errcode='22023';
  end if;

  -- The board still uses attended(), including its sharing deadline. Only this
  -- identity-bound read can retrieve the author's own retained past posts.
  with mine as materialized (
    select p.session_id, g.event_date, t.name as group_name, false as group_post,
      case when g.prayer_id is not null then 'prayer' else 'group' end as kind
    from app_private.shared_prayers p
    join app_private.gatherings g on g.id=p.session_id
    join app_private.self_checkins c on (c.session_id,c.account,c.member)=(p.session_id,p.account,p.member)
    left join public.groups t on t.id=g.group_id
    where p.account=auth.uid() and p.member=me.id and not p.hidden and not p.managed
      and (month_start is null or (g.event_date >= month_start and g.event_date < month_start + interval '1 month'))
      and not g.cancelled and not g.prayer_sharing_closed
      and c.confirmed_at is not null and c.revoked_at is null and not c.self_reported
      and (
        exists (select from public.prayer_meetings m where m.id=g.prayer_id and m.event_date=g.event_date)
        or (g.group_id is not null and exists (
          select from public.attendance_events e join public.attendance_records a on a.event_id=e.id
          where e.id=g.event_id and e.event_date=g.event_date and e.title='순모임'
            and a.member_id=me.id and a.status='present'
        ))
      )
    union all
    select p.id,p.shared_day,p.group_name,true,'group'
    from app_private.group_prayers p
    where p.account=auth.uid() and p.member=me.id
      and (month_start is null or (p.shared_day>=month_start and p.shared_day<month_start+interval '1 month'))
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
        'groupName', page.group_name, 'body', coalesce(gp.body,p.body)) ||
        case when page.group_post then jsonb_build_object('groupRevision',gp.revision) else '{}'::jsonb end
        order by page.event_date desc, page.session_id desc)
      from page left join app_private.group_prayers gp
        on page.group_post and gp.id=page.session_id and gp.account=auth.uid() and gp.member=me.id
      left join app_private.shared_prayers p
        on not page.group_post and p.session_id=page.session_id and p.account=auth.uid() and p.member=me.id
    ), '[]'::jsonb)
  ) into result from counts;
  return result;
end; $$;
revoke all on function public.my_shared_prayer_history(uuid,uuid,text,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.my_shared_prayer_history(uuid,uuid,text,integer,text) to authenticated;
