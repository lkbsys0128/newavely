-- Apply after 136, in one transaction, with the v2 route disabled.
-- Never use a service-role credential. The anonymous signed JWT is a gateway
-- token only; the job-specific dispatch and approval checks still authenticate
-- /receive. No route is enabled or seeded by this migration.
alter table nw_slides_v2.route add column if not exists callback_anon_jwt text
 constraint nw_slides_v2_gateway_config check (not enabled or callback_anon_jwt is not null);

-- This is a local claim/format guard, not signature verification.
-- The Supabase gateway verifies the actual signature (verify_jwt=true).
create or replace function nw_slides_v2.anon_jwt_valid(token text,ref text)
returns boolean language plpgsql stable set search_path='' as $$
declare h jsonb; p jsonb; part text;
begin
 if token is null or ref is null or length(token)>4096 or
    token !~ '^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$' then return false; end if;
 part:=translate(split_part(token,'.',1),'-_','+/');
 h:=convert_from(decode(rpad(part,((length(part)+3)/4)*4,'='),'base64'),'UTF8')::jsonb;
 part:=translate(split_part(token,'.',2),'-_','+/');
 p:=convert_from(decode(rpad(part,((length(part)+3)/4)*4,'='),'base64'),'UTF8')::jsonb;
 if h->>'alg' is distinct from 'HS256' or p->>'iss' is distinct from 'supabase'
    or p->>'role' is distinct from 'anon' or p->>'ref' is distinct from ref
    or jsonb_typeof(p->'exp') is distinct from 'number' then return false; end if;
 return (p->>'exp')::numeric>extract(epoch from statement_timestamp());
exception when others then return false;
end $$;
revoke all on function nw_slides_v2.anon_jwt_valid(text,text) from public,anon,authenticated,service_role;

-- CREATE OR REPLACE preserves the existing routine ACL and trigger binding.
create or replace function nw_slides_v2.valid(j public.nw_slide_jobs_v2)
returns boolean language sql stable set search_path='' as $$
 select exists(select from nw_slides_v2.route where enabled and lane=j.lane and nw_slides_v2.anon_jwt_valid(callback_anon_jwt,project_ref))
 and exists(select from public.members m where m.auth_user_id=j.requested_by and m.status in ('active','care')
   and coalesce(m.custom_fields->>'role_lab','false')<>'true'
   and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
   and (m.role in ('owner','admin') or exists(select from app_private.worship_team_assignments t where t.member_id=m.id and t.team='service')))
 and exists(select from app_private.announcement_weeks w join app_private.announcement_approvals a using(sunday,revision,digest)
   where w.sunday=j.service_day and w.rows=a.rows and w.source=a.source and w.digest=j.plan->>'version'
    and w.revision::text=j.plan->>'revision' and w.revision>0
    and not exists(select from jsonb_array_elements(j.plan->'rows') with ordinality x(r,i)
      left join lateral (select w.rows->((r->>'sheetRow')::int-1) as original) s on true
      where (r->>'sheetRow')::int <= 0 or (r->>'sheetRow') is null
      or r->>'pageId' is null or r->>'pageId' is distinct from '{"1":"8b320f2f-ad04-4eb6-ba8f-1fb6a676bccc","2":"f3a61b72-a65e-46f1-b2cb-6f9f07437198","3":"102e6796-6353-4ddb-a4d8-23b89d1c4d33","5":"b2dbc6bb-06f8-43d9-a460-6ae8390d06f8","7":"1da749fd-7d61-4ec6-9c40-cd74a6fe68a9","8":"78bdb6d1-2be6-4767-a648-b69cbe9bb7a5","9":"84d7f61b-b05e-4965-81d4-901e1376f722","10":"3563200e-9b21-4b37-b885-de01749f65d7","11":"2e8cb6a7-e28d-4a12-9595-82d1de8b6ef1","14":"2c4c1c5d-4323-46e2-86fd-41a93760269c","16":"66f265db-b244-4b0d-914b-19a8b3b973bb","19":"08e3f31a-4485-4343-b5e3-8182498045d7","26":"973cb20e-0723-4430-ba2e-d95082dec223","27":"3903ca7a-7ff7-40e4-ad17-a1f7788e7460","33":"e987015a-5357-4535-9dae-56780acc6924","39":"3bb767b3-4ba1-4bdc-a492-369a1e849c67","40":"86dde452-d21e-4e39-969d-63dfebdec702","41":"ad217b00-ad44-43d0-ac75-bc614a5e6434","43":"bf32f738-5637-4f37-a805-0f8b5c1d7c80","45":"68466ded-b68f-48ac-ad5b-092c4eb8f536","47":"47e54f6d-5d04-4739-a1bf-874b50f69fd4","48":"25a261d7-3141-4502-a7a9-d10381dea44f","49":"97946e2e-0e28-4f90-81a6-bb435130937b","51":"91644914-e404-4594-8863-f6b2312094d6"}'::jsonb->>(r->>'templateNumber')
      or r->'number' is distinct from to_jsonb(i)
      or r->>'phase' is distinct from original->>'phase'
      or (r->>'phase' in ('start','end')) is not true
      or nullif(r->>'label','') is distinct from btrim(original->>'title')
      or nullif(r->>'text','') is distinct from btrim(original->>'body')
      or coalesce(r->>'label','')='' or coalesce(r->>'text','')=''
      or original->>'url' is distinct from ''))
$$;

create or replace function nw_slides_v2.deliver(l text,j uuid,c uuid,sealed text)
returns integer language plpgsql set search_path='' as $$
declare k uuid; ref text; jwt text; code integer;
begin
 if sealed is null or length(sealed)>98000 or sealed !~ '^[A-Za-z0-9+/=]+[.][A-Za-z0-9+/=]+[.][A-Za-z0-9+/=]+$' then return 403; end if;
 select a.dispatch,r.project_ref,r.callback_anon_jwt into k,ref,jwt from public.nw_slide_jobs_v2 a join nw_slides_v2.route r using(lane)
 where a.lane=l and a.id=j and a.copy_id=c and a.stage='rendering' and nw_slides_v2.valid(a)
 and a.created_at>clock_timestamp()-interval '6 hours';
 if k is null or jwt is null then return 403; end if;
 insert into nw_slides_v2.attempt(job) values(j) on conflict do nothing;
 if not found then return 409; end if;
 begin
   select status into code from extensions.http(row(
     'POST'::extensions.http_method,
     ('https://'||ref||'.supabase.co/functions/v1/nw-ads-v2/receive')::varchar,
     array[extensions.http_header('Authorization','Bearer '||jwt),extensions.http_header('apikey',jwt)],
     'application/json'::varchar,
     jsonb_build_object('lane',l,'id',j,'copy',c,'dispatch',k,'sealed',sealed)::text::varchar
   )::extensions.http_request);
 exception when others then code:=0; end;
 update nw_slides_v2.attempt set http_status=coalesce(code,0) where job=j;
 return coalesce(code,0);
end $$;
