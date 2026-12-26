-- Apply after 106. Retain the conversion RPC and its existing permissions.
create or replace function public.convert_new_family_applicant(
  p_applicant_id uuid, p_group_id uuid, p_updated_at timestamptz, p_address text, p_baptism text, p_fields jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  prior public.new_family_applicants%rowtype;
  saved public.new_family_applicants%rowtype;
  member uuid;
  fields jsonb;
  roster_status public.member_status := case when p_group_id is null then 'new' else 'active' end;
begin
  if not coalesce(public.is_registered_member(),false)
    or exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
    or not (coalesce(public.current_member_role() in ('owner','admin','welcome'),false)
      or 'newFamily'=any(public.my_individual_permissions())) then raise exception 'access_denied'; end if;
  select * into prior from public.new_family_applicants where id=p_applicant_id for update;
  if not found or prior.converted_member_id is not null or prior.updated_at is distinct from p_updated_at
    then raise exception 'stale_application'; end if;
  select coalesce(jsonb_object_agg(key,value),'{}') into fields from jsonb_each(p_fields)
  where key in ('source','expected_group','gender','birthdate','age','new_family_assignee',
    'new_family_week_2_attendance_date','new_family_week_3_attendance_date','new_family_completion_due_date',
    'new_family_first_visit_date','new_family_visit_purpose','new_family_visit_path','new_family_referrer_name',
    'new_family_preferred_language','new_family_privacy_consent','new_family_ride_needed')
    and jsonb_typeof(value) in ('string','number','null');
  insert into public.members(name,email,phone,group_id,role,status,address,baptism_status,care_notes,custom_fields)
    values(prior.name,coalesce(nullif(prior.email,''),'new-family-'||prior.id||'@placeholder.local'),
      coalesce(nullif(prior.phone,''),'미입력'),p_group_id,'member',roster_status,p_address,p_baptism,
      coalesce(nullif(prior.memo,''),'새가족 신청에서 멤버로 등록됨'),
      fields || jsonb_build_object('new_family_applicant_id',prior.id,'group_interest',prior.group_interest))
    returning id into member;
  update public.new_family_applicants set status='completed',converted_member_id=member,converted_at=now(),updated_at=now()
    where id=prior.id returning * into saved;
  perform public.record_audit_log('new_family.convert_to_member','new_family_applicants',prior.id,
    to_jsonb(prior),to_jsonb(saved),jsonb_build_object('memberId',member,'memberStatus',roster_status));
  return member;
end $$;

create index if not exists new_family_applicants_converted_member_idx
on public.new_family_applicants (converted_member_id)
where converted_member_id is not null;

-- When the group is assigned later, verify the completed conversion before activating.
create function app_private.activate_graduated_newcomer_on_group_assignment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.new_family_applicants a
    where a.converted_member_id = old.id and a.status = 'completed' and a.converted_at is not null
  ) then
    new.status := 'active';
    insert into public.audit_logs (actor_member_id, actor_auth_user_id, action, target_table, target_id, before_data, after_data, metadata)
    values (public.current_member_id(), auth.uid(), 'member.update', 'members', old.id,
      jsonb_build_object('name', old.name, 'status', old.status, 'group_id', old.group_id),
      jsonb_build_object('name', new.name, 'status', new.status, 'group_id', new.group_id),
      jsonb_build_object('source', 'graduate_group_assignment'));
  end if;
  return new;
end $$;
revoke all on function app_private.activate_graduated_newcomer_on_group_assignment() from public, anon, authenticated, service_role;

create trigger activate_graduated_newcomer_on_group_assignment
before update of group_id on public.members
for each row when (
  old.group_id is null and new.group_id is not null
  and old.status = 'new' and new.status = 'new' and old.role = 'member' and new.role = 'member'
)
execute function app_private.activate_graduated_newcomer_on_group_assignment();
