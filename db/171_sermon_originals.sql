-- Newavely migration 171: 171_sermon_originals.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 171';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 171) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 171';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 171) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 171';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 171';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '171_' or m.version = '171'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 171: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 171';
  end if;
end $newavely_once$;

-- Source files are immutable and scoped to a single ready revision. No change
-- to the private sermon text, editor grants, published bulletin or drafts.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('sermon-originals','sermon-originals',false,10485760,array['application/pdf']);

create function app_private.sermon_pdf_kinds(writing boolean)
returns text[] language plpgsql stable security definer set search_path='' as $$
declare actor public.members := app_private.worship_assignment_actor();
begin
  if actor.id is null then return '{}'::text[]; end if;
  if actor.role in ('owner','admin') or 'sermons'=any(public.my_individual_permissions()) then
    return array['manuscript','group'];
  end if;
  if writing then return '{}'::text[]; end if;
  return array(select case a.team when 'service' then 'manuscript' else 'group' end
    from app_private.worship_team_assignments a
    where a.member_id=actor.id and a.team in ('service','groups'));
end $$;
revoke all on function app_private.sermon_pdf_kinds(boolean) from public,anon,authenticated,service_role;

create function public.can_access_sermon_pdf(p_name text,p_write boolean)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare kind text;
begin
  if p_write is null or p_name is null or p_name !~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/[1-9][0-9]*/(group|manuscript)[.]pdf$'
    then return false; end if;
  kind := split_part(split_part(p_name,'/',3),'.',1);
  if not (kind=any(app_private.sermon_pdf_kinds(p_write))) then return false; end if;
  return exists(select from public.sermon_materials s
    where s.id=split_part(p_name,'/',1)::uuid and s.state='ready'
      and p_name=s.id::text||'/'||s.version::text||'/'||kind||'.pdf');
end $$;
revoke all on function public.can_access_sermon_pdf(text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.can_access_sermon_pdf(text,boolean) to authenticated;

create policy "read assigned sermon PDFs" on storage.objects for select to authenticated
using (bucket_id='sermon-originals' and public.can_access_sermon_pdf(name,false));
create policy "writers attach ready sermon PDFs" on storage.objects for insert to authenticated
with check (bucket_id='sermon-originals' and public.can_access_sermon_pdf(name,true));

-- Only expose the metadata of files the actor can actually retrieve.
create function public.list_sermon_pdfs()
returns table(id uuid,version integer,day text,title text,preacher text,kind text)
language sql stable security definer set search_path='' as $$
  select s.id,s.version,s.data->>'date',s.data->>'title',s.data->>'preacher',k.kind
  from public.sermon_materials s
  cross join unnest(app_private.sermon_pdf_kinds(false)) as k(kind)
  join storage.objects o on o.bucket_id='sermon-originals'
    and o.name=s.id::text||'/'||s.version::text||'/'||k.kind||'.pdf'
  where s.state='ready'
  order by s.data->>'date' desc,s.updated_at desc,s.id,k.kind;
$$;
revoke all on function public.list_sermon_pdfs() from public,anon,authenticated,service_role;
grant execute on function public.list_sermon_pdfs() to authenticated;
