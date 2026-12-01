-- Apply before deploying request-only registration.
-- Auth accounts remain in auth.users; no roster insert occurs during login.
drop policy if exists "registration insert boundary" on public.members;
create policy "registration insert boundary" on public.members as restrictive for insert to authenticated
with check (public.is_registered_member());

create or replace function public.get_unregistered_accounts()
returns table(auth_user_id uuid, name text, email text, created_at timestamptz, legacy_member_id uuid)
language plpgsql security definer set search_path = public as $$
begin
  if not exists(select 1 from members actor where actor.auth_user_id=auth.uid() and actor.role in ('owner','admin') and actor.status in ('active','care'))
    or exists(select 1 from deleted_auth_users blocked where blocked.auth_user_id=auth.uid()) then
    raise exception '관리자 권한이 필요합니다.' using errcode='42501';
  end if;
  return query
  select u.id, coalesce(nullif(u.raw_user_meta_data->>'full_name',''),nullif(u.raw_user_meta_data->>'name',''),u.email,'미승인 계정')::text,
    u.email::text,u.created_at,m.id
  from auth.users u left join members m on m.auth_user_id=u.id
  where (m.id is null or m.status='new')
    and not exists(select 1 from deleted_auth_users d where d.auth_user_id=u.id)
    and not exists(select 1 from member_link_requests r where r.requester_member_id=m.id)
  order by u.created_at desc;
end $$;
revoke all on function public.get_unregistered_accounts() from public,anon;
grant execute on function public.get_unregistered_accounts() to authenticated;

create or replace function public.request_account_registration(p_note text default '',p_auth_user_id uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  account_id uuid := coalesce(p_auth_user_id,auth.uid());
  account auth.users%rowtype;
  profile members%rowtype;
  latest member_link_requests%rowtype;
  inserted member_link_requests%rowtype;
  normalized_email text;
begin
  if auth.uid() is null or account_id is null
    or exists(select 1 from deleted_auth_users where auth_user_id in (auth.uid(),account_id)) then
    raise exception '로그인 계정을 확인해주세요.' using errcode='42501';
  end if;
  if p_auth_user_id is not null and not exists(
    select 1 from members where auth_user_id=auth.uid() and role in ('owner','admin') and status in ('active','care')
  ) then raise exception '관리자 권한이 필요합니다.' using errcode='42501'; end if;
  if length(coalesce(p_note,'')) > 2000 then raise exception '메모는 2000자 이내로 입력해주세요.'; end if;
  -- One request/profile per account, even across simultaneous self/admin requests.
  perform pg_advisory_xact_lock(hashtextextended('registration:' || account_id::text,0));
  select * into account from auth.users where id=account_id for update;
  if not found then raise exception '계정을 찾을 수 없습니다.'; end if;
  select * into profile from members where auth_user_id=account_id for update;
  if found and profile.status <> 'new' then raise exception '이미 등록되었거나 비활성화된 계정입니다.'; end if;
  if profile.id is null then
    normalized_email := lower(trim(account.email));
    if normalized_email like '%@merged.local' or exists(select 1 from members where email=normalized_email) then normalized_email:=null; end if;
    begin
      insert into members(auth_user_id,name,email,role,status,custom_fields)
      values(account_id,coalesce(nullif(account.raw_user_meta_data->>'full_name',''),nullif(account.raw_user_meta_data->>'name',''),account.email,'새 로그인 사용자'),
        normalized_email,'member','new',jsonb_build_object('google_account_name',account.raw_user_meta_data->>'full_name',
        'google_account_email',account.email,'onboarding_status','profile_link_required'))
      returning * into profile;
    exception when unique_violation then
      -- A roster email may be inserted concurrently. Never auto-link by email.
      insert into members(auth_user_id,name,role,status,custom_fields)
      values(account_id,coalesce(account.raw_user_meta_data->>'full_name',account.email,'새 로그인 사용자'),'member','new',
        jsonb_build_object('google_account_email',account.email,'onboarding_status','profile_link_required'))
      returning * into profile;
    end;
  end if;
  select * into latest from member_link_requests where requester_member_id=profile.id order by created_at desc limit 1;
  if latest.status='pending' then return latest.id; end if;
  if latest.id is not null then raise exception '기존 요청 이력을 관리자에게 확인해주세요.'; end if;
  insert into member_link_requests(requester_member_id,note) values(profile.id,coalesce(p_note,'')) returning * into inserted;
  perform record_audit_log('member_link_request.create','member_link_requests',inserted.id,null,to_jsonb(inserted),
    jsonb_build_object('admin_initiated',p_auth_user_id is not null));
  return inserted.id;
end $$;
revoke all on function public.request_account_registration(text,uuid) from public,anon;
grant execute on function public.request_account_registration(text,uuid) to authenticated;

