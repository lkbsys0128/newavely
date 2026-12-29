-- Apply in one transaction after 131. No grants to an end user, no routes or seeds.
-- The v1 Preview namespace and all Storage objects deliberately remain untouched.
create schema nw_slides_v2;
revoke all on schema nw_slides_v2 from public,anon,authenticated,service_role;
create table nw_slides_v2.route (
 singleton boolean primary key default true check(singleton),
 lane text not null check(lane in ('preview','production')),
 project_ref text not null check(project_ref ~ '^[a-z]{20}$'),
 enabled boolean not null default false,
 check((lane='preview')=(project_ref='xghrctxjtjnnhnpqvzav'))
);
create table public.nw_slide_jobs_v2 (
 id uuid primary key default gen_random_uuid(),
 lane text not null check(lane in ('preview','production')),
 service_day date not null check(extract(isodow from service_day)=7),
 requested_by uuid not null,
 fingerprint text not null check(fingerprint ~ '^[0-9a-f]{64}$'),
 plan jsonb not null check(jsonb_typeof(plan->'rows')='array' and jsonb_array_length(plan->'rows') between 1 and 16),
 stage text not null default 'queued' check(stage in ('queued','sent','uncertain','claimed','rendering','saving','stored','failed')),
 msg text unique check(msg ~ '^[a-f0-9]{12,32}$'), copy_id uuid unique,
 detail text check(detail ~ '^[A-Z0-9_]{1,80}$'),
 pub text not null, priv text, dispatch uuid default gen_random_uuid(),
 created_at timestamptz not null default clock_timestamp(),claimed_at timestamptz,bound_at timestamptz,finished_at timestamptz,
 records jsonb not null default '[]', proofs jsonb not null default '[]',
 unique(lane,service_day,fingerprint)
);
create index nw_slide_week_v2 on public.nw_slide_jobs_v2 (lane,service_day,created_at desc);
create index nw_slide_recent_v2 on public.nw_slide_jobs_v2 (created_at desc);
create table nw_slides_v2.attempt (
 job uuid primary key references public.nw_slide_jobs_v2(id),
 started_at timestamptz not null default clock_timestamp(), http_status integer
);
create table nw_slides_v2.events (
 job uuid not null, at_time timestamptz not null default clock_timestamp(),
 stage text not null, detail text, actor uuid not null
);
alter table nw_slides_v2.route enable row level security;
alter table nw_slides_v2.attempt enable row level security;
alter table nw_slides_v2.events enable row level security;
alter table public.nw_slide_jobs_v2 enable row level security;
revoke all on nw_slides_v2.route,nw_slides_v2.attempt,nw_slides_v2.events,public.nw_slide_jobs_v2
 from public,anon,authenticated,service_role;
grant select,insert on public.nw_slide_jobs_v2 to service_role;
grant update(stage,detail,priv,dispatch,records,proofs,finished_at) on public.nw_slide_jobs_v2 to service_role;

-- Recheck the exact approval and current actor at each irreversible boundary.
create function nw_slides_v2.valid(j public.nw_slide_jobs_v2)
returns boolean language sql stable set search_path='' as $$
 select exists(select from nw_slides_v2.route where enabled and lane=j.lane)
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
revoke all on function nw_slides_v2.valid(public.nw_slide_jobs_v2) from public,anon,authenticated,service_role;

create function nw_slides_v2.guard() returns trigger language plpgsql security definer set search_path='' as $$
declare parent_id uuid; count_rows int; item jsonb; slot int; seen int[]:='{}'; src jsonb;
begin
 if tg_op='INSERT' then
   perform pg_advisory_xact_lock(671229131);
   if new.plan->>'kind' is distinct from 'ads' or new.plan->>'date' is distinct from to_char(new.service_day,'YYYY-MM-DD')
     or new.plan->>'sourceId' is distinct from '2ea038a7-f5eb-4e96-a266-f7e7c31e1383'
     or new.plan->>'sourceModified' is distinct from '2026-12-27T17:36:56Z'
     or (new.plan->>'version' ~ '^[a-f0-9]{64}$') is not true
     or jsonb_typeof(new.plan->'rows') is distinct from 'array'
     or jsonb_typeof(new.plan->'bundle'->'positions') is distinct from 'array'
     or jsonb_array_length(new.plan->'bundle'->'positions')<>jsonb_array_length(new.plan->'rows')
     or new.msg is not null or new.copy_id is not null or new.records<>'[]' or new.proofs<>'[]'
     or not nw_slides_v2.valid(new) then raise exception 'SOURCE'; end if;
   if (select count(distinct r->>'templateNumber') from jsonb_array_elements(new.plan->'rows') r) <> jsonb_array_length(new.plan->'rows')
      or (select count(distinct r->>'sheetRow') from jsonb_array_elements(new.plan->'rows') r) <> jsonb_array_length(new.plan->'rows')
      or jsonb_typeof(new.plan->'bundle'->'carry') is distinct from 'array'
      or jsonb_typeof(new.plan->'bundle'->'choices') is distinct from 'array' then raise exception 'INPUT'; end if;
   -- Carried files must point to an independently verified render, never a client URL.
   for item in select value from jsonb_array_elements(new.plan->'bundle'->'carry') loop
     if not exists (select from public.nw_slide_jobs_v2 v cross join lateral jsonb_array_elements(v.records) r
       where v.id=(item->>'job')::uuid and v.lane=new.lane and v.service_day=new.service_day
       and v.plan->'revision'=new.plan->'revision' and v.plan->'version'=new.plan->'version'
       and v.stage in ('stored','failed') and v.copy_id=(item->>'copy')::uuid and r->'verified'='true'
       and r->'n'=item->'slot' and r->'page'=item->'page' and r->'bytes'=item->'bytes'
       and r->'sha256'=item->'sha' and v.plan->'bundle'->'positions'->((item->>'slot')::int-1)=item->'n'
       and new.plan->'bundle'->'choices'->((item->>'n')::int-1)=item->'page')
       then raise exception 'CARRY'; end if;
   end loop;
   if new.stage='queued' then
     if coalesce(new.priv,'')='' or new.pub='' or new.dispatch is null or new.plan->'bundle' ? 'restoredFrom' then raise exception 'INPUT'; end if;
   elsif new.stage='stored' and new.plan->'bundle'->>'restoredFrom' is not null then
     if new.dispatch is not null or new.priv is not null or new.pub<>'' or new.finished_at is null
       or jsonb_array_length(new.plan->'bundle'->'carry')<>jsonb_array_length(new.plan->'bundle'->'choices')
       or not exists(select from jsonb_array_elements(new.plan->'bundle'->'carry') c
          where c->'job'=new.plan->'bundle'->'restoredFrom' and c->'n'=new.plan->'bundle'->'positions'->0)
       or jsonb_array_length(new.plan->'rows')<>1 then raise exception 'INPUT'; end if;
   else raise exception 'INPUT'; end if;
   if new.id::text !~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' then raise exception 'INPUT'; end if;
   new.created_at:=clock_timestamp();
   select id into parent_id from public.nw_slide_jobs_v2 a where a.lane=new.lane and a.service_day=new.service_day
     and a.plan->>'version'=new.plan->>'version' and a.plan->>'revision'=new.plan->>'revision'
     order by created_at desc limit 1;
   if parent_id is distinct from (new.plan->'bundle'->>'parent')::uuid then raise exception 'STALE'; end if;
   if exists(select from public.nw_slide_jobs_v2 a where a.lane=new.lane and a.service_day=new.service_day
      and a.stage not in ('stored','failed') and a.created_at>new.created_at-interval '6 hours') then raise exception 'BUSY'; end if;
   if (select count(*) from public.nw_slide_jobs_v2 where lane=new.lane and created_at>new.created_at-interval '24 hours')>=12 then raise exception 'LIMIT'; end if;
 else
   if old.stage in ('stored','failed') or not (
     (old.stage='queued' and new.stage in ('sent','uncertain')) or
     (old.stage in ('queued','sent','uncertain') and new.stage='claimed' and new.msg is not null) or
     (old.stage='claimed' and new.stage='rendering' and new.copy_id is not null) or
     (old.stage='rendering' and new.stage='saving') or
     (old.stage='saving' and new.stage in ('saving','stored')) or new.stage='failed')
     then raise exception 'STATE'; end if;
   if new.stage<>'failed' and (old.created_at<=clock_timestamp()-interval '6 hours' or not nw_slides_v2.valid(new))
     then raise exception 'SOURCE'; end if;
   if new.stage in ('saving','stored','failed') then new.priv:=null; new.dispatch:=null;
   elsif new.priv is distinct from old.priv or new.dispatch is distinct from old.dispatch then raise exception 'INPUT'; end if;
   if new.stage in ('failed','stored') then new.finished_at:=clock_timestamp(); end if;
   if (new.records is distinct from old.records or new.proofs is distinct from old.proofs) and old.stage<>'saving'
     then raise exception 'RECORD'; end if;
   if jsonb_typeof(new.records) is distinct from 'array' or not (new.records @> old.records) then raise exception 'RECORD'; end if;
   count_rows:=jsonb_array_length(new.plan->'rows');
   for item in select value from jsonb_array_elements(new.records) loop
     slot:=(item->>'n')::integer; src:=new.plan->'rows'->(slot-1);
     if slot is null or slot not between 1 and count_rows or slot=any(seen)
       or item->'n' is distinct from to_jsonb(slot)
       or item->'page' is distinct from src->'templateNumber' or item->'sheetRow' is distinct from src->'sheetRow'
       or item->>'path' is distinct from new.id::text||'/'||lpad(slot::text,2,'0')||'.png'
       or (item @> '{"verified":true,"width":1920,"height":1080}') is not true
       or (item->>'sha256' ~ '^[a-f0-9]{64}$') is not true
       or ((item->>'bytes')::int between 45 and 5242880) is not true then raise exception 'RECORD'; end if;
     seen:=array_append(seen,slot);
   end loop;
   if new.stage='stored' and cardinality(seen)<>count_rows then raise exception 'INCOMPLETE'; end if;
 end if;
 if tg_op='INSERT' or new.stage<>old.stage then
   insert into nw_slides_v2.events(job,stage,detail,actor) values(new.id,new.stage,new.detail,new.requested_by);
 end if;
 return new;
end $$;
revoke all on function nw_slides_v2.guard() from public,anon,authenticated,service_role;
create trigger validate_slide_job before insert or update on public.nw_slide_jobs_v2
 for each row execute function nw_slides_v2.guard();

-- Worker entry points are DB-operator only. The lane is fixed in each webhook.
create function nw_slides_v2.claim(l text,j uuid,m text)
returns table(task uuid,plan jsonb,spki text) language plpgsql set search_path='' as $$
begin
 if m is null or m !~ '^[a-f0-9]{12,32}$' then return; end if;
 return query update public.nw_slide_jobs_v2 a set msg=m,stage='claimed',claimed_at=clock_timestamp(),detail=null
 where a.lane=l and a.id=j and a.stage in ('sent','queued','uncertain') and a.msg is null
 and a.created_at>clock_timestamp()-interval '6 hours' and nw_slides_v2.valid(a)
 returning a.id,a.plan-'bundle',a.pub;
exception when unique_violation then return;
end $$;
revoke all on function nw_slides_v2.claim(text,uuid,text) from public,anon,authenticated,service_role;

create function nw_slides_v2.bind_copy(l text,j uuid,c uuid)
returns uuid language sql set search_path='' as $$
 update public.nw_slide_jobs_v2 a set copy_id=c,stage='rendering',bound_at=clock_timestamp()
 where a.lane=l and a.id=j and a.stage='claimed' and a.copy_id is null and a.created_at>clock_timestamp()-interval '6 hours'
 and nw_slides_v2.valid(a) and c::text<>a.plan->>'sourceId' and c::text ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'
 returning a.copy_id;
$$;
revoke all on function nw_slides_v2.bind_copy(text,uuid,uuid) from public,anon,authenticated,service_role;

-- Do not hold a job row lock across the HTTP callback. A unique attempt fences parallel delivery.
create function nw_slides_v2.deliver(l text,j uuid,c uuid,sealed text)
returns integer language plpgsql set search_path='' as $$
declare k uuid; ref text; code integer;
begin
 if sealed is null or length(sealed)>98000 or sealed !~ '^[A-Za-z0-9+/=]+[.][A-Za-z0-9+/=]+[.][A-Za-z0-9+/=]+$' then return 403; end if;
 select a.dispatch,r.project_ref into k,ref from public.nw_slide_jobs_v2 a join nw_slides_v2.route r using(lane)
 where a.lane=l and a.id=j and a.copy_id=c and a.stage='rendering' and nw_slides_v2.valid(a)
 and a.created_at>clock_timestamp()-interval '6 hours';
 if k is null then return 403; end if;
 insert into nw_slides_v2.attempt(job) values(j) on conflict do nothing;
 if not found then return 409; end if;
 begin
   select status into code from extensions.http_post(
     ('https://'||ref||'.supabase.co/functions/v1/nw-ads-v2/receive')::varchar,
     jsonb_build_object('lane',l,'id',j,'copy',c,'dispatch',k,'sealed',sealed)::text::varchar,'application/json'::varchar);
 exception when others then code:=0; end;
 update nw_slides_v2.attempt set http_status=coalesce(code,0) where job=j;
 return coalesce(code,0);
end $$;
revoke all on function nw_slides_v2.deliver(text,uuid,uuid,text) from public,anon,authenticated,service_role;

create function nw_slides_v2.stop_job(l text,j uuid,m text,reason text)
returns uuid language sql set search_path='' as $$
 update public.nw_slide_jobs_v2 a set stage='failed',detail=reason where a.id=j and a.lane=l and a.msg=m
 and a.stage in ('claimed','rendering') and not exists(select from nw_slides_v2.attempt where job=j)
 and reason in ('SOURCE','LOGIN','COPY','LAYOUT','EXPORT','APPROVAL','INPUT') returning id;
$$;
revoke all on function nw_slides_v2.stop_job(text,uuid,text,text) from public,anon,authenticated,service_role;

create function nw_slides_v2.expire_job(l text,j uuid)
returns uuid language sql set search_path='' as $$
 update public.nw_slide_jobs_v2 set stage='failed',detail='EXPIRED'
 where id=j and lane=l and stage not in ('stored','failed') and created_at<=clock_timestamp()-interval '6 hours' returning id;
$$;
revoke all on function nw_slides_v2.expire_job(text,uuid) from public,anon,authenticated,service_role;
