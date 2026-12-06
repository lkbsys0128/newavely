-- Use the same lock as publication so deletion cannot race with a save.
create or replace function public.delete_bulletin(p_date date, p_version integer)
returns void language plpgsql security definer set search_path = public
as $$
declare prior public.bulletin%rowtype;
begin
  if not public.can_manage_bulletin() then
    raise exception using errcode = '42501', message = 'Only registered administrators can delete bulletins.';
  end if;
  if p_date is null or p_version is null or p_version < 1 then
    raise exception using errcode = '22023', message = 'Invalid bulletin input.';
  end if;
  perform pg_advisory_xact_lock(50050);
  select * into prior from public.bulletin where event_date = p_date for update;
  if not found or prior.version <> p_version then
    raise exception using errcode = '40001', message = 'Bulletin changed or already deleted.';
  end if;
  delete from public.bulletin where event_date = p_date;
  perform public.record_audit_log('bulletin.delete', 'bulletin', null, to_jsonb(prior), null);
  -- Keep Storage objects: another bulletin may reference the same asset.
end;
$$;
revoke all on function public.delete_bulletin(date, integer) from public, anon;
grant execute on function public.delete_bulletin(date, integer) to authenticated;
