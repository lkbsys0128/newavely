-- Newavely migration 154: 154_worship_cue_views.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 154';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 154) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 154';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 154) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 154';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 154';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '154_' or m.version = '154'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 154: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 154';
  end if;
end $newavely_once$;

create or replace function public.save_worship_cue_edits(p_day date,p_version integer,p_edits jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=app_private.worship_cue_editor();
  saved app_private.worship_cue_edits;
  cue record;
  field record;
  guide record;
  next_version integer;
  target record;
  mark record;
  slot_pattern constant text := '^(cue(Prepare|Video|Welcome|Announcements|Praise|Prayer|Reading|Sermon|Response|Blessing|Sending|End|After)|custom-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$';
  positions integer[]:=array[]::integer[];
  position_count integer;
begin
  if actor is null then raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 or p_version is null or p_version<0
    or jsonb_typeof(p_edits) is distinct from 'object' or octet_length(p_edits::text)>48000
    then raise exception 'invalid_cue' using errcode='22023'; end if;
  if p_edits - array['time','rows','guides','layout','removed','views'] <> '{}'::jsonb
    or (p_edits ? 'time' and (jsonb_typeof(p_edits->'time')<>'string' or p_edits->>'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
    or coalesce(jsonb_typeof(p_edits->'rows'),'object')<>'object'
    or coalesce(jsonb_typeof(p_edits->'guides'),'object')<>'object'
    or (p_edits ? 'layout' and p_edits->'layout' <> 'null'::jsonb
        and not app_private.valid_worship_cue_layout(p_edits->'layout'))
    then raise exception 'invalid_cue' using errcode='22023'; end if;
  -- Only role codes and duty slot IDs. Never persist a directory identifier or
  -- a person's label as the key to an assignment view. Role guides stay in guides.
  if p_edits ? 'views' then
    if jsonb_typeof(p_edits->'views') is distinct from 'object'
      then raise exception 'invalid_cue' using errcode='22023'; end if;
    for target in select key,value from jsonb_each(p_edits->'views') loop
      if not (target.key in ('role:host','role:music','role:prayer','role:reader','role:speaker','role:blessing','role:service')
        or (left(target.key,5)='lead:' and substr(target.key,6) ~ slot_pattern))
        or jsonb_typeof(target.value) is distinct from 'object'
        then raise exception 'invalid_cue' using errcode='22023'; end if;
      if target.value - array['marks','guide'] <> '{}'::jsonb
        or (target.value ? 'guide' and (left(target.key,5)<>'lead:'
          or jsonb_typeof(target.value->'guide') is distinct from 'string'
          or char_length(btrim(target.value->>'guide'))=0 or char_length(target.value->>'guide')>500))
        or (target.value ? 'marks' and jsonb_typeof(target.value->'marks') is distinct from 'object')
        then raise exception 'invalid_cue' using errcode='22023'; end if;
      for mark in select key,value from jsonb_each(target.value->'marks') loop
        if mark.key !~ slot_pattern or mark.value not in ('"primary"'::jsonb,'"preparation"'::jsonb,'"none"'::jsonb)
          then raise exception 'invalid_cue' using errcode='22023'; end if;
      end loop;
    end loop;
  end if;
  -- Zero-based positions in the full list, including hidden standard cues.
  if p_edits ? 'removed' then
    if jsonb_typeof(p_edits->'removed') is distinct from 'object'
      or jsonb_typeof(p_edits->'layout') is distinct from 'array'
      then raise exception 'invalid_cue' using errcode='22023'; end if;
    position_count:=jsonb_array_length(p_edits->'layout')+(select count(*) from jsonb_object_keys(p_edits->'removed'));
    for field in select key,value from jsonb_each(p_edits->'removed') loop
      if field.key not in ('cuePrepare','cueVideo','cueWelcome','cueAnnouncements','cuePraise','cuePrayer',
          'cueReading','cueSermon','cueResponse','cueBlessing','cueSending','cueEnd','cueAfter')
        or (p_edits->'layout') ? field.key or jsonb_typeof(field.value)<>'number'
        or field.value::text !~ '^[0-9]{1,2}$'
        then raise exception 'invalid_cue' using errcode='22023'; end if;
      if field.value::integer>=position_count or field.value::integer=any(positions)
        then raise exception 'invalid_cue' using errcode='22023'; end if;
      positions:=array_append(positions,field.value::integer);
    end loop;
  end if;
  for cue in select key,value from jsonb_each(coalesce(p_edits->'rows','{}'::jsonb)) loop
    if cue.key not in ('cuePrepare','cueVideo','cueWelcome','cueAnnouncements','cuePraise','cuePrayer','cueReading',
         'cueSermon','cueResponse','cueBlessing','cueSending','cueEnd','cueCommunity','cueClosing')
      or jsonb_typeof(cue.value)<>'object'
      then raise exception 'invalid_cue' using errcode='22023'; end if;
    for field in select key,value from jsonb_each(cue.value) loop
      if not (case field.key
        when 'seconds' then case
          when jsonb_typeof(field.value)='number' and field.value::text ~ '^[0-9]{1,4}$'
          then field.value::text::integer<=3600 and cue.key not in ('cueEnd','cueCommunity','cueClosing')
          else false end
        when 'mic' then jsonb_typeof(field.value)='string' and char_length(field.value#>>'{}') between 1 and 80
        when 'screen' then jsonb_typeof(field.value)='string' and char_length(field.value#>>'{}') between 1 and 120
        when 'note' then jsonb_typeof(field.value)='string' and char_length(field.value#>>'{}') between 1 and 500
        else false end) then raise exception 'invalid_cue' using errcode='22023'; end if;
    end loop;
  end loop;
  for guide in select key,value from jsonb_each(coalesce(p_edits->'guides','{}'::jsonb)) loop
    if guide.key not in ('cueGuideHost','cueGuideMusic','cueGuidePrayer','cueGuideReader','cueGuideSpeaker','cueGuideBlessing','cueGuideService')
      or jsonb_typeof(guide.value)<>'string' or char_length(guide.value#>>'{}') not between 1 and 500
      then raise exception 'invalid_cue' using errcode='22023'; end if;
  end loop;

  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  perform 1 from public.members where id=actor for share;
  if app_private.worship_cue_editor() is distinct from actor then raise exception 'forbidden' using errcode='42501'; end if;
  if not app_private.bulletin_worship_sync_open(p_day) then raise exception 'week_read_only'; end if;
  select * into saved from app_private.worship_cue_edits where sunday=p_day;
  if p_version<>coalesce(saved.revision,0) then raise exception 'changed' using errcode='40001'; end if;
  -- Older clients never send views. An explicit empty object resets all views.
  if not (p_edits ? 'views') and saved.edits ? 'views' then
    p_edits:=p_edits || jsonb_build_object('views',saved.edits->'views');
  elsif p_edits->'views'='{}'::jsonb then
    p_edits:=p_edits-'views';
  end if;
  -- Clients with the original editor keep the saved order when they omit layout.
  if p_edits->'layout' = 'null'::jsonb then
    p_edits:=p_edits-'layout';
  elsif not (p_edits ? 'layout') and saved.edits ? 'layout' then
    p_edits:=p_edits || jsonb_build_object('layout',saved.edits->'layout');
  end if;
  -- Retain positions for older editors when the running order is unchanged.
  if not (p_edits ? 'removed') and saved.edits ? 'removed' and p_edits->'layout'=saved.edits->'layout' then
    p_edits:=p_edits || jsonb_build_object('removed',saved.edits->'removed');
  end if;
  if octet_length(p_edits::text)>48000 then raise exception 'invalid_cue' using errcode='22023'; end if;
  if p_edits=coalesce(saved.edits,'{}'::jsonb) then
    return jsonb_build_object('version',p_version,'edits',p_edits,'editable',true);
  end if;

  next_version:=p_version+1;
  insert into app_private.worship_cue_edits(sunday,revision,edits) values(p_day,next_version,p_edits)
  on conflict(sunday) do update set revision=excluded.revision,edits=excluded.edits;
  perform public.record_audit_log('worship.cue.save','worship_cue_edits',null,null,null,
    jsonb_build_object('sunday',p_day,'revision',next_version));
  return jsonb_build_object('version',next_version,'edits',p_edits,'editable',true);
end $$;
revoke all on function public.save_worship_cue_edits(date,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.save_worship_cue_edits(date,integer,jsonb) to authenticated;
