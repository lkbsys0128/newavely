-- Newavely migration 147: 147_worship_cue_assignee.sql
do $newavely_once$
begin
  if pg_catalog.current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'NEWAVELY_MIGRATION_ISOLATION 147';
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1314348374, 147) then
    raise exception 'NEWAVELY_MIGRATION_BUSY 147';
  end if;
  if pg_catalog.to_regclass('role_lab_sync.applied') is not null then
    if exists (select from role_lab_sync.applied a where a.version = 147) then
      raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 147';
    end if;
  end if;
  if pg_catalog.row_security_active('supabase_migrations.schema_migrations'::regclass) then
    raise exception 'NEWAVELY_MIGRATION_HISTORY_RESTRICTED 147';
  end if;
  if exists (
    select from supabase_migrations.schema_migrations m
    where pg_catalog.left(m.name, 4) = '147_' or m.version = '147'
      or exists (select from pg_catalog.unnest(m.statements) s(body)
        where pg_catalog.strpos(s.body, '-- Newavely migration 147: ') > 0)
  ) then
    raise exception 'NEWAVELY_MIGRATION_ALREADY_APPLIED 147';
  end if;
end $newavely_once$;

-- Optional display assignments only. Week access and editing use the existing RPCs.
create or replace function app_private.valid_worship_cue_layout(p_layout jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
declare
  item jsonb;
  item_id text;
  seen text[] := array[]::text[];
  field record;
begin
  if jsonb_typeof(p_layout) is distinct from 'array' then return false; end if;
  if jsonb_array_length(p_layout)>32 then return false; end if;
  for item in select value from jsonb_array_elements(p_layout) loop
    if jsonb_typeof(item)='string' then
      item_id:=item#>>'{}';
      if item_id not in ('cuePrepare','cueVideo','cueWelcome','cueAnnouncements','cuePraise','cuePrayer',
          'cueReading','cueSermon','cueResponse','cueBlessing','cueSending','cueEnd','cueAfter') then return false; end if;
    elsif jsonb_typeof(item)='object' then
      item_id:=item->>'id';
      if item - array['id','title','seconds','mic','screen','note','assignee'] <> '{}'::jsonb
        or jsonb_typeof(item->'id') is distinct from 'string'
        or item_id !~ '^custom-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        or jsonb_typeof(item->'title') is distinct from 'string'
        or char_length(btrim(item->>'title'))=0 or char_length(item->>'title')>100 then return false; end if;
      for field in select key,value from jsonb_each(item-array['id','title']) loop
        if not (case field.key
          when 'assignee' then jsonb_typeof(field.value)='string' and (
            (field.value#>>'{}') in ('role:host','role:music','role:prayer','role:reader','role:speaker','role:blessing','role:service')
            or (left(field.value#>>'{}',7)='person:' and char_length(field.value#>>'{}') between 8 and 67
              and substr(field.value#>>'{}',8) ~ '[^[:space:]]' and (field.value#>>'{}') !~ '[[:cntrl:]]'))
          when 'seconds' then case
            when jsonb_typeof(field.value)='number' and field.value::text ~ '^[0-9]{1,4}$'
            then field.value::text::integer<=3600 else false end
          when 'mic' then jsonb_typeof(field.value)='string' and char_length(field.value#>>'{}') between 1 and 80
          when 'screen' then jsonb_typeof(field.value)='string' and char_length(field.value#>>'{}') between 1 and 120
          when 'note' then jsonb_typeof(field.value)='string' and char_length(field.value#>>'{}') between 1 and 500
          else false end) then return false; end if;
      end loop;
    else
      return false;
    end if;
    if item_id=any(seen) then return false; end if;
    seen:=array_append(seen,item_id);
  end loop;
  return true;
end $$;
revoke all on function app_private.valid_worship_cue_layout(jsonb) from public,anon,authenticated,service_role;
