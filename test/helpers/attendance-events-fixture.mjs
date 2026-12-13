export const actorId = "00000000-0000-4000-8000-000000000001";
export const attendanceEventsFixture = `
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('test.uid',true),'')::uuid $$;
grant usage on schema auth to authenticated, service_role;
create table members(id uuid primary key, auth_user_id uuid, role text, status text);
create table deleted_auth_users(auth_user_id uuid primary key);
create table attendance_events(id uuid primary key default gen_random_uuid(), event_date date not null,
  title text not null, created_by_member_id uuid references members(id), created_at timestamptz default now());
create index attendance_events_date_title_idx on attendance_events(event_date,title);
create table audit_logs(action text, target_table text, target_id uuid, after_data jsonb, metadata jsonb);
create function current_member_role() returns text language sql stable security definer set search_path=public as $$
  select role from members where auth_user_id=auth.uid() and status in ('active','care') $$;
alter table attendance_events enable row level security;
create policy read_events on attendance_events for select to authenticated using (current_member_role() is not null);
create policy write_events on attendance_events for all to authenticated
  using (current_member_role() in ('owner','admin','leader','staff'))
  with check (current_member_role() in ('owner','admin','leader','staff'));
alter table audit_logs enable row level security;
create function record_audit_log(text,text,uuid,jsonb,jsonb,jsonb) returns uuid
  language plpgsql security definer set search_path=public as $$ begin
  insert into audit_logs values($1,$2,$3,$5,$6); return $3; end; $$;
create function test_reject_audit() returns trigger language plpgsql as $$ begin
  if current_setting('test.fail_audit',true)='yes'
    and new.after_data->>'title'='순모임' then raise exception 'synthetic audit failure'; end if;
  return new; end; $$;
create trigger test_audit_failure before insert on audit_logs for each row execute function test_reject_audit();
grant select on members,deleted_auth_users to authenticated;
grant select,insert on attendance_events to authenticated;
grant all on all tables in schema public to service_role;
insert into members values('${actorId}','${actorId}','admin','active');
`;
