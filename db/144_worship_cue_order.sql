-- Newavely migration 144: 144_worship_cue_order.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 144';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 144) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 144';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 144) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 144';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 144';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '144_' or m.version = '144'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 144: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 144';
  end if;
end $newavely_once$;


-- Validate the optional running order without giving clients direct table access.
create function app_private.valid_worship_cue_layout(p_layout jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
declare
  item jsonb;
  item_id text;
  seen text[] := array[]::text[];
  field record;
begin
  if jsonb_typeof(p_layout) is distinct from 'array' then return false; end if;
  if jsonb_array_length(p_layout)>32 then return false; end if;
  for item in select value from jsonb_array_elements(p_layout) loop
    if jsonb_typeof(item)='string' then
      item_id:=item#>>'{}';
      if item_id not in ('cuePrepare','cueVideo','cueWelcome','cueAnnouncements','cuePraise','cuePrayer',
          'cueReading','cueSermon','cueResponse','cueBlessing','cueSending','cueEnd','cueAfter') then return false; end if;
    elsif jsonb_typeof(item)='object' then
      item_id:=item->>'id';
      if item - array['id','title','seconds','mic','screen','note'] <> '{}'::jsonb
        or jsonb_typeof(item->'id') is distinct from 'string'
        or item_id !~ '^custom-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        or jsonb_typeof(item->'title') is distinct from 'string'
        or char_length(btrim(item->>'title'))=0 or char_length(item->>'title')>100 then return false; end if;
      for field in select key,value from jsonb_each(item-array['id','title']) loop
        if not (case field.key
          when 'seconds' then case
            when jsonb_typeof(field.value)='number' and field.value::text ~ '^[0-9]{1,4}$'
            then field.value::text::integer<=3600 else false end
          when 'mic' then jsonb_typeof(field.value)='string' and char_length(field.value#>>'{}') between 1 and 80
          when 'screen' then jsonb_typeof(field.value)='string' and char_length(field.value#>>'{}') between 1 and 120
          when 'note' then jsonb_typeof(field.value)='string' and char_length(field.value#>>'{}') between 1 and 500
          else false end) then return false; end if;
      end loop;
    else
      return false;
    end if;
    if item_id=any(seen) then return false; end if;
    seen:=array_append(seen,item_id);
  end loop;
  return true;
end $$;
revoke all on function app_private.valid_worship_cue_layout(jsonb) from public,anon,authenticated,service_role;

create or replace function public.save_worship_cue_edits(p_day date,p_version integer,p_edits jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=app_private.worship_cue_editor();
  saved app_private.worship_cue_edits;
  cue record;
  field record;
  guide record;
  next_version integer;
begin
  if actor is null then raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 or p_version is null or p_version<0
    or jsonb_typeof(p_edits) is distinct from 'object' or octet_length(p_edits::text)>48000
    then raise exception 'invalid_cue' using errcode='22023'; end if;
  if p_edits - array['time','rows','guides','layout'] <> '{}'::jsonb
    or (p_edits ? 'time' and (jsonb_typeof(p_edits->'time')<>'string' or p_edits->>'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
    or coalesce(jsonb_typeof(p_edits->'rows'),'object')<>'object'
    or coalesce(jsonb_typeof(p_edits->'guides'),'object')<>'object'
    or (p_edits ? 'layout' and p_edits->'layout' <> 'null'::jsonb
        and not app_private.valid_worship_cue_layout(p_edits->'layout'))
    then raise exception 'invalid_cue' using errcode='22023'; end if;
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
  -- Clients with the original editor keep the saved order when they omit layout.
  if p_edits->'layout' = 'null'::jsonb then
    p_edits:=p_edits-'layout';
  elsif not (p_edits ? 'layout') and saved.edits ? 'layout' then
    p_edits:=p_edits || jsonb_build_object('layout',saved.edits->'layout');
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
