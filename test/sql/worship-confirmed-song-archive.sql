-- Disposable PostgreSQL only, with the app schema and no existing weekly plans.
begin;
do $qa$
declare
  music_id uuid := gen_random_uuid();
  admin_id uuid := gen_random_uuid();
  outsider_id uuid := gen_random_uuid();
  sunday date := date_trunc('week', now() at time zone 'America/Los_Angeles')::date + 6;
  plan jsonb;
  archive_versions jsonb;
  song jsonb := jsonb_build_object('title', 'Archive integration song', 'key', 'D/F#',
    'flow', '기도 | 쉼 → Verse 2 → Chorus → Chorus', 'scoreUrl', 'https://example.org/score', 'referenceUrl', '',
    'partLyrics', jsonb_build_array(jsonb_build_object('label', 'Verse 2', 'text', 'Synthetic lyric')));
  document_song jsonb := jsonb_build_object('title', 'Archive document overlap', 'key', 'E',
    'flow', 'Verse 2 → Chorus → Chorus', 'scoreUrl', '', 'referenceUrl', '');
  document_row jsonb := jsonb_build_object('title', document_song->>'title', 'musicalKey', 'E',
    'day', sunday, 'flow', 'Verse 2|Chorus ×2', 'sourceTab', 't.fixture');
  songs jsonb := jsonb_build_array(song, song || jsonb_build_object('title', '설교 후 찬양: Archive integration song'), document_song);
  changed_songs jsonb := jsonb_build_array(song || jsonb_build_object('flow', 'Verse 2 → Ending'), document_song);
  restored_version jsonb;
  anchor_count integer;
begin
  if exists (select from app_private.worship_music_plans) then raise exception 'Use a disposable test database'; end if;
  insert into auth.users (id) values (music_id), (admin_id), (outsider_id);
  insert into public.members (id, auth_user_id, name, role, status) values
    (music_id, music_id, 'Archive music fixture', 'member', 'active'),
    (admin_id, admin_id, 'Archive admin fixture', 'admin', 'active'),
    (outsider_id, outsider_id, 'Archive reader denied fixture', 'member', 'active');
  insert into app_private.worship_team_assignments (member_id, team) values (music_id, 'music');
  insert into app_private.worship_early_openings (sunday) values (sunday + 7);
  select count(*) into anchor_count from app_private.worship_song_archive;

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  if public.import_worship_song_archive(jsonb_build_array(document_row)) <> 1 then
    raise exception 'Legacy version must remain importable';
  end if;

  perform set_config('request.jwt.claim.sub', outsider_id::text, true);
  begin
    perform public.save_worship_music_plan(sunday, 0, true, songs, '');
    raise exception 'An unassigned member can confirm a setlist';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', music_id::text, true);
  plan := public.save_worship_music_plan(sunday, 0, false, songs, '');
  if plan->>'version' <> '1'
    or jsonb_array_length(public.read_worship_song_archive()->'versions') <> anchor_count + 1 then
    raise exception 'Drafts must not create archive versions';
  end if;

  begin
    perform public.save_worship_music_plan(sunday, 0, true, songs, '');
    raise exception 'An outdated revision can confirm a setlist';
  exception when serialization_failure then null;
  end;

  plan := public.save_worship_music_plan(sunday, 1, true, songs, '');
  archive_versions := public.read_worship_song_archive()->'versions';
  if plan->>'ready' <> 'true' or jsonb_array_length(archive_versions) <> anchor_count + 2 then
    raise exception 'Confirmation creates one native version and deduplicates the sermon and imported arrangements';
  end if;
  select value into strict restored_version from jsonb_array_elements(archive_versions)
  where value->>'title' = song->>'title';
  if restored_version is distinct from jsonb_build_object('title', song->>'title', 'musicalKey', song->>'key',
      'songKey', 'archiveintegrationsong', 'day', sunday, 'flow', song->>'flow', 'sourceTab', null) then
    raise exception 'Search returns the native date, key and form without links, lyrics or private metadata';
  end if;

  perform public.save_worship_music_plan(sunday, 2, true, songs, 'Updated memo');
  if jsonb_array_length(public.read_worship_song_archive()->'versions') <> anchor_count + 2 then
    raise exception 'Reconfirmation must be idempotent';
  end if;

  perform public.save_worship_music_plan(sunday, 3, false, changed_songs, '');
  if jsonb_array_length(public.read_worship_song_archive()->'versions') <> anchor_count + 2 then
    raise exception 'Reopening must preserve previous versions without archiving the draft';
  end if;
  perform public.save_worship_music_plan(sunday, 4, true, changed_songs, '');
  if jsonb_array_length(public.read_worship_song_archive()->'versions') <> anchor_count + 3 then
    raise exception 'A different confirmed arrangement on the same Sunday is a new version';
  end if;

  perform public.save_worship_music_plan(sunday + 7, 0, true,
    jsonb_build_array(song, document_song || '{"title":"Archive native import overlap"}'::jsonb), '');
  archive_versions := public.read_worship_song_archive()->'versions';
  if jsonb_array_length(archive_versions) <> anchor_count + 5
    or (select count(distinct value->>'day') from jsonb_array_elements(archive_versions)
      where value->>'title' = song->>'title') <> 2 then
    raise exception 'The same form on a different Sunday must have its own date';
  end if;

  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  if public.import_worship_song_archive(jsonb_build_array(jsonb_build_object(
      'title', song->>'title', 'musicalKey', '', 'day', sunday, 'flow', 'Verse 2|Ending', 'sourceTab', 't.fixture'))) <> 1 then
    raise exception 'A different key must be kept as a different version';
  end if;
  if public.import_worship_song_archive(jsonb_build_array(document_row || jsonb_build_object(
    'title', 'Archive native import overlap', 'day', sunday + 7))) <> 0 then
    raise exception 'A later document import must not duplicate the native version';
  end if;
  if (select count(*) from jsonb_array_elements(public.read_worship_song_archive()->'versions')
      where value->>'title' = document_song->>'title' and value->>'sourceTab' = 't.fixture') <> 1 then
    raise exception 'Existing document provenance must survive confirmation';
  end if;
end;
$qa$;
rollback;
