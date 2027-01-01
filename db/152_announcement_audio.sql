-- Newavely migration 152: 152_announcement_audio.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 152';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 152) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 152';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 152) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 152';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 152';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '152_' or m.version = '152'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 152: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 152';
  end if;
end $newavely_once$;

-- Weekly flags are opt-in. Removing both restores the original row shape.
-- Keep the shared template validator, approval workflow and version checks intact.
create or replace function public.manage_weekly_announcements(p_day date,p_operation text,p_expected integer,
  p_source text default null,p_rows jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.members := app_private.worship_assignment_actor();
  access text[] := app_private.announcement_permissions(actor);
  edition app_private.announcement_weeks;
  current_sunday date := (now() at time zone 'America/Los_Angeles')::date;
  fingerprint text;
begin
  if not ('edit'=any(access)) then raise exception 'forbidden' using errcode='42501'; end if;
  current_sunday:=current_sunday+(7-extract(isodow from current_sunday)::integer);
  if p_day is null or (p_day<>current_sunday and not (p_day=current_sunday+7 and exists(
    select from app_private.worship_early_openings where app_private.worship_early_openings.sunday=p_day)))
    then raise exception 'closed' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  if p_day<>current_sunday and not exists(select from app_private.worship_early_openings where app_private.worship_early_openings.sunday=p_day)
    then raise exception 'closed' using errcode='22023'; end if;
  select * into edition from app_private.announcement_weeks where app_private.announcement_weeks.sunday=p_day;
  if p_expected is distinct from coalesce(edition.revision,0) then raise exception 'changed' using errcode='40001'; end if;

  if p_operation='save' then
    if p_source is null or p_source not in ('sheet','app') or jsonb_typeof(p_rows) is distinct from 'array'
      or octet_length(p_rows::text)>131072 then raise exception 'invalid' using errcode='22023'; end if;
    if jsonb_array_length(p_rows)>50 or exists(select from jsonb_array_elements(p_rows) row
      where case when jsonb_typeof(row)='object' then
        app_private.valid_announcement_row(row - array['piano','playback']) is not true
        or (row ? 'piano' and row->'piano' <> 'true'::jsonb)
        or (row ? 'playback' and row->'playback' <> 'true'::jsonb)
      else true end) then raise exception 'invalid' using errcode='22023'; end if;
    if edition.source=p_source and edition.rows=p_rows then return public.read_weekly_announcements(p_day); end if;
    insert into app_private.announcement_weeks(sunday,revision,source,rows)
      values(p_day,1,p_source,p_rows) on conflict(sunday) do update set
      revision=edition.revision+1,source=excluded.source,rows=excluded.rows,digest=null,updated_at=now()
      returning * into edition;
  elsif p_operation='approve' then
    if not ('approve'=any(access)) or p_day<>current_sunday then raise exception 'forbidden' using errcode='42501'; end if;
    if p_source is not null or p_rows is not null or edition.sunday is null or not exists(
      select from jsonb_array_elements(edition.rows) r where r->>'phase'='start')
      then raise exception 'invalid' using errcode='22023'; end if;
    if edition.digest is not null then return public.read_weekly_announcements(p_day); end if;
    fingerprint:=encode(sha256(convert_to(jsonb_build_array(p_day,edition.revision+1,edition.source,edition.rows)::text,'UTF8')),'hex');
    update app_private.announcement_weeks set revision=edition.revision+1,digest=fingerprint,updated_at=now()
      where app_private.announcement_weeks.sunday=p_day returning * into edition;
    insert into app_private.announcement_approvals(sunday,revision,source,rows,digest,approved_by)
      values(p_day,edition.revision,edition.source,edition.rows,fingerprint,actor.id);
    insert into app_private.worship_tasks as t(sunday,step,state,assignee,note,basis,updated_by)
      values(p_day,'ads','done','','',fingerprint,actor.id) on conflict(sunday,step) do update set
      state='done',basis=excluded.basis,revision=t.revision+1,updated_by=excluded.updated_by,updated_at=now();
  else
    raise exception 'invalid' using errcode='22023';
  end if;
  insert into app_private.worship_materials as m(sunday,revision,snapshot) values(p_day,1,'{}')
    on conflict(sunday) do update set snapshot=m.snapshot,revision=m.revision+1;
  perform public.record_audit_log('worship.announcements.'||p_operation,'worship_tasks',null,null,null,
    jsonb_build_object('sunday',p_day,'source',edition.source,'revision',edition.revision));
  return public.read_weekly_announcements(p_day);
end $$;
revoke all on function public.manage_weekly_announcements(date,text,integer,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.manage_weekly_announcements(date,text,integer,text,jsonb) to authenticated;

-- 141 moved the authorized data projection behind the public cue settings wrapper.
create or replace function app_private.read_worship_cue_materials(p_day date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.members := app_private.worship_assignment_actor();
  grants text[] := coalesce(public.my_individual_permissions(),'{}');
  teams text[];
  scope text;
  w jsonb;
  issue jsonb;
  draft boolean;
  lineup jsonb;
  announcements jsonb;
  piano_slots jsonb;
  can_ads boolean;
  can_music boolean;
  digest text;
  song_titles jsonb;
  pastor jsonb;
  host_name text;
  prayer text;
begin
  if auth.uid() is null or actor.id is null then raise exception 'forbidden' using errcode='42501'; end if;
  select array(select a.team from app_private.worship_team_assignments a where a.member_id=actor.id) into teams;
  if actor.role not in ('owner','admin','leader') and not (grants && array['sermons','bulletin','publish','sheetSync','ministryLead']) then
    if 'service'=any(teams) then scope:='service';
    elsif 'music'=any(teams) then scope:='music';
    else raise exception 'forbidden' using errcode='42501'; end if;
  end if;
  -- Reuse the board's account, assignment and Seattle week gates. Do not return the board payload.
  w:=app_private.worship_week_for_viewer(p_day,p_team=>scope);
  can_ads:='read'=any(app_private.announcement_permissions(actor));
  can_music:=actor.role in ('owner','admin') or 'ministryLead'=any(grants) or teams && array['service','music'];
  select case when (w->>'canBulletin')::boolean then coalesce(b.draft_content,b.content)
      when b.published then b.content end,
    (w->>'canBulletin')::boolean and b.draft_content is not null and b.draft_content is distinct from b.content
    into issue,draft from public.bulletin b where b.event_date=p_day;
  if issue#>>'{sections,0,visible}'='true' then
    select jsonb_agg(jsonb_build_object('title',r->>'title','person',r->>'person','body',r->>'body') order by i)
      into lineup from jsonb_array_elements(issue#>'{sections,0,rows}') with ordinality a(r,i)
      where regexp_replace(r->>'title','[[:space:]]','','g') in
        ('환영및광고','예배시작광고','인도','사회','경배와찬양','찬양과경배','찬양','기도','대표기도',
         '성경봉독','말씀','설교','결단찬양','축도','파송찬양','예배후광고');
  end if;
  if actor.role in ('owner','admin') or 'bulletin'=any(grants) then
    select r.names[1+((p_day-r.start_date)/7)%cardinality(r.names)] into prayer
      from public.bulletin_prayer_roster r where r.start_date<=p_day and cardinality(r.names)>0;
  end if;
  if actor.role in ('owner','admin') then
    select m.name into host_name from app_private.worship_duties d join public.members m on m.id=d.member_id
      where d.step='script' and d.sunday=p_day and d.account=m.auth_user_id and app_private.duty_account(m);
  end if;
  if (w->>'canSermon')::boolean or (w->>'canBulletin')::boolean then
    select jsonb_build_object('title',s.data->>'title','passage',s.data->>'passage','preacher',s.data->>'preacher')
      into pastor from public.sermon_materials s where s.state='ready' and s.data->>'date'=to_char(p_day,'YYYY-MM-DD')
      order by s.updated_at desc,s.id limit 1;
  end if;
  if can_music then
    select case when p.ready then (select jsonb_agg(song->>'title' order by pos)
      from jsonb_array_elements(p.songs) with ordinality a(song,pos)) else '[]'::jsonb end
      into song_titles from app_private.worship_music_plans p where p.sunday=p_day;
  end if;
  if can_ads and (w#>>'{tasks,ads,state}')='done'
    and w#>>'{tasks,ads,basis}'=w#>>'{materials,digest}'
    and not ((w->'materials') ?| array['sheetError','sheetPending']) then
    digest:=w#>>'{materials,digest}';
    select jsonb_agg(jsonb_build_object('phase',r->>'phase','title',r->>'title','body',r->>'body','url',r->>'url',
        'piano',r->'piano','playback',r->'playback') order by i)
      into announcements from app_private.announcement_weeks a,
        lateral jsonb_array_elements(a.rows) with ordinality e(r,i)
      where a.sunday=p_day and a.digest=w#>>'{materials,digest}';
  elsif not can_ads and 'music'=any(teams) then
    -- Music-only readers never receive ad content, links, counts or playback cues.
    -- Number the entire confirmed phase before selecting just the piano slots.
    select jsonb_agg(jsonb_build_object('phase',phase,'number',position_in_phase) order by i)
    into piano_slots from (
      select r->>'phase' as phase, row_number() over(partition by r->>'phase' order by i) as position_in_phase,
        i, r->'piano' as piano
      from app_private.announcement_weeks a
      join app_private.worship_tasks t on t.sunday=a.sunday and t.step='ads' and t.state='done' and t.basis=a.digest
      join app_private.worship_materials m on m.sunday=a.sunday and m.snapshot->>'digest'=a.digest
      cross join lateral jsonb_array_elements(a.rows) with ordinality e(r,i)
      where a.sunday=p_day and a.digest is not null and not (m.snapshot ?| array['sheetError','sheetPending'])
    ) slots where piano='true'::jsonb;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('day',p_day,'current',app_private.duty_sunday(),
    'early',w->'nextOpen','team',scope,'time',issue->>'time','draft',draft,'order',lineup,
    'publishedOnly',not ((w->>'canSermon')::boolean or (w->>'canBulletin')::boolean),
    'prayer',prayer,'host',coalesce(host_name,nullif(w#>>'{tasks,script,assignee}','')),
    'sermon',pastor,'songs',song_titles,'canAds',can_ads,'ads',announcements,'pianoSlots',piano_slots,
    'legacyDigest',case when (w->>'canImport')::boolean and not coalesce((w#>>'{materials,managedAds}')::boolean,false)
      and not exists(select from app_private.announcement_weeks a where a.sunday=p_day) then digest end,
    'script',case when scope is null then (w#>>'{tasks,script,published}') is not null end,
    'slides',case when scope is distinct from 'music' then
      (select jsonb_object_agg(k,coalesce(w#>>array['tasks',k,'state']='done'
        and (w#>>array['tasks',k,'basis'])=(w#>>array['basis',k])
        and not coalesce((w#>>'{materials,driveError}')::boolean,false),false))
       from unnest(array['sermonSlides','adSlides']) k) end));
end $$;
revoke all on function app_private.read_worship_cue_materials(date) from public,anon,authenticated,service_role;
