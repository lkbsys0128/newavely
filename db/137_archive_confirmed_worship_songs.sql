-- Newavely migration 137: 137_archive_confirmed_worship_songs.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 137';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 137) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 137';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 137) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 137';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 137';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '137_' or m.version = '137'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 137: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 137';
  end if;
end $newavely_once$;

-- Keep the imported document text and tab provenance. A null tab identifies a native setlist.
alter table app_private.worship_song_archive
  alter column source_tab drop not null,
  drop constraint worship_song_archive_title_check,
  drop constraint worship_song_archive_musical_key_check,
  drop constraint worship_song_archive_flow_check,
  add constraint worship_song_archive_title_check check (
    title = btrim(title) and char_length(title) between 1 and 120
    and (source_tab is null or title !~ '[[:cntrl:]]')
  ),
  add constraint worship_song_archive_musical_key_check check (
    case when source_tab is null then char_length(musical_key) <= 12
    else musical_key ~ '^([A-G][#b]?m?( → [A-G][#b]?m?)*)?$' and char_length(musical_key) <= 24 end
  ),
  add constraint worship_song_archive_flow_check check (
    case when source_tab is null then char_length(flow) <= 300
    else char_length(flow) <= 720 and (flow = '' or flow ~ '^(Half )?(Intro|Verse|Pre-Chorus|Chorus|Bridge|Interlude|Instrumental|Tag|Outro|Ending|Hold|KEY UP|Bis)( [1-9][0-9]?)?( [(][1-9][0-9]{0,2}[)])?( [×][1-9][0-9]?|)([|](Half )?(Intro|Verse|Pre-Chorus|Chorus|Bridge|Interlude|Instrumental|Tag|Outro|Ending|Hold|KEY UP|Bis)( [1-9][0-9]?)?( [(][1-9][0-9]{0,2}[)])?( [×][1-9][0-9]?|))*$') end
  );

-- A document repeat and the corresponding repeated editor labels are the same arrangement.
-- Keep long, non-reusable document forms bounded without truncating their stored form.
create function app_private.worship_archive_flow_identity(p_flow text, p_document boolean)
returns text language sql immutable strict set search_path = '' as $$
  with parts as (
    select position, regexp_replace(label, '^[[:space:]]+|[[:space:]]+$', '', 'g') as label
    from regexp_split_to_table(p_flow, case when p_document then '[|]' else E'→|->|[\r\n]' end)
      with ordinality as part(label, position)
  ), repeats as (
    select position, label, case when p_document then regexp_match(label, '^(.*?) ×([1-9][0-9]?)$') end as matched
    from parts where label <> ''
  ), arrangement as (
    select coalesce(string_agg(coalesce(matched[1], label), '→' order by position, ordinal), '') as flow
    from repeats cross join lateral generate_series(1, coalesce(matched[2]::integer, 1)) as item(ordinal)
  )
  select case when char_length(flow) <= 300 then 'parts:' || flow else 'document:' || p_flow end
  from arrangement
$$;
revoke all on function app_private.worship_archive_flow_identity(text, boolean) from public, anon, authenticated, service_role;

create unique index worship_song_archive_version_idx on app_private.worship_song_archive
  (song_key, day, musical_key, app_private.worship_archive_flow_identity(flow, source_tab is not null));
alter table app_private.worship_song_archive drop constraint worship_song_archive_song_key_day_musical_key_flow_key;

create or replace function public.import_worship_song_archive(p_versions jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare actor public.members := app_private.worship_music_actor();
declare added integer;
begin
  if actor.id is null or actor.role not in ('owner', 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(p_versions) is distinct from 'array' then
    raise exception 'invalid_archive' using errcode = '22023';
  end if;
  if jsonb_array_length(p_versions) not between 1 and 500 or pg_column_size(p_versions) > 500000 then
    raise exception 'invalid_archive' using errcode = '22023';
  end if;
  if exists (
    select from jsonb_array_elements(p_versions) row(value)
    where jsonb_typeof(value) is distinct from 'object'
       or jsonb_typeof(value->'title') is distinct from 'string'
       or jsonb_typeof(value->'day') is distinct from 'string'
       or value->>'day' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or jsonb_typeof(value->'musicalKey') is distinct from 'string'
       or jsonb_typeof(value->'flow') is distinct from 'string'
       or jsonb_typeof(value->'sourceTab') is distinct from 'string'
       or value - array['day', 'title', 'musicalKey', 'flow', 'sourceTab'] <> '{}'::jsonb
  ) then raise exception 'invalid_archive' using errcode = '22023'; end if;

  insert into app_private.worship_song_archive (day, title, musical_key, flow, source_tab)
  select row.day::date, row.title, row."musicalKey", row.flow, row."sourceTab"
  from jsonb_to_recordset(p_versions) row(day text, title text, "musicalKey" text, flow text, "sourceTab" text)
  on conflict do nothing;
  get diagnostics added = row_count;
  if added > 0 then
    perform public.record_audit_log('worship.song_archive.import', 'worship_song_archive', null,
      null, null, jsonb_build_object('added', added));
  end if;
  return added;
end;
$$;

-- Confirmations use the existing authenticated, revision-checked setlist transaction.
-- Existing confirmed plans are not backfilled, and reopening a plan retains its history.
create function app_private.archive_confirmed_worship_songs()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into app_private.worship_song_archive (day, title, musical_key, flow)
  select new.sunday,
    coalesce(nullif(btrim(regexp_replace(btrim(song->>'title'),
      '^설교[[:space:]]*후[[:space:]]*찬양[[:space:]]*[:：][[:space:]]*', '')), ''), btrim(song->>'title')),
    btrim(song->>'key'), song->>'flow'
  from jsonb_array_elements(new.songs) song
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function app_private.archive_confirmed_worship_songs() from public, anon, authenticated, service_role;

create trigger archive_confirmed_worship_songs
  after insert or update of ready, songs on app_private.worship_music_plans
  for each row when (new.ready) execute function app_private.archive_confirmed_worship_songs();
