-- App-native worship setlists. Team assignments grant writes only to this plan.
create table app_private.worship_music_plans (
  sunday date primary key check (isfinite(sunday) and extract(isodow from sunday)=7),
  revision integer not null check (revision>0),
  ready boolean not null,
  songs jsonb not null,
  memo text not null check (length(memo)<=1000)
);
alter table app_private.worship_music_plans enable row level security;
revoke all on app_private.worship_music_plans from public,anon,authenticated,service_role;

create function app_private.worship_music_actor()
returns public.members language sql stable set search_path='' as $$
  select m from app_private.worship_assignment_actor() m
  where m.role in ('owner','admin') or 'ministryLead'=any(public.my_individual_permissions())
    or exists(select from app_private.worship_team_assignments a where a.member_id=m.id and a.team='music')
$$;
revoke all on function app_private.worship_music_actor() from public,anon,authenticated,service_role;

create function app_private.worship_music_view(p_day date)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('day',p_day,'editable',app_private.bulletin_worship_sync_open(p_day),
    'version',coalesce(p.revision,0),'ready',coalesce(p.ready,false),
    'songs',coalesce(p.songs,'[]'::jsonb),'memo',coalesce(p.memo,''),
    'task',case when t.step is not null then jsonb_build_object('state',t.state,'basis',t.basis,'revision',t.revision,
      'assignee',t.assignee,'note',t.note,'at',t.updated_at,'who',m.name) end)
  from (values (p_day)) as day(sunday)
  left join app_private.worship_music_plans p on p.sunday=day.sunday
  left join app_private.worship_tasks t on t.sunday=p.sunday and t.step='music'
  left join public.members m on m.id=t.updated_by
$$;
revoke all on function app_private.worship_music_view(date) from public,anon,authenticated,service_role;

create function public.read_worship_music_plan(p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date := (now() at time zone 'America/Los_Angeles')::date;
begin
  if (app_private.worship_music_actor()).id is null then raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 then raise exception 'invalid_day'; end if;
  if p_day>today+(7-extract(isodow from today)::int) and not app_private.bulletin_worship_sync_open(p_day)
    then raise exception 'week_locked'; end if;
  return app_private.worship_music_view(p_day);
end $$;
revoke all on function public.read_worship_music_plan(date) from public,anon,authenticated,service_role;
grant execute on function public.read_worship_music_plan(date) to authenticated;

create function public.save_worship_music_plan(p_day date,p_version integer,p_ready boolean,p_songs jsonb,p_memo text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid;
  current_plan jsonb;
  song jsonb;
  field text;
  song_link text;
  next_version integer;
begin
  actor:=(app_private.worship_music_actor()).id;
  if actor is null then raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 or p_version is null or p_version<0 or p_ready is null or p_memo is null
    or length(p_memo)>1000 or jsonb_typeof(p_songs) is distinct from 'array'
    or octet_length(p_songs::text)>150000 then raise exception 'invalid_input'; end if;
  if jsonb_array_length(p_songs)>20 or (p_ready and jsonb_array_length(p_songs)=0)
    then raise exception 'invalid_input'; end if;
  for song in select value from jsonb_array_elements(p_songs) loop
    if jsonb_typeof(song) is distinct from 'object' then raise exception 'invalid_input'; end if;
    if exists(select from jsonb_object_keys(song) k where k not in ('title','key','flow','scoreUrl','referenceUrl'))
      then raise exception 'invalid_input'; end if;
    foreach field in array array['title','key','flow','scoreUrl','referenceUrl'] loop
      if jsonb_typeof(song->field) is distinct from 'string' then raise exception 'invalid_input'; end if;
    end loop;
    if length(btrim(song->>'title')) not between 1 and 120 or length(song->>'key')>12
      or length(song->>'flow')>300 then raise exception 'invalid_input'; end if;
    foreach song_link in array array[song->>'scoreUrl',song->>'referenceUrl'] loop
      if song_link<>'' and (length(song_link)>2000 or song_link ~ '[[:space:][:cntrl:]]' or strpos(song_link,chr(92))>0
        or song_link !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*([/?#].*)?$')
        then raise exception 'invalid_input'; end if;
    end loop;
  end loop;

  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  -- Assignment changes lock the same member row. Recheck after acquiring it.
  perform 1 from public.members where id=actor for share;
  if (app_private.worship_music_actor()).id is distinct from actor then raise exception 'forbidden' using errcode='42501'; end if;
  current_plan:=app_private.worship_music_view(p_day);
  if current_plan->>'editable' <> 'true' then raise exception 'week_read_only'; end if;
  if p_version<>(current_plan->>'version')::integer then raise exception 'changed' using errcode='40001'; end if;
  if p_version>0 and (current_plan->>'ready')::boolean=p_ready and current_plan->'songs'=p_songs
    and current_plan->>'memo'=btrim(p_memo) then return current_plan; end if;
  next_version:=p_version+1;

  insert into app_private.worship_music_plans(sunday,revision,ready,songs,memo)
  values(p_day,next_version,p_ready,p_songs,btrim(p_memo))
  on conflict(sunday) do update set revision=excluded.revision,ready=excluded.ready,songs=excluded.songs,memo=excluded.memo;

  insert into app_private.worship_tasks(sunday,step,state,assignee,note,basis,updated_by)
  values(p_day,'music',case when p_ready then 'done' else 'working' end,'','','native-music:'||next_version,actor)
  on conflict(sunday,step) do update set state=excluded.state,basis=excluded.basis,updated_by=excluded.updated_by,
    revision=app_private.worship_tasks.revision+1,updated_at=now();

  perform public.record_audit_log('worship.music.save','worship_music_plans',null,null,null,
    jsonb_build_object('sunday',p_day,'revision',next_version,'ready',p_ready,'songCount',jsonb_array_length(p_songs)));
  return app_private.worship_music_view(p_day);
end $$;
revoke all on function public.save_worship_music_plan(date,integer,boolean,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.save_worship_music_plan(date,integer,boolean,jsonb,text) to authenticated;

-- The legacy status RPC still serves older clients. Once a native plan
-- exists, the plan transaction owns its completion snapshot.
create function app_private.guard_worship_music_task()
returns trigger language plpgsql set search_path='' as $$
declare plan app_private.worship_music_plans;
begin
  select * into plan from app_private.worship_music_plans p where p.sunday=new.sunday;
  if found and (new.basis is distinct from 'native-music:'||plan.revision
    or new.state is distinct from (case when plan.ready then 'done' else 'working' end))
    then raise exception 'music_plan_required'; end if;
  return new;
end $$;
revoke all on function app_private.guard_worship_music_task() from public,anon,authenticated,service_role;
create trigger guard_worship_music_task before insert or update on app_private.worship_tasks
for each row when (new.step='music') execute function app_private.guard_worship_music_task();
