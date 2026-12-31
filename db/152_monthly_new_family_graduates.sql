-- Newavely migration 152: 152_monthly_new_family_graduates.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 152';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 152) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 152';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 152) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 152';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 152';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '152_' or m.version = '152'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 152: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 152';
  end if;
end $newavely_once$;

-- The announcement list is independent of the applicant's course/conversion status.
create table app_private.new_family_graduation_months (
  month date primary key check (month between date '2000-01-01' and date '2099-12-01' and extract(day from month)=1),
  revision integer not null check (revision>0)
);
create table app_private.new_family_graduates (
  applicant_id uuid primary key references public.new_family_applicants(id) on delete cascade,
  month date not null references app_private.new_family_graduation_months(month) on delete cascade
);
create index new_family_graduates_month_idx on app_private.new_family_graduates(month);
alter table app_private.new_family_graduation_months enable row level security;
alter table app_private.new_family_graduates enable row level security;
revoke all on app_private.new_family_graduation_months,app_private.new_family_graduates from public,anon,authenticated,service_role;

create function app_private.can_manage_new_family_graduates()
returns boolean language plpgsql stable security definer set search_path='' as $$
declare actor public.members := app_private.worship_assignment_actor();
begin
  return coalesce(actor.id is not null and
    (actor.role in ('owner','admin','welcome') or 'newFamily'=any(public.my_individual_permissions())), false);
end $$;
revoke all on function app_private.can_manage_new_family_graduates() from public,anon,authenticated,service_role;

create function public.read_new_family_graduation_month(p_month date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not app_private.can_manage_new_family_graduates() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_month is null or p_month not between date '2000-01-01' and date '2099-12-01' or extract(day from p_month)<>1
    then raise exception 'invalid' using errcode='22023'; end if;
  return jsonb_build_object('month',to_char(p_month,'YYYY-MM'),
    'revision',coalesce((select revision from app_private.new_family_graduation_months where month=p_month),0),
    'ids',coalesce((select jsonb_agg(applicant_id order by applicant_id) from app_private.new_family_graduates where month=p_month),'[]'::jsonb),
    'elsewhere',coalesce((select jsonb_object_agg(applicant_id,to_char(month,'YYYY-MM')) from app_private.new_family_graduates where month<>p_month),'{}'::jsonb));
end $$;
revoke all on function public.read_new_family_graduation_month(date) from public,anon,authenticated,service_role;
grant execute on function public.read_new_family_graduation_month(date) to authenticated;

create function public.save_new_family_graduation_month(p_month date,p_expected integer,p_ids uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  current_revision integer;
  previous_ids uuid[];
  selected_ids uuid[];
begin
  if not app_private.can_manage_new_family_graduates() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_month is null or p_month not between date '2000-01-01' and date '2099-12-01' or extract(day from p_month)<>1
    or p_expected is null or p_expected<0 or p_ids is null or cardinality(p_ids)>100
    or exists(select from unnest(p_ids) id where id is null)
    or cardinality(p_ids)<>(select count(distinct id) from unnest(p_ids) id)
    then raise exception 'invalid' using errcode='22023'; end if;
  -- Serialize saves across months as each applicant can graduate only once.
  perform pg_advisory_xact_lock(84002,152);
  select revision into current_revision from app_private.new_family_graduation_months where month=p_month;
  if p_expected is distinct from coalesce(current_revision,0) then raise exception 'changed' using errcode='40001'; end if;
  if exists(select from unnest(p_ids) input(applicant_id) where not exists(select from public.new_family_applicants a where a.id=input.applicant_id))
    then raise exception 'invalid' using errcode='22023'; end if;
  if exists(select from app_private.new_family_graduates where applicant_id=any(p_ids) and month<>p_month)
    then raise exception 'already assigned' using errcode='23505'; end if;
  select coalesce(array_agg(applicant_id order by applicant_id),'{}') into previous_ids
    from app_private.new_family_graduates where month=p_month;
  select coalesce(array_agg(id order by id),'{}') into selected_ids from unnest(p_ids) id;
  if previous_ids=selected_ids then return public.read_new_family_graduation_month(p_month); end if;
  insert into app_private.new_family_graduation_months(month,revision) values(p_month,1)
    on conflict(month) do update set revision=coalesce(current_revision,0)+1;
  delete from app_private.new_family_graduates where month=p_month and not (applicant_id=any(selected_ids));
  insert into app_private.new_family_graduates(applicant_id,month)
    select id,p_month from unnest(selected_ids) id on conflict(applicant_id) do nothing;
  perform public.record_audit_log('new_family.graduation_month.save','new_family_graduates',null,
    jsonb_build_object('count',cardinality(previous_ids)),jsonb_build_object('count',cardinality(selected_ids)),
    jsonb_build_object('month',p_month,'revision',coalesce(current_revision,0)+1));
  return public.read_new_family_graduation_month(p_month);
end $$;
revoke all on function public.save_new_family_graduation_month(date,integer,uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.save_new_family_graduation_month(date,integer,uuid[]) to authenticated;

-- Only an editor of the selected, open announcement week may import. The result
-- contains names only, never applicant IDs, contact details, or unselected applicants.
create function public.read_announcement_graduates(p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  week jsonb := public.read_weekly_announcements(p_day);
  month_start date := date_trunc('month',p_day)::date;
begin
  if coalesce((week->>'editor')::boolean,false) is not true then raise exception 'forbidden' using errcode='42501'; end if;
  return jsonb_build_object('month',to_char(month_start,'YYYY-MM'),'names',
    coalesce((select jsonb_agg(btrim(regexp_replace(a.name,'[[:space:]]+',' ','g')) order by a.name,a.id)
      from app_private.new_family_graduates g join public.new_family_applicants a on a.id=g.applicant_id
      where g.month=month_start),'[]'::jsonb));
end $$;
revoke all on function public.read_announcement_graduates(date) from public,anon,authenticated,service_role;
grant execute on function public.read_announcement_graduates(date) to authenticated;
