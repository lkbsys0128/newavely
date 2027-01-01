-- Newavely migration 168: 168_music_team_workspace.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 168';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 168) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 168';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 168) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 168';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 168';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '168_' or m.version = '168'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 168: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 168';
  end if;
end $newavely_once$;

-- Additive private team records. Existing music plans, membership, and duty rows are never changed.
create table app_private.music_team_parts (
  member_id uuid not null references public.members(id) on delete cascade,
  part text not null check (part in ('leader','vocal','keys','acoustic','electric','bass','drums','other')),
  primary key (member_id,part)
);
create table app_private.music_team_rotation (
  sunday date not null check (sunday between date '2000-01-01' and date '2099-12-31' and extract(isodow from sunday)=7),
  member_id uuid not null references public.members(id) on delete cascade,
  part text not null check (part in ('leader','vocal','keys','acoustic','electric','bass','drums','other')),
  primary key (sunday,member_id,part)
);
create table app_private.music_team_availability (
  sunday date not null check (sunday between date '2000-01-01' and date '2099-12-31' and extract(isodow from sunday)=7),
  member_id uuid not null references public.members(id) on delete cascade,
  state text not null check (state in ('yes','maybe','no')),
  primary key (sunday,member_id)
);
create table app_private.music_team_practice (
  sunday date not null check (sunday between date '2000-01-01' and date '2099-12-31' and extract(isodow from sunday)=7),
  member_id uuid not null references public.members(id) on delete cascade,
  plan_revision integer not null check (plan_revision>0),
  song_index integer not null check (song_index between 0 and 19),
  primary key (sunday,member_id,plan_revision,song_index)
);
create table app_private.music_team_retrospective (
  sunday date not null check (sunday between date '2000-01-01' and date '2099-12-31' and extract(isodow from sunday)=7),
  member_id uuid not null references public.members(id) on delete cascade,
  note text not null check (char_length(note) between 1 and 1000),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (sunday,member_id)
);
create index music_team_rotation_member on app_private.music_team_rotation(member_id);
create index music_team_availability_member on app_private.music_team_availability(member_id);
create index music_team_practice_member on app_private.music_team_practice(member_id);
create index music_team_retrospective_member on app_private.music_team_retrospective(member_id);
alter table app_private.music_team_parts enable row level security;
alter table app_private.music_team_rotation enable row level security;
alter table app_private.music_team_availability enable row level security;
alter table app_private.music_team_practice enable row level security;
alter table app_private.music_team_retrospective enable row level security;
revoke all on app_private.music_team_parts,app_private.music_team_rotation,app_private.music_team_availability,
  app_private.music_team_practice,app_private.music_team_retrospective from public,anon,authenticated,service_role;

create function app_private.music_team_roster()
returns table(member_id uuid,name text,member_role public.member_role) language sql stable set search_path='' as $$
  select m.id,m.name,m.role from app_private.worship_team_assignments a
  join public.members m on m.id=a.member_id
  where a.team='music' and m.status in ('active','care')
    and coalesce(m.email,'') not ilike '%@merged.local'
    and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
$$;
revoke all on function app_private.music_team_roster() from public,anon,authenticated,service_role;

create function public.read_music_team_workspace(p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor public.members := app_private.worship_music_actor();
  first_day date := app_private.duty_sunday();
  manager boolean;
  responder boolean;
  rev integer;
  song_count integer;
begin
  if actor.id is null then raise exception 'forbidden' using errcode='42501'; end if;
  manager := actor.role in ('owner','admin');
  responder := exists(select from app_private.music_team_roster() r where r.member_id=actor.id);
  if not manager and not responder and not coalesce('ministryLead'=any(public.my_individual_permissions()),false) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_day is null or p_day not between first_day-364 and first_day+357 or extract(isodow from p_day)<>7 then
    raise exception 'invalid_day' using errcode='22023';
  end if;
  if p_day<=first_day or app_private.bulletin_worship_sync_open(p_day) then
    select revision,jsonb_array_length(songs) into rev,song_count from app_private.worship_music_plans where sunday=p_day;
  end if;
  return jsonb_build_object('day',p_day,'firstDay',first_day,'canManage',manager,'canRespond',responder,
    'self',actor.id,'revision',rev,'songCount',coalesce(song_count,0),
    'roster',coalesce((select jsonb_agg(jsonb_build_object('id',r.member_id,'name',r.name,
      'editable',manager and (actor.role='owner' or r.member_role<>'owner'),
      'parts',coalesce((select jsonb_agg(p.part order by p.part) from app_private.music_team_parts p where p.member_id=r.member_id),'[]'::jsonb),
      'practiceCount',case when rev is not null then (select count(*) from app_private.music_team_practice c
        where c.sunday=p_day and c.member_id=r.member_id and c.plan_revision=rev and c.song_index<song_count) else 0 end)
      order by r.name,r.member_id) from app_private.music_team_roster() r),'[]'::jsonb),
    'rotation',coalesce((select jsonb_agg(jsonb_build_object('day',a.sunday,'member',a.member_id,'part',a.part)
      order by a.sunday,a.part,r.name) from app_private.music_team_rotation a join app_private.music_team_roster() r using(member_id)
      where a.sunday between first_day and first_day+21),'[]'::jsonb),
    'availability',coalesce((select jsonb_agg(jsonb_build_object('day',a.sunday,'member',a.member_id,'state',a.state)
      order by a.sunday,r.name) from app_private.music_team_availability a join app_private.music_team_roster() r using(member_id)
      where a.sunday between first_day and first_day+21),'[]'::jsonb),
    'practice',coalesce((select jsonb_agg(p.song_index order by p.song_index) from app_private.music_team_practice p
      where p.sunday=p_day and p.member_id=actor.id and p.plan_revision=rev and p.song_index<song_count),'[]'::jsonb),
    'notes',coalesce((select jsonb_agg(jsonb_build_object('member',n.member_id,'text',n.note,'updatedAt',n.updated_at)
      order by n.updated_at desc,r.name) from app_private.music_team_retrospective n join app_private.music_team_roster() r using(member_id)
      where n.sunday=p_day),'[]'::jsonb));
end $$;
revoke all on function public.read_music_team_workspace(date) from public,anon,authenticated,service_role;
grant execute on function public.read_music_team_workspace(date) to authenticated;

-- Absolute, narrowly scoped changes. A member may only respond for their own ID.
-- Practice is bound to the exact saved revision, so a new arrangement never inherits an old check.
create function public.mutate_music_team_workspace(p_kind text,p_day date,p_member uuid,p_part text,
  p_value text,p_revision integer,p_index integer,p_expected timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare actor public.members := app_private.worship_music_actor();
  first_day date := app_private.duty_sunday();
  target_role public.member_role;
  rev integer;
  song_count integer;
  previous_time timestamptz;
begin
  if actor.id is null then raise exception 'forbidden' using errcode='42501'; end if;
  if p_kind in ('part','rotation') then
    if actor.role not in ('owner','admin') then raise exception 'forbidden' using errcode='42501'; end if;
    select r.member_role into target_role from app_private.music_team_roster() r where r.member_id=p_member;
    if not found or (target_role='owner' and actor.role<>'owner') then raise exception 'forbidden' using errcode='42501'; end if;
    if p_part is null or p_part not in ('leader','vocal','keys','acoustic','electric','bass','drums','other')
      or p_value is null or p_value not in ('on','off') or p_revision is not null or p_index is not null or p_expected is not null then
      raise exception 'invalid_input' using errcode='22023';
    end if;
    if p_kind='part' then
      if p_day is not null then raise exception 'invalid_input' using errcode='22023'; end if;
      if p_value='on' then
        insert into app_private.music_team_parts(member_id,part) values(p_member,p_part) on conflict do nothing;
      else
        delete from app_private.music_team_parts where member_id=p_member and part=p_part;
      end if;
    else
      if p_day is null or p_day not between first_day and first_day+21 or extract(isodow from p_day)<>7 then
        raise exception 'invalid_day' using errcode='22023';
      end if;
      if p_value='on' then
        if not exists(select from app_private.music_team_parts where member_id=p_member and part=p_part) then
          raise exception 'invalid_part' using errcode='22023';
        end if;
        insert into app_private.music_team_rotation(sunday,member_id,part) values(p_day,p_member,p_part) on conflict do nothing;
      else
        delete from app_private.music_team_rotation where sunday=p_day and member_id=p_member and part=p_part;
      end if;
    end if;
    return;
  end if;
  if p_member is distinct from actor.id or not exists(select from app_private.music_team_roster() r where r.member_id=actor.id) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_day is null or p_day not between first_day-364 and first_day+21 or extract(isodow from p_day)<>7 or p_part is not null then
    raise exception 'invalid_input' using errcode='22023';
  end if;
  if p_kind='availability' then
    if p_day<first_day or p_value is null or p_value not in ('yes','maybe','no','clear')
      or p_revision is not null or p_index is not null or p_expected is not null then raise exception 'invalid_input' using errcode='22023'; end if;
    if p_value='clear' then
      delete from app_private.music_team_availability where sunday=p_day and member_id=actor.id;
    else
      insert into app_private.music_team_availability(sunday,member_id,state) values(p_day,actor.id,p_value)
        on conflict(sunday,member_id) do update set state=excluded.state;
    end if;
  elsif p_kind='practice' then
    if p_value is null or p_value not in ('on','off') or p_revision is null or p_index is null or p_expected is not null
      or (p_day>first_day and not app_private.bulletin_worship_sync_open(p_day)) then raise exception 'invalid_input' using errcode='22023'; end if;
    select revision,jsonb_array_length(songs) into rev,song_count from app_private.worship_music_plans where sunday=p_day for share;
    if not found or rev<>p_revision then raise exception 'plan_changed' using errcode='40001'; end if;
    if p_index not between 0 and song_count-1 then raise exception 'invalid_input' using errcode='22023'; end if;
    if p_value='on' then
      insert into app_private.music_team_practice(sunday,member_id,plan_revision,song_index) values(p_day,actor.id,rev,p_index) on conflict do nothing;
    else
      delete from app_private.music_team_practice where sunday=p_day and member_id=actor.id and plan_revision=rev and song_index=p_index;
    end if;
  elsif p_kind='retrospective' then
    if p_day>first_day or p_value is null or char_length(btrim(p_value)) not between 1 and 1000
      or p_revision is not null or p_index is not null then raise exception 'invalid_input' using errcode='22023'; end if;
    -- Serialize same-author notes and reject outdated editors instead of overwriting.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('music-team-note:'||p_day::text||':'||actor.id::text,0));
    select updated_at into previous_time from app_private.music_team_retrospective where sunday=p_day and member_id=actor.id;
    if previous_time is distinct from p_expected then raise exception 'note_changed' using errcode='40001'; end if;
    insert into app_private.music_team_retrospective(sunday,member_id,note) values(p_day,actor.id,btrim(p_value))
      on conflict(sunday,member_id) do update set note=excluded.note,updated_at=clock_timestamp();
  else
    raise exception 'invalid_input' using errcode='22023';
  end if;
end $$;
revoke all on function public.mutate_music_team_workspace(text,date,uuid,text,text,integer,integer,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.mutate_music_team_workspace(text,date,uuid,text,text,integer,integer,timestamptz) to authenticated;
