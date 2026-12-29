-- A read-only running order, never a second copy of the bulletin or a duty grant.
create function public.read_worship_cue(p_day date)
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
    select jsonb_agg(jsonb_build_object('phase',r->>'phase','title',r->>'title','body',r->>'body','url',r->>'url') order by i)
      into announcements from app_private.announcement_weeks a,
        lateral jsonb_array_elements(a.rows) with ordinality e(r,i)
      where a.sunday=p_day and a.digest=w#>>'{materials,digest}';
  end if;
  return jsonb_strip_nulls(jsonb_build_object('day',p_day,'current',app_private.duty_sunday(),
    'early',w->'nextOpen','team',scope,'time',issue->>'time','draft',draft,'order',lineup,
    'publishedOnly',not ((w->>'canSermon')::boolean or (w->>'canBulletin')::boolean),
    'prayer',prayer,'host',coalesce(host_name,nullif(w#>>'{tasks,script,assignee}','')),
    'sermon',pastor,'songs',song_titles,'canAds',can_ads,'ads',announcements,
    'legacyDigest',case when (w->>'canImport')::boolean and not coalesce((w#>>'{materials,managedAds}')::boolean,false)
      and not exists(select from app_private.announcement_weeks a where a.sunday=p_day) then digest end,
    'script',case when scope is null then (w#>>'{tasks,script,published}') is not null end,
    'slides',case when scope is distinct from 'music' then
      (select jsonb_object_agg(k,coalesce(w#>>array['tasks',k,'state']='done'
        and (w#>>array['tasks',k,'basis'])=(w#>>array['basis',k])
        and not coalesce((w#>>'{materials,driveError}')::boolean,false),false))
       from unnest(array['sermonSlides','adSlides']) k) end));
end $$;
revoke all on function public.read_worship_cue(date) from public,anon,authenticated,service_role;
grant execute on function public.read_worship_cue(date) to authenticated;
