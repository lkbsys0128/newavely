-- Newavely migration 160: 160_bible_story_avatars.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 160';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 160) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 160';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 160) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 160';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 160';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '160_' or m.version = '160'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 160: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 160';
  end if;
end $newavely_once$;

create or replace function app_private.is_member_avatar_preset(p_preset text)
returns boolean language sql immutable set search_path = '' as $$
  select base_preset in (
    'default', 'cross', 'church', 'bible', 'fish', 'wheat', 'grapes',
    'heart', 'prayer', 'flame', 'sunrise', 'rainbow', 'anchor', 'crown',
    'star', 'gift', 'praise', 'shield', 'footsteps', 'lamp', 'sprout',
    'bible-noah', 'bible-moses', 'bible-david', 'bible-daniel', 'bible-esther',
    'bible-ruth', 'bible-jonah', 'bible-peter', 'bible-mary', 'bible-joseph',
    'bible-lamb', 'bible-dove', 'bible-lion', 'bible-fish', 'bible-ark',
    'bible-bible', 'bible-lamp', 'bible-crown', 'bible-cross', 'bible-anchor',
    'bible-shepherd', 'bible-abraham', 'bible-miriam', 'bible-samuel', 'bible-joshua',
    'bible-deborah', 'bible-hannah', 'bible-elijah', 'bible-lydia', 'bible-paul',
    'bible-nativity', 'bible-redsea', 'bible-burningbush', 'bible-ladder', 'bible-loaves',
    'bible-zacchaeus', 'bible-water', 'bible-homecoming', 'bible-tomb', 'bible-covenant',
    'newave-vocal', 'newave-guitar', 'newave-keys', 'newave-drums', 'newave-violin',
    'newave-prayer', 'newave-scripture', 'newave-message', 'newave-worship', 'newave-sound',
    'newave-welcome', 'newave-camera', 'newave-journal', 'newave-coffee', 'newave-bread',
    'newave-seedling', 'newave-heart', 'newave-cross', 'newave-flowers', 'newave-lantern',
    'creation-corgi', 'creation-cat', 'creation-rabbit', 'creation-fox', 'creation-bear',
    'creation-penguin', 'creation-otter', 'creation-owl', 'creation-deer', 'creation-turtle',
    'creation-sunflower', 'creation-maple', 'creation-cactus', 'creation-mushroom', 'creation-mountain',
    'creation-wave', 'creation-moon', 'creation-cloud', 'creation-snowflake', 'creation-blossom',
    'everyday-paint', 'everyday-headphones', 'everyday-soccer', 'everyday-basketball', 'everyday-bicycle',
    'everyday-backpack', 'everyday-telescope', 'everyday-film', 'everyday-chess', 'everyday-origami',
    'everyday-teapot', 'everyday-strawberry', 'everyday-bento', 'everyday-donut', 'everyday-icecream',
    'everyday-clock', 'everyday-umbrella', 'everyday-puzzle', 'everyday-letter', 'everyday-popcorn'
  ) and p_preset in (base_preset, base_preset || ':thin', base_preset || ':bold', base_preset || ':double')
  from (select split_part(p_preset, ':', 1) as base_preset) as avatar;
$$;
revoke all on function app_private.is_member_avatar_preset(text) from public, anon, authenticated, service_role;
