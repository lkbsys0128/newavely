-- Extend the existing preset allowlist. Saved values, grants, and row policies are preserved.
create or replace function app_private.is_member_avatar_preset(p_preset text)
returns boolean language sql immutable set search_path = '' as $$
  select p_preset in (
    'default', 'cross', 'church', 'bible', 'fish', 'wheat', 'grapes',
    'heart', 'prayer', 'flame', 'sunrise', 'rainbow', 'anchor', 'crown',
    'star', 'gift', 'praise', 'shield', 'footsteps', 'lamp', 'sprout',
    'bible-noah', 'bible-moses', 'bible-david', 'bible-daniel', 'bible-esther',
    'bible-ruth', 'bible-jonah', 'bible-peter', 'bible-mary', 'bible-joseph',
    'bible-lamb', 'bible-dove', 'bible-lion', 'bible-fish', 'bible-ark',
    'bible-bible', 'bible-lamp', 'bible-crown', 'bible-cross', 'bible-anchor'
  );
$$;
revoke all on function app_private.is_member_avatar_preset(text) from public, anon, authenticated;

create or replace function public.save_my_member_avatar(p_avatar jsonb, p_expected jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor public.members%rowtype; previous jsonb;
begin
  if auth.uid() is null or exists (select 1 from public.deleted_auth_users where auth_user_id=auth.uid()) then
    raise exception 'avatar_forbidden' using errcode='42501';
  end if;
  select * into actor from public.members where auth_user_id=auth.uid() for update;
  if not found or not coalesce(actor.status in ('active','care'),false) then raise exception 'avatar_forbidden' using errcode='42501'; end if;
  previous := nullif(actor.custom_fields->'profile_avatar','null'::jsonb);
  if previous is distinct from nullif(p_expected,'null'::jsonb) then raise exception 'avatar_conflict' using errcode='40001'; end if;
  if not coalesce(p_avatar->>'kind' = 'preset' and app_private.is_member_avatar_preset(p_avatar->>'preset')
    and p_avatar = jsonb_build_object('kind','preset','preset',p_avatar->>'preset'),false) then
    raise exception 'avatar_invalid' using errcode='22023';
  end if;
  update public.members set custom_fields=jsonb_set(coalesce(custom_fields,'{}'::jsonb),'{profile_avatar}',p_avatar),updated_at=now() where id=actor.id;
  perform public.record_audit_log('member.avatar.update','members',actor.id,
    jsonb_build_object('profile_avatar',previous),jsonb_build_object('profile_avatar',p_avatar));
  return p_avatar;
end;
$$;

create or replace function public.get_member_profile_directory()
returns table(id uuid, name text, group_id uuid, group_name text, profile_avatar jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null
    or exists(select 1 from public.deleted_auth_users d where d.auth_user_id=auth.uid())
    or not exists(select 1 from public.members a where a.auth_user_id=auth.uid() and a.status in ('active','care')) then
    raise exception 'directory_forbidden' using errcode='42501';
  end if;
  return query select m.id, m.name, m.group_id, g.name,
    jsonb_build_object('kind','preset','preset',
      case when m.custom_fields->'profile_avatar'->>'kind'='preset'
        and app_private.is_member_avatar_preset(m.custom_fields->'profile_avatar'->>'preset')
      then m.custom_fields->'profile_avatar'->>'preset' else 'default' end)
    from public.members m left join public.groups g on g.id=m.group_id
    where m.status in ('active','care') and coalesce(m.email,'') not ilike '%@merged.local'
    order by m.name,m.id;
end;
$$;
