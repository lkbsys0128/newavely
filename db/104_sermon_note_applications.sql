-- Keep application snapshots on the private, revision-checked note. No backfill.
alter table app_private.sermon_notes
  add column if not exists applications jsonb not null default '[]'::jsonb;
alter table app_private.sermon_notes
  drop constraint sermon_notes_body_check,
  add constraint sermon_notes_body_check check (
    length(body) <= 10000 and (length(body) > 0 or jsonb_array_length(applications) > 0)
    and (not prayer or applications = '[]'::jsonb)
  );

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
  items jsonb;
  answer_text text;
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
        case when op<>'recent' then left(coalesce(nullif(btrim(body),''),
          (select a->>'answer' from jsonb_array_elements(applications) a where btrim(a->>'answer')<>'' limit 1)),95) end as excerpt
      from app_private.sermon_notes where member=me.id and account=auth.uid()
        and (history_kind='all' or prayer=(history_kind='reflection'))
        and (month_start is null or (event_date >= month_start and event_date < month_start + interval '1 month'))
        and (op='recent' or term='' or strpos(lower(title),lower(term))>0 or strpos(lower(body),lower(term))>0
          or exists(select from jsonb_array_elements(applications) a
            where strpos(lower(a->>'answer'),lower(term))>0))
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
  elsif op='save' then
    -- Older clients omit applications: editing the memo must preserve existing answers.
    items := coalesce(args->'applications',n.applications,'[]'::jsonb);
    if jsonb_typeof(args->'body') is distinct from 'string' or length(args->>'body') > 10000
      or jsonb_typeof(items) <> 'array' or octet_length(items::text) > 125000 then return null; end if;
    if jsonb_array_length(items) > 100 or
      (items <> '[]'::jsonb and (n.prayer or args->'prayer'='true'::jsonb)) then return null; end if;
    if exists(select from jsonb_array_elements(items) a where
      jsonb_typeof(a) <> 'object' or jsonb_typeof(a->'question') is distinct from 'string'
      or length(btrim(a->>'question')) not between 1 and 10000
      or jsonb_typeof(a->'answer') is distinct from 'string'
      or (a ? 'en' and jsonb_typeof(a->'en') <> 'string')
      or (a - 'question' - 'en' - 'answer') <> '{}') then return null; end if;
    select coalesce(string_agg(a->>'answer',''),'') into answer_text from jsonb_array_elements(items) a;
    if length(answer_text)>10000 or ((args->>'body')||answer_text) !~ '[^[:space:]]' then return null; end if;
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
        insert into app_private.sermon_notes(account,member,edition,event_date,title,body,applications)
          values(auth.uid(),me.id,eid,latest.event_date,coalesce(note_title,latest.title),args->>'body',items) returning * into n;
      end if;
    else
      update app_private.sermon_notes set body=args->>'body',applications=items,revision=gen_random_uuid(),updated_at=now()
        where account=auth.uid() and member=me.id and edition=eid returning * into n;
    end if;
    return jsonb_build_object('revision',n.revision);
  elsif op in ('current','reflection') or (op='note' and n.revision is not null) then
    return jsonb_build_object('edition',eid,'date',coalesce(n.event_date,meeting.event_date,latest.event_date),
      'prayer',coalesce(n.prayer,op='reflection'),
      'title',n.title,'applications',coalesce(n.applications,'[]'::jsonb),'body',coalesce(n.body,''),'revision',n.revision,
      'current',case when n.prayer or op='reflection' then exists(select from public.prayer_meetings where id=eid)
        else coalesce(latest.edition_id=eid,false) end);
  end if;
  return null;
end; $$;
