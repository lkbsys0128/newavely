-- Global seasonal preference. Apply after 065.
create table public.seasonal_settings (
  id uuid primary key check (id = '00000000-0000-4000-8000-000000000001'),
  preference text not null default 'auto' check (preference in ('auto','on','off')),
  version integer not null default 1 check (version > 0)
);
insert into public.seasonal_settings(id) values ('00000000-0000-4000-8000-000000000001');
alter table public.seasonal_settings enable row level security;
revoke all on public.seasonal_settings from anon, authenticated;

create function public.get_seasonal_setting()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('preference',preference,'version',version) from seasonal_settings
  where id='00000000-0000-4000-8000-000000000001';
$$;
revoke all on function public.get_seasonal_setting() from public;
grant execute on function public.get_seasonal_setting() to anon, authenticated;

create function public.save_seasonal_setting(p_preference text, p_version integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare prior seasonal_settings%rowtype; saved seasonal_settings%rowtype;
begin
  if not exists(select 1 from members where auth_user_id=auth.uid() and role='owner' and status in ('active','care'))
    or exists(select 1 from deleted_auth_users where auth_user_id=auth.uid()) then
    raise exception 'seasonal_forbidden' using errcode='42501';
  end if;
  if p_preference is null or p_preference not in ('auto','on','off') then
    raise exception 'seasonal_invalid' using errcode='22023';
  end if;
  select * into prior from seasonal_settings where id='00000000-0000-4000-8000-000000000001' for update;
  if not found or p_version is null or p_version <> prior.version then
    raise exception 'seasonal_conflict' using errcode='40001';
  end if;
  if prior.preference=p_preference then return public.get_seasonal_setting(); end if;
  update seasonal_settings set preference=p_preference,version=version+1 where id=prior.id returning * into saved;
  perform record_audit_log('seasonal_setting.update','seasonal_settings',saved.id,to_jsonb(prior),to_jsonb(saved));
  return public.get_seasonal_setting();
end;
$$;
revoke all on function public.save_seasonal_setting(text,integer) from public;
grant execute on function public.save_seasonal_setting(text,integer) to authenticated;
