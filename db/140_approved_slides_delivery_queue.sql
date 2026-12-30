-- Newavely migration 140: 140_approved_slides_delivery_queue.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 140';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 140) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 140';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 140) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 140';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 140';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '140_' or m.version = '140'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 140: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 140';
  end if;
end $newavely_once$;

-- Opt-in transport. No route, job, key, permission of an existing role, or
-- delivery attempt is migrated. Existing HTTP lanes continue unchanged.
alter table nw_slides_v2.route add column transport text not null default 'http'
  check (transport in ('http','queue'));

create table nw_slides_v2.packet (
  job uuid primary key references public.nw_slide_jobs_v2(id),
  copy_id uuid not null,
  sealed text not null check (length(sealed) between 1 and 98000),
  queued_at timestamptz not null default clock_timestamp()
);
create table nw_slides_v2.mail_attempt (
  job uuid primary key references public.nw_slide_jobs_v2(id),
  started_at timestamptz not null default clock_timestamp()
);
alter table nw_slides_v2.packet enable row level security;
alter table nw_slides_v2.mail_attempt enable row level security;
revoke all on nw_slides_v2.packet,nw_slides_v2.mail_attempt from public,anon,authenticated,service_role;

create function nw_slides_v2.guard_transport() returns trigger
language plpgsql set search_path='' as $$
begin
 if old.transport is distinct from new.transport and
    (old.enabled or new.enabled or exists(select from public.nw_slide_jobs_v2 j
      where j.lane=old.lane and j.stage not in ('stored','failed'))) then
   raise exception 'NW_SLIDES_TRANSPORT_BUSY';
 end if;
 return new;
end $$;
revoke all on function nw_slides_v2.guard_transport() from public,anon,authenticated,service_role;
create trigger guard_slide_transport before update of transport on nw_slides_v2.route
 for each row execute function nw_slides_v2.guard_transport();

-- Only the private encrypted packet for this exact terminal job is removed.
create function nw_slides_v2.clear_packet() returns trigger language plpgsql
security definer set search_path='' as $$
begin
 if new.stage in ('stored','failed') then
   delete from nw_slides_v2.packet where job=new.id;
 end if;
 return new;
end $$;
revoke all on function nw_slides_v2.clear_packet() from public,anon,authenticated,service_role;
create trigger clear_slide_packet after update of stage on public.nw_slide_jobs_v2
 for each row when (new.stage in ('stored','failed')) execute function nw_slides_v2.clear_packet();

-- A narrow server-only check prevents a mismatched Edge deployment from sending
-- a request that the configured DB transport cannot process.
create function public.nw_slides_v2_transport_ready(p_lane text,p_transport text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from nw_slides_v2.route r where r.lane=p_lane and r.transport=p_transport
  and r.enabled and nw_slides_v2.anon_jwt_valid(r.callback_anon_jwt,r.project_ref))
$$;
revoke all on function public.nw_slides_v2_transport_ready(text,text) from public,anon,authenticated,service_role;
grant execute on function public.nw_slides_v2_transport_ready(text,text) to service_role;

-- The Gmail worker uses the same operator-only API and encrypted envelope.
-- Queue path has no network call. Fences for both paths share the original
-- attempt primary key. A 202 means accepted, not stored.
create or replace function nw_slides_v2.deliver(l text,j uuid,c uuid,sealed text)
returns integer language plpgsql set search_path='' as $$
declare k uuid; ref text; jwt text; mode text; code integer;
begin
 if sealed is null or length(sealed)>98000 or sealed !~ '^[A-Za-z0-9+/=]+[.][A-Za-z0-9+/=]+[.][A-Za-z0-9+/=]+$' then return 403; end if;
 select r.transport into mode from nw_slides_v2.route r where r.lane=l and r.enabled;
 if mode='queue' then
   -- Pin the route during this short transaction, never across network calls.
   perform 1 from nw_slides_v2.route r where r.lane=l and r.enabled and r.transport='queue' for share;
   if not found then return 403; end if;
   select a.dispatch into k from public.nw_slide_jobs_v2 a
     where a.lane=l and a.id=j and a.copy_id=c and a.stage='rendering' and nw_slides_v2.valid(a)
     and a.created_at>clock_timestamp()-interval '6 hours'
     and exists(select from nw_slides_v2.mail_attempt m where m.job=a.id) for update;
   if k is null then return 403; end if;
   insert into nw_slides_v2.attempt(job,http_status) values(j,202) on conflict do nothing;
   if not found then return 409; end if;
   insert into nw_slides_v2.packet(job,copy_id,sealed) values(j,c,sealed);
   return 202;
 end if;
 -- Historical HTTP transport is unchanged for an explicitly configured HTTP lane.
 select a.dispatch,r.project_ref,r.callback_anon_jwt into k,ref,jwt
 from public.nw_slide_jobs_v2 a join nw_slides_v2.route r using(lane)
 where a.lane=l and a.id=j and a.copy_id=c and a.stage='rendering' and r.transport='http'
 and nw_slides_v2.valid(a) and a.created_at>clock_timestamp()-interval '6 hours';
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
revoke all on function nw_slides_v2.deliver(text,uuid,uuid,text) from public,anon,authenticated,service_role;

-- Edge only: consume exactly one specified job. Never list jobs, never expose
-- a private key to the Vercel workflow. Reserving mail and consuming a packet
-- are one-shot transactions; uncertain responses must NOT be retried as writes.
create function public.nw_slides_v2_queue_step(p_lane text,p_job uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.nw_slide_jobs_v2%rowtype; p nw_slides_v2.packet%rowtype;
begin
 perform 1 from nw_slides_v2.route r where r.lane=p_lane and r.transport='queue' and r.enabled
 and nw_slides_v2.anon_jwt_valid(r.callback_anon_jwt,r.project_ref) for share;
 if not found then return '{"status":"stop"}'::jsonb; end if;
 select * into a from public.nw_slide_jobs_v2 j where j.id=p_job and j.lane=p_lane for update;
 if not found then return '{"status":"stop"}'::jsonb; end if;
 if a.stage in ('stored','failed') then return jsonb_build_object('status',a.stage); end if;
 if a.created_at<=clock_timestamp()-interval '6 hours' or not nw_slides_v2.valid(a)
   then return '{"status":"stop"}'::jsonb; end if;
 if a.stage='queued' then
   insert into nw_slides_v2.mail_attempt(job) values(a.id) on conflict do nothing;
   if found then return '{"status":"send"}'::jsonb; end if;
 end if;
 if a.stage='rendering' then
   select * into p from nw_slides_v2.packet q where q.job=a.id and q.copy_id=a.copy_id;
   if found then
     if a.priv is null or a.dispatch is null then return '{"status":"stop"}'::jsonb; end if;
     -- Existing trigger rechecks approval, actor, freshness and clears both keys.
     update public.nw_slide_jobs_v2 set stage='saving',priv=null,dispatch=null where id=a.id;
     delete from nw_slides_v2.packet where job=a.id;
     return jsonb_build_object('status','save','sealed',p.sealed,
       'job',jsonb_build_object('id',a.id,'priv',a.priv,'plan',a.plan));
   end if;
 end if;
 return '{"status":"wait"}'::jsonb;
end $$;
revoke all on function public.nw_slides_v2_queue_step(text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.nw_slides_v2_queue_step(text,uuid) to service_role;
