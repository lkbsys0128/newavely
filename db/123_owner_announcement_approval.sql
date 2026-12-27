-- Extend weekly approval only. The date, revision and opening row checks
-- stay in manage_weekly_announcements. Pastoral records remain separate.
create or replace function app_private.announcement_permissions(actor public.members)
returns text[] language sql stable security definer set search_path='' as $$
  with grants as (select coalesce(public.my_individual_permissions(),'{}') as keys)
  select case when actor.id is null then '{}'::text[] else array_remove(array[
    case when actor.role='owner' or 'pastoral'=any(keys) then 'approve' end,
    case when actor.role in ('owner','admin') or keys && array['pastoral','ministryLead'] then 'edit' end,
    case when actor.role in ('owner','admin','leader') or keys && array['pastoral','ministryLead']
      or exists(select from app_private.worship_team_assignments a where a.member_id=actor.id and a.team='service')
      then 'read' end
  ],null) end from grants;
$$;
revoke all on function app_private.announcement_permissions(public.members) from public,anon,authenticated,service_role;
