-- Newavely migration 175: 175_mc_tips.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 175';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 175) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 175';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 175) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 175';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 175';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '175_' or m.version = '175'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 175: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 175';
  end if;
end $newavely_once$;

-- One shared guide. Requests are private to administrators and their current author.
create table app_private.mc_tips (
  singleton boolean primary key default true check (singleton),
  revision integer not null default 1,
  items jsonb not null check (jsonb_typeof(items)='array' and jsonb_array_length(items) between 1 and 12)
);
create table app_private.mc_tip_requests (
  id uuid primary key default gen_random_uuid(),
  sunday date not null,
  member uuid references public.members(id) on delete set null,
  account uuid references auth.users(id) on delete set null,
  topic text,
  message text not null check (char_length(message) between 1 and 600),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index mc_tip_requests_open on app_private.mc_tip_requests(created_at) where resolved_at is null;
create index mc_tip_requests_author on app_private.mc_tip_requests(account,sunday);
alter table app_private.mc_tips enable row level security;
alter table app_private.mc_tip_requests enable row level security;
revoke all on app_private.mc_tips,app_private.mc_tip_requests from public,anon,authenticated,service_role;

insert into app_private.mc_tips(items) values ($tips$[
  {"title": "예배 전 · 19번 마이크", "body": "별도 안내가 없으면 19번을 써 주세요. 미리 마이크 하단 스위치를 켜고 배터리가 절반 이하면 교체한 뒤 음향 테스트를 마쳐 주세요. 교체가 어려우면 찬양팀이나 예배운영팀에 물어보세요."},
  {"title": "시작 1분 전 · 무대에 오르기", "body": "타이머가 1분 남으면 찬양팀과 함께 무대에 올라 대기해 주세요. 오프닝 영상이 끝나고 조명이 켜지면 마이크를 켜고 바로 인사를 시작하세요."},
  {"title": "첫인사 · 성도들과 눈 맞추기", "body": "첫인사는 가급적 성도들과 눈을 맞추며 건네 주세요. 광고를 읽을 때도 틈틈이 고개를 들어 성도들을 바라봐 주세요."},
  {"title": "말하는 속도 · 천천히 또렷하게", "body": "발음이 뭉개지지 않도록 평소보다 조금 천천히 말해 주세요. 예배 전에 대본을 소리 내어 읽으며 연습해 보세요."},
  {"title": "광고 사이 · 3~5초 쉬기", "body": "성도들이 내용을 충분히 이해할 수 있도록 광고 하나를 마칠 때마다 3~5초 쉬어 주세요."}
]$tips$::jsonb);

create function public.worship_mc_tips(p_day date, p_action text default 'read', p_revision integer default null,
  p_items jsonb default null, p_index integer default null, p_message text default null, p_request uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.members;
  manager boolean;
  host boolean;
  guide app_private.mc_tips;
  item jsonb;
  v_topic text;
  request_id uuid;
  messages jsonb;
begin
  if p_day is distinct from app_private.duty_sunday() or auth.uid() is null then
    raise exception 'forbidden' using errcode='42501';
  end if;
  -- Serialize against weekly duty replacement before checking the session again.
  if p_action='request' then perform pg_advisory_xact_lock_shared(84002,1); end if;
  actor:=app_private.worship_assignment_actor();
  if actor.id is null then raise exception 'forbidden' using errcode='42501'; end if;
  manager:=actor.role in ('owner','admin');
  host:=exists(select from app_private.active_worship_duties(actor) d where d.day=p_day and d.task='script');
  if not (manager or host or actor.role='leader' or
    coalesce(public.my_individual_permissions(),'{}') && array['sermons','bulletin','publish','sheetSync','ministryLead']) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_action is null or p_action not in ('read','edit','request','resolve')
    or (p_action in ('edit','resolve') and not manager) or (p_action='request' and not host) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_action in ('edit','request') then
    select * into strict guide from app_private.mc_tips where singleton for update;
    if p_revision is distinct from guide.revision then raise exception 'changed' using errcode='40001'; end if;
  else
    select * into strict guide from app_private.mc_tips where singleton;
  end if;
  if p_action='edit' then
    if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 12 then
      raise exception 'invalid' using errcode='22023';
    end if;
    for item in select value from jsonb_array_elements(p_items) loop
      if jsonb_typeof(item) is distinct from 'object' or item-array['title','body']<>'{}'::jsonb
        or jsonb_typeof(item->'title') is distinct from 'string' or jsonb_typeof(item->'body') is distinct from 'string'
        or length(item->>'title')>60 or length(item->>'body')>500
        or item->>'title' !~ '[^[:space:]]' or item->>'body' !~ '[^[:space:]]' then
        raise exception 'invalid' using errcode='22023';
      end if;
    end loop;
    update app_private.mc_tips set items=p_items,revision=revision+1 where singleton returning * into guide;
    perform public.record_audit_log('worship.mc_tips.edit','mc_tips',null,null,jsonb_build_object('revision',guide.revision),'{}');
  elsif p_action='request' then
    if p_message is null or length(p_message)>600 or p_message !~ '[^[:space:]]'
      or (p_index is not null and (p_index<0 or p_index>=jsonb_array_length(guide.items))) then
      raise exception 'invalid' using errcode='22023';
    end if;
    v_topic:=guide.items->p_index->>'title';
    if exists(select from app_private.mc_tip_requests q where q.sunday=p_day and q.account=auth.uid()
      and q.member=actor.id and q.resolved_at is null and q.topic is not distinct from v_topic and q.message=btrim(p_message)) then
      raise exception 'duplicate' using errcode='23505';
    end if;
    insert into app_private.mc_tip_requests(sunday,member,account,topic,message)
      values(p_day,actor.id,auth.uid(),v_topic,btrim(p_message)) returning id into request_id;
    perform public.record_audit_log('worship.mc_tips.request','mc_tip_requests',request_id,null,null,'{}');
  elsif p_action='resolve' then
    update app_private.mc_tip_requests set resolved_at=now() where id=p_request and resolved_at is null;
    if not found then raise exception 'changed' using errcode='40001'; end if;
    perform public.record_audit_log('worship.mc_tips.resolve','mc_tip_requests',p_request,null,null,'{}');
  end if;
  if manager or host then
    select jsonb_agg(to_jsonb(t)) into messages from (
      select q.id,q.sunday,q.topic,q.message,q.resolved_at is not null as resolved,
        case when manager then m.name end as author
      from app_private.mc_tip_requests q left join public.members m on m.id=q.member
      where (manager and q.resolved_at is null) or (host and q.member=actor.id and q.account=auth.uid() and q.sunday=p_day)
      order by (q.resolved_at is null) desc,q.created_at desc limit 30
    ) t;
  end if;
  return jsonb_build_object('revision',guide.revision,'items',guide.items,'manager',manager,'host',host,
    'requests',coalesce(messages,'[]'::jsonb));
end $$;
revoke all on function public.worship_mc_tips(date,text,integer,jsonb,integer,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.worship_mc_tips(date,text,integer,jsonb,integer,text,uuid) to authenticated;
