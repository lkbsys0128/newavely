-- Only extend the preset allowlist. Existing selections and visibility rules stay unchanged.
create or replace function app_private.is_member_avatar_preset(p_preset text)
returns boolean language sql immutable set search_path = '' as $$
  select p_preset in (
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
  );
$$;
revoke all on function app_private.is_member_avatar_preset(text) from public, anon, authenticated;
