-- 037 added a second copy on some installs. Only remove a verified duplicate.
do $attendance$
declare
  kept pg_catalog.pg_policies%rowtype;
  extra pg_catalog.pg_policies%rowtype;
begin
  select * into strict kept from pg_catalog.pg_policies
    where schemaname='public' and tablename='attendance_records'
      and policyname='admins and leaders can manage attendance records';
  if kept.cmd <> 'ALL' or kept.permissive <> 'PERMISSIVE'
    or kept.roles is distinct from array['authenticated']::name[]
    or kept.qual is distinct from 'can_manage_attendance()'
    or kept.with_check is distinct from kept.qual then
    raise exception 'Unexpected attendance management boundary';
  end if;
  select * into extra from pg_catalog.pg_policies
    where schemaname='public' and tablename='attendance_records'
      and policyname='authorized users can manage attendance records';
  if found then
    if (to_jsonb(extra)-'policyname') is distinct from (to_jsonb(kept)-'policyname') then
      raise exception 'Conflicting attendance management policies';
    end if;
    drop policy "authorized users can manage attendance records" on public.attendance_records;
  end if;
  if not exists (select from pg_catalog.pg_policies where schemaname='public'
    and tablename='attendance_records' and policyname='authorized users can read attendance records'
    and cmd='SELECT' and permissive='PERMISSIVE' and roles=array['authenticated']::name[]) then
    raise exception 'Unexpected attendance read boundary';
  end if;
  -- Welcome uses extra counts, not raw attendance. Preserve the separate manager policy.
  alter policy "authorized users can read attendance records" on public.attendance_records
    using (public.current_member_role() in ('owner','admin','leader','staff')
      or member_id in (select id from public.members where auth_user_id=auth.uid()));
end $attendance$;
