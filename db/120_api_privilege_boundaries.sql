-- Reduce legacy Supabase grants. Never grant production writes to restricted lab fixtures.
-- Keep server-only activity: stats, leader attendance, newcomer sync, audit and explicit RPCs.
do $tables$
declare
  target text;
begin
  foreach target in array array[
    'admin_feedback_messages','attendance_events','attendance_extra_counts','attendance_records',
    'audit_logs','bulletin','bulletin_generation_runs','bulletin_prayer_roster','calendar_events',
    'care_followups','deleted_auth_users','groups','important_links','individual_permissions',
    'member_custom_field_definitions','member_link_requests','member_status_messages','members',
    'new_family_applicants','permission_requests','prayer_api_usage','prayer_generation_requests',
    'prayer_meetings','prayer_search_limits','prayer_templates','seasonal_settings',
    'sermon_material_revisions','sermon_materials'
  ] loop
    if not exists (select from pg_catalog.pg_class
      where oid = format('public.%I',target)::regclass and relkind='r' and relrowsecurity) then
      raise exception 'Expected RLS table: %', target;
    end if;
    execute format('revoke all on public.%I from public, anon', target);
    execute format('revoke truncate, references, trigger, maintain on public.%I from authenticated, service_role',target);
    if target not in ('members','groups','attendance_events','attendance_extra_counts',
                      'attendance_records','new_family_applicants','audit_logs') then
      execute format('revoke all on public.%I from service_role',target);
    end if;
  end loop;

  -- 015 reporting views are optional, not application endpoints. Preserve them for SQL reports.
  foreach target in array array['attendance_event_group_summary','attendance_member_yearly_summary',
                                'attendance_monthly_summary'] loop
    if to_regclass('public.'||target) is not null then
      execute format('revoke all on public.%I from public,anon,authenticated,service_role',target);
    end if;
  end loop;
end $tables$;

revoke insert,update,delete on public.members,public.groups,public.attendance_events,
  public.attendance_extra_counts from service_role;
revoke delete on public.attendance_records,public.new_family_applicants from service_role;
revoke select,update,delete on public.audit_logs from service_role;

-- Keep restore-request columns, existing role-lab limitations and RLS-checked UI writes.
revoke insert,update,delete on public.audit_logs from authenticated;
revoke delete on public.admin_feedback_messages,public.attendance_records,public.attendance_extra_counts,
  public.care_followups,public.member_custom_field_definitions,public.member_link_requests,
  public.new_family_applicants from authenticated;
revoke update on public.important_links,public.attendance_events from authenticated;
revoke insert,update on public.calendar_events from authenticated;
grant insert(event_date,title,description,event_type,created_by_member_id),
  update(event_date,title,description,event_type,updated_at) on public.calendar_events to authenticated;

-- Explicit signatures only: no wildcard revocation of anonymous or server endpoints.
revoke execute on function
  public.bulk_assign_group_members(uuid, uuid, uuid[]),
  public.can_manage_bulletin(),
  public.delete_prayer_template(uuid, integer),
  public.get_public_dashboard_groups(),
  public.get_public_dashboard_members(),
  public.get_public_permission_role_counts(),
  public.is_registered_member(),
  public.record_audit_log(text, text, uuid, jsonb, jsonb, jsonb),
  public.save_seasonal_setting(text, integer)
from public, anon, service_role;
revoke execute on function
  public.bulletin_prayer_roster_settings(integer, date, text[]),
  public.cancel_prayer_generation_request(uuid),
  public.checkpoint_prayer_resource_review(uuid, text, text, jsonb),
  public.claim_bulletin_generation(uuid, text, jsonb),
  public.claim_prayer_generation_poll(uuid, text),
  public.claim_prayer_response_result(uuid, text),
  public.claim_prayer_source_search(),
  public.commit_prayer_research_step(uuid, text, text, text),
  public.complete_prayer_generation_request(uuid, text, jsonb, jsonb),
  public.convert_new_family_applicant(uuid, uuid, timestamp with time zone, text, text, jsonb),
  public.create_prayer_generation_request(uuid, jsonb, text),
  public.delegated_attendance_notes(uuid),
  public.delete_bulletin(date, integer),
  public.expire_prayer_generation_requests(uuid),
  public.fail_prayer_generation_dispatch(uuid, text),
  public.finish_bulletin_generation(uuid, text, jsonb, jsonb),
  public.get_bulletin_history(),
  public.get_community_notes(),
  public.get_latest_prayer_meeting(),
  public.get_member_profile_directory(),
  public.get_prayer_api_usage(),
  public.get_prayer_generation_request(uuid),
  public.get_prayer_generation_task(uuid, text),
  public.get_prayer_resource_research(uuid, text),
  public.get_public_bulletin(),
  public.get_public_important_links(),
  public.get_seasonal_setting(),
  public.get_unregistered_accounts(),
  public.is_public_bulletin_asset(text),
  public.is_saved_bulletin_image(text),
  public.list_prayer_generation_requests(),
  public.lock_prayer_generation_callback(uuid, text),
  public.manage_permission_request(text, uuid, public.member_role, public.member_role, uuid, text, text),
  public.mark_prayer_generation_dispatched(uuid, text, text, text),
  public.mark_prayer_response_dispatched(uuid, text, text),
  public.prayer_generation_public(public.prayer_generation_requests),
  public.publish_bulletin(text, date, text, integer),
  public.record_prayer_api_usage(uuid, text, jsonb),
  public.report_prayer_generation_status(uuid, text, text, text),
  public.request_account_registration(text, uuid),
  public.require_prayer_generation_member(),
  public.reserve_prayer_research_step(uuid, text, text),
  public.reserve_prayer_resource_retry(uuid, text, text, jsonb),
  public.reserve_prayer_response_dispatch(uuid, text),
  public.save_my_member_avatar(jsonb, jsonb),
  public.save_prayer_generation_draft(uuid, text, jsonb),
  public.save_prayer_meeting(uuid, integer, date, jsonb),
  public.save_prayer_template(uuid, integer, text, jsonb),
  public.save_sermon_material(uuid, integer, text, jsonb),
  public.save_web_bulletin(text, date, jsonb, integer, boolean),
  public.set_delegated_attendance(uuid, uuid[], boolean, text, date, date),
  public.set_member_attendance(uuid, uuid[], boolean),
  public.valid_prayer_generation_result(jsonb, jsonb, jsonb)
from service_role;
