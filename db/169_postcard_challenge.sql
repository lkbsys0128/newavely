-- Newavely migration 169: 169_postcard_challenge.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 169';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 169) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 169';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 169) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 169';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 169';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '169_' or m.version = '169'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 169: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 169';
  end if;
end $newavely_once$;

-- Only the current Seattle week and a seed, five opened-gift flags and cumulative counts. No history,
-- theme, note, prayer, recipient, participation timestamp or public ranking.
create table app_private.postcard_gardens (
  account uuid not null references auth.users(id) on delete cascade,
  member uuid not null references public.members(id) on delete cascade,
  week_start date,
  marks integer not null default 0 check (marks between 0 and 127),
  seed text check (seed in ('apple','cherry','star')),
  opened integer not null default 0 check (opened between 0 and 31),
  growth_weeks integer not null default 0 check (growth_weeks >= 0),
  garden integer not null default 0 check (garden >= 0),
  check ((growth_weeks = 0) = (seed is null)),
  primary key (account, member)
);
alter table app_private.postcard_gardens enable row level security;
revoke all on app_private.postcard_gardens from public, anon, authenticated, service_role;

create function public.my_postcard_challenge(expected_account uuid, expected_member uuid, p_day date, p_done boolean, p_seed text default null, p_gift integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account, expected_member);
  today date := (clock_timestamp() at time zone 'America/Los_Angeles')::date;
  dow integer := extract(dow from today)::integer;
  sunday date := today - dow;
  old_marks integer;
  new_marks integer;
  plants integer;
  growth integer;
  chosen text;
  gifts integer;
  gift_bit integer;
begin
  if p_day is distinct from today then return jsonb_build_object('error','changed'); end if;
  if p_seed is not null and (p_done is not true or p_seed not in ('apple','cherry','star')) then
    return jsonb_build_object('error','invalid');
  end if;
  if p_gift is not null and (p_done is not null or p_seed is not null or p_gift not in (5,10,15,20,25)) then
    return jsonb_build_object('error','invalid');
  end if;
  if p_done is not null then
    insert into app_private.postcard_gardens(account,member)
      values (expected_account,me.id) on conflict do nothing;
  end if;
  if p_done is not null or p_gift is not null then
    perform 1 from app_private.postcard_gardens
      where account=expected_account and member=me.id for update;
  end if;
  select case when week_start=sunday then marks else 0 end, garden, growth_weeks, seed, opened into old_marks, plants, growth, chosen, gifts
    from app_private.postcard_gardens where account=expected_account and member=me.id;
  old_marks := coalesce(old_marks,0);
  plants := coalesce(plants,0);
  growth := coalesce(growth,0);
  gifts := coalesce(gifts,0);
  -- The client selects a milestone only. The locked row decides eligibility
  -- and the seed determines the item. Neither reset nor undo clears a gift.
  if p_gift is not null then
    gift_bit := 1 << (p_gift / 5 - 1);
    if (gifts & gift_bit) = 0 then
      if chosen is null or growth < p_gift then return jsonb_build_object('error','invalid'); end if;
      gifts := gifts | gift_bit;
      update app_private.postcard_gardens set opened=gifts where account=expected_account and member=me.id;
    end if;
  end if;
  -- The same row lock serializes the first planting across devices.
  if p_done and chosen is null and p_seed is null then return jsonb_build_object('error','invalid'); end if;
  if p_seed is not null and chosen is not null and chosen <> p_seed then
    return jsonb_build_object('error','changed');
  end if;
  new_marks := old_marks;
  if p_done is not null then
    new_marks := case when p_done then old_marks | (1 << dow) else old_marks & ~(1 << dow) end;
    if new_marks <> old_marks then
      -- Idempotent retries, including undo/recheck on the seventh day.
      -- Only crossing zero changes the weekly stage. Undoing one day of
      -- several keeps this week's growth. Keep the actual count past week 25
      -- so undo in later weeks cannot take away the mature tree.
      growth := growth + (new_marks>0)::integer - (old_marks>0)::integer;
      chosen := case when growth=0 then null else coalesce(chosen,p_seed) end;
      plants := plants + (new_marks=127)::integer - (old_marks=127)::integer;
      update app_private.postcard_gardens set week_start=sunday, marks=new_marks, garden=plants, growth_weeks=growth, seed=chosen
        where account=expected_account and member=me.id;
    end if;
  end if;
  return jsonb_build_object('marks',new_marks,'garden',plants,'stage',least(25,growth),'seed',chosen,'opened',gifts);
end $$;
revoke all on function public.my_postcard_challenge(uuid,uuid,date,boolean,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.my_postcard_challenge(uuid,uuid,date,boolean,text,integer) to authenticated;

-- A check never creates a note. Explicit saves contain only the user's own
-- textarea, one entry per topic and day. Never replace another tab's entry.
create table app_private.postcard_notes (
  id uuid primary key default gen_random_uuid(),
  account uuid not null references auth.users(id) on delete cascade,
  member uuid not null references public.members(id) on delete cascade,
  day date not null,
  topic text not null check (topic in ('greeting','thanks','prayer','rest','word','care')),
  body text not null check (length(body) between 1 and 1500 and body ~ '[^[:space:]]'),
  unique(account,member,day,topic)
);
alter table app_private.postcard_notes enable row level security;
revoke all on app_private.postcard_notes from public,anon,authenticated,service_role;

create function public.my_postcard_notes(expected_account uuid, expected_member uuid, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account,expected_member);
  today date := (clock_timestamp() at time zone 'America/Los_Angeles')::date;
  sunday date := today - extract(dow from today)::integer;
  inserted uuid;
begin
  if args->>'day' is distinct from to_char(today,'YYYY-MM-DD') then return jsonb_build_object('error','changed'); end if;
  if op='postcard_save' then
    if jsonb_typeof(args->'body') is distinct from 'string' or jsonb_typeof(args->'topic') is distinct from 'string'
      then return null; end if;
    insert into app_private.postcard_notes(account,member,day,topic,body)
      values(expected_account,me.id,today,args->>'topic',args->>'body')
      on conflict do nothing returning id into inserted;
    return jsonb_build_object('saved', inserted is not null or exists(
      select from app_private.postcard_notes where account=expected_account and member=me.id
        and day=today and topic=args->>'topic' and body=args->>'body'));
  elsif op='postcard_delete' then
    delete from app_private.postcard_notes where account=expected_account and member=me.id
      and day between sunday and today and id=(args->>'id')::uuid;
    return jsonb_build_object('deleted',true);
  elsif op='postcard_list' then
    return jsonb_build_object('items',coalesce((
      select jsonb_agg(jsonb_build_object('id',id,'day',day,'topic',topic,'body',body) order by day desc,topic)
        from app_private.postcard_notes where account=expected_account and member=me.id
          and day between sunday and today),'[]'::jsonb));
  end if;
  return null;
end $$;
revoke all on function public.my_postcard_notes(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.my_postcard_notes(uuid,uuid,text,jsonb) to authenticated;

-- Seattle midnight is 07:00 or 08:00 UTC. Neither pass touches the new week.
-- Reads independently mask expired weeks even if the scheduler is delayed.
do $schedule$
begin
  if exists (select from pg_catalog.pg_available_extensions where name='pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('newavely-postcard-week-reset', '0 7,8 * * 0', $reset$
      update app_private.postcard_gardens set marks=0, week_start=null
        where week_start + 7 <= (now() at time zone 'America/Los_Angeles')::date;
      delete from app_private.postcard_notes
        where day < (now() at time zone 'America/Los_Angeles')::date
          - extract(dow from now() at time zone 'America/Los_Angeles')::integer;
    $reset$);
  end if;
end $schedule$;
