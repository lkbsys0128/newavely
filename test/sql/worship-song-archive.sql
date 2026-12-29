-- Disposable PostgreSQL only, after the app schema and auth/Storage fixtures.
begin;
do $qa$
declare
  ids uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
  payload jsonb := '[
    {"day":"2026-12-27","title":"Practice song","musicalKey":"A","flow":"Intro (4)|Verse 2|Chorus ×2","sourceTab":"t.example"},
    {"day":"2026-12-27","title":"Practice song","musicalKey":"A","flow":"Verse 2|Chorus","sourceTab":"t.example"},
    {"day":"2026-12-13","title":"Practice Song","musicalKey":"","flow":"Half Chorus|Ending","sourceTab":"t.earlier"},
    {"day":"2026-12-13","title":"Untitled arrangement","musicalKey":"","flow":"","sourceTab":"t.earlier"}
  ]';
  snapshot jsonb;
  added integer;
begin
  insert into auth.users (id) select unnest(ids);
  insert into public.members (id, auth_user_id, name, role, status) values
    (ids[1], ids[1], 'Archive admin', 'admin', 'active'),
    (ids[2], ids[2], 'Archive music member', 'member', 'active'),
    (ids[3], ids[3], 'Archive service member', 'member', 'active'),
    (ids[4], ids[4], 'Archive inactive member', 'member', 'inactive');
  insert into app_private.worship_team_assignments (member_id, team)
    values (ids[2], 'music'), (ids[3], 'service'), (ids[4], 'music');

  set local role anon;
  begin
    perform public.read_worship_song_archive();
    raise exception 'anonymous read allowed';
  exception when insufficient_privilege then null;
  end;
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', ids[1]::text, true);
  select public.import_worship_song_archive(payload) into added;
  if added <> 4 then raise exception 'expected all four arrangements'; end if;
  if public.import_worship_song_archive(payload) <> 0 then raise exception 'repeat import duplicated arrangements'; end if;
  begin
    perform public.import_worship_song_archive(jsonb_build_array(
      (payload->0) || '{"title":"Would otherwise be valid"}'::jsonb,
      (payload->0) || '{"title":"Invalid","flow":"some free text"}'::jsonb
    ));
    raise exception 'invalid import accepted';
  exception when check_violation then null;
  end;
  begin
    perform public.import_worship_song_archive(jsonb_build_array((payload->0) || '{"lyrics":"unexpected"}'::jsonb));
    raise exception 'unexpected fields accepted';
  exception when invalid_parameter_value then null;
  end;
  snapshot := public.read_worship_song_archive();
  if snapshot->'canImport' <> 'true'::jsonb or jsonb_array_length(snapshot->'versions') <> 4
    or (select count(*) from jsonb_array_elements(snapshot->'versions') v
        where v->>'songKey' = 'practicesong') <> 3 then
    raise exception 'expected three versions of one song, including two from the same date';
  end if;

  perform set_config('request.jwt.claim.sub', ids[2]::text, true);
  if (public.read_worship_song_archive()->'canImport') <> 'false'::jsonb
    or public.read_worship_song_archive()->'versions' is distinct from snapshot->'versions' then
    raise exception 'music team cannot see the archive';
  end if;
  begin
    perform public.import_worship_song_archive(payload);
    raise exception 'music team can import';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from app_private.worship_song_archive;
    raise exception 'direct access allowed';
  exception when insufficient_privilege then null;
  end;
  for i in 3..4 loop
    perform set_config('request.jwt.claim.sub', ids[i]::text, true);
    begin
      perform public.read_worship_song_archive();
      raise exception 'an unrelated team or inactive user can read archive';
    exception when insufficient_privilege then null;
    end;
  end loop;

  reset role;
  if (select count(*) from public.audit_logs where actor_member_id = ids[1] and action = 'worship.song_archive.import') <> 1 then
    raise exception 'expected one audit record';
  end if;
  if exists (select from app_private.worship_music_plans) then raise exception 'weekly plan changed'; end if;
end;
$qa$;
rollback;
