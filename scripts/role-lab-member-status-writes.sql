-- Standalone Role Lab setup only. Never replay as a shared app migration.
do $lab$
begin
  if to_regclass('role_lab_sync.applied') is null
     or to_regprocedure('public.role_lab_read_identity(uuid)') is null
     or not exists (select from public.members where custom_fields->>'role_lab' = 'true') then
    raise exception 'Expected a provisioned Role Lab';
  end if;

  -- Refuse to enable upsert if registration or ownership checks have drifted.
  if not (select relrowsecurity from pg_class where oid = 'public.member_status_messages'::regclass)
     or not (
       select count(*) = 3 and bool_and(roles = array['authenticated']::name[])
         and count(*) filter (where cmd = 'ALL' and permissive = 'RESTRICTIVE'
           and qual = 'is_registered_member()' and with_check = qual) = 1
         and count(*) filter (where cmd = 'INSERT' and permissive = 'PERMISSIVE'
           and with_check = '(member_id = current_member_id())') = 1
         and count(*) filter (where cmd = 'UPDATE' and permissive = 'PERMISSIVE'
           and qual = '(member_id = current_member_id())' and with_check = qual) = 1
       from pg_policies
       where schemaname = 'public' and tablename = 'member_status_messages'
         and cmd in ('ALL', 'INSERT', 'UPDATE')
     ) then
    raise exception 'Expected registered-member and self-only status policies';
  end if;

  grant insert, update on public.member_status_messages to authenticated;
end
$lab$;
