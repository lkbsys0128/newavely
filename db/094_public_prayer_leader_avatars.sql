-- Project only locally hosted preset keys for lines in the current public order.
-- No caller-supplied meeting or name can be used to look up a profile.
create or replace function public.get_latest_prayer_meeting()
returns jsonb language sql stable security definer set search_path = ''
as $$
  with latest as (
    select id, event_date, entries, version, created_at, updated_at
    from public.prayer_meetings
    order by event_date desc limit 1
  ), lines as (
    select (entry.position - 1)::text || ':' || (line.position - 1)::text as slot,
      regexp_replace(line.text, '^[[:space:]]+|[[:space:]]+$', '', 'g') as text
    from latest
    cross join lateral jsonb_array_elements(latest.entries) with ordinality as entry(value, position)
    cross join lateral regexp_split_to_table(entry.value->>'detail', E'\n') with ordinality as line(text, position)
    where entry.value->>'title' = '기도'
  ), names as (
    select slot, parsed[3] is not null as assigned,
      normalize(regexp_replace(case when parsed is null then text else coalesce(parsed[4], '') end,
        '^[[:space:]]+|[[:space:]]+$', '', 'g')) as name
    from (
      select slot, text, regexp_match(text,
        '^((시작|릴레이|통성|마무리|대표|오프닝) ?기도|기도)(?:(?:[[:space:]]*([-:：])[[:space:]]*|[[:space:]]+)(.*))?$') as parsed
      from lines
    ) parsed_lines
  ), assignments as (
    select slot, assigned, name,
      regexp_replace(name, '[[:space:]]+(형제|자매|목사|장로|집사|간사|순장|팀장)님?$', '') as bare_name
    from names where name <> ''
  ), roster as (
    select normalize(regexp_replace(m.name, '^[[:space:]]+|[[:space:]]+$', '', 'g')) as name,
      case
        when m.custom_fields->'profile_avatar'->>'kind' = 'preset'
          and app_private.is_member_avatar_preset(m.custom_fields->'profile_avatar'->>'preset')
        then m.custom_fields->'profile_avatar'->>'preset'
        else 'default'
      end as preset
    from public.members m
    where m.status in ('active','care') and coalesce(m.email, '') not ilike '%@merged.local'
  ), candidates as (
    select a.slot, r.preset,
      rank() over (partition by a.slot order by
        case when r.name = a.name then 1 when r.name = a.bare_name then 2 else 3 end) as preference
    from assignments a
    join roster r on r.name in (a.name, a.bare_name)
      or (a.assigned and a.name ~ '^[가-힣]{2}$' and r.name ~ '^[가-힣]{3}$' and right(r.name, 2) = a.name)
  ), unique_matches as (
    select slot, min(preset) as preset
    from candidates where preference = 1
    group by slot having count(*) = 1
  )
  select jsonb_build_object('id', id, 'event_date', event_date, 'entries', entries,
    'version', version, 'created_at', created_at, 'updated_at', updated_at,
    'leader_avatars', coalesce((select jsonb_object_agg(slot, preset) from unique_matches), '{}'::jsonb))
  from latest;
$$;
revoke all on function public.get_latest_prayer_meeting() from public;
grant execute on function public.get_latest_prayer_meeting() to anon, authenticated;
