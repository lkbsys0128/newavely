-- Historical song arrangements are separate from editable weekly setlists.
create table app_private.worship_song_archive (
  day date not null check (isfinite(day) and extract(isodow from day) = 7),
  title text not null check (title = btrim(title) and char_length(title) between 1 and 120 and title !~ '[[:cntrl:]]'),
  song_key text generated always as (lower(regexp_replace(normalize(title, NFKC), '[[:space:]]+', '', 'g'))) stored,
  musical_key text not null check (musical_key ~ '^([A-G][#b]?m?( → [A-G][#b]?m?)*)?$' and char_length(musical_key) <= 24),
  flow text not null check (
    char_length(flow) <= 720 and (flow = '' or flow ~ '^(Half )?(Intro|Verse|Pre-Chorus|Chorus|Bridge|Interlude|Instrumental|Tag|Outro|Ending|Hold|KEY UP|Bis)( [1-9][0-9]?)?( [(][1-9][0-9]{0,2}[)])?( [×][1-9][0-9]?|)([|](Half )?(Intro|Verse|Pre-Chorus|Chorus|Bridge|Interlude|Instrumental|Tag|Outro|Ending|Hold|KEY UP|Bis)( [1-9][0-9]?)?( [(][1-9][0-9]{0,2}[)])?( [×][1-9][0-9]?|))*$')
  ),
  source_tab text not null check (source_tab ~ '^t[.][a-zA-Z0-9_-]{1,64}$'),
  unique (song_key, day, musical_key, flow)
);

alter table app_private.worship_song_archive enable row level security;
revoke all on app_private.worship_song_archive from public, anon, authenticated, service_role;

create function public.read_worship_song_archive()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare actor public.members := app_private.worship_music_actor();
begin
  if actor.id is null then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'canImport', actor.role in ('owner', 'admin'),
    'versions', coalesce((
      select jsonb_agg(jsonb_build_object('songKey', v.song_key, 'title', v.title, 'day', v.day,
        'musicalKey', v.musical_key, 'flow', v.flow, 'sourceTab', v.source_tab)
        order by v.day desc, v.song_key, v.musical_key, v.flow)
      from app_private.worship_song_archive v
    ), '[]'::jsonb)
  );
end;
$$;

create function public.import_worship_song_archive(p_versions jsonb)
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
  on conflict (song_key, day, musical_key, flow) do nothing;
  get diagnostics added = row_count;
  if added > 0 then
    perform public.record_audit_log('worship.song_archive.import', 'worship_song_archive', null,
      null, null, jsonb_build_object('added', added));
  end if;
  return added;
end;
$$;

revoke all on function public.read_worship_song_archive(), public.import_worship_song_archive(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.read_worship_song_archive(), public.import_worship_song_archive(jsonb) to authenticated;
