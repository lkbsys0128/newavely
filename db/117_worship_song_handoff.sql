-- Send ordered titles to the private bulletin reconciler. Lyrics and notes
-- never enter its source snapshot, draft history or public bulletin.
create or replace function app_private.bulletin_worship_source(p_day date)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object(
    'sermon', (
      select jsonb_build_object('id',s.id,'version',s.version,'title',s.data->>'title',
        'passage',s.data->>'passage','url',s.data->>'bibleUrl')
      from public.sermon_materials s
      where s.state='ready' and s.data->>'date'=to_char(p_day,'YYYY-MM-DD')
      order by s.updated_at desc,s.id limit 1
    ),
    'adsDigest', (
      select m.snapshot->>'digest' from app_private.worship_materials m
      join app_private.worship_tasks t on t.sunday=m.sunday and t.step='ads' and
        t.state='done' and t.basis=m.snapshot->>'digest'
      where m.sunday=p_day and not (m.snapshot ?| array['sheetError','sheetPending'])
    ),
    'musicTitles', (
      select coalesce((select jsonb_agg(song->>'title' order by pos)
        from jsonb_array_elements(p.songs) with ordinality as songs(song,pos)), '[]'::jsonb)
      from app_private.worship_music_plans p where p.sunday=p_day
    )
  )
$$;
revoke all on function app_private.bulletin_worship_source(date) from public,anon,authenticated,service_role;

-- A list request only receives titles and availability. A download request
-- receives one song from the exact revision visible to the service team.
create function public.read_worship_song_exports(p_day date,p_index integer default null,p_version integer default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor public.members := app_private.worship_assignment_actor();
  today date := (now() at time zone 'America/Los_Angeles')::date;
  plan app_private.worship_music_plans;
  song jsonb;
begin
  if actor.id is null or not (
    actor.role in ('owner','admin') or coalesce('ministryLead'=any(public.my_individual_permissions()),false)
    or exists(select from app_private.worship_team_assignments a where a.member_id=actor.id and a.team='service')
  ) then raise exception 'forbidden' using errcode='42501'; end if;

  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 or (p_index is null)<>(p_version is null)
    or p_index<0 or p_index>=20 or p_version<1 then raise exception 'invalid_input'; end if;
  if p_day>today+(7-extract(isodow from today)::int) and not app_private.bulletin_worship_sync_open(p_day)
    then raise exception 'week_locked'; end if;

  select * into plan from app_private.worship_music_plans p where p.sunday=p_day;
  if p_index is not null then
    if plan.revision is distinct from p_version then raise exception 'changed' using errcode='40001'; end if;
    song:=plan.songs->p_index;
    if song is null then return null; end if;
    return jsonb_build_object('title',song->>'title','flow',song->>'flow','partLyrics',song->'partLyrics');
  end if;

  return jsonb_build_object('version',coalesce(plan.revision,0),'ready',coalesce(plan.ready,false),'songs',coalesce((
    select jsonb_agg(jsonb_build_object('title',entry->>'title','downloadable',exists(
      select from jsonb_array_elements(entry->'partLyrics') lyric
      where lyric->>'text' ~ '[^[:space:]]' and exists (
        select from regexp_split_to_table(entry->>'flow',E'→|->|[\r\n]') as part(label)
        where regexp_replace(part.label,'^[[:space:]]+|[[:space:]]+$','','g')=lyric->>'label'
      )
    )) order by pos)
    from jsonb_array_elements(plan.songs) with ordinality as songs(entry,pos)
  ),'[]'::jsonb));
end $$;
revoke all on function public.read_worship_song_exports(date,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.read_worship_song_exports(date,integer,integer) to authenticated;
