-- Sermon manuscripts are private. Public bulletins contain only reviewed snapshots.
create table public.sermon_materials (
  id uuid primary key default gen_random_uuid(),
  version integer not null default 1,
  state text not null check (state in ('draft','ready')),
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.sermon_materials enable row level security;
revoke all on public.sermon_materials from public,anon,authenticated;
grant select on public.sermon_materials to authenticated;
create policy "admins read sermon materials" on public.sermon_materials for select to authenticated using(public.can_manage_bulletin());
create table public.sermon_material_revisions (
 sermon_id uuid not null references public.sermon_materials(id), version integer not null, data jsonb not null,
 state text not null, created_at timestamptz not null default now(), primary key(sermon_id,version)
);
alter table public.sermon_material_revisions enable row level security;
revoke all on public.sermon_material_revisions from public,anon,authenticated;
grant select on public.sermon_material_revisions to authenticated;
create policy "admins read sermon revisions" on public.sermon_material_revisions for select to authenticated using(public.can_manage_bulletin());

create or replace function public.save_sermon_material(p_id uuid,p_version integer,p_state text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare prior public.sermon_materials%rowtype; saved public.sermon_materials%rowtype; item jsonb; field text;
begin
  if not public.can_manage_bulletin() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_version is null or p_version<0 or p_state is null or p_state not in ('draft','ready')
    or jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>200000 then raise exception 'invalid_input'; end if;
  foreach field in array array['date','title','preacher','passage','bibleUrl','manuscript','introduction','applications'] loop
    if jsonb_typeof(p_data->field) is distinct from 'string' then raise exception 'invalid_input'; end if;
  end loop;
  if p_data->>'date' !~ '^\d{4}-\d{2}-\d{2}$' or (p_data->>'date')::date::text<>p_data->>'date'
    or length(btrim(p_data->>'title')) not between 1 and 120 or length(btrim(p_data->>'preacher')) not between 1 and 120
    or length(p_data->>'manuscript')>60000 or length(p_data->>'passage')>200 or length(p_data->>'bibleUrl')>2000
    or length(p_data->>'introduction')>6000 or length(p_data->>'applications')>6000
    or jsonb_typeof(p_data->'reflections') is distinct from 'array' then raise exception 'invalid_input'; end if;
  if jsonb_array_length(p_data->'reflections')>12 then raise exception 'invalid_input'; end if;
  for item in select value from jsonb_array_elements(p_data->'reflections') loop
    if jsonb_typeof(item->'text') is distinct from 'string' or jsonb_typeof(item->'answer') is distinct from 'string'
      or jsonb_typeof(item->'note') is distinct from 'string' or length(item->>'text')>1500
      or length(item->>'answer')>200 or length(item->>'note')>6000 then raise exception 'invalid_input'; end if;
    if p_state='ready' and (btrim(item->>'text')='' or btrim(item->>'note')='' or
      (item->>'answer'<>'' and position(item->>'answer' in item->>'text')=0)) then raise exception 'incomplete'; end if;
  end loop;
  if p_state='ready' and (btrim(p_data->>'passage')='' or btrim(p_data->>'bibleUrl')='' or btrim(p_data->>'manuscript')=''
    or btrim(p_data->>'introduction')='' or btrim(p_data->>'applications')='' or jsonb_array_length(p_data->'reflections')=0) then raise exception 'incomplete'; end if;
  perform pg_advisory_xact_lock(hashtextextended(coalesce(p_id::text,'sermon-new'),0));
  if p_id is not null then select * into prior from public.sermon_materials where id=p_id for update; end if;
  if (p_id is not null and prior.id is null) or coalesce(prior.version,0)<>p_version then raise exception 'conflict' using errcode='40001'; end if;
  insert into public.sermon_materials(id,version,state,data) values(coalesce(p_id,gen_random_uuid()),p_version+1,p_state,p_data)
    on conflict(id) do update set version=p_version+1,state=p_state,data=p_data,updated_at=now() returning * into saved;
  insert into public.sermon_material_revisions(sermon_id,version,data,state) values(saved.id,saved.version,saved.data,saved.state);
  -- Audit metadata, not an additional copy of the private manuscript.
  perform public.record_audit_log('sermon.save','sermon_materials',saved.id,
    case when prior.id is null then null else jsonb_build_object('version',prior.version,'state',prior.state) end,
    jsonb_build_object('version',saved.version,'state',saved.state,'date',p_data->>'date'));
  return to_jsonb(saved);
end; $$;
revoke all on function public.save_sermon_material(uuid,integer,text,jsonb) from public,anon;
grant execute on function public.save_sermon_material(uuid,integer,text,jsonb) to authenticated;

create table public.bulletin_generation_runs (
 id uuid primary key, requester uuid not null, fingerprint text not null,
 state text not null check(state in ('running','completed','failed','cancelled')),
 result jsonb, usage jsonb, source_snapshot jsonb not null default '{}', created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.bulletin_generation_runs enable row level security;
revoke all on public.bulletin_generation_runs from public,anon,authenticated;
grant select on public.bulletin_generation_runs to authenticated;
create policy "admins read own generation runs" on public.bulletin_generation_runs for select to authenticated
 using(public.can_manage_bulletin() and requester=auth.uid());

create function public.claim_bulletin_generation(p_id uuid,p_fingerprint text,p_snapshot jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=public as $$
declare prior public.bulletin_generation_runs%rowtype;
begin
 if not public.can_manage_bulletin() then raise exception 'forbidden' using errcode='42501'; end if;
 if p_id is null or p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$' or p_snapshot is null or octet_length(p_snapshot::text)>250000 then raise exception 'invalid_input'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,1));
 select * into prior from public.bulletin_generation_runs where id=p_id;
 if found then
   if prior.requester<>auth.uid() or prior.fingerprint<>p_fingerprint then raise exception 'conflict'; end if;
   return jsonb_build_object('claimed',false,'state',prior.state,'result',prior.result);
 end if;
 if exists(select 1 from public.bulletin_generation_runs where requester=auth.uid() and state='running' and created_at>now()-interval '3 minutes')
   then raise exception 'running'; end if;
 if (select count(*) from public.bulletin_generation_runs where requester=auth.uid() and created_at>now()-interval '1 hour')>=12 then raise exception 'rate_limit'; end if;
 insert into public.bulletin_generation_runs(id,requester,fingerprint,state,source_snapshot) values(p_id,auth.uid(),p_fingerprint,'running',p_snapshot);
 return jsonb_build_object('claimed',true,'state','running');
end; $$;
create function public.finish_bulletin_generation(p_id uuid,p_state text,p_result jsonb,p_usage jsonb)
returns boolean language plpgsql security definer set search_path=public as $$
begin
 if not public.can_manage_bulletin() then raise exception 'forbidden' using errcode='42501'; end if;
 if p_state is null or p_state not in ('completed','failed','cancelled') or octet_length(coalesce(p_result,'null')::text)>300000
   or octet_length(coalesce(p_usage,'null')::text)>2000 then raise exception 'invalid_input'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,1));
 -- A cancellation can arrive while the server is still reading the sheet, before claim.
 if p_state='cancelled' and p_id is not null and not exists(select 1 from public.bulletin_generation_runs where id=p_id) then
   if (select count(*) from public.bulletin_generation_runs where requester=auth.uid() and created_at>now()-interval '1 hour')>=12 then raise exception 'rate_limit'; end if;
   insert into public.bulletin_generation_runs(id,requester,fingerprint,state) values(p_id,auth.uid(),repeat('0',64),'cancelled');
   perform public.record_audit_log('bulletin.generate','bulletin_generation_runs',p_id,null,jsonb_build_object('state','cancelled'));
   return true;
 end if;
 update public.bulletin_generation_runs set state=p_state,result=p_result,usage=p_usage,updated_at=now()
 where id=p_id and requester=auth.uid() and state='running' and created_at>now()-interval '3 minutes';
 if not found then return false; end if;
 perform public.record_audit_log('bulletin.generate','bulletin_generation_runs',p_id,null,jsonb_build_object('state',p_state));
 return true;
end; $$;
revoke all on function public.claim_bulletin_generation(uuid,text,jsonb),public.finish_bulletin_generation(uuid,text,jsonb,jsonb) from public,anon;
grant execute on function public.claim_bulletin_generation(uuid,text,jsonb),public.finish_bulletin_generation(uuid,text,jsonb,jsonb) to authenticated;

-- Keep source identifiers private and honor a hidden worship section for the English sermon.
create or replace function public.get_public_bulletin()
returns jsonb language sql stable security definer set search_path=public as $$
 select jsonb_build_object('title',title,'event_date',event_date,'image_path',image_path,'version',version,'published',true,
 'content',case when content is null then null else jsonb_set(
   case when exists(select 1 from jsonb_array_elements(content->'sections') s where s->>'title'='예배 순서' and s->>'visible'='true')
     then content-'sermonSource' else content-'sermonSource'-'englishSermon' end,
   '{sections}',coalesce((select jsonb_agg(s) from jsonb_array_elements(content->'sections') s where s->>'visible'='true'),'[]'::jsonb)) end)
 from public.bulletin where published order by event_date desc limit 1;
$$;
