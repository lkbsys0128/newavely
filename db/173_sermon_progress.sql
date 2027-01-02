-- Newavely migration 173: 173_sermon_progress.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 173';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 173) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 173';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 173) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 173';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 173';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '173_' or m.version = '173'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 173: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 173';
  end if;
end $newavely_once$;

-- Match worshipTaskProgress using this Sunday’s existing, private readiness flag.
create or replace function public.read_shared_worship_dashboard()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  day date:=app_private.duty_sunday();
  w jsonb:=app_private.worship_week_for_viewer(day,p_team=>'shared');
  confirmed boolean:=coalesce((w->>'advertisementsConfirmed')::boolean,
    w#>>'{materials,digest}' is not null and not coalesce((w#>>'{materials,sheetError}')::boolean,false)
    and w#>>'{tasks,ads,state}'='done' and w#>>'{tasks,ads,basis}'=w#>>'{materials,digest}',false);
  progress jsonb;
begin
  select jsonb_object_agg(k,case
    when k='sermon' and w->>'sermon'='ready' then 'done'
    when k='ads' then case when confirmed then 'done' else 'review' end
    when k='music' then case when w#>>'{tasks,music,basis}' ~ '^native-music:[1-9][0-9]*$'
      then coalesce(w#>>'{tasks,music,state}','todo') else 'todo' end
    when k='bulletin' then case w->>'bulletin' when 'published' then 'done' when 'draft' then 'review' else 'todo' end
    when w#>>array['tasks',k,'state']='done' and (
      w#>>array['tasks',k,'basis'] is distinct from w#>>array['basis',k]
      or (k='script' and w#>>'{materials,digest}' is not null and not confirmed)
      or (k in ('sermonSlides','adSlides') and (
        coalesce((w#>>'{materials,driveError}')::boolean,false)
        or w#>>array['materials',case when k='sermonSlides' then 'sermonZip' else 'adsZip' end] is null
        or (k='adSlides' and not confirmed)))) then 'review'
    else coalesce(w#>>array['tasks',k,'state'],'todo') end)
  into progress from unnest(array['sermon','music','ads','sermonSlides','adSlides','bulletin','script']) k;
  return jsonb_build_object('day',day,'progress',progress);
end $$;
revoke all on function public.read_shared_worship_dashboard() from public,anon,authenticated,service_role;
grant execute on function public.read_shared_worship_dashboard() to authenticated;
