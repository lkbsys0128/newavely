-- Private profile pictures. Apply after 068; do not make this bucket public.
create schema if not exists app_private;
revoke all on schema app_private from public;
grant usage on schema app_private to authenticated;

create or replace function app_private.owns_member_avatar(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and not exists (select 1 from public.deleted_auth_users where auth_user_id = auth.uid())
    and exists (select 1 from public.members m where m.auth_user_id = auth.uid()
      and m.status in ('active','care') and split_part(p_name,'/',1) = m.id::text);
$$;
revoke all on function app_private.owns_member_avatar(text) from public;
grant execute on function app_private.owns_member_avatar(text) to authenticated;

create or replace function app_private.can_read_member_avatar(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and not exists (select 1 from public.deleted_auth_users where auth_user_id = auth.uid())
    and exists (select 1 from public.members viewer where viewer.auth_user_id = auth.uid() and viewer.status in ('active','care'))
    and exists (select 1 from public.members target where split_part(p_name,'/',1) = target.id::text
      and target.status in ('active','care')
      and (target.auth_user_id = auth.uid() or target.custom_fields->'profile_avatar'->>'path' = p_name));
$$;
revoke all on function app_private.can_read_member_avatar(text) from public;
grant execute on function app_private.can_read_member_avatar(text) to authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('member-avatars','member-avatars',false,1048576,array['image/jpeg'])
on conflict (id) do update set public=false,file_size_limit=1048576,allowed_mime_types=array['image/jpeg'];

create policy "member avatar read" on storage.objects for select to authenticated
using (bucket_id='member-avatars' and app_private.can_read_member_avatar(name));
create policy "member avatar upload" on storage.objects for insert to authenticated
with check (bucket_id='member-avatars' and app_private.owns_member_avatar(name)
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$');
create policy "member avatar remove" on storage.objects for delete to authenticated
using (bucket_id='member-avatars' and app_private.owns_member_avatar(name));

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
  if p_avatar->>'kind' = 'preset' and p_avatar->>'preset' in ('default','smile','sprout','sun','flower','star')
    and p_avatar = jsonb_build_object('kind','preset','preset',p_avatar->>'preset') then null;
  elsif p_avatar->>'kind' = 'photo'
    and p_avatar = jsonb_build_object('kind','photo','path',p_avatar->>'path')
    and split_part(p_avatar->>'path','/',1) = actor.id::text
    and p_avatar->>'path' ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
    and exists (select 1 from storage.objects where bucket_id='member-avatars' and name=p_avatar->>'path') then null;
  else raise exception 'avatar_invalid' using errcode='22023'; end if;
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
