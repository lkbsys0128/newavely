-- Private reconciliation history, independent of public and draft content.
create table app_private.bulletin_worship_sync (
  event_date date primary key references public.bulletin(event_date) on delete cascade,
  revision integer not null,
  entries jsonb not null
);
alter table app_private.bulletin_worship_sync enable row level security;
revoke all on app_private.bulletin_worship_sync from public,anon,authenticated,service_role;

create function app_private.bulletin_worship_source(p_day date)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object(
    'sermon', (
      select jsonb_build_object('id',s.id,'version',s.version,'title',s.data->>'title',
        'passage',s.data->>'passage','url',s.data->>'bibleUrl')
      from public.sermon_materials s
      where s.state='ready' and s.data->>'date'=to_char(p_day,'YYYY-MM-DD')
      order by s.updated_at desc,s.id limit 1
    ),
    'adsDigest', (
      select m.snapshot->>'digest' from app_private.worship_materials m
      join app_private.worship_tasks t on t.sunday=m.sunday and t.step='ads' and
        t.state='done' and t.basis=m.snapshot->>'digest'
      where m.sunday=p_day and not (m.snapshot ?| array['sheetError','sheetPending'])
    )
  )
$$;
revoke all on function app_private.bulletin_worship_source(date) from public,anon,authenticated,service_role;

create function app_private.bulletin_worship_sync_open(p_day date)
returns boolean language sql stable set search_path='' as $$
  with today as (select (now() at time zone 'America/Los_Angeles')::date as day),
    week as (select day + (7-extract(isodow from day)::integer) as sunday from today)
  select p_day=sunday or (p_day=sunday+7 and exists(
    select from app_private.worship_early_openings where sunday=p_day
  )) from week
$$;
revoke all on function app_private.bulletin_worship_sync_open(date) from public,anon,authenticated,service_role;

create function public.read_bulletin_worship_sync(p_day date)
returns jsonb language sql stable security definer set search_path='' as $$
  select case when app_private.bulletin_worship_sync_open(p_day) then jsonb_build_object(
    'source',app_private.bulletin_worship_source(p_day),
    'draft',(select jsonb_build_object('title',coalesce(b.draft_title,b.title),
      'content',coalesce(b.draft_content,b.content),'version',b.version,
      'imageOnly',b.image_path<>'' and b.content is null and b.draft_content is null)
      from public.bulletin b where b.event_date=p_day),
    'history',(select jsonb_build_object('revision',s.revision,'entries',s.entries)
      from app_private.bulletin_worship_sync s where s.event_date=p_day)
  ) end
$$;
revoke all on function public.read_bulletin_worship_sync(date) from public,anon,authenticated,service_role;
grant execute on function public.read_bulletin_worship_sync(date) to service_role;

-- The server computes field-level changes. Commit only against the exact draft,
-- reconciliation revision and confirmed sources that it inspected.
create function public.commit_bulletin_worship_sync(p_day date,p_version integer,p_revision integer,
  p_source jsonb,p_content jsonb,p_entries jsonb,p_actor uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  prior public.bulletin;
  baseline app_private.bulletin_worship_sync;
  new_version integer;
  changed boolean;
  new_revision integer:=p_revision;
  actor_member uuid;
begin
  if p_day is null or p_version is null or p_revision is null or p_source is null
    or jsonb_typeof(p_content) is distinct from 'object' or octet_length(p_content::text)>500000
    or jsonb_typeof(p_entries) is distinct from 'object' or octet_length(p_entries::text)>2000000
    then raise exception 'invalid_input'; end if;

  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  perform pg_advisory_xact_lock(50050);
  if not app_private.bulletin_worship_sync_open(p_day)
    or p_source is distinct from app_private.bulletin_worship_source(p_day)
    then raise exception 'changed' using errcode='40001'; end if;

  select * into prior from public.bulletin where event_date=p_day;
  select * into baseline from app_private.bulletin_worship_sync where event_date=p_day;
  if coalesce(prior.version,0)<>p_version or coalesce(baseline.revision,0)<>p_revision
    or (prior.image_path<>'' and prior.content is null and prior.draft_content is null)
    then raise exception 'changed' using errcode='40001'; end if;
  if p_actor is not null then
    select m.id into actor_member from public.members m where m.auth_user_id=p_actor
      and m.status in ('active','care') and not exists(
        select from public.deleted_auth_users d where d.auth_user_id=p_actor
      );
    if not found then raise exception 'forbidden' using errcode='42501'; end if;
  end if;

  changed:=coalesce(prior.draft_content,prior.content) is distinct from p_content;
  new_version:=p_version;
  if changed then
    new_version:=p_version+1;
    if p_version=0 then
      insert into public.bulletin(event_date,title,draft_title,draft_content,version,published)
      values(p_day,'뉴웨이브 주일 주보','뉴웨이브 주일 주보',p_content,new_version,false);
    else
      update public.bulletin set draft_content=p_content,draft_title=coalesce(draft_title,title),
        version=new_version,updated_at=now() where event_date=p_day;
    end if;
    insert into public.audit_logs(actor_member_id,actor_auth_user_id,action,target_table,metadata)
    values(actor_member,p_actor,'bulletin.worship_sync','bulletin',
      jsonb_build_object('date',p_day,'previousVersion',p_version,'version',new_version));
  end if;

  if coalesce(baseline.entries,'{}'::jsonb) is distinct from p_entries then
    new_revision:=p_revision+1;
    insert into app_private.bulletin_worship_sync(event_date,revision,entries)
      values(p_day,new_revision,p_entries)
      on conflict (event_date) do update set revision=excluded.revision,entries=excluded.entries;
  end if;
  return jsonb_build_object('version',new_version,'revision',new_revision,'changed',changed);
end $$;
revoke all on function public.commit_bulletin_worship_sync(date,integer,integer,jsonb,jsonb,jsonb,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.commit_bulletin_worship_sync(date,integer,integer,jsonb,jsonb,jsonb,uuid)
  to service_role;
