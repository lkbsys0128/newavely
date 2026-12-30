-- Newavely migration 141: 141_worship_cue_edits.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 141';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 141) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 141';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 141) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 141';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 141';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '141_' or m.version = '141'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 141: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 141';
  end if;
end $newavely_once$;

-- Weekly running-order adjustments, separate from the bulletin and team sources.
create table app_private.worship_cue_edits (
  sunday date primary key check (isfinite(sunday) and extract(isodow from sunday)=7),
  revision integer not null check (revision>0),
  edits jsonb not null check (jsonb_typeof(edits)='object')
);
alter table app_private.worship_cue_edits enable row level security;
revoke all on app_private.worship_cue_edits from public,anon,authenticated,service_role;

create function app_private.worship_cue_editor()
returns uuid language sql stable set search_path='' as $$
  select m.id from app_private.worship_assignment_actor() m
  where m.role in ('owner','admin') or 'ministryLead'=any(public.my_individual_permissions())
$$;
revoke all on function app_private.worship_cue_editor() from public,anon,authenticated,service_role;

alter function public.read_worship_cue(date) set schema app_private;
alter function app_private.read_worship_cue(date) rename to read_worship_cue_materials;
revoke all on function app_private.read_worship_cue_materials(date) from public,anon,authenticated,service_role;

create function public.read_worship_cue(p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  cue jsonb;
  saved app_private.worship_cue_edits;
begin
  -- The existing function enforces the account, publication, team and date boundaries.
  cue:=app_private.read_worship_cue_materials(p_day);
  select * into saved from app_private.worship_cue_edits where sunday=p_day;
  return cue || jsonb_build_object('cueSettings',jsonb_build_object(
    'version',coalesce(saved.revision,0), 'edits',coalesce(saved.edits,'{}'::jsonb),
    'editable',app_private.bulletin_worship_sync_open(p_day) and app_private.worship_cue_editor() is not null));
end $$;
revoke all on function public.read_worship_cue(date) from public,anon,authenticated,service_role;
grant execute on function public.read_worship_cue(date) to authenticated;

create function public.save_worship_cue_edits(p_day date,p_version integer,p_edits jsonb)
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
  if p_edits - array['time','rows','guides'] <> '{}'::jsonb
    or (p_edits ? 'time' and (jsonb_typeof(p_edits->'time')<>'string' or p_edits->>'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
    or coalesce(jsonb_typeof(p_edits->'rows'),'object')<>'object'
    or coalesce(jsonb_typeof(p_edits->'guides'),'object')<>'object'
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
