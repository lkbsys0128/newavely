-- Use the same calendar month representation for both private history views.
create or replace function app_private.space_history_month(p_month text)
returns date language plpgsql immutable set search_path='' as $$
begin
  if p_month is null then return null; end if;
  if char_length(p_month)<>7 or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or left(p_month,4)='0000' then
    raise exception 'invalid history month' using errcode='22023';
  end if;
  return (p_month || '-01')::date;
end; $$;
revoke all on function app_private.space_history_month(text) from public,anon,authenticated,service_role;

-- Look up a member's retained contributions without scanning other members' posts.
create index if not exists shared_prayers_personal_history_idx
  on app_private.shared_prayers(account, member) where not hidden and not managed;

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
    select p.session_id, g.event_date, t.name as group_name,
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
revoke all on function public.my_shared_prayer_history(uuid,uuid,text,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.my_shared_prayer_history(uuid,uuid,text,integer,text) to authenticated;

-- Restrict filtering to the personal note list. The editor keeps its existing RPC contract.
create or replace function public.my_sermon_notes(expected_account uuid, expected_member uuid, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account,expected_member);
  latest public.bulletin;
  n app_private.sermon_notes;
  eid uuid := (args->>'edition')::uuid;
  rev uuid := (args->>'revision')::uuid;
  term text := left(trim(coalesce(args->>'query','')),150);
  note_title text;
  meeting public.prayer_meetings;
  history_kind text := 'all';
  month_start date;
begin
  if op='filtered_archive' then
    history_kind := coalesce(args->>'kind','all');
    if history_kind not in ('all','reflection','sermon') then
      raise exception 'invalid note history filter' using errcode='22023';
    end if;
    month_start := app_private.space_history_month(args->>'month');
  end if;
  if op in ('recent','archive','filtered_archive') then
    return coalesce((select jsonb_agg(r order by r.date desc,r.edition) from (
      select edition,event_date as date,title,prayer,
        case when op<>'recent' then left(body,95) end as excerpt
      from app_private.sermon_notes where member=me.id and account=auth.uid()
        and (history_kind='all' or prayer=(history_kind='reflection'))
        and (month_start is null or (event_date >= month_start and event_date < month_start + interval '1 month'))
        and (op='recent' or term='' or strpos(lower(title),lower(term))>0 or strpos(lower(body),lower(term))>0)
      order by event_date desc,edition limit case when op='recent' then 3 else 12 end
      offset case when op<>'recent' then greatest(0,(args->>'offset')::integer) else 0 end
    ) r),'[]');
  end if;
  select * into latest from public.bulletin where published order by event_date desc limit 1;
  if not exists(select from jsonb_array_elements(latest.content->'sections') s
    where s->>'title'='말씀노트' and s->>'visible'='true') then latest.edition_id := null; end if;
  if op='reflection' or (op='save' and args->'prayer'='true'::jsonb) then
    select * into meeting from public.prayer_meetings where id=eid;
    if op='reflection' and meeting.id is null then return null; end if;
  end if;
  if op='current' then
    if latest.event_date is distinct from (args->>'date')::date or latest.edition_id is null then return null; end if;
    eid := latest.edition_id;
  end if;
  if op in ('save','delete') then
    -- Serialize create as well as update. A deleted note's revision can never match a new one.
    perform pg_advisory_xact_lock(hashtextextended(me.id::text||eid::text,0));
  end if;
  select * into n from app_private.sermon_notes where account=auth.uid() and member=me.id and edition=eid;
  if op in ('delete','save') and rev is distinct from n.revision then return '{"error":"conflict"}'; end if;
  if op='delete' and n.revision is not null then
    delete from app_private.sermon_notes where account=auth.uid() and member=me.id and edition=eid;
    return '{"ok":true}';
  elsif op='save' and length(trim(args->>'body')) between 1 and 10000 then
    if n.revision is null then
      if args->'prayer'='true'::jsonb then
        if meeting.id is null then return null; end if;
        select nullif(trim(split_part(entry->>'detail', E'\n', 1)), '') into note_title
          from jsonb_array_elements(meeting.entries) entry where entry->>'title'='묵상/나눔' limit 1;
        insert into app_private.sermon_notes(account,member,edition,event_date,title,body,prayer)
          values(auth.uid(),me.id,eid,meeting.event_date,coalesce(note_title,'묵상노트'),args->>'body',true) returning * into n;
      else
        if eid is null or eid is distinct from latest.edition_id then return null; end if;
        select nullif(trim(r->>'body'),'') into note_title
          from jsonb_array_elements(latest.content->'sections') s,
            lateral jsonb_array_elements(s->'rows') r
          where s->>'title'='예배 순서' and s->>'visible'='true' and r->>'title'='말씀' limit 1;
        insert into app_private.sermon_notes(account,member,edition,event_date,title,body)
          values(auth.uid(),me.id,eid,latest.event_date,coalesce(note_title,latest.title),args->>'body') returning * into n;
      end if;
    else
      update app_private.sermon_notes set body=args->>'body',revision=gen_random_uuid(),updated_at=now()
        where account=auth.uid() and member=me.id and edition=eid returning * into n;
    end if;
    return jsonb_build_object('revision',n.revision);
  elsif op in ('current','reflection') or (op='note' and n.revision is not null) then
    return jsonb_build_object('edition',eid,'date',coalesce(n.event_date,meeting.event_date,latest.event_date),
      'prayer',coalesce(n.prayer,op='reflection'),
      'title',n.title,'body',coalesce(n.body,''),'revision',n.revision,
      'current',case when n.prayer or op='reflection' then exists(select from public.prayer_meetings where id=eid)
        else coalesce(latest.edition_id=eid,false) end);
  end if;
  return null;
end; $$;
