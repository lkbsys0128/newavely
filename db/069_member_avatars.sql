-- Preset-only community avatars. Apply after 068. No Storage bucket or uploads.
create schema if not exists app_private;
revoke all on schema app_private from public;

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
  if not coalesce(p_avatar->>'kind' = 'preset' and p_avatar->>'preset' in
    ('default','cross','church','bible','fish','wheat','grapes','heart','prayer','flame','sunrise','rainbow','anchor','crown','star','gift','praise','shield','footsteps','lamp','sprout')
    and p_avatar = jsonb_build_object('kind','preset','preset',p_avatar->>'preset'),false) then
    raise exception 'avatar_invalid' using errcode='22023';
  end if;
  update public.members set custom_fields=jsonb_set(coalesce(custom_fields,'{}'::jsonb),'{profile_avatar}',p_avatar),updated_at=now() where id=actor.id;
  perform public.record_audit_log('member.avatar.update','members',actor.id,
    jsonb_build_object('profile_avatar',previous),jsonb_build_object('profile_avatar',p_avatar));
  return p_avatar;
end;
$$;
revoke all on function public.save_my_member_avatar(jsonb,jsonb) from public,anon;
grant execute on function public.save_my_member_avatar(jsonb,jsonb) to authenticated;

-- Generic member edits must not bypass the self-service RPC or overwrite a newer picture.
create or replace function app_private.guard_member_avatar_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated','anon') and
    nullif(new.custom_fields->'profile_avatar','null'::jsonb) is distinct from nullif(old.custom_fields->'profile_avatar','null'::jsonb) then
    raise exception 'Use save_my_member_avatar' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function app_private.guard_member_avatar_update() from public;
create trigger guard_member_avatar_update before update of custom_fields on public.members
for each row execute function app_private.guard_member_avatar_update();
