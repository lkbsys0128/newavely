-- Allow a fixed frame suffix on an existing preset. Keep the avatar API shape.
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
    'newave-vocal', 'newave-guitar', 'newave-keys', 'newave-drums', 'newave-violin',
    'newave-prayer', 'newave-scripture', 'newave-message', 'newave-worship', 'newave-sound',
    'newave-welcome', 'newave-camera', 'newave-journal', 'newave-coffee', 'newave-bread',
    'newave-seedling', 'newave-heart', 'newave-cross', 'newave-flowers', 'newave-lantern'
  ) and p_preset in (base_preset, base_preset || ':thin', base_preset || ':bold', base_preset || ':double')
  from (select split_part(p_preset, ':', 1) as base_preset) as avatar;
$$;
revoke all on function app_private.is_member_avatar_preset(text) from public, anon, authenticated;
