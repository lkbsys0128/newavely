-- Test database only. No existing identities, publications or roster data are used.
begin;
do $qa$
declare
  admin_uid uuid:=gen_random_uuid();
  admin_id uuid:=gen_random_uuid();
  u uuid[]:=array[gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid()];
  m uuid[]:=array[gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid()];
  tasks text[]:=array['attendanceCheck','attendanceManage','newFamily','linkManage'];
  ticket uuid;
  day date:=date '2098-04-13';
  events uuid[];
  applicant uuid;
  stamp timestamptz;
  converted uuid;
  link uuid;
  note_count int;
begin
  if exists(select from public.attendance_events where event_date=day)
    or exists(select from public.attendance_extra_counts where event_date=day) then raise exception 'fixture date occupied'; end if;
  insert into auth.users(id) values(admin_uid);
  insert into public.members(id,auth_user_id,name,role,status) values(admin_id,admin_uid,'Ministry QA admin','admin','active');
  for i in 1..4 loop
    insert into auth.users(id) values(u[i]);
    insert into public.members(id,auth_user_id,name,role,status) values(m[i],u[i],'Ministry QA '||i,'member','care');
  end loop;
  set local role authenticated;
  for i in 1..4 loop
    perform set_config('request.jwt.claim.sub',u[i]::text,true);
    perform public.manage_individual_permission('request',m[i],tasks[i],'member',null,'QA');
    select (entry->>'id')::uuid into strict ticket from jsonb_array_elements(public.individual_permission_overview()) entry
      where entry->>'capability'=tasks[i];
    perform set_config('request.jwt.claim.sub',admin_uid::text,true);
    perform public.manage_individual_permission('approve',m[i],tasks[i],'member',ticket);
    perform set_config('request.jwt.claim.sub',u[i]::text,true);
    if public.my_individual_permissions() is distinct from array[tasks[i]] or public.current_member_role()<>'member'
      then raise exception 'not isolated'; end if;
  end loop;

  perform set_config('request.jwt.claim.sub',u[2]::text,true);
  perform public.ensure_attendance_events(day,array['주일 예배','순모임'],false);
  select array_agg(id) into events from public.attendance_events where event_date=day;
  if cardinality(events) is distinct from 2 then raise exception 'events'; end if;
  insert into public.attendance_extra_counts(event_date,visitor_count,new_family_count,updated_by_member_id)
    values(day,2,1,m[2]) on conflict(event_date) do update set visitor_count=excluded.visitor_count;
  update public.attendance_extra_counts set visitor_count=3 where event_date=day;
  if not found then raise exception 'extra write'; end if;

  perform set_config('request.jwt.claim.sub',u[1]::text,true);
  perform public.set_delegated_attendance(m[4],events,true);
  perform public.set_delegated_attendance(m[4],events,null,'QA note',day,day);
  perform public.set_delegated_attendance(m[4],array[events[1]],false);
  select count(*) into note_count from public.delegated_attendance_notes(events[1]) where member_id=m[4] and note='QA note';
  if note_count<>2 then raise exception 'notes'; end if;
  if exists(select from public.attendance_extra_counts where event_date=day) then raise exception 'unexpected extras'; end if;

  perform set_config('request.jwt.claim.sub',u[3]::text,true);
  insert into public.new_family_applicants(source_key,source_row_number,name,source_data)
    values('qa-'||m[3],1,'Ministry QA conversion','{}') on conflict(source_key) do update set name=excluded.name
    returning id into strict applicant;
  update public.new_family_applicants set expected_group='assigned',memo='QA' where id=applicant returning updated_at into strict stamp;
  converted:=public.convert_new_family_applicant(applicant,null,stamp,null,null,'{"gender":"test"}');
  if not exists(select from public.new_family_applicants where id=applicant and converted_member_id=converted and status='completed')
    then raise exception 'conversion'; end if;

  perform set_config('request.jwt.claim.sub',u[4]::text,true);
  if exists(select from public.new_family_applicants where id=applicant) then raise exception 'unexpected applicants'; end if;
  if exists(select from public.delegated_attendance_notes(events[1])) then raise exception 'unexpected notes'; end if;
  insert into public.important_links(title,url,created_by_member_id) values('Ministry QA','https://example.org/'||m[4],m[4]) returning id into strict link;
  delete from public.important_links where id=link;
  if not found then raise exception 'link removal'; end if;

  perform set_config('request.jwt.claim.sub',admin_uid::text,true);
  perform public.manage_individual_permission('revoke',m[4],tasks[4],'member',ticket);
  perform set_config('request.jwt.claim.sub',u[4]::text,true);
  if cardinality(public.my_individual_permissions())<>0 then raise exception 'revoke'; end if;
  reset role;
  if not exists(select from public.members where id=converted and role='member' and status='new' and auth_user_id is null)
    then raise exception 'unexpected membership'; end if;
  if (select count(*) from public.attendance_records where member_id=m[4] and event_id=any(events) and status='excused')<>2
    then raise exception 'attendance status'; end if;
  if (select count(*) from public.audit_logs where (actor_member_id=any(m) or actor_member_id=admin_id)
    and action like 'permission.individual.%')<>9 then raise exception 'missing audit'; end if;
end $qa$;
select 'passed' as ministry_tasks;
rollback;
