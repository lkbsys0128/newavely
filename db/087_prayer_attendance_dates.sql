-- A date index only. Attendance management and sharing still use their own access checks.
create function public.prayer_attendance_dates(expected_account uuid, expected_member uuid, target_member uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account, expected_member);
  manager boolean := me.role in ('owner','admin');
begin
  if target_member is null then
    if manager is not true then return null; end if;
    return coalesce((select jsonb_agg(jsonb_build_object('date',p.event_date,'prayer',p.id) order by p.event_date desc)
      from public.prayer_meetings p
      where p.event_date <= (statement_timestamp() at time zone 'America/Los_Angeles')::date), '[]'::jsonb);
  end if;

  if manager is not true and target_member <> me.id then return null; end if;
  -- A recorded visit outlives the sharing window. It never grants access to the board.
  return coalesce((select jsonb_agg(jsonb_build_object('date',g.event_date,'selfReported',v.pending) order by g.event_date desc)
    from app_private.gatherings g
    join public.prayer_meetings p on p.id=g.prayer_id and p.event_date=g.event_date
    join (
      select session_id, bool_and(self_reported) as pending from (
        select session_id, self_reported from app_private.self_checkins
          where member=target_member and confirmed_at is not null and revoked_at is null
            and (manager or account=auth.uid())
        union all
        select session_id, false from app_private.prayer_attendance_unlinked
          where member_id=target_member and manager
      ) visits group by session_id
    ) v on v.session_id=g.id
    where not g.cancelled), '[]'::jsonb);
end; $$;

revoke all on function public.prayer_attendance_dates(uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.prayer_attendance_dates(uuid, uuid, uuid) to authenticated;
