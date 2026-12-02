-- Draft edits never replace the publicly visible snapshot until publication.
alter table public.bulletin alter column image_path set default '';
alter table public.bulletin add column content jsonb;
alter table public.bulletin add column draft_content jsonb;
alter table public.bulletin add column draft_title text;
alter table public.bulletin add column published boolean not null default true;

create or replace function public.get_public_bulletin()
returns jsonb language sql stable security definer set search_path = public
as $$ select jsonb_build_object('title',title,'event_date',event_date,'image_path',image_path,
  'version',version,'content',case when content is null then null else jsonb_set(content,'{sections}',
    coalesce((select jsonb_agg(s) from jsonb_array_elements(content->'sections') s where s->>'visible'='true'),'[]'::jsonb)) end,'published',true)
  from public.bulletin where published order by event_date desc limit 1; $$;

create or replace function public.get_bulletin_history()
returns jsonb language plpgsql stable security definer set search_path = public
as $$ begin
  if not public.can_manage_bulletin() then raise exception '관리자만 지난 주보를 볼 수 있습니다.'; end if;
  return coalesce((select jsonb_agg(to_jsonb(b) order by event_date desc) from public.bulletin b),'[]'::jsonb);
end; $$;

create or replace function public.save_web_bulletin(p_title text,p_date date,p_content jsonb,p_version integer,p_publish boolean)
returns jsonb language plpgsql security definer set search_path = public
as $$ declare prior public.bulletin%rowtype; saved public.bulletin%rowtype; section jsonb; item jsonb; field text; section_index integer := 0;
begin
  if not public.can_manage_bulletin() then raise exception '등록된 관리자만 수정할 수 있습니다.'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 1 and 120 or p_date is null
    or p_version is null or p_version < 0 or p_publish is null or p_content is null
    or jsonb_typeof(p_content) <> 'object' or octet_length(p_content::text)>500000
    or coalesce(p_content->>'time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    or jsonb_typeof(p_content->'sections') is distinct from 'array' then raise exception '주보 입력값을 확인해주세요.'; end if;
  if jsonb_array_length(p_content->'sections') <> 5 then raise exception '주보 영역을 확인해주세요.'; end if;
  for section in select value from jsonb_array_elements(p_content->'sections') loop
    section_index := section_index + 1;
    if section->>'title' is distinct from (array['예배 순서','광고','말씀노트','캘린더','섬기는 사람들'])[section_index] then raise exception '주보 영역을 확인해주세요.'; end if;
    if jsonb_typeof(section->'title') is distinct from 'string' or jsonb_typeof(section->'visible') is distinct from 'boolean'
      or jsonb_typeof(section->'rows') is distinct from 'array' then raise exception '주보 영역을 확인해주세요.'; end if;
    if jsonb_array_length(section->'rows')>50 then raise exception '항목은 영역당 50개까지 가능합니다.'; end if;
    for item in select value from jsonb_array_elements(section->'rows') loop
      if jsonb_typeof(item) <> 'object' or jsonb_typeof(item->'title') is distinct from 'string'
        or jsonb_typeof(item->'body') is distinct from 'string' or length(item->>'title')>120 or length(item->>'body')>10000 then
        raise exception '항목을 확인해주세요.'; end if;
      foreach field in array array['id','person','url','image'] loop
        if jsonb_typeof(item->field) is distinct from 'string' then raise exception '항목을 확인해주세요.'; end if;
      end loop;
      if length(item->>'id') not between 1 and 100 or length(item->>'person')>120
        or jsonb_typeof(item->'standing') is distinct from 'boolean' or length(item->>'url')>2000 or length(item->>'image')>2000 then raise exception '항목을 확인해주세요.'; end if;
    end loop;
    if (select count(*) <> count(distinct r->>'id') from jsonb_array_elements(section->'rows') r) then raise exception '중복 항목입니다.'; end if;
  end loop;
  perform pg_advisory_xact_lock(50050);
  select * into prior from public.bulletin where event_date=p_date;
  if coalesce(prior.version,0) <> p_version then raise exception '주보가 변경되었습니다. 다시 열어주세요.'; end if;
  insert into public.bulletin(title,event_date,image_path,version,content,draft_content,draft_title,published)
  values(btrim(p_title),p_date,'',p_version+1,case when p_publish then p_content end,p_content,btrim(p_title),p_publish)
  on conflict(event_date) do update set
    title=case when p_publish then excluded.title else bulletin.title end,
    content=case when p_publish then p_content else bulletin.content end,
    image_path=case when p_publish then '' else bulletin.image_path end,
    draft_content=p_content,draft_title=btrim(p_title),version=p_version+1,
    published=bulletin.published or p_publish,updated_at=now() returning * into saved;
  perform public.record_audit_log(case when p_publish then 'bulletin.publish' else 'bulletin.draft' end,'bulletin',null,
    case when prior.version is null then null else to_jsonb(prior) end,to_jsonb(saved));
  return to_jsonb(saved);
end; $$;
revoke all on function public.save_web_bulletin(text,date,jsonb,integer,boolean) from public,anon;
grant execute on function public.save_web_bulletin(text,date,jsonb,integer,boolean) to authenticated;

-- Image publication must explicitly switch back from the web representation.
create or replace function public.reset_web_bulletin_on_image()
returns trigger language plpgsql set search_path = public as $$ begin
  if new.image_path <> '' and new.image_path is distinct from old.image_path then
    new.content := null; new.draft_content := null; new.draft_title := null; new.published := true;
  end if;
  return new;
end; $$;
create trigger bulletin_image_format before update on public.bulletin for each row execute function public.reset_web_bulletin_on_image();

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('bulletin-assets','bulletin-assets',false,3145728,array['image/jpeg','image/png']) on conflict(id) do nothing;
create or replace function public.is_public_bulletin_asset(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from jsonb_array_elements(public.get_public_bulletin()->'content'->'sections') s,
    jsonb_array_elements(s->'rows') r where s->>'visible'='true' and r->>'image'='/api/bulletin-image?path='||p_path);
$$;
revoke all on function public.is_public_bulletin_asset(text) from public;
grant execute on function public.is_public_bulletin_asset(text) to anon,authenticated;
create policy "public reads latest web bulletin assets" on storage.objects for select to anon,authenticated
using(bucket_id='bulletin-assets' and public.is_public_bulletin_asset(name));
create policy "admins read web bulletin assets" on storage.objects for select to authenticated
using(bucket_id='bulletin-assets' and public.can_manage_bulletin());
create policy "admins upload web bulletin assets" on storage.objects for insert to authenticated
with check(bucket_id='bulletin-assets' and public.can_manage_bulletin() and name ~ '^[0-9a-f-]{36}\.(jpg|png)$');
