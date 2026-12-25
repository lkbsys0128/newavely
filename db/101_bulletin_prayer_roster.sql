-- Kept outside public bulletin snapshots and their revision history.
create table public.bulletin_prayer_roster (
  singleton boolean primary key default true check (singleton),
  start_date date not null check (extract(dow from start_date) = 0),
  names text[] not null check (cardinality(names) <= 100),
  version integer not null check (version > 0)
);
alter table public.bulletin_prayer_roster enable row level security;
revoke all on public.bulletin_prayer_roster from public, anon, authenticated;

-- No arguments reads the current settings. An empty list stops future rotation.
create function public.bulletin_prayer_roster_settings(
  p_version integer default null, p_start date default null, p_names text[] default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  roster public.bulletin_prayer_roster%rowtype;
begin
  if auth.uid() is null or not (coalesce(public.can_manage_bulletin(), false)
      or coalesce('bulletin' = any(public.my_individual_permissions()), false)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_version is null and p_start is null and p_names is null then
    select * into roster from public.bulletin_prayer_roster;
  else
    if p_version is null or p_version < 0 or p_start is null or not isfinite(p_start)
      or extract(dow from p_start) <> 0 or p_names is null or cardinality(p_names) > 100
      or array_ndims(p_names) > 1 or array_lower(p_names, 1) <> 1
      or exists (select from unnest(p_names) n where n is null or length(n) not between 1 and 120
        or n ~ '[,[:cntrl:]]|^[[:space:]]|[[:space:]]$') then
      raise exception 'invalid roster' using errcode = '22023';
    end if;
    if p_version = 0 then
      insert into public.bulletin_prayer_roster(start_date,names,version)
        values (p_start,p_names,1) on conflict do nothing returning * into roster;
    else
      update public.bulletin_prayer_roster set start_date=p_start, names=p_names, version=version+1
        where version=p_version returning * into roster;
    end if;
    if not found then raise exception 'roster changed' using errcode = '40001'; end if;
    perform public.record_audit_log('bulletin.prayer_roster','bulletin',null,null,
      jsonb_build_object('version',roster.version,'count',cardinality(roster.names),'start',roster.start_date));
  end if;
  return jsonb_build_object('version',coalesce(roster.version,0),'start',coalesce(roster.start_date::text,''),
    'names',coalesce(roster.names,'{}'::text[]));
end; $$;
revoke all on function public.bulletin_prayer_roster_settings(integer,date,text[]) from public, anon;
grant execute on function public.bulletin_prayer_roster_settings(integer,date,text[]) to authenticated;
