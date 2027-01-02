-- Newavely migration 176: 176_clay_room.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 176';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 176) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 176';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 176) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 176';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 176';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '176_' or m.version = '176'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 176: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 176';
  end if;
end $newavely_once$;


-- The private ledger is the inventory. Nothing in the layout can grant or revoke an item.
-- Keep only the latest claim date and an acquisition order, never a calendar of practice.
create table app_private.clay_grants (
  account uuid not null references auth.users(id) on delete cascade,
  member uuid not null references public.members(id) on delete cascade,
  item smallint not null check (item between 0 and 149),
  ordinal smallint not null check (ordinal between 1 and 150),
  primary key(account,member,item), unique(account,member,ordinal)
);
create table app_private.clay_rooms (
  account uuid not null references auth.users(id) on delete cascade,
  member uuid not null references public.members(id) on delete cascade,
  last_claim date,
  revision integer not null default 0,
  layout jsonb not null default '[]',
  previous jsonb,
  restores integer not null default 0,
  primary key(account,member)
);
alter table app_private.clay_grants enable row level security;
alter table app_private.clay_rooms enable row level security;
revoke all on app_private.clay_grants, app_private.clay_rooms from public, anon, authenticated, service_role;

create function public.my_clay_room(expected_account uuid, expected_member uuid, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account,expected_member);
  action text := args->>'action';
  today date := (clock_timestamp() at time zone 'America/Los_Angeles')::date;
  dow integer := extract(dow from today)::integer;
  room app_private.clay_rooms;
  marked boolean;
  eligible boolean;
  owned integer[];
  item_id integer;
  spot jsonb;
  seen integer[] := '{}';
begin
  if action is null or action not in ('read','claim','save','restore') or jsonb_typeof(args)<>'object'
      or pg_column_size(args)>60000 then return null; end if;
  -- Use the same order as postcard writes. Serialize eligibility and the first
  -- claim even if two devices have both read an empty room.
  if action<>'read' then
    perform 1 from app_private.postcard_gardens g where g.account=expected_account and g.member=me.id for update;
    if not found then return null; end if;
    perform 1 from app_private.clay_rooms c where c.account=expected_account and c.member=me.id for update;
    if today<>(clock_timestamp() at time zone 'America/Los_Angeles')::date then
      return jsonb_build_object('error','changed');
    end if;
  end if;
  select * into room from app_private.clay_rooms c where c.account=expected_account and c.member=me.id;
  if not found then room.revision:=0; room.layout:='[]'; room.restores:=0; end if;
  select coalesce(array_agg(g.item::integer order by g.ordinal),'{}') into owned
    from app_private.clay_grants g where g.account=expected_account and g.member=me.id;
  select exists(select from app_private.postcard_gardens g where g.account=expected_account and g.member=me.id
      and g.week_start=today-dow and (g.marks & (1<<dow))<>0) into marked;
  eligible:=dow between 1 and 6 and marked and room.last_claim is distinct from today and cardinality(owned)<150;
  if action<>'read' then
    if args->>'day' is distinct from to_char(today,'YYYY-MM-DD')
        or args->'revision' is distinct from to_jsonb(room.revision) then
      return jsonb_build_object('error','changed');
    end if;
    if action='claim' then
      if not eligible or jsonb_typeof(args->'item') is distinct from 'number'
          or args->>'item' !~ '^[0-9]{1,3}$' then return null; end if;
      item_id:=(args->>'item')::integer;
      if item_id>149 or item_id=any(owned) then return null; end if;
      owned:=array_append(owned,item_id);
      insert into app_private.clay_grants(account,member,item,ordinal)
        values(expected_account,me.id,item_id,cardinality(owned));
      room.last_claim:=today;
      eligible:=false;
    elsif action='save' then
      -- Each tuple is [catalogue ID, zone, x, y, mirrored]. Coordinates are thousandths.
      if jsonb_typeof(args->'layout') is distinct from 'array' or jsonb_array_length(args->'layout')>150
          or cardinality(owned)=0 then return null; end if;
      for spot in select value from jsonb_array_elements(args->'layout') loop
        if spot::text !~ '^\[[0-9]{1,3}, [0-4], [0-9]{1,4}, [0-9]{1,4}, (true|false)\]$' then return null; end if;
        item_id:=(spot->>0)::integer;
        if not (item_id=any(owned)) or item_id=any(seen)
            or (spot->>2)::integer>1000 or (spot->>3)::integer>1000 then return null; end if;
        seen:=array_append(seen,item_id);
      end loop;
      if room.layout is distinct from args->'layout' then
        room.previous:=room.layout;
        room.layout:=args->'layout';
      else return jsonb_build_object('error','changed'); end if;
    else
      if room.previous is null then return null; end if;
      -- The swap is itself reversible. Keep a private count for the owner.
      select room.previous,room.layout into room.layout,room.previous;
      room.restores:=room.restores+1;
    end if;
    room.revision:=room.revision+1;
    insert into app_private.clay_rooms(account,member,last_claim,revision,layout,previous,restores)
      values(expected_account,me.id,room.last_claim,room.revision,room.layout,room.previous,room.restores)
      on conflict(account,member) do update set last_claim=excluded.last_claim, revision=excluded.revision,
        layout=excluded.layout, previous=excluded.previous, restores=excluded.restores;
  end if;
  return jsonb_build_object('day',today,'eligible',eligible,'claimed',coalesce(room.last_claim=today,false),
    'owned',owned,'revision',room.revision,'layout',room.layout,'canRestore',room.previous is not null,'restores',room.restores);
end $$;
revoke all on function public.my_clay_room(uuid,uuid,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.my_clay_room(uuid,uuid,jsonb) to authenticated;
