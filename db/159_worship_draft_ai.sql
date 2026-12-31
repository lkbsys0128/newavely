-- Newavely migration 159: 159_worship_draft_ai.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 159';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 159) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 159';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 159) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 159';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 159';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '159_' or m.version = '159'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 159: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 159';
  end if;
end $newavely_once$;

-- Allow only an explicit, quota-limited AI request for the current saved draft.
-- Existing confirmed-only claim and all publication/roster permissions stay unchanged.
create function public.claim_worship_draft_edit(p_day date,p_source text,p_revision integer)
returns void language plpgsql security definer set search_path='' as $$
declare
  board jsonb;
  today date := (now() at time zone 'America/Los_Angeles')::date;
  edition app_private.announcement_weeks;
begin
  if auth.uid() is null or p_day is null or p_day not between today and today+6
    or extract(isodow from p_day)<>7 or p_source is null
    or p_revision is null or p_revision<0 then
    raise exception 'forbidden' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('worship-edit:'||auth.uid()::text,0));
  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  board:=public.worship_week(p_day);
  if board->>'editor' is distinct from 'true' or board->>'canImport' is distinct from 'true'
    or board#>>'{basis,script}' is null or board#>>'{materials,sheetPending}'='true'
    or p_source is distinct from ('draft:'||coalesce(board->>'sourceRevision','0')||':'||(board#>>'{basis,script}'))
    or coalesce(board#>>'{tasks,script,revision}','0') is distinct from p_revision::text
    or board->>'advertisementsConfirmed'='true' then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if board#>>'{materials,managedAds}'='true' then
    -- A pending managed edition has no approved digest; a revision must exist.
    select * into edition from app_private.announcement_weeks where sunday=p_day;
    if not found or edition.digest is not null or edition.revision<1
      or coalesce(board->>'sourceRevision','0')='0'
      or ('read'=any(app_private.announcement_permissions(app_private.worship_assignment_actor()))) is not true then
      raise exception 'forbidden' using errcode='42501';
    end if;
  elsif board#>>'{materials,digest}' is null or board#>>'{materials,sheetError}'='true'
      or (board#>>'{tasks,ads,state}'='done' and board#>>'{tasks,ads,basis}'=board#>>'{materials,digest}') then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if (select count(*) from public.audit_logs where action='worship.ai.request'
    and actor_auth_user_id=auth.uid() and created_at>now()-interval '1 hour')>=12 then
    raise exception 'rate_limit';
  end if;
  perform public.record_audit_log('worship.ai.request','worship_tasks',null,null,null,
    jsonb_build_object('sunday',p_day,'stage','draft'));
end $$;
revoke all on function public.claim_worship_draft_edit(date,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.claim_worship_draft_edit(date,text,integer) to authenticated;
