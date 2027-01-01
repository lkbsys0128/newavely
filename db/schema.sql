create type member_role as enum ('owner', 'admin', 'leader', 'staff', 'assistant', 'welcome', 'member');
create type member_status as enum ('active', 'new', 'care', 'inactive');
create type attendance_status as enum ('present', 'absent', 'excused');
create type care_followup_status as enum ('needed', 'contacted', 'prayer', 'resolved');

create table groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  leader_member_id uuid,
  target_size integer not null default 12,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table members (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  group_id uuid references groups(id) on delete set null,
  name text not null,
  email text unique,
  phone text,
  address text,
  baptism_status text,
  role member_role not null default 'member',
  status member_status not null default 'active',
  custom_fields jsonb not null default '{}',
  care_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table deleted_auth_users (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  deleted_member_id uuid,
  deleted_member_name text,
  deleted_member_email text,
  deleted_by_member_id uuid references members(id) on delete set null,
  reason text not null default 'member.permanent_delete',
  restore_requested_at timestamptz,
  restore_request_note text,
  created_at timestamptz not null default now()
);

alter table groups
  add constraint groups_leader_member_id_fkey
  foreign key (leader_member_id) references members(id) on delete set null;

create table attendance_events (
  id uuid primary key default gen_random_uuid(),
  event_date date not null,
  title text not null default '주일 예배',
  created_by_member_id uuid references members(id) on delete set null,
  created_at timestamptz not null default now()
);

create table calendar_events (
  id uuid primary key default gen_random_uuid(),
  event_date date not null,
  title text not null,
  description text,
  event_type text not null default 'event' check (event_type in ('event', 'meeting', 'notice')),
  created_by_member_id uuid references members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table attendance_records (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references attendance_events(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  status attendance_status not null default 'absent',
  note text,
  excuse_start_date date,
  excuse_end_date date,
  checked_by_member_id uuid references members(id) on delete set null,
  checked_at timestamptz,
  unique (event_id, member_id)
);

create table attendance_extra_counts (
  event_date date primary key,
  clergy_count integer not null default 0 check (clergy_count >= 0),
  team_leader_count integer not null default 0 check (team_leader_count >= 0),
  visitor_count integer not null default 0 check (visitor_count >= 0),
  new_family_count integer not null default 0 check (new_family_count >= 0),
  note text,
  updated_by_member_id uuid references members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table member_custom_field_definitions (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  label text not null,
  field_type text not null default 'text',
  is_sensitive boolean not null default false,
  created_at timestamptz not null default now()
);

create table care_followups (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  assigned_to_member_id uuid references members(id) on delete set null,
  status care_followup_status not null default 'needed',
  note text not null,
  created_by_member_id uuid references members(id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table member_link_requests (
  id uuid primary key default gen_random_uuid(),
  requester_member_id uuid not null references members(id) on delete cascade,
  target_member_id uuid references members(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by_member_id uuid references members(id) on delete set null,
  constraint member_link_requests_distinct_members check (target_member_id is null or requester_member_id <> target_member_id)
);

create table important_links (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  url text not null unique,
  icon_key text not null default 'default' check (icon_key in ('website', 'links', 'youtube', 'instagram', 'default')),
  display_order integer not null default 100,
  created_by_member_id uuid references members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table member_status_messages (
  member_id uuid primary key references members(id) on delete cascade,
  message text not null check (char_length(message) <= 80),
  updated_at timestamptz not null default now()
);

create table admin_feedback_messages (
  id uuid primary key default gen_random_uuid(),
  reporter_member_id uuid not null references members(id) on delete cascade,
  category text not null default 'other' check (category in ('feature', 'bug', 'question', 'other')),
  title text not null check (char_length(title) <= 80),
  message text not null check (char_length(message) <= 1000),
  status text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'closed')),
  admin_note text,
  resolved_by_member_id uuid references members(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table new_family_applicants (
  id uuid primary key default gen_random_uuid(),
  source_key text not null unique,
  source_row_number integer not null,
  submitted_at timestamptz,
  name text not null,
  email text,
  phone text,
  group_interest text,
  expected_group text,
  memo text,
  status text not null default 'new' check (status in ('new', 'contacted', 'week_1', 'week_2', 'week_3', 'completed', 'archived')),
  source_data jsonb not null default '{}'::jsonb,
  converted_member_id uuid references members(id) on delete set null,
  converted_at timestamptz,
  last_synced_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index members_group_idx on members(group_id);
create index members_role_idx on members(role);
create index members_auth_user_idx on members(auth_user_id);
create index deleted_auth_users_created_at_idx on deleted_auth_users(created_at desc);
create index deleted_auth_users_deleted_member_id_idx on deleted_auth_users(deleted_member_id);
create index attendance_records_event_idx on attendance_records(event_id);
create index attendance_records_member_idx on attendance_records(member_id);
create index calendar_events_event_date_idx on calendar_events(event_date, created_at);
create index attendance_extra_counts_updated_at_idx on attendance_extra_counts(updated_at desc);
create index care_followups_member_idx on care_followups(member_id);
create index care_followups_status_idx on care_followups(status);
create unique index member_link_requests_one_pending_per_requester_idx
on member_link_requests(requester_member_id)
where status = 'pending';
create index member_link_requests_target_idx on member_link_requests(target_member_id);
create index member_link_requests_status_idx on member_link_requests(status);
create index important_links_display_order_idx on important_links(display_order, created_at);
create index member_status_messages_updated_at_idx on member_status_messages(updated_at desc);
create index admin_feedback_messages_status_idx on admin_feedback_messages(status, created_at desc);
create index admin_feedback_messages_reporter_idx on admin_feedback_messages(reporter_member_id, created_at desc);
create index new_family_applicants_status_idx on new_family_applicants(status);
create index new_family_applicants_submitted_at_idx on new_family_applicants(submitted_at desc nulls last);

alter table groups enable row level security;
alter table members enable row level security;
alter table deleted_auth_users enable row level security;
alter table attendance_events enable row level security;
alter table calendar_events enable row level security;
alter table attendance_records enable row level security;
alter table attendance_extra_counts enable row level security;
alter table member_custom_field_definitions enable row level security;
alter table care_followups enable row level security;
alter table member_link_requests enable row level security;
alter table important_links enable row level security;
alter table member_status_messages enable row level security;
alter table admin_feedback_messages enable row level security;
alter table new_family_applicants enable row level security;

create or replace function current_member_role()
returns member_role
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select role from members where auth_user_id = auth.uid()),
    'member'::member_role
  );
$$;

create or replace function current_member_status()
returns member_status
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select status from members where auth_user_id = auth.uid()),
    'new'::member_status
  );
$$;

create or replace function current_member_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id
  from members
  where auth_user_id = auth.uid()
  limit 1;
$$;

create or replace function current_member_group_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select group_id
  from members
  where auth_user_id = auth.uid()
  limit 1;
$$;

create or replace function can_manage_members()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select current_member_role() in ('owner', 'admin', 'leader', 'staff');
$$;

create or replace function can_read_members()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select current_member_role() in ('owner', 'admin', 'leader', 'staff', 'assistant');
$$;

create or replace function can_manage_attendance()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select current_member_role() in ('owner', 'admin', 'leader', 'staff', 'assistant');
$$;

create or replace function can_manage_attendance_events()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select current_member_role() in ('owner', 'admin', 'leader', 'staff');
$$;

create policy "authenticated users can read groups"
on groups for select
to authenticated
using (true);

create policy "owners and admins can write groups"
on groups for all
to authenticated
using (current_member_role() in ('owner', 'admin'))
with check (current_member_role() in ('owner', 'admin'));

create policy "authenticated users can read allowed members"
on members for select
to authenticated
using (
  can_read_members()
  or auth_user_id = auth.uid()
  or (
    current_member_status() = 'new'
    and status <> 'inactive'
    and auth_user_id is null
  )
);

create policy "users can create their own pending member profile"
on members for insert
to authenticated
with check (
  auth_user_id = auth.uid()
  and role = 'member'
  and status = 'new'
);

create policy "admins and leaders can insert members"
on members for insert
to authenticated
with check (
  current_member_role() = 'owner'
  or (current_member_role() = 'admin' and role <> 'owner')
  or (current_member_role() = 'leader' and role in ('member', 'assistant'))
  or (current_member_role() = 'staff' and role in ('member', 'assistant'))
);

create policy "admins and leaders can update members"
on members for update
to authenticated
using (can_manage_members())
with check (
  current_member_role() = 'owner'
  or (current_member_role() = 'admin' and role <> 'owner')
  or (current_member_role() = 'leader' and role in ('member', 'assistant'))
  or (current_member_role() = 'staff' and role in ('member', 'assistant'))
);

create policy "users can update their own member profile"
on members for update
to authenticated
using (
  auth_user_id = auth.uid()
  and role = 'member'::member_role
)
with check (
  auth_user_id = auth.uid()
  and role = 'member'::member_role
  and status <> 'inactive'::member_status
  and group_id is not distinct from current_member_group_id()
);

create policy "authorized users can delete lower role members"
on members for delete
to authenticated
using (
  current_member_role() in ('owner', 'admin', 'leader', 'staff')
  and
  case current_member_role()
    when 'owner' then 5
    when 'admin' then 4
    when 'leader' then 3
    when 'staff' then 3
    when 'member' then 1
    else 0
  end >
  case role
    when 'owner' then 5
    when 'admin' then 4
    when 'leader' then 3
    when 'staff' then 3
    when 'member' then 1
    else 0
  end
);

create policy "deleted auth users can read own block"
on deleted_auth_users for select
to authenticated
using (auth_user_id = auth.uid() or current_member_role() in ('owner', 'admin'));

create policy "authorized users can create deleted auth blocks"
on deleted_auth_users for insert
to authenticated
with check (current_member_role() in ('owner', 'admin', 'leader', 'staff'));

create policy "owners and admins can remove deleted auth blocks"
on deleted_auth_users for delete
to authenticated
using (current_member_role() in ('owner', 'admin'));

create policy "deleted auth users can request restore"
on deleted_auth_users for update
to authenticated
using (auth_user_id = auth.uid())
with check (auth_user_id = auth.uid());

create policy "leaders can delete groups"
on groups for delete
to authenticated
using (current_member_role() in ('owner', 'admin', 'leader', 'staff'));

create policy "authenticated users can read attendance events"
on attendance_events for select
to authenticated
using (true);

create policy "admins and leaders can manage attendance events"
on attendance_events for all
to authenticated
using (can_manage_attendance_events())
with check (can_manage_attendance_events());

create policy "authenticated users can read calendar events"
on calendar_events for select
to authenticated
using (true);

create policy "owners and admins can insert calendar events"
on calendar_events for insert
to authenticated
with check (current_member_role() in ('owner', 'admin'));

create policy "owners and admins can update calendar events"
on calendar_events for update
to authenticated
using (current_member_role() in ('owner', 'admin'))
with check (current_member_role() in ('owner', 'admin'));

create policy "owners and admins can delete calendar events"
on calendar_events for delete
to authenticated
using (current_member_role() in ('owner', 'admin'));

create policy "authorized users can read attendance records"
on attendance_records for select
to authenticated
using (
  current_member_role() in ('owner', 'admin', 'leader', 'staff')
  or member_id in (select id from members where auth_user_id = auth.uid())
);

create policy "admins and leaders can manage attendance records"
on attendance_records for all
to authenticated
using (can_manage_attendance())
with check (can_manage_attendance());

create policy "owners admins and welcome can read attendance extra counts"
on attendance_extra_counts for select
to authenticated
using (current_member_role() in ('owner', 'admin', 'welcome'));

create policy "owners admins and welcome can manage attendance extra counts"
on attendance_extra_counts for all
to authenticated
using (current_member_role() in ('owner', 'admin', 'welcome'))
with check (current_member_role() in ('owner', 'admin', 'welcome'));

create policy "owners and admins can manage custom field definitions"
on member_custom_field_definitions for all
to authenticated
using (current_member_role() in ('owner', 'admin'))
with check (current_member_role() in ('owner', 'admin'));

create policy "admins and leaders can read custom field definitions"
on member_custom_field_definitions for select
to authenticated
using (current_member_role() in ('owner', 'admin', 'leader', 'staff'));

create policy "admins and leaders can read care followups"
on care_followups for select
to authenticated
using (can_manage_members());

create policy "admins and leaders can manage care followups"
on care_followups for all
to authenticated
using (can_manage_members())
with check (can_manage_members());

create policy "users can read their own link requests"
on member_link_requests for select
to authenticated
using (
  requester_member_id = current_member_id()
  or current_member_role() in ('owner', 'admin')
);

create policy "users can create their own link requests"
on member_link_requests for insert
to authenticated
with check (
  requester_member_id = current_member_id()
);

create policy "owners and admins can update link requests"
on member_link_requests for update
to authenticated
using (current_member_role() in ('owner', 'admin'))
with check (current_member_role() in ('owner', 'admin'));

create policy "authenticated users can read important links"
on important_links for select
to authenticated
using (true);

create policy "soonjang and above can create important links"
on important_links for insert
to authenticated
with check (current_member_role() in ('owner', 'admin', 'leader', 'staff'));

create policy "owners and admins can delete important links"
on important_links for delete
to authenticated
using (current_member_role() in ('owner', 'admin'));

create policy "authenticated users can read member status messages"
on member_status_messages for select
to authenticated
using (true);

create policy "users can create their own member status message"
on member_status_messages for insert
to authenticated
with check (member_id = current_member_id());

create policy "users can update their own member status message"
on member_status_messages for update
to authenticated
using (member_id = current_member_id())
with check (member_id = current_member_id());

create policy "users can delete their own member status message"
on member_status_messages for delete
to authenticated
using (member_id = current_member_id());

create policy "users can read own feedback messages"
on admin_feedback_messages for select
to authenticated
using (reporter_member_id = public.current_member_id() or public.current_member_role() in ('owner', 'admin'));

create policy "users can create own feedback messages"
on admin_feedback_messages for insert
to authenticated
with check (reporter_member_id = public.current_member_id());

create policy "owners and admins can update feedback messages"
on admin_feedback_messages for update
to authenticated
using (public.current_member_role() in ('owner', 'admin'))
with check (public.current_member_role() in ('owner', 'admin'));

create policy "owners admins and welcome can read new family applicants"
on new_family_applicants for select
to authenticated
using (public.current_member_role() in ('owner', 'admin', 'welcome'));

create policy "owners admins and welcome can create new family applicants"
on new_family_applicants for insert
to authenticated
with check (public.current_member_role() in ('owner', 'admin', 'welcome'));

create policy "owners admins and welcome can update new family applicants"
on new_family_applicants for update
to authenticated
using (public.current_member_role() in ('owner', 'admin', 'welcome'))
with check (public.current_member_role() in ('owner', 'admin', 'welcome'));

create or replace function get_public_dashboard_groups()
returns table (
  id uuid,
  name text,
  leader_member_id uuid,
  leader_name text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    g.id,
    g.name,
    g.leader_member_id,
    coalesce(l.name, '미배정') as leader_name
  from groups g
  left join members l on l.id = g.leader_member_id
  order by g.name;
$$;

create table if not exists audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_member_id uuid references members(id) on delete set null,
  actor_auth_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_table text not null,
  target_id uuid,
  before_data jsonb,
  after_data jsonb,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists audit_logs_actor_member_idx on audit_logs(actor_member_id);
create index if not exists audit_logs_target_idx on audit_logs(target_table, target_id);
create index if not exists audit_logs_created_at_idx on audit_logs(created_at desc);

alter table audit_logs enable row level security;

create policy "owners and admins can read audit logs"
on audit_logs for select
to authenticated
using (current_member_role() in ('owner', 'admin'));

create or replace function get_public_dashboard_members()
returns table (
  id uuid,
  name text,
  group_id uuid,
  group_name text,
  status member_status,
  custom_fields jsonb,
  is_merged_placeholder boolean,
  attendance_records jsonb
)
language sql
stable
security definer
set search_path = public
as $$
  select
    m.id,
    m.name,
    m.group_id,
    coalesce(g.name, '미배정') as group_name,
    m.status,
    jsonb_strip_nulls(
      jsonb_build_object(
        'english_name', m.custom_fields -> 'english_name',
        'gender', m.custom_fields -> 'gender',
        'birthdate', m.custom_fields -> 'birthdate',
        'age', m.custom_fields -> 'age',
        'job', m.custom_fields -> 'job',
        'test_account', m.custom_fields -> 'test_account',
        'community_leader_role', m.custom_fields -> 'community_leader_role',
        'ministries', m.custom_fields -> 'ministries',
        'ministry_1', m.custom_fields -> 'ministry_1',
        'ministry_2', m.custom_fields -> 'ministry_2'
      )
    ) as custom_fields,
    coalesce(m.email, '') ilike '%@merged.local' as is_merged_placeholder,
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'event_id', ar.event_id,
          'status', ar.status
        )
      ) filter (where ar.id is not null),
      '[]'::jsonb
    ) as attendance_records
  from members m
  left join groups g on g.id = m.group_id
  left join attendance_records ar on ar.member_id = m.id
  group by m.id, g.name
  order by m.name;
$$;

create or replace function get_public_permission_role_counts()
returns table (
  role member_role,
  member_count bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    m.role,
    count(*) as member_count
  from members m
  where m.status <> 'inactive'
    and coalesce(m.email, '') not ilike '%@merged.local'
    and coalesce((m.custom_fields ->> 'test_account')::boolean, false) = false
  group by m.role
  order by m.role;
$$;

revoke all on function get_public_dashboard_groups() from public;
revoke all on function get_public_dashboard_members() from public;
revoke all on function get_public_permission_role_counts() from public;
grant execute on function get_public_dashboard_groups() to authenticated;
grant execute on function get_public_dashboard_members() to authenticated;
grant execute on function get_public_permission_role_counts() to authenticated;

create or replace function public.bulk_assign_group_members(
  source_group_id uuid, target_group_id uuid, selected_member_ids uuid[]
) returns jsonb
language plpgsql security invoker set search_path = public
as $$
declare
  source_leader uuid;
  expected_count integer;
  changed_count integer;
  before_rows jsonb;
begin
  if current_member_role() not in ('owner', 'admin') or current_member_role() is null then
    raise exception '관리자만 순을 일괄 배정할 수 있습니다.';
  end if;
  expected_count := cardinality(selected_member_ids);
  if expected_count is null or expected_count < 1 or expected_count > 500
     or exists (select 1 from unnest(selected_member_ids) id where id is null)
     or expected_count <> (select count(distinct id) from unnest(selected_member_ids) id) then
    raise exception '이동할 멤버를 올바르게 선택해주세요.';
  end if;
  if source_group_id = target_group_id then
    raise exception '다른 순을 선택해주세요.';
  end if;
  -- Lock both groups in a stable order before validating and moving members.
  perform id from groups where id in (source_group_id, target_group_id) order by id for update;
  select leader_member_id into source_leader from groups where id = source_group_id;
  if not found then raise exception '원본 순을 찾을 수 없습니다.'; end if;
  if target_group_id is not null and not exists (select 1 from groups where id = target_group_id) then
    raise exception '대상 순을 찾을 수 없습니다.';
  end if;
  perform id from members where id = any(selected_member_ids) order by id for update;
  select jsonb_agg(jsonb_build_object('id', id, 'group_id', group_id))
    into before_rows from members
    where id = any(selected_member_ids) and (group_id = source_group_id or id = source_leader);
  if coalesce(jsonb_array_length(before_rows), 0) <> expected_count then
    raise exception '순 명단이 변경되었습니다. 다시 열어 확인해주세요.';
  end if;
  update members set group_id = target_group_id, updated_at = now()
    where id = any(selected_member_ids) and (group_id = source_group_id or id = source_leader);
  get diagnostics changed_count = row_count;
  if changed_count <> expected_count then
    raise exception '일부 멤버를 변경할 권한이 없습니다. 아무도 이동하지 않았습니다.';
  end if;
  if source_leader = any(selected_member_ids) then
    update groups set leader_member_id = null, updated_at = now() where id = source_group_id;
  end if;
  return jsonb_build_object('count', changed_count, 'before', before_rows, 'previous_leader_id', source_leader);
end;
$$;
revoke all on function public.bulk_assign_group_members(uuid, uuid, uuid[]) from public;
grant execute on function public.bulk_assign_group_members(uuid, uuid, uuid[]) to authenticated;

create table if not exists public.prayer_meetings (
  id uuid primary key default gen_random_uuid(),
  event_date date not null unique,
  entries jsonb not null check (jsonb_typeof(entries) = 'array' and jsonb_array_length(entries) between 1 and 100),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists prayer_meetings_created_idx on public.prayer_meetings(created_at desc, id desc);
alter table public.prayer_meetings enable row level security;
revoke all on public.prayer_meetings from anon, authenticated;
grant select on public.prayer_meetings to authenticated;
drop policy if exists "active members read prayer history" on public.prayer_meetings;
create policy "active members read prayer history" on public.prayer_meetings for select to authenticated
using (current_member_id() is not null and coalesce(current_member_status() in ('active', 'care'), false));

-- Anonymous callers cannot address a row or page through historical events.
create or replace function public.get_latest_prayer_meeting()
returns jsonb language sql stable security definer set search_path = public
as $$
  select jsonb_build_object('id', id, 'event_date', event_date, 'entries', entries,
    'version', version, 'created_at', created_at, 'updated_at', updated_at)
  from prayer_meetings order by event_date desc limit 1;
$$;
revoke all on function public.get_latest_prayer_meeting() from public;
grant execute on function public.get_latest_prayer_meeting() to anon, authenticated;

-- All writes go through version-checked, audited saves; no direct table writes.
create or replace function public.save_prayer_meeting(p_id uuid, p_version integer, p_event_date date, p_entries jsonb)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  prior prayer_meetings%rowtype;
  saved prayer_meetings%rowtype;
  entry jsonb;
begin
  if auth.uid() is null or current_member_id() is null or not coalesce(current_member_status() in ('active', 'care'), false) then
    raise exception '로그인한 활성 멤버만 수정할 수 있습니다.';
  end if;
  if p_event_date is null or p_version is null or p_version < 0 then
    raise exception '날짜와 버전을 확인해주세요.';
  end if;
  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then
    raise exception '올바른 순서를 입력해주세요.';
  end if;
  if jsonb_array_length(p_entries) not between 1 and 100 then
    raise exception '순서는 1개에서 100개까지 등록할 수 있습니다.';
  end if;
  for entry in select value from jsonb_array_elements(p_entries) loop
    if jsonb_typeof(entry) <> 'object' or jsonb_typeof(entry->'title') is distinct from 'string'
       or char_length(btrim(entry->>'title')) not between 1 and 120
       or jsonb_typeof(entry->'detail') is distinct from 'string' or char_length(entry->>'detail') > 500
       or (entry - 'title' - 'detail') <> '{}'::jsonb then
      raise exception '항목 이름과 상세 내용을 확인해주세요.';
    end if;
  end loop;
  if p_id is null then
    if p_version <> 0 then raise exception '새 기도회 버전이 올바르지 않습니다.'; end if;
    insert into prayer_meetings(event_date, entries) values(p_event_date, p_entries) returning * into saved;
  else
    select * into prior from prayer_meetings where id = p_id for update;
    if not found then raise exception '기도회를 찾을 수 없습니다.'; end if;
    if prior.version <> p_version then
      raise exception '다른 멤버가 먼저 수정했습니다. 작성 내용을 보관한 뒤 최신 순서를 다시 열어주세요.';
    end if;
    update prayer_meetings set event_date = p_event_date, entries = p_entries,
      version = version + 1, updated_at = now() where id = p_id returning * into saved;
  end if;
  perform record_audit_log(
    case when p_id is null then 'prayer.create' else 'prayer.update' end,
    'prayer_meetings', saved.id,
    case when p_id is null then null else to_jsonb(prior) end, to_jsonb(saved), '{}'::jsonb);
  return to_jsonb(saved);
exception when unique_violation then
  raise exception '해당 날짜의 기도회가 이미 있습니다. 기존 기도회를 수정해주세요.';
end;
$$;
revoke all on function public.save_prayer_meeting(uuid, integer, date, jsonb) from public;
grant execute on function public.save_prayer_meeting(uuid, integer, date, jsonb) to authenticated;


-- Apply after 044. Existing role/scope policies remain in effect (AND restrictions).
create or replace function public.is_registered_member()
returns boolean language sql stable security definer set search_path = public
as $$ select auth.uid() is not null and coalesce(current_member_status() in ('active', 'care'), false); $$;
revoke all on function public.is_registered_member() from public;
grant execute on function public.is_registered_member() to authenticated;

create or replace function public.current_member_role()
returns member_role language sql stable security definer set search_path = public
as $$ select role from members where auth_user_id = auth.uid() and status in ('active', 'care'); $$;

drop policy if exists "registration select boundary" on public.members;
create policy "registration select boundary" on public.members as restrictive for select to authenticated
using (is_registered_member() or auth_user_id = auth.uid());
drop policy if exists "registration update boundary" on public.members;
create policy "registration update boundary" on public.members as restrictive for update to authenticated
using (is_registered_member()) with check (is_registered_member());
drop policy if exists "registration delete boundary" on public.members;
create policy "registration delete boundary" on public.members as restrictive for delete to authenticated
using (is_registered_member());
drop policy if exists "registration insert boundary" on public.members;
create policy "registration insert boundary" on public.members as restrictive for insert to authenticated
with check (is_registered_member() or (auth_user_id = auth.uid() and role = 'member' and status = 'new' and group_id is null));

drop policy if exists "registration request boundary" on public.member_link_requests;
create policy "registration request boundary" on public.member_link_requests as restrictive for insert to authenticated
with check (is_registered_member() or (requester_member_id = current_member_id() and current_member_status() = 'new'
  and target_member_id is null and status = 'pending' and resolved_at is null));

do $$ declare target text; begin
  foreach target in array array['groups', 'attendance_events', 'attendance_records', 'attendance_extra_counts',
    'calendar_events', 'member_custom_field_definitions', 'care_followups', 'member_status_messages',
    'admin_feedback_messages', 'new_family_applicants', 'important_links', 'audit_logs'] loop
    if to_regclass('public.' || target) is not null then
      execute format('drop policy if exists "registration boundary" on public.%I', target);
      execute format('create policy "registration boundary" on public.%I as restrictive for all to authenticated using (public.is_registered_member()) with check (public.is_registered_member())', target);
    end if;
  end loop;
end $$;
create or replace function get_public_dashboard_groups()
returns table (
  id uuid,
  name text,
  leader_member_id uuid,
  leader_name text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    g.id,
    g.name,
    g.leader_member_id,
    coalesce(l.name, '미배정') as leader_name
  from groups g
  left join members l on l.id = g.leader_member_id
  where public.is_registered_member()
  order by g.name;
$$;

create or replace function get_public_dashboard_members()
returns table (
  id uuid,
  name text,
  group_id uuid,
  group_name text,
  status member_status,
  custom_fields jsonb,
  is_merged_placeholder boolean,
  attendance_records jsonb
)
language sql
stable
security definer
set search_path = public
as $$
  select
    m.id,
    m.name,
    m.group_id,
    coalesce(g.name, '미배정') as group_name,
    m.status,
    jsonb_strip_nulls(
      jsonb_build_object(
        'english_name', m.custom_fields -> 'english_name',
        'gender', m.custom_fields -> 'gender',
        'birthdate', m.custom_fields -> 'birthdate',
        'age', m.custom_fields -> 'age',
        'job', m.custom_fields -> 'job',
        'test_account', m.custom_fields -> 'test_account',
        'community_leader_role', m.custom_fields -> 'community_leader_role',
        'ministries', m.custom_fields -> 'ministries',
        'ministry_1', m.custom_fields -> 'ministry_1',
        'ministry_2', m.custom_fields -> 'ministry_2'
      )
    ) as custom_fields,
    coalesce(m.email, '') ilike '%@merged.local' as is_merged_placeholder,
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'event_id', ar.event_id,
          'status', ar.status
        )
      ) filter (where ar.id is not null),
      '[]'::jsonb
    ) as attendance_records
  from members m
  left join groups g on g.id = m.group_id
  left join attendance_records ar on ar.member_id = m.id
  where public.is_registered_member()
  group by m.id, g.name
  order by m.name;
$$;

create or replace function get_public_permission_role_counts()
returns table (
  role member_role,
  member_count bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    m.role,
    count(*) as member_count
  from members m
  where public.is_registered_member() and m.status <> 'inactive'
    and coalesce(m.email, '') not ilike '%@merged.local'
    and coalesce((m.custom_fields ->> 'test_account')::boolean, false) = false
  group by m.role
  order by m.role;
$$;

revoke all on function get_public_dashboard_groups() from public;
revoke all on function get_public_dashboard_members() from public;
revoke all on function get_public_permission_role_counts() from public;
grant execute on function get_public_dashboard_groups() to authenticated;
grant execute on function get_public_dashboard_members() to authenticated;
grant execute on function get_public_permission_role_counts() to authenticated;


create or replace function record_audit_log(
  p_action text,
  p_target_table text,
  p_target_id uuid,
  p_before_data jsonb default null,
  p_after_data jsonb default null,
  p_metadata jsonb default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  inserted_id uuid;
  actor_id uuid;
begin
  select id into actor_id
  from members
  where auth_user_id = auth.uid()
  limit 1;

  if auth.uid() is null or actor_id is null then
    raise exception 'Login required';
  end if;
  if not public.is_registered_member() and not (
    p_action = 'member_link_request.create' and p_target_table = 'member_link_requests'
    and exists (select 1 from member_link_requests where id = p_target_id
      and requester_member_id = actor_id and status = 'pending' and target_member_id is null)
  ) then raise exception 'Registration approval required'; end if;

  insert into audit_logs (
    actor_member_id,
    actor_auth_user_id,
    action,
    target_table,
    target_id,
    before_data,
    after_data,
    metadata
  )
  values (
    actor_id,
    auth.uid(),
    p_action,
    p_target_table,
    p_target_id,
    p_before_data,
    p_after_data,
    coalesce(p_metadata, '{}'::jsonb)
  )
  returning id into inserted_id;

  return inserted_id;
end;
$$;

grant execute on function record_audit_log(text, text, uuid, jsonb, jsonb, jsonb) to authenticated;


revoke all on function record_audit_log(text, text, uuid, jsonb, jsonb, jsonb) from public;


-- Publish link content only; member metadata and all write policies stay private.
create or replace function public.get_public_important_links()
returns table (id uuid, title text, description text, url text, icon_key text)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.title, l.description, l.url, l.icon_key
  from public.important_links l
  order by l.display_order, l.created_at, l.id;
$$;

revoke all on function public.get_public_important_links() from public;
grant execute on function public.get_public_important_links() to anon, authenticated;

-- Apply after 041. Source links only; no lyrics are imported.
create table if not exists public.prayer_search_limits (
  member_id uuid primary key references public.members(id) on delete cascade,
  window_start timestamptz not null,
  requests integer not null
);
alter table public.prayer_search_limits enable row level security;
revoke all on public.prayer_search_limits from anon, authenticated;

create or replace function public.claim_prayer_source_search()
returns boolean language plpgsql security definer set search_path = public
as $$
declare actor uuid := current_member_id(); used integer;
begin
  if auth.uid() is null or actor is null or not coalesce(current_member_status() in ('active', 'care'), false) then
    raise exception '활성 멤버만 검색할 수 있습니다.';
  end if;
  insert into prayer_search_limits(member_id, window_start, requests)
  values(actor, now(), 1)
  on conflict(member_id) do update set
    requests = case when prayer_search_limits.window_start <= now() - interval '1 minute' then 1 else least(prayer_search_limits.requests + 1, 21) end,
    window_start = case when prayer_search_limits.window_start <= now() - interval '1 minute' then now() else prayer_search_limits.window_start end
  returning requests into used;
  return used <= 20;
end;
$$;
revoke all on function public.claim_prayer_source_search() from public;
grant execute on function public.claim_prayer_source_search() to authenticated;

-- All writes go through version-checked, audited saves; no direct table writes.
create or replace function public.save_prayer_meeting(p_id uuid, p_version integer, p_event_date date, p_entries jsonb)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  prior prayer_meetings%rowtype;
  saved prayer_meetings%rowtype;
  entry jsonb;
begin
  if auth.uid() is null or current_member_id() is null or not coalesce(current_member_status() in ('active', 'care'), false) then
    raise exception '로그인한 활성 멤버만 수정할 수 있습니다.';
  end if;
  if p_event_date is null or p_version is null or p_version < 0 then
    raise exception '날짜와 버전을 확인해주세요.';
  end if;
  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then
    raise exception '올바른 순서를 입력해주세요.';
  end if;
  if jsonb_array_length(p_entries) not between 1 and 100 then
    raise exception '순서는 1개에서 100개까지 등록할 수 있습니다.';
  end if;
  for entry in select value from jsonb_array_elements(p_entries) loop
    if jsonb_typeof(entry) <> 'object' or jsonb_typeof(entry->'title') is distinct from 'string'
       or char_length(btrim(entry->>'title')) not between 1 and 120
       or jsonb_typeof(entry->'detail') is distinct from 'string' or char_length(entry->>'detail') > 500
       or (entry - 'title' - 'detail' - 'sourceUrl') <> '{}'::jsonb then
      raise exception '항목 이름과 상세 내용을 확인해주세요.';
    end if;
    if entry ? 'sourceUrl' and (
      jsonb_typeof(entry->'sourceUrl') is distinct from 'string'
      or char_length(entry->>'sourceUrl') > 2000
      or ((entry->>'sourceUrl') <> '' and (entry->>'sourceUrl') !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$')
    ) then raise exception 'HTTPS 원문 링크를 확인해주세요.'; end if;
  end loop;
  if p_id is null then
    if p_version <> 0 then raise exception '새 기도회 버전이 올바르지 않습니다.'; end if;
    insert into prayer_meetings(event_date, entries) values(p_event_date, p_entries) returning * into saved;
  else
    select * into prior from prayer_meetings where id = p_id for update;
    if not found then raise exception '기도회를 찾을 수 없습니다.'; end if;
    if prior.version <> p_version then
      raise exception '다른 멤버가 먼저 수정했습니다. 작성 내용을 보관한 뒤 최신 순서를 다시 열어주세요.';
    end if;
    update prayer_meetings set event_date = p_event_date, entries = p_entries,
      version = version + 1, updated_at = now() where id = p_id returning * into saved;
  end if;
  perform record_audit_log(
    case when p_id is null then 'prayer.create' else 'prayer.update' end,
    'prayer_meetings', saved.id,
    case when p_id is null then null else to_jsonb(prior) end, to_jsonb(saved), '{}'::jsonb);
  return to_jsonb(saved);
exception when unique_violation then
  raise exception '해당 날짜의 기도회가 이미 있습니다. 기존 기도회를 수정해주세요.';
end;
$$;
revoke all on function public.save_prayer_meeting(uuid, integer, date, jsonb) from public;
grant execute on function public.save_prayer_meeting(uuid, integer, date, jsonb) to authenticated;

-- Apply after 045. Shared templates are private to approved members.
create table if not exists public.prayer_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  entries jsonb not null,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.prayer_templates enable row level security;
revoke all on public.prayer_templates from anon, authenticated;
grant select on public.prayer_templates to authenticated;
create policy "registered members read prayer templates" on public.prayer_templates
for select to authenticated using (public.is_registered_member());

create or replace function public.save_prayer_template(p_id uuid, p_version integer, p_name text, p_entries jsonb)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare prior prayer_templates%rowtype; saved prayer_templates%rowtype; entry jsonb;
begin
  if not public.is_registered_member() then raise exception '멤버 등록 승인 후 템플릿을 사용할 수 있습니다.'; end if;
  if p_version is null or p_version < 0 or p_name is null or char_length(btrim(p_name)) not between 1 and 80 then
    raise exception '템플릿 이름과 버전을 확인해주세요.';
  end if;
  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then raise exception '순서를 확인해주세요.'; end if;
  if jsonb_array_length(p_entries) not between 1 and 100 then raise exception '순서는 1개에서 100개까지 등록할 수 있습니다.'; end if;
  for entry in select value from jsonb_array_elements(p_entries) loop
    if jsonb_typeof(entry) <> 'object' or jsonb_typeof(entry->'title') is distinct from 'string'
      or char_length(btrim(entry->>'title')) not between 1 and 120
      or jsonb_typeof(entry->'detail') is distinct from 'string' or char_length(entry->>'detail') > 500
      or (entry - 'title' - 'detail' - 'sourceUrl') <> '{}'::jsonb then
      raise exception '항목 이름과 내용을 확인해주세요.';
    end if;
    if entry ? 'sourceUrl' and (jsonb_typeof(entry->'sourceUrl') is distinct from 'string'
      or char_length(entry->>'sourceUrl') > 2000
      or ((entry->>'sourceUrl') <> '' and (entry->>'sourceUrl') !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$'))
      then raise exception 'HTTPS 원문 링크를 확인해주세요.'; end if;
  end loop;
  if p_id is null then
    if p_version <> 0 then raise exception '새 템플릿 버전을 확인해주세요.'; end if;
    insert into prayer_templates(name, entries) values(btrim(p_name), p_entries) returning * into saved;
  else
    select * into prior from prayer_templates where id = p_id for update;
    if not found then raise exception '템플릿이 삭제되었습니다. 목록을 새로고침해주세요.'; end if;
    if prior.version <> p_version then raise exception '다른 멤버가 변경했습니다. 목록을 새로고침한 후 다시 확인해주세요.'; end if;
    update prayer_templates set name=btrim(p_name), entries=p_entries, version=version+1, updated_at=now()
      where id=p_id returning * into saved;
  end if;
  perform record_audit_log(case when p_id is null then 'prayer_template.create' else 'prayer_template.update' end,
    'prayer_templates', saved.id, case when p_id is null then null else to_jsonb(prior) end, to_jsonb(saved));
  return to_jsonb(saved);
end;
$$;

create or replace function public.delete_prayer_template(p_id uuid, p_version integer)
returns void language plpgsql security definer set search_path = public
as $$
declare prior prayer_templates%rowtype;
begin
  if not public.is_registered_member() then raise exception '멤버 등록 승인 후 템플릿을 사용할 수 있습니다.'; end if;
  select * into prior from prayer_templates where id=p_id for update;
  if not found then raise exception '템플릿이 이미 삭제되었습니다.'; end if;
  if p_version is null or prior.version <> p_version then raise exception '다른 멤버가 변경했습니다. 목록을 새로고침한 후 다시 확인해주세요.'; end if;
  delete from prayer_templates where id=p_id;
  perform record_audit_log('prayer_template.delete', 'prayer_templates', p_id, to_jsonb(prior), null);
end;
$$;
revoke all on function public.save_prayer_template(uuid, integer, text, jsonb) from public;
revoke all on function public.delete_prayer_template(uuid, integer) from public;
grant execute on function public.save_prayer_template(uuid, integer, text, jsonb) to authenticated;
grant execute on function public.delete_prayer_template(uuid, integer) to authenticated;

-- Apply after 046. HTTP is allowed only for canonical HolyBible chapter links.
create or replace function public.is_prayer_bible_link(value text)
returns boolean language plpgsql immutable set search_path = public
as $$
declare parts text[]; book integer; chapter integer;
  chapters integer[] := array[50,40,27,36,34,24,21,4,31,24,22,25,29,36,10,13,10,42,150,31,12,8,66,52,5,48,12,14,3,9,1,4,7,3,3,3,2,14,4,28,16,24,21,28,16,16,13,6,6,4,4,5,3,6,4,3,1,13,5,5,3,5,1,1,1,22];
begin
  parts := regexp_match(value, '^http://www[.]holybible[.]or[.]kr/mobile/B_GAE/cgi-m/bibleftxt[.]php[?]VR=GAE&VL=([1-9][0-9]?)&CN=([1-9][0-9]{0,2})&CV=99$');
  if parts is null then return false; end if;
  book := parts[1]::integer; chapter := parts[2]::integer;
  return coalesce(book between 1 and 66 and chapter between 1 and chapters[book], false);
end;
$$;


create or replace function public.save_prayer_meeting(p_id uuid, p_version integer, p_event_date date, p_entries jsonb)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  prior prayer_meetings%rowtype;
  saved prayer_meetings%rowtype;
  entry jsonb;
begin
  if auth.uid() is null or current_member_id() is null or not coalesce(current_member_status() in ('active', 'care'), false) then
    raise exception '로그인한 활성 멤버만 수정할 수 있습니다.';
  end if;
  if p_event_date is null or p_version is null or p_version < 0 then
    raise exception '날짜와 버전을 확인해주세요.';
  end if;
  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then
    raise exception '올바른 순서를 입력해주세요.';
  end if;
  if jsonb_array_length(p_entries) not between 1 and 100 then
    raise exception '순서는 1개에서 100개까지 등록할 수 있습니다.';
  end if;
  for entry in select value from jsonb_array_elements(p_entries) loop
    if jsonb_typeof(entry) <> 'object' or jsonb_typeof(entry->'title') is distinct from 'string'
       or char_length(btrim(entry->>'title')) not between 1 and 120
       or jsonb_typeof(entry->'detail') is distinct from 'string' or char_length(entry->>'detail') > 500
       or (entry - 'title' - 'detail' - 'sourceUrl') <> '{}'::jsonb then
      raise exception '항목 이름과 상세 내용을 확인해주세요.';
    end if;
    if entry ? 'sourceUrl' and (
      jsonb_typeof(entry->'sourceUrl') is distinct from 'string'
      or char_length(entry->>'sourceUrl') > 2000
      or ((entry->>'sourceUrl') <> '' and (entry->>'sourceUrl') !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$' and not public.is_prayer_bible_link(entry->>'sourceUrl'))
    ) then raise exception '원문 링크를 확인해주세요.'; end if;
  end loop;
  if p_id is null then
    if p_version <> 0 then raise exception '새 기도회 버전이 올바르지 않습니다.'; end if;
    insert into prayer_meetings(event_date, entries) values(p_event_date, p_entries) returning * into saved;
  else
    select * into prior from prayer_meetings where id = p_id for update;
    if not found then raise exception '기도회를 찾을 수 없습니다.'; end if;
    if prior.version <> p_version then
      raise exception '다른 멤버가 먼저 수정했습니다. 작성 내용을 보관한 뒤 최신 순서를 다시 열어주세요.';
    end if;
    update prayer_meetings set event_date = p_event_date, entries = p_entries,
      version = version + 1, updated_at = now() where id = p_id returning * into saved;
  end if;
  perform record_audit_log(
    case when p_id is null then 'prayer.create' else 'prayer.update' end,
    'prayer_meetings', saved.id,
    case when p_id is null then null else to_jsonb(prior) end, to_jsonb(saved), '{}'::jsonb);
  return to_jsonb(saved);
exception when unique_violation then
  raise exception '해당 날짜의 기도회가 이미 있습니다. 기존 기도회를 수정해주세요.';
end;
$$;

create or replace function public.save_prayer_template(p_id uuid, p_version integer, p_name text, p_entries jsonb)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare prior prayer_templates%rowtype; saved prayer_templates%rowtype; entry jsonb;
begin
  if not public.is_registered_member() then raise exception '멤버 등록 승인 후 템플릿을 사용할 수 있습니다.'; end if;
  if p_version is null or p_version < 0 or p_name is null or char_length(btrim(p_name)) not between 1 and 80 then
    raise exception '템플릿 이름과 버전을 확인해주세요.';
  end if;
  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then raise exception '순서를 확인해주세요.'; end if;
  if jsonb_array_length(p_entries) not between 1 and 100 then raise exception '순서는 1개에서 100개까지 등록할 수 있습니다.'; end if;
  for entry in select value from jsonb_array_elements(p_entries) loop
    if jsonb_typeof(entry) <> 'object' or jsonb_typeof(entry->'title') is distinct from 'string'
      or char_length(btrim(entry->>'title')) not between 1 and 120
      or jsonb_typeof(entry->'detail') is distinct from 'string' or char_length(entry->>'detail') > 500
      or (entry - 'title' - 'detail' - 'sourceUrl') <> '{}'::jsonb then
      raise exception '항목 이름과 내용을 확인해주세요.';
    end if;
    if entry ? 'sourceUrl' and (jsonb_typeof(entry->'sourceUrl') is distinct from 'string'
      or char_length(entry->>'sourceUrl') > 2000
      or ((entry->>'sourceUrl') <> '' and (entry->>'sourceUrl') !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$' and not public.is_prayer_bible_link(entry->>'sourceUrl')))
      then raise exception '원문 링크를 확인해주세요.'; end if;
  end loop;
  if p_id is null then
    if p_version <> 0 then raise exception '새 템플릿 버전을 확인해주세요.'; end if;
    insert into prayer_templates(name, entries) values(btrim(p_name), p_entries) returning * into saved;
  else
    select * into prior from prayer_templates where id = p_id for update;
    if not found then raise exception '템플릿이 삭제되었습니다. 목록을 새로고침해주세요.'; end if;
    if prior.version <> p_version then raise exception '다른 멤버가 변경했습니다. 목록을 새로고침한 후 다시 확인해주세요.'; end if;
    update prayer_templates set name=btrim(p_name), entries=p_entries, version=version+1, updated_at=now()
      where id=p_id returning * into saved;
  end if;
  perform record_audit_log(case when p_id is null then 'prayer_template.create' else 'prayer_template.update' end,
    'prayer_templates', saved.id, case when p_id is null then null else to_jsonb(prior) end, to_jsonb(saved));
  return to_jsonb(saved);
end;
$$;

-- Apply after 047. Keep the original sourceUrl and allow up to nine extra links.
create or replace function public.valid_prayer_additional_links(entry jsonb)
returns boolean language plpgsql immutable set search_path = public
as $$
declare link jsonb; value text;
begin
  if not (entry ? 'additionalSourceUrls') then return true; end if;
  if jsonb_typeof(entry->'additionalSourceUrls') is distinct from 'array' then return false; end if;
  if jsonb_array_length(entry->'additionalSourceUrls') > 9 then return false; end if;
  for link in select * from jsonb_array_elements(entry->'additionalSourceUrls') loop
    if jsonb_typeof(link) is distinct from 'string' then return false; end if;
    value := link #>> '{}';
    if char_length(value) > 2000 or (value <> ''
      and value !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$'
      and not public.is_prayer_bible_link(value)) then return false; end if;
  end loop;
  return true;
end;
$$;

create or replace function public.save_prayer_meeting(p_id uuid, p_version integer, p_event_date date, p_entries jsonb)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  prior prayer_meetings%rowtype;
  saved prayer_meetings%rowtype;
  entry jsonb;
begin
  if auth.uid() is null or current_member_id() is null or not coalesce(current_member_status() in ('active', 'care'), false) then
    raise exception '로그인한 활성 멤버만 수정할 수 있습니다.';
  end if;
  if p_event_date is null or p_version is null or p_version < 0 then
    raise exception '날짜와 버전을 확인해주세요.';
  end if;
  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then
    raise exception '올바른 순서를 입력해주세요.';
  end if;
  if jsonb_array_length(p_entries) not between 1 and 100 then
    raise exception '순서는 1개에서 100개까지 등록할 수 있습니다.';
  end if;
  for entry in select value from jsonb_array_elements(p_entries) loop
    if jsonb_typeof(entry) <> 'object' or jsonb_typeof(entry->'title') is distinct from 'string'
       or char_length(btrim(entry->>'title')) not between 1 and 120
       or jsonb_typeof(entry->'detail') is distinct from 'string' or char_length(entry->>'detail') > 500
       or (entry - 'title' - 'detail' - 'sourceUrl' - 'additionalSourceUrls') <> '{}'::jsonb then
      raise exception '항목 이름과 상세 내용을 확인해주세요.';
    end if;
    if entry ? 'sourceUrl' and (
      jsonb_typeof(entry->'sourceUrl') is distinct from 'string'
      or char_length(entry->>'sourceUrl') > 2000
      or ((entry->>'sourceUrl') <> '' and (entry->>'sourceUrl') !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$' and not public.is_prayer_bible_link(entry->>'sourceUrl'))
    ) then raise exception '원문 링크를 확인해주세요.'; end if;
    if not public.valid_prayer_additional_links(entry) then raise exception '추가 링크를 확인해주세요.'; end if;
  end loop;
  if p_id is null then
    if p_version <> 0 then raise exception '새 기도회 버전이 올바르지 않습니다.'; end if;
    insert into prayer_meetings(event_date, entries) values(p_event_date, p_entries) returning * into saved;
  else
    select * into prior from prayer_meetings where id = p_id for update;
    if not found then raise exception '기도회를 찾을 수 없습니다.'; end if;
    if prior.version <> p_version then
      raise exception '다른 멤버가 먼저 수정했습니다. 작성 내용을 보관한 뒤 최신 순서를 다시 열어주세요.';
    end if;
    update prayer_meetings set event_date = p_event_date, entries = p_entries,
      version = version + 1, updated_at = now() where id = p_id returning * into saved;
  end if;
  perform record_audit_log(
    case when p_id is null then 'prayer.create' else 'prayer.update' end,
    'prayer_meetings', saved.id,
    case when p_id is null then null else to_jsonb(prior) end, to_jsonb(saved), '{}'::jsonb);
  return to_jsonb(saved);
exception when unique_violation then
  raise exception '해당 날짜의 기도회가 이미 있습니다. 기존 기도회를 수정해주세요.';
end;
$$;

create or replace function public.save_prayer_template(p_id uuid, p_version integer, p_name text, p_entries jsonb)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare prior prayer_templates%rowtype; saved prayer_templates%rowtype; entry jsonb;
begin
  if not public.is_registered_member() then raise exception '멤버 등록 승인 후 템플릿을 사용할 수 있습니다.'; end if;
  if p_version is null or p_version < 0 or p_name is null or char_length(btrim(p_name)) not between 1 and 80 then
    raise exception '템플릿 이름과 버전을 확인해주세요.';
  end if;
  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then raise exception '순서를 확인해주세요.'; end if;
  if jsonb_array_length(p_entries) not between 1 and 100 then raise exception '순서는 1개에서 100개까지 등록할 수 있습니다.'; end if;
  for entry in select value from jsonb_array_elements(p_entries) loop
    if jsonb_typeof(entry) <> 'object' or jsonb_typeof(entry->'title') is distinct from 'string'
      or char_length(btrim(entry->>'title')) not between 1 and 120
      or jsonb_typeof(entry->'detail') is distinct from 'string' or char_length(entry->>'detail') > 500
      or (entry - 'title' - 'detail' - 'sourceUrl' - 'additionalSourceUrls') <> '{}'::jsonb then
      raise exception '항목 이름과 내용을 확인해주세요.';
    end if;
    if entry ? 'sourceUrl' and (jsonb_typeof(entry->'sourceUrl') is distinct from 'string'
      or char_length(entry->>'sourceUrl') > 2000
      or ((entry->>'sourceUrl') <> '' and (entry->>'sourceUrl') !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$' and not public.is_prayer_bible_link(entry->>'sourceUrl')))
      then raise exception '원문 링크를 확인해주세요.'; end if;
    if not public.valid_prayer_additional_links(entry) then raise exception '추가 링크를 확인해주세요.'; end if;
  end loop;
  if p_id is null then
    if p_version <> 0 then raise exception '새 템플릿 버전을 확인해주세요.'; end if;
    insert into prayer_templates(name, entries) values(btrim(p_name), p_entries) returning * into saved;
  else
    select * into prior from prayer_templates where id = p_id for update;
    if not found then raise exception '템플릿이 삭제되었습니다. 목록을 새로고침해주세요.'; end if;
    if prior.version <> p_version then raise exception '다른 멤버가 변경했습니다. 목록을 새로고침한 후 다시 확인해주세요.'; end if;
    update prayer_templates set name=btrim(p_name), entries=p_entries, version=version+1, updated_at=now()
      where id=p_id returning * into saved;
  end if;
  perform record_audit_log(case when p_id is null then 'prayer_template.create' else 'prayer_template.update' end,
    'prayer_templates', saved.id, case when p_id is null then null else to_jsonb(prior) end, to_jsonb(saved));
  return to_jsonb(saved);
end;
$$;

-- Apply after 048. Optional URL-keyed display labels; existing links remain valid.
create or replace function public.valid_prayer_additional_links(entry jsonb)
returns boolean language plpgsql immutable set search_path = public
as $$
declare link jsonb; value text; label_key text; label_value jsonb;
begin
  if entry ? 'sourceLabels' then
    if jsonb_typeof(entry->'sourceLabels') is distinct from 'object' then return false; end if;
    if (select count(*) from jsonb_object_keys(entry->'sourceLabels')) > 10 then return false; end if;
    for label_key, label_value in select * from jsonb_each(entry->'sourceLabels') loop
      if jsonb_typeof(label_value) is distinct from 'string' or char_length(label_value #>> '{}') > 120 then return false; end if;
      if label_key is distinct from entry->>'sourceUrl'
        and not coalesce((entry->'additionalSourceUrls') ? label_key, false) then return false; end if;
    end loop;
  end if;
  if not (entry ? 'additionalSourceUrls') then return true; end if;
  if jsonb_typeof(entry->'additionalSourceUrls') is distinct from 'array' then return false; end if;
  if jsonb_array_length(entry->'additionalSourceUrls') > 9 then return false; end if;
  for link in select * from jsonb_array_elements(entry->'additionalSourceUrls') loop
    if jsonb_typeof(link) is distinct from 'string' then return false; end if;
    value := link #>> '{}';
    if char_length(value) > 2000 or (value <> ''
      and value !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$'
      and not public.is_prayer_bible_link(value)) then return false; end if;
  end loop;
  return true;
end;
$$;

create or replace function public.save_prayer_meeting(p_id uuid, p_version integer, p_event_date date, p_entries jsonb)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  prior prayer_meetings%rowtype;
  saved prayer_meetings%rowtype;
  entry jsonb;
begin
  if auth.uid() is null or current_member_id() is null or not coalesce(current_member_status() in ('active', 'care'), false) then
    raise exception '로그인한 활성 멤버만 수정할 수 있습니다.';
  end if;
  if p_event_date is null or p_version is null or p_version < 0 then
    raise exception '날짜와 버전을 확인해주세요.';
  end if;
  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then
    raise exception '올바른 순서를 입력해주세요.';
  end if;
  if jsonb_array_length(p_entries) not between 1 and 100 then
    raise exception '순서는 1개에서 100개까지 등록할 수 있습니다.';
  end if;
  for entry in select value from jsonb_array_elements(p_entries) loop
    if jsonb_typeof(entry) <> 'object' or jsonb_typeof(entry->'title') is distinct from 'string'
       or char_length(btrim(entry->>'title')) not between 1 and 120
       or jsonb_typeof(entry->'detail') is distinct from 'string' or char_length(entry->>'detail') > 500
       or (entry - 'title' - 'detail' - 'sourceUrl' - 'additionalSourceUrls' - 'sourceLabels') <> '{}'::jsonb then
      raise exception '항목 이름과 상세 내용을 확인해주세요.';
    end if;
    if entry ? 'sourceUrl' and (
      jsonb_typeof(entry->'sourceUrl') is distinct from 'string'
      or char_length(entry->>'sourceUrl') > 2000
      or ((entry->>'sourceUrl') <> '' and (entry->>'sourceUrl') !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$' and not public.is_prayer_bible_link(entry->>'sourceUrl'))
    ) then raise exception '원문 링크를 확인해주세요.'; end if;
    if not public.valid_prayer_additional_links(entry) then raise exception '추가 링크를 확인해주세요.'; end if;
  end loop;
  if p_id is null then
    if p_version <> 0 then raise exception '새 기도회 버전이 올바르지 않습니다.'; end if;
    insert into prayer_meetings(event_date, entries) values(p_event_date, p_entries) returning * into saved;
  else
    select * into prior from prayer_meetings where id = p_id for update;
    if not found then raise exception '기도회를 찾을 수 없습니다.'; end if;
    if prior.version <> p_version then
      raise exception '다른 멤버가 먼저 수정했습니다. 작성 내용을 보관한 뒤 최신 순서를 다시 열어주세요.';
    end if;
    update prayer_meetings set event_date = p_event_date, entries = p_entries,
      version = version + 1, updated_at = now() where id = p_id returning * into saved;
  end if;
  perform record_audit_log(
    case when p_id is null then 'prayer.create' else 'prayer.update' end,
    'prayer_meetings', saved.id,
    case when p_id is null then null else to_jsonb(prior) end, to_jsonb(saved), '{}'::jsonb);
  return to_jsonb(saved);
exception when unique_violation then
  raise exception '해당 날짜의 기도회가 이미 있습니다. 기존 기도회를 수정해주세요.';
end;
$$;

create or replace function public.save_prayer_template(p_id uuid, p_version integer, p_name text, p_entries jsonb)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare prior prayer_templates%rowtype; saved prayer_templates%rowtype; entry jsonb;
begin
  if not public.is_registered_member() then raise exception '멤버 등록 승인 후 템플릿을 사용할 수 있습니다.'; end if;
  if p_version is null or p_version < 0 or p_name is null or char_length(btrim(p_name)) not between 1 and 80 then
    raise exception '템플릿 이름과 버전을 확인해주세요.';
  end if;
  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then raise exception '순서를 확인해주세요.'; end if;
  if jsonb_array_length(p_entries) not between 1 and 100 then raise exception '순서는 1개에서 100개까지 등록할 수 있습니다.'; end if;
  for entry in select value from jsonb_array_elements(p_entries) loop
    if jsonb_typeof(entry) <> 'object' or jsonb_typeof(entry->'title') is distinct from 'string'
      or char_length(btrim(entry->>'title')) not between 1 and 120
      or jsonb_typeof(entry->'detail') is distinct from 'string' or char_length(entry->>'detail') > 500
      or (entry - 'title' - 'detail' - 'sourceUrl' - 'additionalSourceUrls' - 'sourceLabels') <> '{}'::jsonb then
      raise exception '항목 이름과 내용을 확인해주세요.';
    end if;
    if entry ? 'sourceUrl' and (jsonb_typeof(entry->'sourceUrl') is distinct from 'string'
      or char_length(entry->>'sourceUrl') > 2000
      or ((entry->>'sourceUrl') <> '' and (entry->>'sourceUrl') !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$' and not public.is_prayer_bible_link(entry->>'sourceUrl')))
      then raise exception '원문 링크를 확인해주세요.'; end if;
    if not public.valid_prayer_additional_links(entry) then raise exception '추가 링크를 확인해주세요.'; end if;
  end loop;
  if p_id is null then
    if p_version <> 0 then raise exception '새 템플릿 버전을 확인해주세요.'; end if;
    insert into prayer_templates(name, entries) values(btrim(p_name), p_entries) returning * into saved;
  else
    select * into prior from prayer_templates where id = p_id for update;
    if not found then raise exception '템플릿이 삭제되었습니다. 목록을 새로고침해주세요.'; end if;
    if prior.version <> p_version then raise exception '다른 멤버가 변경했습니다. 목록을 새로고침한 후 다시 확인해주세요.'; end if;
    update prayer_templates set name=btrim(p_name), entries=p_entries, version=version+1, updated_at=now()
      where id=p_id returning * into saved;
  end if;
  perform record_audit_log(case when p_id is null then 'prayer_template.create' else 'prayer_template.update' end,
    'prayer_templates', saved.id, case when p_id is null then null else to_jsonb(prior) end, to_jsonb(saved));
  return to_jsonb(saved);
end;
$$;

-- Latest public bulletin; private images and admin-only publication.
create table if not exists public.bulletin (
  singleton boolean primary key default true check (singleton),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  event_date date not null,
  image_path text not null,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.bulletin enable row level security;
revoke all on public.bulletin from anon, authenticated;

create or replace function public.can_manage_bulletin()
returns boolean language sql stable security definer set search_path = public
as $$ select auth.uid() is not null and coalesce(public.current_member_status() in ('active','care'), false)
  and coalesce(public.current_member_role() in ('owner','admin'), false); $$;
revoke all on function public.can_manage_bulletin() from public;
grant execute on function public.can_manage_bulletin() to authenticated;

create or replace function public.get_public_bulletin()
returns jsonb language sql stable security definer set search_path = public
as $$ select jsonb_build_object('title', title, 'event_date', event_date, 'image_path', image_path, 'version', version)
  from public.bulletin where singleton; $$;
revoke all on function public.get_public_bulletin() from public;
grant execute on function public.get_public_bulletin() to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bulletins', 'bulletins', false, 3145728, array['image/jpeg','image/png'])
on conflict (id) do nothing;

create policy "public reads current bulletin image" on storage.objects for select to anon, authenticated
using (bucket_id = 'bulletins' and name = (public.get_public_bulletin()->>'image_path'));
create policy "admins upload bulletin images" on storage.objects for insert to authenticated
with check (bucket_id = 'bulletins' and public.can_manage_bulletin()
  and name ~ '^[0-9a-f-]{36}\.(jpg|png)$');
create policy "admins remove unpublished bulletin uploads" on storage.objects for delete to authenticated
using (bucket_id = 'bulletins' and public.can_manage_bulletin()
  and name is distinct from (public.get_public_bulletin()->>'image_path'));
create policy "admins inspect bulletin uploads" on storage.objects for select to authenticated
using (bucket_id = 'bulletins' and public.can_manage_bulletin());

create or replace function public.publish_bulletin(p_title text, p_date date, p_path text, p_version integer)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare prior public.bulletin%rowtype; saved public.bulletin%rowtype;
begin
  if not public.can_manage_bulletin() then raise exception '등록된 관리자만 주보를 올릴 수 있습니다.'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 1 and 120 or p_date is null
    or p_version is null or p_version < 0 or p_path is null or p_path !~ '^[0-9a-f-]{36}\.(jpg|png)$' then
    raise exception '주보 입력값을 확인해주세요.';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'bulletins' and name = p_path) then
    raise exception '업로드된 이미지를 찾을 수 없습니다.';
  end if;
  -- Serialize even the first publication, where no row exists to lock yet.
  perform pg_advisory_xact_lock(50050);
  select * into prior from public.bulletin where singleton;
  if coalesce(prior.version, 0) <> p_version then
    raise exception '다른 관리자가 주보를 변경했습니다. 새로고침한 뒤 다시 확인해주세요.';
  end if;
  insert into public.bulletin(singleton,title,event_date,image_path,version)
  values (true,btrim(p_title),p_date,p_path,p_version+1)
  on conflict (singleton) do update set title=excluded.title, event_date=excluded.event_date,
    image_path=excluded.image_path, version=excluded.version, updated_at=now() returning * into saved;
  perform public.record_audit_log('bulletin.publish','bulletin',null,
    case when prior.version is null then null else to_jsonb(prior) end,to_jsonb(saved));
  return public.get_public_bulletin();
end;
$$;
revoke all on function public.publish_bulletin(text,date,text,integer) from public, anon;
grant execute on function public.publish_bulletin(text,date,text,integer) to authenticated;

-- Preserve the current bulletin while switching to one saved bulletin per date.
alter table public.bulletin drop constraint bulletin_pkey;
alter table public.bulletin drop column singleton;
alter table public.bulletin add primary key (event_date);

create or replace function public.get_public_bulletin()
returns jsonb language sql stable security definer set search_path = public
as $$ select jsonb_build_object('title', title, 'event_date', event_date, 'image_path', image_path, 'version', version)
  from public.bulletin order by event_date desc limit 1; $$;

create or replace function public.get_bulletin_history()
returns jsonb language plpgsql stable security definer set search_path = public
as $$ begin
  if not public.can_manage_bulletin() then raise exception '관리자만 지난 주보를 볼 수 있습니다.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('title', title, 'event_date', event_date,
    'image_path', image_path, 'version', version) order by event_date desc) from public.bulletin), '[]'::jsonb);
end; $$;
revoke all on function public.get_bulletin_history() from public, anon;
grant execute on function public.get_bulletin_history() to authenticated;

drop policy "admins remove unpublished bulletin uploads" on storage.objects;
create or replace function public.is_saved_bulletin_image(p_path text)
returns boolean language sql stable security definer set search_path = public
as $$ select exists(select 1 from public.bulletin where image_path=p_path); $$;
revoke all on function public.is_saved_bulletin_image(text) from public, anon;
grant execute on function public.is_saved_bulletin_image(text) to authenticated;
create policy "admins remove unpublished bulletin uploads" on storage.objects for delete to authenticated
using (bucket_id='bulletins' and public.can_manage_bulletin() and not public.is_saved_bulletin_image(name));

create or replace function public.publish_bulletin(p_title text, p_date date, p_path text, p_version integer)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare prior public.bulletin%rowtype; saved public.bulletin%rowtype;
begin
  if not public.can_manage_bulletin() then raise exception '등록된 관리자만 주보를 올릴 수 있습니다.'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 1 and 120 or p_date is null
    or p_version is null or p_version < 0 or p_path is null or p_path !~ '^[0-9a-f-]{36}\.(jpg|png)$' then
    raise exception '주보 입력값을 확인해주세요.';
  end if;
  perform pg_advisory_xact_lock(50050);
  if not exists(select 1 from storage.objects where bucket_id='bulletins' and name=p_path) then
    raise exception '업로드된 이미지를 찾을 수 없습니다.';
  end if;
  select * into prior from public.bulletin where event_date=p_date;
  if coalesce(prior.version,0) <> p_version then
    raise exception '이 날짜의 주보가 이미 저장되었거나 변경되었습니다. 목록에서 다시 열어주세요.';
  end if;
  insert into public.bulletin(title,event_date,image_path,version)
  values(btrim(p_title),p_date,p_path,p_version+1)
  on conflict(event_date) do update set title=excluded.title,image_path=excluded.image_path,
    version=excluded.version,updated_at=now() returning * into saved;
  perform public.record_audit_log('bulletin.publish','bulletin',null,
    case when prior.version is null then null else to_jsonb(prior) end,to_jsonb(saved));
  return to_jsonb(saved);
end; $$;

-- 052: Delegated prayer generation requests.
-- Apply after 051. A member delegates one new prayer meeting for one fixed date.
-- No service-role client or reusable member JWT is given to the agent. A callback
-- capability authorizes only its unexpired request; it cannot edit an old meeting.
create table if not exists public.prayer_generation_requests (
  id uuid primary key,
  member_id uuid references public.members(id) on delete set null,
  requester_auth_user_id uuid not null,
  event_date date not null,
  input jsonb not null,
  token_hash text not null check (token_hash ~ '^[a-f0-9]{64}$'),
  status text not null default 'queued'
    check (status in ('queued', 'running', 'needs_input', 'completed', 'failed', 'cancelled')),
  message text not null default '기도회 생성을 준비하고 있습니다.',
  result jsonb,
  meeting_id uuid references public.prayer_meetings(id),
  api_trigger_id text,
  run_id text,
  conversation_url text,
  dispatched_at timestamptz,
  polled_at timestamptz,
  expires_at timestamptz not null default now() + interval '24 hours',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'completed' or meeting_id is not null)
);
create index if not exists prayer_generation_member_created_idx
  on public.prayer_generation_requests(member_id, created_at desc, id desc);
create unique index if not exists prayer_generation_one_pending_date_idx
  on public.prayer_generation_requests(event_date) where status in ('queued', 'running');
alter table public.prayer_generation_requests enable row level security;
-- Even the requester reads a projection through RPCs, never the capability hash.
revoke all on public.prayer_generation_requests from public, anon, authenticated;

create or replace function public.prayer_generation_public(p_request public.prayer_generation_requests)
returns jsonb language plpgsql immutable set search_path = pg_catalog, public
as $$
declare summary jsonb;
begin
  if p_request.result is not null then
    summary := jsonb_build_object(
      'songs', (select jsonb_agg(jsonb_build_object('title', song->'title', 'artist', song->'artist') order by position)
        from jsonb_array_elements(p_request.result->'songs') with ordinality as items(song, position)),
      'passage', p_request.result #> '{devotional,passage}',
      'devotionalTitle', p_request.result #> '{devotional,title}',
      'notes', p_request.result->'notes');
  end if;
  return jsonb_build_object(
    'id', p_request.id, 'event_date', p_request.event_date, 'input', p_request.input,
    'status', p_request.status, 'message', p_request.message, 'meeting_id', p_request.meeting_id,
    'result_summary', summary, 'created_at', p_request.created_at, 'updated_at', p_request.updated_at,
    'expires_at', p_request.expires_at, 'dispatched', p_request.dispatched_at is not null);
end;
$$;
revoke all on function public.prayer_generation_public(public.prayer_generation_requests) from public, anon, authenticated;

create or replace function public.require_prayer_generation_member()
returns uuid language plpgsql security definer set search_path = pg_catalog, public
as $$
declare v_member_id uuid;
begin
  -- The share lock also prevents registration/revocation from changing mid-save.
  select member.id into v_member_id from public.members as member
    where member.auth_user_id = auth.uid() and member.status in ('active', 'care') for share;
  if v_member_id is null then raise exception '멤버 등록 승인 후 기도회를 생성할 수 있습니다.'; end if;
  return v_member_id;
end;
$$;
revoke all on function public.require_prayer_generation_member() from public, anon, authenticated;

create or replace function public.expire_prayer_generation_requests(p_member_id uuid)
returns void language sql security definer set search_path = pg_catalog, public
as $$
  update public.prayer_generation_requests
    set status = 'failed', message = '요청 시간이 만료되었습니다. 새로 생성해주세요.', updated_at = clock_timestamp()
    where member_id = p_member_id and status in ('queued', 'running') and expires_at <= clock_timestamp();
$$;
revoke all on function public.expire_prayer_generation_requests(uuid) from public, anon, authenticated;

create or replace function public.lock_prayer_generation_callback(p_id uuid, p_token text)
returns public.prayer_generation_requests language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype; expected_hash text; v_member_id uuid;
begin
  if p_id is null or p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception '요청 인증을 확인해주세요.';
  end if;
  expected_hash := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  select * into request from public.prayer_generation_requests where id = p_id;
  if not found or request.token_hash is distinct from expected_hash or request.expires_at <= clock_timestamp() then
    raise exception '요청 인증을 확인해주세요.';
  end if;
  -- Match BOTH identities captured at creation. A relinked/revoked member cannot
  -- retain delegated writes. Always lock the member before locking the request.
  select member.id into v_member_id from public.members as member
    where member.id = request.member_id and member.auth_user_id = request.requester_auth_user_id
      and member.status in ('active', 'care') for share;
  if v_member_id is null then raise exception '요청 인증을 확인해주세요.'; end if;
  select * into request from public.prayer_generation_requests where id = p_id for update;
  if not found or request.member_id is distinct from v_member_id
    or request.token_hash is distinct from expected_hash or request.expires_at <= clock_timestamp() then
    raise exception '요청 인증을 확인해주세요.';
  end if;
  return request;
end;
$$;
revoke all on function public.lock_prayer_generation_callback(uuid, text) from public, anon, authenticated;

create or replace function public.valid_prayer_generation_result(p_input jsonb, p_entries jsonb, p_result jsonb)
returns boolean language plpgsql immutable set search_path = pg_catalog, public
as $$
declare song jsonb; entry jsonb; devotional jsonb; note jsonb; position integer; row_index integer;
  before_count integer; song_count integer; requested_title text; url_key text; bible_url text; verse_match text[]; end_chapter integer;
  score_pages jsonb; score_labels jsonb; score_page jsonb; page_index integer;
  book_names text[] := array['창세기','출애굽기','레위기','민수기','신명기','여호수아','사사기','룻기','사무엘상','사무엘하','열왕기상','열왕기하','역대상','역대하','에스라','느헤미야','에스더','욥기','시편','잠언','전도서','아가','이사야','예레미야','예레미야애가','에스겔','다니엘','호세아','요엘','아모스','오바댜','요나','미가','나훔','하박국','스바냐','학개','스가랴','말라기','마태복음','마가복음','누가복음','요한복음','사도행전','로마서','고린도전서','고린도후서','갈라디아서','에베소서','빌립보서','골로새서','데살로니가전서','데살로니가후서','디모데전서','디모데후서','디도서','빌레몬서','히브리서','야고보서','베드로전서','베드로후서','요한일서','요한이서','요한삼서','유다서','요한계시록'];
begin
  if jsonb_typeof(p_input->'beforeSongs') is distinct from 'array' or jsonb_typeof(p_input->'afterSongs') is distinct from 'array' then return false; end if;
  before_count := jsonb_array_length(p_input->'beforeSongs');
  song_count := before_count + jsonb_array_length(p_input->'afterSongs');
  if song_count not between 1 and 8 then return false; end if;
  if jsonb_typeof(p_entries) is distinct from 'array' or jsonb_typeof(p_result) is distinct from 'object' then return false; end if;
  if jsonb_array_length(p_entries) <> song_count + 4 or octet_length(p_entries::text) > 60000
    or octet_length(p_result::text) > 65000
    or (p_result - array['songs','devotional','notes']) <> '{}'::jsonb
    or jsonb_typeof(p_result->'songs') is distinct from 'array'
    or jsonb_typeof(p_result->'devotional') is distinct from 'object'
    or jsonb_typeof(p_result->'notes') is distinct from 'array' then return false; end if;
  if jsonb_array_length(p_result->'songs') <> song_count or jsonb_array_length(p_result->'notes') > 8 then return false; end if;
  if p_entries->0 <> jsonb_build_object('title','기도','detail','시작기도')
    or p_entries->(before_count + 1) <> jsonb_build_object('title','기도','detail',E'릴레이 기도\n마무리 기도')
    or p_entries->(song_count + 3) <> jsonb_build_object('title','기도','detail',E'통성기도\n마무리 기도') then return false; end if;
  for position in 0..(song_count - 1) loop
    song := p_result->'songs'->position;
    row_index := case when position < before_count then position + 1 else position + 3 end;
    entry := p_entries->row_index;
    requested_title := case when position < before_count then p_input->'beforeSongs'->>position else p_input->'afterSongs'->>(position - before_count) end;
    if jsonb_typeof(song) is distinct from 'object' or jsonb_typeof(entry) is distinct from 'object' then return false; end if;
    if (song - array['requestedTitle','title','artist','lyricsUrl','scoreImageUrl','additionalScoreImageUrls','scoreSourceUrl','scoreKey','lyricsVerified','scoreImageVerified','verifiedAt']) <> '{}'::jsonb
      or song->>'requestedTitle' is distinct from requested_title
      or jsonb_typeof(song->'requestedTitle') is distinct from 'string'
      or jsonb_typeof(song->'title') is distinct from 'string'
      or char_length(btrim(song->>'title')) not between 1 and 120 or (song->>'title') ~ '[[:cntrl:]]'
      or jsonb_typeof(song->'artist') is distinct from 'string'
      or char_length(btrim(song->>'artist')) not between 1 and 120 or (song->>'artist') ~ '[[:cntrl:]]'
      or song->'lyricsVerified' is distinct from 'true'::jsonb
      or song->'scoreImageVerified' is distinct from 'true'::jsonb
      or jsonb_typeof(song->'verifiedAt') is distinct from 'string'
      or char_length(song->>'verifiedAt') > 64
      or (song->>'verifiedAt') !~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9]([.][0-9]+)?)?Z$'
      or (song ? 'scoreKey' and (jsonb_typeof(song->'scoreKey') is distinct from 'string' or char_length(btrim(song->>'scoreKey')) not between 1 and 40 or (song->>'scoreKey') ~ '[[:cntrl:]]'))
      then return false; end if;
    foreach url_key in array array['lyricsUrl','scoreImageUrl','scoreSourceUrl'] loop
      if jsonb_typeof(song->url_key) is distinct from 'string' or char_length(song->>url_key) > 2000
        or (song->>url_key) !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$' then return false; end if;
    end loop;
    if song ? 'additionalScoreImageUrls' then
      if jsonb_typeof(song->'additionalScoreImageUrls') is distinct from 'array' then return false; end if;
      if jsonb_array_length(song->'additionalScoreImageUrls') > 8 then return false; end if;
    end if;
    score_pages := jsonb_build_array(song->>'scoreImageUrl') || coalesce(song->'additionalScoreImageUrls','[]'::jsonb);
    if (select count(distinct value) from jsonb_array_elements(score_pages)) <> jsonb_array_length(score_pages) then return false; end if;
    score_labels := jsonb_build_object(song->>'lyricsUrl','가사');
    page_index := 0;
    for score_page in select value from jsonb_array_elements(score_pages) loop
      page_index := page_index + 1;
      if jsonb_typeof(score_page) is distinct from 'string'
        or char_length(score_page #>> '{}') > 2000
        or (score_page #>> '{}') !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$'
        or (score_page #>> '{}') in (song->>'lyricsUrl',song->>'scoreSourceUrl',p_result#>>'{devotional,sourceUrl}')
        or (score_page #>> '{}') ~* '^https://([A-Za-z0-9-]+[.])*(duranno[.]com|fondant[.]kr|cgntv[.]net)([:/?#]|$)'
        then return false; end if;
      score_labels := score_labels || jsonb_build_object(score_page #>> '{}',case when jsonb_array_length(score_pages)=1 then '악보' else '악보 '||page_index end);
    end loop;
    if (song->>'lyricsUrl') !~ '^https://music[.]bugs[.]co[.]kr/track/[0-9]+/?$'
      or entry->>'title' is distinct from '찬양' or entry->>'detail' is distinct from song->>'title'
      or song->>'scoreImageUrl' = song->>'lyricsUrl' or song->>'scoreImageUrl' = song->>'scoreSourceUrl'
      or (song->>'scoreImageUrl') ~* '^https://([A-Za-z0-9-]+[.])*(duranno[.]com|fondant[.]kr|cgntv[.]net)([:/?#]|$)'
      or song->>'scoreImageUrl' = p_result#>>'{devotional,sourceUrl}'
      or (entry - array['title','detail','sourceUrl','additionalSourceUrls','sourceLabels']) <> '{}'::jsonb
      or entry->>'sourceUrl' is distinct from song->>'lyricsUrl'
      or entry->'additionalSourceUrls' is distinct from score_pages
      or entry->'sourceLabels' is distinct from score_labels
      then return false; end if;
  end loop;
  devotional := p_result->'devotional';
  if (devotional - array['date','title','book','chapter','passage','sourceUrl','verifiedAt']) <> '{}'::jsonb
    or devotional->>'date' is distinct from p_input->>'eventDate'
    or jsonb_typeof(devotional->'date') is distinct from 'string'
    or jsonb_typeof(devotional->'title') is distinct from 'string'
    or char_length(btrim(devotional->>'title')) not between 1 and 120 or (devotional->>'title') ~ '[[:cntrl:]]'
    or jsonb_typeof(devotional->'passage') is distinct from 'string'
    or char_length(btrim(devotional->>'passage')) not between 1 and 120 or (devotional->>'passage') ~ '[[:cntrl:]]'
    or jsonb_typeof(devotional->'book') is distinct from 'number' or (devotional->>'book') !~ '^[1-9][0-9]?$'
    or jsonb_typeof(devotional->'chapter') is distinct from 'number' or (devotional->>'chapter') !~ '^[1-9][0-9]{0,2}$'
    or jsonb_typeof(devotional->'sourceUrl') is distinct from 'string' or char_length(devotional->>'sourceUrl') > 2000
    or (devotional->>'sourceUrl') !~ '^https://(www[.])?(duranno[.]com|fondant[.]kr)([/?#][^[:space:]]*)?$'
    or jsonb_typeof(devotional->'verifiedAt') is distinct from 'string' or char_length(devotional->>'verifiedAt') > 64
    or (devotional->>'verifiedAt') !~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9]([.][0-9]+)?)?Z$' then return false; end if;
  bible_url := 'http://www.holybible.or.kr/mobile/B_GAE/cgi-m/bibleftxt.php?VR=GAE&VL='
    || (devotional->>'book') || '&CN=' || (devotional->>'chapter') || '&CV=99';
  if not public.is_prayer_bible_link(bible_url) then return false; end if;
  verse_match := regexp_match(devotional->>'passage', '^' || book_names[(devotional->>'book')::integer]
    || ' ' || (devotional->>'chapter') || ':([1-9][0-9]{0,2})(?:[-–](?:([1-9][0-9]{0,2}):)?([1-9][0-9]{0,2}))?$');
  if verse_match is null then return false; end if;
  end_chapter := coalesce(verse_match[2]::integer,(devotional->>'chapter')::integer);
  if end_chapter < (devotional->>'chapter')::integer
    or not public.is_prayer_bible_link('http://www.holybible.or.kr/mobile/B_GAE/cgi-m/bibleftxt.php?VR=GAE&VL='
      ||(devotional->>'book')||'&CN='||end_chapter||'&CV=99')
    or (end_chapter = (devotional->>'chapter')::integer and coalesce(verse_match[3]::integer,verse_match[1]::integer) < verse_match[1]::integer)
    then return false; end if;
  entry := p_entries->(before_count + 2);
  if not public.is_prayer_bible_link(bible_url) or jsonb_typeof(entry) is distinct from 'object'
    or (entry - array['title','detail','sourceUrl','additionalSourceUrls','sourceLabels']) <> '{}'::jsonb
    or entry->>'title' is distinct from '묵상/나눔'
    or entry->>'detail' is distinct from (devotional->>'passage') || E'\n생명의삶 — ' || (devotional->>'title')
    or entry->>'sourceUrl' is distinct from bible_url
    or (entry ? 'additionalSourceUrls' and entry->'additionalSourceUrls' <> '[]'::jsonb) then return false; end if;
  for note in select * from jsonb_array_elements(p_result->'notes') loop
    if jsonb_typeof(note) is distinct from 'string' or char_length(btrim(note #>> '{}')) not between 1 and 300 then return false; end if;
  end loop;
  return true;
end;
$$;
revoke all on function public.valid_prayer_generation_result(jsonb, jsonb, jsonb) from public, anon, authenticated;

create or replace function public.create_prayer_generation_request(p_id uuid, p_input jsonb, p_token_hash text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare v_member_id uuid; request public.prayer_generation_requests%rowtype; v_event_date date; song jsonb;
begin
  v_member_id := public.require_prayer_generation_member();
  if p_id is null or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$'
    or jsonb_typeof(p_input) is distinct from 'object' then raise exception '생성 요청을 확인해주세요.'; end if;
  if (p_input - array['eventDate','beforeSongs','afterSongs']) <> '{}'::jsonb
    or jsonb_typeof(p_input->'eventDate') is distinct from 'string' or (p_input->>'eventDate') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or jsonb_typeof(p_input->'beforeSongs') is distinct from 'array'
    or jsonb_typeof(p_input->'afterSongs') is distinct from 'array' then raise exception '날짜와 찬양을 확인해주세요.'; end if;
  if jsonb_array_length(p_input->'beforeSongs') + jsonb_array_length(p_input->'afterSongs') not between 1 and 8 then
    raise exception '찬양은 총 1~8곡을 입력해주세요.';
  end if;
  begin v_event_date := (p_input->>'eventDate')::date;
  exception when invalid_datetime_format or datetime_field_overflow then raise exception '올바른 날짜를 선택해주세요.'; end;
  for song in select * from jsonb_array_elements((p_input->'beforeSongs') || (p_input->'afterSongs')) loop
    if jsonb_typeof(song) is distinct from 'string' or char_length(btrim(song #>> '{}')) not between 1 and 120
      or (song #>> '{}') <> btrim(song #>> '{}') or (song #>> '{}') ~ '[[:cntrl:]]' then
      raise exception '찬양 제목을 120자 이내로 입력해주세요.';
    end if;
  end loop;
  -- Serialize a member's admissions so simultaneous requests cannot evade limits.
  perform pg_advisory_xact_lock(hashtext('newavely.prayer_generation'), hashtext(v_member_id::text));
  perform public.expire_prayer_generation_requests(v_member_id);
  select * into request from public.prayer_generation_requests where id = p_id;
  if found then
    if request.member_id is distinct from v_member_id or request.requester_auth_user_id is distinct from auth.uid()
      or request.input is distinct from p_input or request.token_hash is distinct from p_token_hash then
      raise exception '같은 요청 번호의 입력이 다릅니다. 새로 요청해주세요.';
    end if;
    return public.prayer_generation_public(request);
  end if;
  if exists (select 1 from public.prayer_meetings as meeting where meeting.event_date = v_event_date) then
    raise exception '해당 날짜의 기도회가 이미 있습니다. 기존 기도회를 확인해주세요.';
  end if;
  update public.prayer_generation_requests as expired
    set status = 'failed', message = '요청 시간이 만료되었습니다. 새로 생성해주세요.', updated_at = clock_timestamp()
    where expired.event_date = v_event_date and expired.status in ('queued','running')
      and expired.expires_at <= clock_timestamp();
  if (select count(*) from public.prayer_generation_requests as recent
    where recent.member_id = v_member_id and recent.created_at >= clock_timestamp() - interval '1 hour') >= 5 then
    raise exception '기도회 자동 생성은 한 시간에 다섯 번까지 요청할 수 있습니다.';
  end if;
  if (select count(*) from public.prayer_generation_requests as pending
    where pending.member_id = v_member_id and pending.status in ('queued','running')) >= 2 then
    raise exception '진행 중인 생성 요청을 마치거나 취소한 뒤 다시 요청해주세요.';
  end if;
  insert into public.prayer_generation_requests(id, member_id, requester_auth_user_id, event_date, input, token_hash)
    values(p_id, v_member_id, auth.uid(), v_event_date, p_input, p_token_hash) returning * into request;
  perform public.record_audit_log('prayer_generation.create', 'prayer_generation_requests', request.id, null,
    jsonb_build_object('event_date',request.event_date,'input',request.input,'status',request.status), '{}'::jsonb);
  return public.prayer_generation_public(request);
exception when unique_violation then
  raise exception '해당 날짜의 생성 요청이 이미 진행 중입니다. 잠시 후 기도회를 확인해주세요.';
end;
$$;
revoke all on function public.create_prayer_generation_request(uuid, jsonb, text) from public, anon;
grant execute on function public.create_prayer_generation_request(uuid, jsonb, text) to authenticated;

create or replace function public.get_prayer_generation_request(p_id uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare v_member_id uuid; request public.prayer_generation_requests%rowtype;
begin
  v_member_id := public.require_prayer_generation_member();
  perform public.expire_prayer_generation_requests(v_member_id);
  select * into request from public.prayer_generation_requests as own
    where own.id = p_id and own.member_id = v_member_id and own.requester_auth_user_id = auth.uid();
  if not found then return null; end if;
  return public.prayer_generation_public(request);
end;
$$;
revoke all on function public.get_prayer_generation_request(uuid) from public, anon;
grant execute on function public.get_prayer_generation_request(uuid) to authenticated;

create or replace function public.list_prayer_generation_requests()
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare v_member_id uuid; request public.prayer_generation_requests%rowtype; results jsonb := '[]'::jsonb;
begin
  v_member_id := public.require_prayer_generation_member();
  perform public.expire_prayer_generation_requests(v_member_id);
  for request in select * from public.prayer_generation_requests as own
    where own.member_id = v_member_id and own.requester_auth_user_id = auth.uid()
    order by (own.status in ('queued','running')) desc, own.created_at desc, own.id desc limit 5 loop
    results := results || jsonb_build_array(public.prayer_generation_public(request));
  end loop;
  return results;
end;
$$;
revoke all on function public.list_prayer_generation_requests() from public, anon;
grant execute on function public.list_prayer_generation_requests() to authenticated;

create or replace function public.mark_prayer_generation_dispatched(p_id uuid, p_api_trigger_id text, p_run_id text default null, p_conversation_url text default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare v_member_id uuid; request public.prayer_generation_requests%rowtype;
begin
  v_member_id := public.require_prayer_generation_member();
  perform public.expire_prayer_generation_requests(v_member_id);
  select * into request from public.prayer_generation_requests as own
    where own.id = p_id and own.member_id = v_member_id and own.requester_auth_user_id = auth.uid() for update;
  if not found then raise exception '생성 요청을 찾을 수 없습니다.'; end if;
  if p_api_trigger_id is null or p_api_trigger_id !~ '^agtch_[A-Za-z0-9_-]{1,160}$'
    or (p_run_id is not null and p_run_id !~ '^apirun_[A-Za-z0-9_-]{1,160}$')
    or (p_conversation_url is not null and (char_length(p_conversation_url) > 2000 or p_conversation_url !~ '^https://chatgpt[.]com/[^[:space:]]+$')) then
    raise exception '에이전트 접수 정보를 확인해주세요.';
  end if;
  if (request.api_trigger_id is not null and request.api_trigger_id <> p_api_trigger_id)
    or (request.run_id is not null and request.run_id is distinct from p_run_id) then
    raise exception '이미 접수된 요청의 실행 정보를 바꿀 수 없습니다.';
  end if;
  update public.prayer_generation_requests set api_trigger_id = p_api_trigger_id, run_id = p_run_id,
    conversation_url = p_conversation_url, dispatched_at = coalesce(dispatched_at,clock_timestamp()), updated_at = clock_timestamp(),
    message = case when status = 'queued' then '생성 요청을 접수했습니다. 찬양과 말씀 자료를 확인하고 있습니다.' else message end
    where id = request.id returning * into request;
  return public.prayer_generation_public(request);
end;
$$;
revoke all on function public.mark_prayer_generation_dispatched(uuid, text, text, text) from public, anon;
grant execute on function public.mark_prayer_generation_dispatched(uuid, text, text, text) to authenticated;

create or replace function public.fail_prayer_generation_dispatch(p_id uuid, p_message text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare v_member_id uuid; request public.prayer_generation_requests%rowtype;
begin
  v_member_id := public.require_prayer_generation_member();
  perform public.expire_prayer_generation_requests(v_member_id);
  select * into request from public.prayer_generation_requests as own
    where own.id = p_id and own.member_id = v_member_id and own.requester_auth_user_id = auth.uid() for update;
  if not found then raise exception '생성 요청을 찾을 수 없습니다.'; end if;
  if p_message is null or char_length(btrim(p_message)) not between 1 and 500 then raise exception '처리 결과를 확인해주세요.'; end if;
  if request.status in ('queued','running') then
    update public.prayer_generation_requests set status = 'failed', message = btrim(p_message), updated_at = clock_timestamp()
      where id = request.id returning * into request;
  end if;
  return public.prayer_generation_public(request);
end;
$$;
revoke all on function public.fail_prayer_generation_dispatch(uuid, text) from public, anon;
grant execute on function public.fail_prayer_generation_dispatch(uuid, text) to authenticated;

create or replace function public.cancel_prayer_generation_request(p_id uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare v_member_id uuid; request public.prayer_generation_requests%rowtype;
begin
  v_member_id := public.require_prayer_generation_member();
  perform public.expire_prayer_generation_requests(v_member_id);
  select * into request from public.prayer_generation_requests as own
    where own.id = p_id and own.member_id = v_member_id and own.requester_auth_user_id = auth.uid() for update;
  if not found then raise exception '생성 요청을 찾을 수 없습니다.'; end if;
  if request.status in ('queued','running') then
    update public.prayer_generation_requests set status = 'cancelled', message = '생성 요청을 취소했습니다.', updated_at = clock_timestamp()
      where id = request.id returning * into request;
    perform public.record_audit_log('prayer_generation.cancel', 'prayer_generation_requests', request.id,
      null, jsonb_build_object('status','cancelled'), '{}'::jsonb);
  end if;
  return public.prayer_generation_public(request);
end;
$$;
revoke all on function public.cancel_prayer_generation_request(uuid) from public, anon;
grant execute on function public.cancel_prayer_generation_request(uuid) to authenticated;

create or replace function public.claim_prayer_generation_poll(p_id uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare v_member_id uuid; request public.prayer_generation_requests%rowtype;
begin
  v_member_id := public.require_prayer_generation_member();
  perform public.expire_prayer_generation_requests(v_member_id);
  select * into request from public.prayer_generation_requests as own
    where own.id = p_id and own.member_id = v_member_id and own.requester_auth_user_id = auth.uid() for update;
  if not found then raise exception '생성 요청을 찾을 수 없습니다.'; end if;
  -- Only the app server knows the capability for an app-created request.
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$'
    or request.token_hash is distinct from encode(sha256(convert_to(p_token, 'UTF8')), 'hex') then
    raise exception '요청 인증을 확인해주세요.';
  end if;
  if request.status not in ('queued','running') or request.run_id is null or request.api_trigger_id is null
    or request.polled_at > clock_timestamp() - interval '15 seconds' then return null; end if;
  update public.prayer_generation_requests set polled_at = clock_timestamp() where id = request.id;
  return jsonb_build_object('api_trigger_id',request.api_trigger_id,'run_id',request.run_id);
end;
$$;
revoke all on function public.claim_prayer_generation_poll(uuid, text) from public, anon;
grant execute on function public.claim_prayer_generation_poll(uuid, text) to authenticated;

create or replace function public.get_prayer_generation_task(p_id uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype;
begin
  request := public.lock_prayer_generation_callback(p_id, p_token);
  return jsonb_build_object('id',request.id,'input',request.input,'status',request.status,
    'created_at',request.created_at,'expires_at',request.expires_at);
end;
$$;
revoke all on function public.get_prayer_generation_task(uuid, text) from public;
grant execute on function public.get_prayer_generation_task(uuid, text) to anon, authenticated;

create or replace function public.report_prayer_generation_status(p_id uuid, p_token text, p_status text, p_message text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype;
begin
  request := public.lock_prayer_generation_callback(p_id, p_token);
  if p_status is null or p_status not in ('running','needs_input','failed')
    or p_message is null or char_length(btrim(p_message)) not between 1 and 300
    or strpos(p_message,p_token) > 0 then raise exception '처리 상태를 확인해주세요.'; end if;
  if request.status in ('queued','running') then
    update public.prayer_generation_requests set status = p_status, message = btrim(p_message), updated_at = clock_timestamp()
      where id = request.id returning * into request;
  end if;
  return public.prayer_generation_public(request);
end;
$$;
revoke all on function public.report_prayer_generation_status(uuid, text, text, text) from public;
grant execute on function public.report_prayer_generation_status(uuid, text, text, text) to anon, authenticated;

create or replace function public.complete_prayer_generation_request(p_id uuid, p_token text, p_entries jsonb, p_result jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype; saved jsonb;
  prior_sub text; prior_claims text; date_conflict boolean := false; checked jsonb; verified_at timestamptz;
begin
  request := public.lock_prayer_generation_callback(p_id, p_token);
  if request.status = 'completed' then return public.prayer_generation_public(request); end if;
  if request.status not in ('queued','running') then raise exception '종료된 생성 요청입니다. 새로 요청해주세요.'; end if;
  if strpos(p_entries::text,p_token) > 0 or strpos(p_result::text,p_token) > 0
    or not public.valid_prayer_generation_result(request.input, p_entries, p_result) then
    raise exception '찬양, 악보, 말씀의 확인 결과를 다시 확인해주세요.';
  end if;
  for checked in select * from jsonb_array_elements((p_result->'songs') || jsonb_build_array(p_result->'devotional')) loop
    begin verified_at := (checked->>'verifiedAt')::timestamptz;
    exception when invalid_datetime_format or datetime_field_overflow then
      raise exception '자료를 이번 요청에서 다시 확인해주세요.';
    end;
    if verified_at > clock_timestamp() + interval '5 minutes'
      or verified_at < greatest(request.created_at - interval '5 minutes', clock_timestamp() - interval '24 hours') then
      raise exception '자료를 이번 요청에서 다시 확인해주세요.';
    end if;
  end loop;
  if exists (select 1 from public.prayer_meetings where event_date = request.event_date) then
    date_conflict := true;
  else
    -- The capability has already been checked and its original member is locked.
    -- Delegate only this new, fixed-date save to the existing validation/audit RPC.
    -- No caller-supplied identity, meeting ID, version or event date is accepted.
    prior_sub := current_setting('request.jwt.claim.sub', true);
    prior_claims := current_setting('request.jwt.claims', true);
    begin
      perform set_config('request.jwt.claim.sub', request.requester_auth_user_id::text, true);
      perform set_config('request.jwt.claims', jsonb_build_object('sub',request.requester_auth_user_id,'role','authenticated')::text, true);
      saved := public.save_prayer_meeting(null, 0, request.event_date, p_entries);
      perform public.record_audit_log('prayer_generation.complete','prayer_generation_requests',request.id,
        null,jsonb_build_object('meeting_id',saved->'id','status','completed'),jsonb_build_object('source','workspace_agent'));
      perform set_config('request.jwt.claim.sub', coalesce(prior_sub,''), true);
      perform set_config('request.jwt.claims', coalesce(prior_claims,''), true);
    exception when others then
      perform set_config('request.jwt.claim.sub', coalesce(prior_sub,''), true);
      perform set_config('request.jwt.claims', coalesce(prior_claims,''), true);
      -- A manual save may win the date uniqueness race after the first check.
      -- Preserve that meeting and expose a conflict; all other save errors escape.
      if sqlstate = 'P0001' and exists (select 1 from public.prayer_meetings where event_date = request.event_date) then
        date_conflict := true;
      else raise; end if;
    end;
  end if;
  if date_conflict then
    update public.prayer_generation_requests set status = 'needs_input',
      message = '해당 날짜의 기도회가 이미 만들어졌습니다. 기존 기도회를 확인해주세요.', updated_at = clock_timestamp()
      where id = request.id returning * into request;
  else
    update public.prayer_generation_requests set status = 'completed', message = '기도회를 생성하고 저장했습니다.',
      meeting_id = (saved->>'id')::uuid, result = p_result, updated_at = clock_timestamp()
      where id = request.id returning * into request;
  end if;
  return public.prayer_generation_public(request);
end;
$$;
revoke all on function public.complete_prayer_generation_request(uuid, text, jsonb, jsonb) from public;
grant execute on function public.complete_prayer_generation_request(uuid, text, jsonb, jsonb) to anon, authenticated;

-- Apply after 052. At most one Responses POST per request, including uncertain network outcomes.
create or replace function public.reserve_prayer_response_dispatch(p_id uuid, p_token text)
returns boolean language plpgsql security definer set search_path = pg_catalog, public
as $$
declare v_member_id uuid; request public.prayer_generation_requests%rowtype;
begin
  v_member_id := public.require_prayer_generation_member();
  perform public.expire_prayer_generation_requests(v_member_id);
  select * into request from public.prayer_generation_requests as own
    where own.id = p_id and own.member_id = v_member_id and own.requester_auth_user_id = auth.uid() for update;
  if not found or p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$'
    or request.token_hash is distinct from encode(sha256(convert_to(p_token, 'UTF8')), 'hex') then
    raise exception '생성 요청 인증을 확인해주세요.';
  end if;
  if request.status not in ('queued','running') or request.expires_at <= clock_timestamp()
    or request.dispatched_at is not null then return false; end if;
  update public.prayer_generation_requests set api_trigger_id = 'responses_v1', dispatched_at = clock_timestamp(),
    updated_at = clock_timestamp() where id = p_id;
  return true;
end;
$$;
revoke all on function public.reserve_prayer_response_dispatch(uuid,text) from public, anon;
grant execute on function public.reserve_prayer_response_dispatch(uuid,text) to authenticated;

create or replace function public.mark_prayer_response_dispatched(p_id uuid, p_token text, p_response_id text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare v_member_id uuid; request public.prayer_generation_requests%rowtype;
begin
  v_member_id := public.require_prayer_generation_member();
  select * into request from public.prayer_generation_requests as own
    where own.id = p_id and own.member_id = v_member_id and own.requester_auth_user_id = auth.uid() for update;
  if not found or p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$'
    or request.token_hash is distinct from encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
    or request.api_trigger_id is distinct from 'responses_v1' or request.dispatched_at is null
    or p_response_id is null or p_response_id !~ '^resp_[A-Za-z0-9_-]{1,160}$'
    or (request.run_id is not null and request.run_id <> p_response_id) then
    raise exception '생성 요청 접수 정보를 확인해주세요.';
  end if;
  update public.prayer_generation_requests set run_id = p_response_id, updated_at = clock_timestamp()
    where id = p_id returning * into request;
  return public.prayer_generation_public(request);
end;
$$;
revoke all on function public.mark_prayer_response_dispatched(uuid,text,text) from public, anon;
grant execute on function public.mark_prayer_response_dispatched(uuid,text,text) to authenticated;

create or replace function public.get_prayer_generation_task(p_id uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype;
begin
  request := public.lock_prayer_generation_callback(p_id, p_token);
  return jsonb_build_object('id',request.id,'input',request.input,'status',request.status,
    'api_trigger_id',request.api_trigger_id,'created_at',request.created_at,'expires_at',request.expires_at);
end;
$$;
revoke all on function public.get_prayer_generation_task(uuid,text) from public;
grant execute on function public.get_prayer_generation_task(uuid,text) to anon, authenticated;

-- Apply after 053. The app worker keeps the capability server-side; no AI callback is needed.
create or replace function public.claim_prayer_response_result(p_id uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype;
begin
  request := public.lock_prayer_generation_callback(p_id, p_token);
  if request.status not in ('queued','running') or request.api_trigger_id is distinct from 'responses_v1' then
    return jsonb_build_object('state','done');
  end if;
  if request.run_id is null or request.polled_at > clock_timestamp() - interval '45 seconds' then
    return jsonb_build_object('state','busy');
  end if;
  update public.prayer_generation_requests set polled_at = clock_timestamp() where id = request.id;
  return jsonb_build_object('state','claimed','run_id',request.run_id);
end;
$$;
revoke all on function public.claim_prayer_response_result(uuid,text) from public;
grant execute on function public.claim_prayer_response_result(uuid,text) to anon, authenticated;

-- Apply before deploying the optimized attendance actions.
create or replace function public.set_member_attendance(
  p_member_id uuid, p_event_ids uuid[], p_present boolean
) returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  actor members%rowtype;
  target_group uuid;
  event_id_to_save uuid;
  before_row attendance_records%rowtype;
  after_row attendance_records%rowtype;
  inserted_id uuid;
  event_count integer;
begin
  select * into actor from members where auth_user_id = auth.uid();
  if actor.id is null or actor.status not in ('active', 'care')
    or actor.role not in ('owner', 'admin', 'leader', 'staff', 'assistant')
    or exists (select 1 from deleted_auth_users where auth_user_id = auth.uid()) then
    raise exception '출석 변경 권한이 없습니다.' using errcode = '42501';
  end if;
  if p_member_id is null or p_present is null or p_event_ids is null
    or cardinality(p_event_ids) not between 1 and 2
    or array_position(p_event_ids, null) is not null
    or (select count(distinct id) from unnest(p_event_ids) id) <> cardinality(p_event_ids) then
    raise exception '출석 요청이 올바르지 않습니다.';
  end if;
  select group_id into target_group from members where id = p_member_id;
  if not found then raise exception '멤버를 찾을 수 없습니다.'; end if;
  if actor.id <> p_member_id then
    if actor.role = 'staff' and not (
      coalesce(target_group = actor.group_id, false)
      or exists (select 1 from groups where id = target_group and leader_member_id = actor.id)
    ) then raise exception '본인 순의 출석만 변경할 수 있습니다.' using errcode = '42501'; end if;
    if actor.role = 'assistant' and not coalesce(target_group = actor.group_id, false) then
      raise exception '본인 순의 출석만 변경할 수 있습니다.' using errcode = '42501';
    end if;
  end if;
  select count(*) into event_count from attendance_events where id = any(p_event_ids);
  if event_count <> cardinality(p_event_ids) then raise exception '출석 이벤트를 찾을 수 없습니다.'; end if;
  if event_count = 2 and not (
    select count(distinct event_date) = 1 and count(distinct title) = 2
      and bool_and(title in ('주일 예배', '순모임'))
    from attendance_events where id = any(p_event_ids)
  ) then raise exception '같은 날짜의 예배와 순모임만 함께 변경할 수 있습니다.'; end if;

  -- Stable lock order also serializes requests for records that do not yet exist.
  for event_id_to_save in select id from unnest(p_event_ids) id order by id loop
    perform pg_advisory_xact_lock(hashtextextended(p_member_id::text || ':' || event_id_to_save::text, 0));
    inserted_id := null;
    insert into attendance_records(event_id, member_id, status)
    values (event_id_to_save, p_member_id, 'absent')
    on conflict (event_id, member_id) do nothing returning id into inserted_id;
    select * into before_row from attendance_records
      where event_id = event_id_to_save and member_id = p_member_id for update;
    if not found then raise exception '출석 기록에 접근할 수 없습니다.' using errcode = '42501'; end if;
    update attendance_records set
      status = case when p_present then 'present'::attendance_status
        when coalesce(note, '') <> '' or excuse_start_date is not null or excuse_end_date is not null
          then 'excused'::attendance_status else 'absent'::attendance_status end,
      checked_by_member_id = actor.id, checked_at = clock_timestamp()
      where id = before_row.id returning * into after_row;
    if not found then raise exception '출석 기록을 변경할 수 없습니다.' using errcode = '42501'; end if;
    perform record_audit_log('attendance.toggle', 'attendance_records', after_row.id,
      case when inserted_id is null then to_jsonb(before_row) else null end,
      to_jsonb(after_row),
      jsonb_build_object('eventId', event_id_to_save, 'memberId', p_member_id,
        'nextPresent', p_present, 'combined', event_count = 2));
  end loop;
end;
$$;
revoke all on function public.set_member_attendance(uuid, uuid[], boolean) from public, anon;
grant execute on function public.set_member_attendance(uuid, uuid[], boolean) to authenticated;

-- Apply before deploying request-only registration.
-- Auth accounts remain in auth.users; no roster insert occurs during login.
drop policy if exists "registration insert boundary" on public.members;
create policy "registration insert boundary" on public.members as restrictive for insert to authenticated
with check (public.is_registered_member());

create or replace function public.get_unregistered_accounts()
returns table(auth_user_id uuid, name text, email text, created_at timestamptz, legacy_member_id uuid)
language plpgsql security definer set search_path = public as $$
begin
  if not exists(select 1 from members actor where actor.auth_user_id=auth.uid() and actor.role in ('owner','admin') and actor.status in ('active','care'))
    or exists(select 1 from deleted_auth_users blocked where blocked.auth_user_id=auth.uid()) then
    raise exception '관리자 권한이 필요합니다.' using errcode='42501';
  end if;
  return query
  select u.id, coalesce(nullif(u.raw_user_meta_data->>'full_name',''),nullif(u.raw_user_meta_data->>'name',''),u.email,'미승인 계정')::text,
    u.email::text,u.created_at,m.id
  from auth.users u left join members m on m.auth_user_id=u.id
  where (m.id is null or m.status='new')
    and not exists(select 1 from deleted_auth_users d where d.auth_user_id=u.id)
    and not exists(select 1 from member_link_requests r where r.requester_member_id=m.id)
  order by u.created_at desc;
end $$;
revoke all on function public.get_unregistered_accounts() from public,anon;
grant execute on function public.get_unregistered_accounts() to authenticated;

create or replace function public.request_account_registration(p_note text default '',p_auth_user_id uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  account_id uuid := coalesce(p_auth_user_id,auth.uid());
  account auth.users%rowtype;
  profile members%rowtype;
  latest member_link_requests%rowtype;
  inserted member_link_requests%rowtype;
  normalized_email text;
begin
  if auth.uid() is null or account_id is null
    or exists(select 1 from deleted_auth_users where auth_user_id in (auth.uid(),account_id)) then
    raise exception '로그인 계정을 확인해주세요.' using errcode='42501';
  end if;
  if p_auth_user_id is not null and not exists(
    select 1 from members where auth_user_id=auth.uid() and role in ('owner','admin') and status in ('active','care')
  ) then raise exception '관리자 권한이 필요합니다.' using errcode='42501'; end if;
  if length(coalesce(p_note,'')) > 2000 then raise exception '메모는 2000자 이내로 입력해주세요.'; end if;
  -- One request/profile per account, even across simultaneous self/admin requests.
  perform pg_advisory_xact_lock(hashtextextended('registration:' || account_id::text,0));
  select * into account from auth.users where id=account_id for update;
  if not found then raise exception '계정을 찾을 수 없습니다.'; end if;
  select * into profile from members where auth_user_id=account_id for update;
  if found and profile.status <> 'new' then raise exception '이미 등록되었거나 비활성화된 계정입니다.'; end if;
  if profile.id is null then
    normalized_email := lower(trim(account.email));
    if normalized_email like '%@merged.local' or exists(select 1 from members where email=normalized_email) then normalized_email:=null; end if;
    begin
      insert into members(auth_user_id,name,email,role,status,custom_fields)
      values(account_id,coalesce(nullif(account.raw_user_meta_data->>'full_name',''),nullif(account.raw_user_meta_data->>'name',''),account.email,'새 로그인 사용자'),
        normalized_email,'member','new',jsonb_build_object('google_account_name',account.raw_user_meta_data->>'full_name',
        'google_account_email',account.email,'onboarding_status','profile_link_required'))
      returning * into profile;
    exception when unique_violation then
      -- A roster email may be inserted concurrently. Never auto-link by email.
      insert into members(auth_user_id,name,role,status,custom_fields)
      values(account_id,coalesce(account.raw_user_meta_data->>'full_name',account.email,'새 로그인 사용자'),'member','new',
        jsonb_build_object('google_account_email',account.email,'onboarding_status','profile_link_required'))
      returning * into profile;
    end;
  end if;
  select * into latest from member_link_requests where requester_member_id=profile.id order by created_at desc limit 1;
  if latest.status='pending' then return latest.id; end if;
  if latest.id is not null then raise exception '기존 요청 이력을 관리자에게 확인해주세요.'; end if;
  insert into member_link_requests(requester_member_id,note) values(profile.id,coalesce(p_note,'')) returning * into inserted;
  perform record_audit_log('member_link_request.create','member_link_requests',inserted.id,null,to_jsonb(inserted),
    jsonb_build_object('admin_initiated',p_auth_user_id is not null));
  return inserted.id;
end $$;
revoke all on function public.request_account_registration(text,uuid) from public,anon;
grant execute on function public.request_account_registration(text,uuid) to authenticated;



-- Apply after 061. Optional URL-keyed image/external display preferences.
create or replace function public.valid_prayer_additional_links(entry jsonb)
returns boolean language plpgsql immutable set search_path = public
as $$
declare link jsonb; value text; label_key text; label_value jsonb;
begin
  if entry ? 'sourceModes' then
    if jsonb_typeof(entry->'sourceModes') is distinct from 'object' then return false; end if;
    if (select count(*) from jsonb_object_keys(entry->'sourceModes')) > 10 then return false; end if;
    for label_key, label_value in select * from jsonb_each(entry->'sourceModes') loop
      if jsonb_typeof(label_value) is distinct from 'string' or (label_value #>> '{}') not in ('image','external') then return false; end if;
      if label_key is distinct from entry->>'sourceUrl'
        and not coalesce((entry->'additionalSourceUrls') ? label_key, false) then return false; end if;
    end loop;
  end if;
  if entry ? 'sourceLabels' then
    if jsonb_typeof(entry->'sourceLabels') is distinct from 'object' then return false; end if;
    if (select count(*) from jsonb_object_keys(entry->'sourceLabels')) > 10 then return false; end if;
    for label_key, label_value in select * from jsonb_each(entry->'sourceLabels') loop
      if jsonb_typeof(label_value) is distinct from 'string' or char_length(label_value #>> '{}') > 120 then return false; end if;
      if label_key is distinct from entry->>'sourceUrl'
        and not coalesce((entry->'additionalSourceUrls') ? label_key, false) then return false; end if;
    end loop;
  end if;
  if not (entry ? 'additionalSourceUrls') then return true; end if;
  if jsonb_typeof(entry->'additionalSourceUrls') is distinct from 'array' then return false; end if;
  if jsonb_array_length(entry->'additionalSourceUrls') > 9 then return false; end if;
  for link in select * from jsonb_array_elements(entry->'additionalSourceUrls') loop
    if jsonb_typeof(link) is distinct from 'string' then return false; end if;
    value := link #>> '{}';
    if char_length(value) > 2000 or (value <> ''
      and value !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$'
      and not public.is_prayer_bible_link(value)) then return false; end if;
  end loop;
  return true;
end;
$$;

create or replace function public.save_prayer_meeting(p_id uuid, p_version integer, p_event_date date, p_entries jsonb)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  prior prayer_meetings%rowtype;
  saved prayer_meetings%rowtype;
  entry jsonb;
begin
  if auth.uid() is null or current_member_id() is null or not coalesce(current_member_status() in ('active', 'care'), false) then
    raise exception '로그인한 활성 멤버만 수정할 수 있습니다.';
  end if;
  if p_event_date is null or p_version is null or p_version < 0 then
    raise exception '날짜와 버전을 확인해주세요.';
  end if;
  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then
    raise exception '올바른 순서를 입력해주세요.';
  end if;
  if jsonb_array_length(p_entries) not between 1 and 100 then
    raise exception '순서는 1개에서 100개까지 등록할 수 있습니다.';
  end if;
  for entry in select value from jsonb_array_elements(p_entries) loop
    if jsonb_typeof(entry) <> 'object' or jsonb_typeof(entry->'title') is distinct from 'string'
       or char_length(btrim(entry->>'title')) not between 1 and 120
       or jsonb_typeof(entry->'detail') is distinct from 'string' or char_length(entry->>'detail') > 500
       or (entry - 'title' - 'detail' - 'sourceUrl' - 'additionalSourceUrls' - 'sourceLabels' - 'sourceModes') <> '{}'::jsonb then
      raise exception '항목 이름과 상세 내용을 확인해주세요.';
    end if;
    if entry ? 'sourceUrl' and (
      jsonb_typeof(entry->'sourceUrl') is distinct from 'string'
      or char_length(entry->>'sourceUrl') > 2000
      or ((entry->>'sourceUrl') <> '' and (entry->>'sourceUrl') !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$' and not public.is_prayer_bible_link(entry->>'sourceUrl'))
    ) then raise exception '원문 링크를 확인해주세요.'; end if;
    if not public.valid_prayer_additional_links(entry) then raise exception '추가 링크를 확인해주세요.'; end if;
  end loop;
  if p_id is null then
    if p_version <> 0 then raise exception '새 기도회 버전이 올바르지 않습니다.'; end if;
    insert into prayer_meetings(event_date, entries) values(p_event_date, p_entries) returning * into saved;
  else
    select * into prior from prayer_meetings where id = p_id for update;
    if not found then raise exception '기도회를 찾을 수 없습니다.'; end if;
    if prior.version <> p_version then
      raise exception '다른 멤버가 먼저 수정했습니다. 작성 내용을 보관한 뒤 최신 순서를 다시 열어주세요.';
    end if;
    update prayer_meetings set event_date = p_event_date, entries = p_entries,
      version = version + 1, updated_at = now() where id = p_id returning * into saved;
  end if;
  perform record_audit_log(
    case when p_id is null then 'prayer.create' else 'prayer.update' end,
    'prayer_meetings', saved.id,
    case when p_id is null then null else to_jsonb(prior) end, to_jsonb(saved), '{}'::jsonb);
  return to_jsonb(saved);
exception when unique_violation then
  raise exception '해당 날짜의 기도회가 이미 있습니다. 기존 기도회를 수정해주세요.';
end;
$$;

create or replace function public.save_prayer_template(p_id uuid, p_version integer, p_name text, p_entries jsonb)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare prior prayer_templates%rowtype; saved prayer_templates%rowtype; entry jsonb;
begin
  if not public.is_registered_member() then raise exception '멤버 등록 승인 후 템플릿을 사용할 수 있습니다.'; end if;
  if p_version is null or p_version < 0 or p_name is null or char_length(btrim(p_name)) not between 1 and 80 then
    raise exception '템플릿 이름과 버전을 확인해주세요.';
  end if;
  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then raise exception '순서를 확인해주세요.'; end if;
  if jsonb_array_length(p_entries) not between 1 and 100 then raise exception '순서는 1개에서 100개까지 등록할 수 있습니다.'; end if;
  for entry in select value from jsonb_array_elements(p_entries) loop
    if jsonb_typeof(entry) <> 'object' or jsonb_typeof(entry->'title') is distinct from 'string'
      or char_length(btrim(entry->>'title')) not between 1 and 120
      or jsonb_typeof(entry->'detail') is distinct from 'string' or char_length(entry->>'detail') > 500
      or (entry - 'title' - 'detail' - 'sourceUrl' - 'additionalSourceUrls' - 'sourceLabels' - 'sourceModes') <> '{}'::jsonb then
      raise exception '항목 이름과 내용을 확인해주세요.';
    end if;
    if entry ? 'sourceUrl' and (jsonb_typeof(entry->'sourceUrl') is distinct from 'string'
      or char_length(entry->>'sourceUrl') > 2000
      or ((entry->>'sourceUrl') <> '' and (entry->>'sourceUrl') !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$' and not public.is_prayer_bible_link(entry->>'sourceUrl')))
      then raise exception '원문 링크를 확인해주세요.'; end if;
    if not public.valid_prayer_additional_links(entry) then raise exception '추가 링크를 확인해주세요.'; end if;
  end loop;
  if p_id is null then
    if p_version <> 0 then raise exception '새 템플릿 버전을 확인해주세요.'; end if;
    insert into prayer_templates(name, entries) values(btrim(p_name), p_entries) returning * into saved;
  else
    select * into prior from prayer_templates where id = p_id for update;
    if not found then raise exception '템플릿이 삭제되었습니다. 목록을 새로고침해주세요.'; end if;
    if prior.version <> p_version then raise exception '다른 멤버가 변경했습니다. 목록을 새로고침한 후 다시 확인해주세요.'; end if;
    update prayer_templates set name=btrim(p_name), entries=p_entries, version=version+1, updated_at=now()
      where id=p_id returning * into saved;
  end if;
  perform record_audit_log(case when p_id is null then 'prayer_template.create' else 'prayer_template.update' end,
    'prayer_templates', saved.id, case when p_id is null then null else to_jsonb(prior) end, to_jsonb(saved));
  return to_jsonb(saved);
end;
$$;

-- Private recovery drafts never create or update a published meeting.
alter table public.prayer_generation_requests add column if not exists draft jsonb;

create or replace function public.prayer_generation_public(p_request public.prayer_generation_requests)
returns jsonb language plpgsql immutable set search_path = pg_catalog, public
as $$
declare summary jsonb;
begin
  if p_request.result is not null then
    summary := jsonb_build_object(
      'songs', (select jsonb_agg(jsonb_build_object('title', song->'title', 'artist', song->'artist') order by position)
        from jsonb_array_elements(p_request.result->'songs') with ordinality as items(song, position)),
      'passage', p_request.result #> '{devotional,passage}',
      'devotionalTitle', p_request.result #> '{devotional,title}',
      'notes', p_request.result->'notes');
  end if;
  return jsonb_build_object(
    'id', p_request.id, 'event_date', p_request.event_date, 'input', p_request.input,
    'status', p_request.status, 'message', p_request.message, 'meeting_id', p_request.meeting_id,
    'draft', p_request.draft, 'result_summary', summary, 'created_at', p_request.created_at, 'updated_at', p_request.updated_at,
    'expires_at', p_request.expires_at, 'dispatched', p_request.dispatched_at is not null);
end;
$$;
revoke all on function public.prayer_generation_public(public.prayer_generation_requests) from public, anon, authenticated;

create or replace function public.save_prayer_generation_draft(p_id uuid, p_token text, p_draft jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype; entry jsonb; issue jsonb; url text;
begin
  request := public.lock_prayer_generation_callback(p_id, p_token);
  if request.status = 'needs_input' and request.draft is not null then return public.prayer_generation_public(request); end if;
  if request.status not in ('queued','running') then raise exception 'Request is no longer active.'; end if;
  if p_draft is null or jsonb_typeof(p_draft) <> 'object' or (p_draft - 'eventDate' - 'entries' - 'issues') <> '{}'
    or p_draft->>'eventDate' is distinct from request.event_date::text
    or jsonb_typeof(p_draft->'entries') is distinct from 'array'
    or jsonb_typeof(p_draft->'issues') is distinct from 'array'
    or length(p_draft::text) > 250000 or strpos(p_draft::text,p_token) > 0 then raise exception 'Invalid draft.'; end if;
  if jsonb_array_length(p_draft->'entries') <> jsonb_array_length(request.input->'beforeSongs') + jsonb_array_length(request.input->'afterSongs') + 4
    or jsonb_array_length(p_draft->'issues') > 24 then raise exception 'Invalid draft length.'; end if;
  for entry in select value from jsonb_array_elements(p_draft->'entries') loop
    if jsonb_typeof(entry) <> 'object' or (entry - 'title' - 'detail' - 'sourceUrl' - 'additionalSourceUrls' - 'sourceLabels') <> '{}'
      or jsonb_typeof(entry->'title') is distinct from 'string' or length(entry->>'title') not between 1 and 120
      or jsonb_typeof(entry->'detail') is distinct from 'string' or length(entry->>'detail') > 500 then raise exception 'Invalid draft entry.'; end if;
    if entry ? 'sourceUrl' and jsonb_typeof(entry->'sourceUrl') <> 'string' then raise exception 'Invalid URL.'; end if;
    if entry ? 'additionalSourceUrls' and jsonb_typeof(entry->'additionalSourceUrls') <> 'array' then raise exception 'Invalid links.'; end if;
    if jsonb_array_length(coalesce(entry->'additionalSourceUrls','[]')) > 9 then raise exception 'Too many links.'; end if;
    for url in select value from jsonb_array_elements_text(coalesce(entry->'additionalSourceUrls','[]') || case when entry ? 'sourceUrl' then jsonb_build_array(entry->'sourceUrl') else '[]'::jsonb end) loop
      if url is null or length(url) > 2000 or (url !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}([/?#][^[:space:]]*)?$'
        and url !~ '^http://www[.]holybible[.]or[.]kr/mobile/B_GAE/cgi-m/bibleftxt[.]php[?]VR=GAE&VL=[1-9][0-9]?&CN=[1-9][0-9]{0,2}&CV=99$') then raise exception 'Invalid draft link.'; end if;
    end loop;
    if entry ? 'sourceLabels' then
      if jsonb_typeof(entry->'sourceLabels') <> 'object' then raise exception 'Invalid labels.'; end if;
      if (select count(*) from jsonb_each(entry->'sourceLabels')) > 10
        or exists(select 1 from jsonb_each(entry->'sourceLabels') l where jsonb_typeof(l.value) <> 'string' or length(l.value #>> '{}') > 120
          or not (coalesce(entry->'additionalSourceUrls','[]') || jsonb_build_array(entry->'sourceUrl')) @> jsonb_build_array(l.key)) then raise exception 'Invalid labels.'; end if;
    end if;
  end loop;
  for issue in select value from jsonb_array_elements(p_draft->'issues') loop
    if jsonb_typeof(issue) <> 'object' or (issue - 'entryIndex' - 'message') <> '{}'
      or jsonb_typeof(issue->'entryIndex') is distinct from 'number' or (issue->>'entryIndex') !~ '^[0-9]+$'
      or (issue->>'entryIndex')::integer >= jsonb_array_length(p_draft->'entries')
      or jsonb_typeof(issue->'message') is distinct from 'string' or length(issue->>'message') > 200 then raise exception 'Invalid draft issue.'; end if;
  end loop;
  update public.prayer_generation_requests set draft=p_draft, status='needs_input',
    message='확인된 자료를 비공개 초안에 보관했습니다. 표시된 항목을 보완한 뒤 저장해주세요.', updated_at=clock_timestamp()
    where id=p_id returning * into request;
  return public.prayer_generation_public(request);
end;
$$;
revoke all on function public.save_prayer_generation_draft(uuid,text,jsonb) from public;
grant execute on function public.save_prayer_generation_draft(uuid,text,jsonb) to anon, authenticated;

-- Historical reservations are retained, but no longer enforce an admission limit.
alter table public.prayer_generation_requests add column if not exists budget_reserved_usd numeric(16,8) not null default 0;

-- Accounting only: never changes prayer content, permissions, or generation status.
create table if not exists public.prayer_api_usage (
  response_id text primary key check (response_id ~ '^resp_[A-Za-z0-9_-]{1,160}$'),
  request_id uuid not null references public.prayer_generation_requests(id) on delete cascade,
  stage text not null check (stage in ('research','vision')),
  model text not null check (model ~ '^[a-zA-Z0-9._-]{1,100}$'),
  input_tokens bigint check (input_tokens between 0 and 1000000000),
  cached_tokens bigint check (cached_tokens between 0 and input_tokens),
  output_tokens bigint check (output_tokens between 0 and 1000000000),
  search_calls integer not null check (search_calls between 0 and 1000000),
  estimated_usd numeric(16,8) check (estimated_usd between 0 and 1000000),
  pricing_version text not null check (pricing_version = '2026-11-14-standard'),
  created_at timestamptz not null default now()
);
create index if not exists prayer_api_usage_request_idx on public.prayer_api_usage(request_id);
alter table public.prayer_api_usage enable row level security;
revoke all on public.prayer_api_usage from public, anon, authenticated;

create or replace function public.record_prayer_api_usage(p_id uuid, p_token text, p_usage jsonb)
returns void language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype;
begin
  request := public.lock_prayer_generation_callback(p_id, p_token);
  if request.api_trigger_id is distinct from 'responses_v1' or p_usage is null or jsonb_typeof(p_usage) <> 'object' then
    raise exception 'Invalid usage request';
  end if;
  if p_usage->>'stage' = 'research' and request.run_id is distinct from p_usage->>'response_id' then
    raise exception 'Usage response mismatch';
  end if;
  insert into public.prayer_api_usage(response_id, request_id, stage, model, input_tokens, cached_tokens,
    output_tokens, search_calls, estimated_usd, pricing_version)
  values (p_usage->>'response_id', request.id, p_usage->>'stage', p_usage->>'model',
    (p_usage->>'input_tokens')::bigint, (p_usage->>'cached_tokens')::bigint,
    (p_usage->>'output_tokens')::bigint, (p_usage->>'search_calls')::integer,
    (p_usage->>'estimated_usd')::numeric, p_usage->>'pricing_version')
  on conflict (response_id) do nothing;
end;
$$;
revoke all on function public.record_prayer_api_usage(uuid,text,jsonb) from public;
grant execute on function public.record_prayer_api_usage(uuid,text,jsonb) to anon, authenticated;

create or replace function public.get_prayer_api_usage()
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare result jsonb;
begin
  if not exists(select 1 from public.members where auth_user_id = auth.uid()
    and status in ('active','care') and role in ('owner','admin')) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  with totals as (
    select r.id, r.event_date, r.status, r.created_at,
      count(u.response_id) as calls, count(*) filter (where u.stage = 'vision') as vision_calls,
      sum(u.input_tokens) as input_tokens, sum(u.cached_tokens) as cached_tokens,
      sum(u.output_tokens) as output_tokens, coalesce(sum(u.search_calls),0) as search_calls,
      sum(u.estimated_usd) as estimated_usd,
      count(*) filter (where u.response_id is not null and u.estimated_usd is null) as unpriced_calls
    from public.prayer_generation_requests r left join public.prayer_api_usage u on u.request_id = r.id
    where r.created_at >= now() - interval '30 days'
    group by r.id
  )
  select jsonb_build_object('estimated_usd',sum(estimated_usd),'calls',coalesce(sum(calls),0),
    'untracked_requests',count(*) filter (where calls = 0),
    'unpriced_calls',coalesce(sum(unpriced_calls),0),
    'rows',(select coalesce(jsonb_agg(to_jsonb(recent) order by recent.created_at desc),'[]')
      from (select * from totals order by created_at desc limit 100) recent)) into result from totals;
  return result;
end;
$$;
revoke all on function public.get_prayer_api_usage() from public, anon;
grant execute on function public.get_prayer_api_usage() to authenticated;

-- Apply after 054. A reserved paid continuation is never automatically retried.
-- Interrupted pending POSTs remain busy until workflow timeout; never reclaim them.
alter table public.prayer_generation_requests
  add column if not exists research_step_count integer not null default 0
    check (research_step_count between 0 and 8),
  add column if not exists research_pending_previous_id text,
  add column if not exists research_pending_started_at timestamptz,
  add column if not exists research_committed_previous_id text;

create or replace function public.reserve_prayer_research_step(p_id uuid, p_token text, p_previous_response_id text)
returns boolean language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype;
begin
  request := public.lock_prayer_generation_callback(p_id, p_token);
  if request.status not in ('queued','running') or request.api_trigger_id is distinct from 'responses_v1'
    or p_previous_response_id is null or p_previous_response_id !~ '^resp_[A-Za-z0-9_-]{1,160}$'
    or request.run_id is distinct from p_previous_response_id
    or request.research_pending_previous_id is not null then
    return false;
  end if;
  if request.research_step_count >= 8 then
    raise exception 'Prayer research continuation limit reached.' using errcode = 'P0002';
  end if;
  update public.prayer_generation_requests set
    research_pending_previous_id = p_previous_response_id,
    research_pending_started_at = clock_timestamp(),
    research_step_count = research_step_count + 1,
    updated_at = clock_timestamp()
    where id = request.id;
  return true;
end;
$$;
revoke all on function public.reserve_prayer_research_step(uuid,text,text) from public;
grant execute on function public.reserve_prayer_research_step(uuid,text,text) to anon, authenticated;

create or replace function public.commit_prayer_research_step(p_id uuid, p_token text, p_previous_response_id text, p_response_id text)
returns boolean language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype;
begin
  request := public.lock_prayer_generation_callback(p_id, p_token);
  if request.status not in ('queued','running') or request.api_trigger_id is distinct from 'responses_v1'
    or p_previous_response_id is null or p_previous_response_id !~ '^resp_[A-Za-z0-9_-]{1,160}$'
    or p_response_id is null or p_response_id !~ '^resp_[A-Za-z0-9_-]{1,160}$'
    or p_response_id = p_previous_response_id then return false; end if;
  -- Only the exact last committed pair can be acknowledged without a reservation.
  if request.research_pending_previous_id is null and request.run_id = p_response_id
    and request.research_committed_previous_id = p_previous_response_id then return true; end if;
  if request.run_id is distinct from p_previous_response_id
    or request.research_pending_previous_id is distinct from p_previous_response_id then return false; end if;
  update public.prayer_generation_requests set run_id = p_response_id,
    research_committed_previous_id = p_previous_response_id,
    research_pending_previous_id = null, research_pending_started_at = null,
    polled_at = null, updated_at = clock_timestamp()
    where id = request.id;
  return true;
end;
$$;
revoke all on function public.commit_prayer_research_step(uuid,text,text,text) from public;
grant execute on function public.commit_prayer_research_step(uuid,text,text,text) to anon, authenticated;

create or replace function public.claim_prayer_response_result(p_id uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype;
begin
  request := public.lock_prayer_generation_callback(p_id, p_token);
  if request.status not in ('queued','running') or request.api_trigger_id is distinct from 'responses_v1' then
    return jsonb_build_object('state','done');
  end if;
  if request.run_id is null or request.polled_at > clock_timestamp() - interval '45 seconds' then
    return jsonb_build_object('state','busy');
  end if;
  -- Do not renew the lease or release the reservation: the POST may have succeeded.
  -- A pending POST may still commit. Interrupted calls wait for workflow timeout.
  if request.research_pending_previous_id is not null then
    return jsonb_build_object('state','busy');
  end if;
  update public.prayer_generation_requests set polled_at = clock_timestamp() where id = request.id;
  return jsonb_build_object('state','claimed','run_id',request.run_id);
end;
$$;
revoke all on function public.claim_prayer_response_result(uuid,text) from public;
grant execute on function public.claim_prayer_response_result(uuid,text) to anon, authenticated;

-- Draft edits never replace the publicly visible snapshot until publication.
alter table public.bulletin alter column image_path set default '';
alter table public.bulletin add column content jsonb;
alter table public.bulletin add column draft_content jsonb;
alter table public.bulletin add column draft_title text;
alter table public.bulletin add column published boolean not null default true;

create or replace function public.get_public_bulletin()
returns jsonb language sql stable security definer set search_path = public
as $$ select jsonb_build_object('title',title,'event_date',event_date,'image_path',image_path,
  'version',version,'content',case when content is null then null else jsonb_set(content,'{sections}',
    coalesce((select jsonb_agg(s) from jsonb_array_elements(content->'sections') s where s->>'visible'='true'),'[]'::jsonb)) end,'published',true)
  from public.bulletin where published order by event_date desc limit 1; $$;

create or replace function public.get_bulletin_history()
returns jsonb language plpgsql stable security definer set search_path = public
as $$ begin
  if not public.can_manage_bulletin() then raise exception '관리자만 지난 주보를 볼 수 있습니다.'; end if;
  return coalesce((select jsonb_agg(to_jsonb(b) order by event_date desc) from public.bulletin b),'[]'::jsonb);
end; $$;

create or replace function public.save_web_bulletin(p_title text,p_date date,p_content jsonb,p_version integer,p_publish boolean)
returns jsonb language plpgsql security definer set search_path = public
as $$ declare prior public.bulletin%rowtype; saved public.bulletin%rowtype; section jsonb; item jsonb; field text; section_index integer := 0;
begin
  if not public.can_manage_bulletin() then raise exception '등록된 관리자만 수정할 수 있습니다.'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 1 and 120 or p_date is null
    or p_version is null or p_version < 0 or p_publish is null or p_content is null
    or jsonb_typeof(p_content) <> 'object' or octet_length(p_content::text)>500000
    or coalesce(p_content->>'time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    or jsonb_typeof(p_content->'sections') is distinct from 'array' then raise exception '주보 입력값을 확인해주세요.'; end if;
  if jsonb_array_length(p_content->'sections') <> 5 then raise exception '주보 영역을 확인해주세요.'; end if;
  for section in select value from jsonb_array_elements(p_content->'sections') loop
    section_index := section_index + 1;
    if section->>'title' is distinct from (array['예배 순서','광고','말씀노트','캘린더','섬기는 사람들'])[section_index] then raise exception '주보 영역을 확인해주세요.'; end if;
    if jsonb_typeof(section->'title') is distinct from 'string' or jsonb_typeof(section->'visible') is distinct from 'boolean'
      or jsonb_typeof(section->'rows') is distinct from 'array' then raise exception '주보 영역을 확인해주세요.'; end if;
    if jsonb_array_length(section->'rows')>50 then raise exception '항목은 영역당 50개까지 가능합니다.'; end if;
    for item in select value from jsonb_array_elements(section->'rows') loop
      if jsonb_typeof(item) <> 'object' or jsonb_typeof(item->'title') is distinct from 'string'
        or jsonb_typeof(item->'body') is distinct from 'string' or length(item->>'title')>120 or length(item->>'body')>10000 then
        raise exception '항목을 확인해주세요.'; end if;
      foreach field in array array['id','person','url','image'] loop
        if jsonb_typeof(item->field) is distinct from 'string' then raise exception '항목을 확인해주세요.'; end if;
      end loop;
      if length(item->>'id') not between 1 and 100 or length(item->>'person')>120
        or jsonb_typeof(item->'standing') is distinct from 'boolean' or length(item->>'url')>2000 or length(item->>'image')>2000 then raise exception '항목을 확인해주세요.'; end if;
    end loop;
    if (select count(*) <> count(distinct r->>'id') from jsonb_array_elements(section->'rows') r) then raise exception '중복 항목입니다.'; end if;
  end loop;
  perform pg_advisory_xact_lock(50050);
  select * into prior from public.bulletin where event_date=p_date;
  if coalesce(prior.version,0) <> p_version then raise exception '주보가 변경되었습니다. 다시 열어주세요.'; end if;
  insert into public.bulletin(title,event_date,image_path,version,content,draft_content,draft_title,published)
  values(btrim(p_title),p_date,'',p_version+1,case when p_publish then p_content end,p_content,btrim(p_title),p_publish)
  on conflict(event_date) do update set
    title=case when p_publish then excluded.title else bulletin.title end,
    content=case when p_publish then p_content else bulletin.content end,
    image_path=case when p_publish then '' else bulletin.image_path end,
    draft_content=p_content,draft_title=btrim(p_title),version=p_version+1,
    published=bulletin.published or p_publish,updated_at=now() returning * into saved;
  perform public.record_audit_log(case when p_publish then 'bulletin.publish' else 'bulletin.draft' end,'bulletin',null,
    case when prior.version is null then null else to_jsonb(prior) end,to_jsonb(saved));
  return to_jsonb(saved);
end; $$;
revoke all on function public.save_web_bulletin(text,date,jsonb,integer,boolean) from public,anon;
grant execute on function public.save_web_bulletin(text,date,jsonb,integer,boolean) to authenticated;

-- Image publication must explicitly switch back from the web representation.
create or replace function public.reset_web_bulletin_on_image()
returns trigger language plpgsql set search_path = public as $$ begin
  if new.image_path <> '' and new.image_path is distinct from old.image_path then
    new.content := null; new.draft_content := null; new.draft_title := null; new.published := true;
  end if;
  return new;
end; $$;
create trigger bulletin_image_format before update on public.bulletin for each row execute function public.reset_web_bulletin_on_image();

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('bulletin-assets','bulletin-assets',false,3145728,array['image/jpeg','image/png']) on conflict(id) do nothing;
create or replace function public.is_public_bulletin_asset(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from jsonb_array_elements(public.get_public_bulletin()->'content'->'sections') s,
    jsonb_array_elements(s->'rows') r where s->>'visible'='true' and r->>'image'='/api/bulletin-image?path='||p_path);
$$;
revoke all on function public.is_public_bulletin_asset(text) from public;
grant execute on function public.is_public_bulletin_asset(text) to anon,authenticated;
create policy "public reads latest web bulletin assets" on storage.objects for select to anon,authenticated
using(bucket_id='bulletin-assets' and public.is_public_bulletin_asset(name));
create policy "admins read web bulletin assets" on storage.objects for select to authenticated
using(bucket_id='bulletin-assets' and public.can_manage_bulletin());
create policy "admins upload web bulletin assets" on storage.objects for insert to authenticated
with check(bucket_id='bulletin-assets' and public.can_manage_bulletin() and name ~ '^[0-9a-f-]{36}\.(jpg|png)$');

-- Global seasonal preference. Apply after 065.
create table public.seasonal_settings (
  id uuid primary key check (id = '00000000-0000-4000-8000-000000000001'),
  preference text not null default 'auto' check (preference in ('auto','on','off')),
  version integer not null default 1 check (version > 0)
);
insert into public.seasonal_settings(id) values ('00000000-0000-4000-8000-000000000001');
alter table public.seasonal_settings enable row level security;
revoke all on public.seasonal_settings from anon, authenticated;

create function public.get_seasonal_setting()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('preference',preference,'version',version) from seasonal_settings
  where id='00000000-0000-4000-8000-000000000001';
$$;
revoke all on function public.get_seasonal_setting() from public;
grant execute on function public.get_seasonal_setting() to anon, authenticated;

create function public.save_seasonal_setting(p_preference text, p_version integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare prior seasonal_settings%rowtype; saved seasonal_settings%rowtype;
begin
  if not exists(select 1 from members where auth_user_id=auth.uid() and role='owner' and status in ('active','care'))
    or exists(select 1 from deleted_auth_users where auth_user_id=auth.uid()) then
    raise exception 'seasonal_forbidden' using errcode='42501';
  end if;
  if p_preference is null or p_preference not in ('auto','on','off') then
    raise exception 'seasonal_invalid' using errcode='22023';
  end if;
  select * into prior from seasonal_settings where id='00000000-0000-4000-8000-000000000001' for update;
  if not found or p_version is null or p_version <> prior.version then
    raise exception 'seasonal_conflict' using errcode='40001';
  end if;
  if prior.preference=p_preference then return public.get_seasonal_setting(); end if;
  update seasonal_settings set preference=p_preference,version=version+1 where id=prior.id returning * into saved;
  perform record_audit_log('seasonal_setting.update','seasonal_settings',saved.id,to_jsonb(prior),to_jsonb(saved));
  return public.get_seasonal_setting();
end;
$$;
revoke all on function public.save_seasonal_setting(text,integer) from public;
grant execute on function public.save_seasonal_setting(text,integer) to authenticated;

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

-- Migration 068: sermon materials
-- Sermon manuscripts are private. Public bulletins contain only reviewed snapshots.
create table public.sermon_materials (
  id uuid primary key default gen_random_uuid(),
  version integer not null default 1,
  state text not null check (state in ('draft','ready')),
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.sermon_materials enable row level security;
revoke all on public.sermon_materials from public,anon,authenticated;
grant select on public.sermon_materials to authenticated;
create policy "admins read sermon materials" on public.sermon_materials for select to authenticated using(public.can_manage_bulletin());
create table public.sermon_material_revisions (
 sermon_id uuid not null references public.sermon_materials(id), version integer not null, data jsonb not null,
 state text not null, created_at timestamptz not null default now(), primary key(sermon_id,version)
);
alter table public.sermon_material_revisions enable row level security;
revoke all on public.sermon_material_revisions from public,anon,authenticated;
grant select on public.sermon_material_revisions to authenticated;
create policy "admins read sermon revisions" on public.sermon_material_revisions for select to authenticated using(public.can_manage_bulletin());

create or replace function public.save_sermon_material(p_id uuid,p_version integer,p_state text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare prior public.sermon_materials%rowtype; saved public.sermon_materials%rowtype; item jsonb; field text;
begin
  if not public.can_manage_bulletin() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_version is null or p_version<0 or p_state is null or p_state not in ('draft','ready')
    or jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>200000 then raise exception 'invalid_input'; end if;
  foreach field in array array['date','title','preacher','passage','bibleUrl','manuscript','introduction','applications'] loop
    if jsonb_typeof(p_data->field) is distinct from 'string' then raise exception 'invalid_input'; end if;
  end loop;
  if p_data->>'date' !~ '^\d{4}-\d{2}-\d{2}$' or (p_data->>'date')::date::text<>p_data->>'date'
    or length(btrim(p_data->>'title')) not between 1 and 120 or length(btrim(p_data->>'preacher')) not between 1 and 120
    or length(p_data->>'manuscript')>60000 or length(p_data->>'passage')>200 or length(p_data->>'bibleUrl')>2000
    or length(p_data->>'introduction')>6000 or length(p_data->>'applications')>6000
    or jsonb_typeof(p_data->'reflections') is distinct from 'array' then raise exception 'invalid_input'; end if;
  if jsonb_array_length(p_data->'reflections')>12 then raise exception 'invalid_input'; end if;
  for item in select value from jsonb_array_elements(p_data->'reflections') loop
    if jsonb_typeof(item->'text') is distinct from 'string' or jsonb_typeof(item->'answer') is distinct from 'string'
      or jsonb_typeof(item->'note') is distinct from 'string' or length(item->>'text')>1500
      or length(item->>'answer')>200 or length(item->>'note')>6000 then raise exception 'invalid_input'; end if;
    if p_state='ready' and (btrim(item->>'text')='' or btrim(item->>'note')='' or
      (item->>'answer'<>'' and position(item->>'answer' in item->>'text')=0)) then raise exception 'incomplete'; end if;
  end loop;
  if p_state='ready' and (btrim(p_data->>'passage')='' or btrim(p_data->>'bibleUrl')='' or btrim(p_data->>'manuscript')=''
    or btrim(p_data->>'introduction')='' or btrim(p_data->>'applications')='' or jsonb_array_length(p_data->'reflections')=0) then raise exception 'incomplete'; end if;
  perform pg_advisory_xact_lock(hashtextextended(coalesce(p_id::text,'sermon-new'),0));
  if p_id is not null then select * into prior from public.sermon_materials where id=p_id for update; end if;
  if (p_id is not null and prior.id is null) or coalesce(prior.version,0)<>p_version then raise exception 'conflict' using errcode='40001'; end if;
  insert into public.sermon_materials(id,version,state,data) values(coalesce(p_id,gen_random_uuid()),p_version+1,p_state,p_data)
    on conflict(id) do update set version=p_version+1,state=p_state,data=p_data,updated_at=now() returning * into saved;
  insert into public.sermon_material_revisions(sermon_id,version,data,state) values(saved.id,saved.version,saved.data,saved.state);
  -- Audit metadata, not an additional copy of the private manuscript.
  perform public.record_audit_log('sermon.save','sermon_materials',saved.id,
    case when prior.id is null then null else jsonb_build_object('version',prior.version,'state',prior.state) end,
    jsonb_build_object('version',saved.version,'state',saved.state,'date',p_data->>'date'));
  return to_jsonb(saved);
end; $$;
revoke all on function public.save_sermon_material(uuid,integer,text,jsonb) from public,anon;
grant execute on function public.save_sermon_material(uuid,integer,text,jsonb) to authenticated;

create table public.bulletin_generation_runs (
 id uuid primary key, requester uuid not null, fingerprint text not null,
 state text not null check(state in ('running','completed','failed','cancelled')),
 result jsonb, usage jsonb, source_snapshot jsonb not null default '{}', created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.bulletin_generation_runs enable row level security;
revoke all on public.bulletin_generation_runs from public,anon,authenticated;
grant select on public.bulletin_generation_runs to authenticated;
create policy "admins read own generation runs" on public.bulletin_generation_runs for select to authenticated
 using(public.can_manage_bulletin() and requester=auth.uid());

create function public.claim_bulletin_generation(p_id uuid,p_fingerprint text,p_snapshot jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=public as $$
declare prior public.bulletin_generation_runs%rowtype;
begin
 if not public.can_manage_bulletin() then raise exception 'forbidden' using errcode='42501'; end if;
 if p_id is null or p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$' or p_snapshot is null or octet_length(p_snapshot::text)>250000 then raise exception 'invalid_input'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,1));
 select * into prior from public.bulletin_generation_runs where id=p_id;
 if found then
   if prior.requester<>auth.uid() or prior.fingerprint<>p_fingerprint then raise exception 'conflict'; end if;
   return jsonb_build_object('claimed',false,'state',prior.state,'result',prior.result);
 end if;
 if exists(select 1 from public.bulletin_generation_runs where requester=auth.uid() and state='running' and created_at>now()-interval '3 minutes')
   then raise exception 'running'; end if;
 if (select count(*) from public.bulletin_generation_runs where requester=auth.uid() and created_at>now()-interval '1 hour')>=12 then raise exception 'rate_limit'; end if;
 insert into public.bulletin_generation_runs(id,requester,fingerprint,state,source_snapshot) values(p_id,auth.uid(),p_fingerprint,'running',p_snapshot);
 return jsonb_build_object('claimed',true,'state','running');
end; $$;
create function public.finish_bulletin_generation(p_id uuid,p_state text,p_result jsonb,p_usage jsonb)
returns boolean language plpgsql security definer set search_path=public as $$
begin
 if not public.can_manage_bulletin() then raise exception 'forbidden' using errcode='42501'; end if;
 if p_state is null or p_state not in ('completed','failed','cancelled') or octet_length(coalesce(p_result,'null')::text)>300000
   or octet_length(coalesce(p_usage,'null')::text)>2000 then raise exception 'invalid_input'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,1));
 -- A cancellation can arrive while the server is still reading the sheet, before claim.
 if p_state='cancelled' and p_id is not null and not exists(select 1 from public.bulletin_generation_runs where id=p_id) then
   if (select count(*) from public.bulletin_generation_runs where requester=auth.uid() and created_at>now()-interval '1 hour')>=12 then raise exception 'rate_limit'; end if;
   insert into public.bulletin_generation_runs(id,requester,fingerprint,state) values(p_id,auth.uid(),repeat('0',64),'cancelled');
   perform public.record_audit_log('bulletin.generate','bulletin_generation_runs',p_id,null,jsonb_build_object('state','cancelled'));
   return true;
 end if;
 update public.bulletin_generation_runs set state=p_state,result=p_result,usage=p_usage,updated_at=now()
 where id=p_id and requester=auth.uid() and state='running' and created_at>now()-interval '3 minutes';
 if not found then return false; end if;
 perform public.record_audit_log('bulletin.generate','bulletin_generation_runs',p_id,null,jsonb_build_object('state',p_state));
 return true;
end; $$;
revoke all on function public.claim_bulletin_generation(uuid,text,jsonb),public.finish_bulletin_generation(uuid,text,jsonb,jsonb) from public,anon;
grant execute on function public.claim_bulletin_generation(uuid,text,jsonb),public.finish_bulletin_generation(uuid,text,jsonb,jsonb) to authenticated;

-- Keep source identifiers private and honor a hidden worship section for the English sermon.
create or replace function public.get_public_bulletin()
returns jsonb language sql stable security definer set search_path=public as $$
 select jsonb_build_object('title',title,'event_date',event_date,'image_path',image_path,'version',version,'published',true,
 'content',case when content is null then null else jsonb_set(
   case when exists(select 1 from jsonb_array_elements(content->'sections') s where s->>'title'='예배 순서' and s->>'visible'='true')
     then content-'sermonSource' else content-'sermonSource'-'englishSermon' end,
   '{sections}',coalesce((select jsonb_agg(s) from jsonb_array_elements(content->'sections') s where s->>'visible'='true'),'[]'::jsonb)) end)
 from public.bulletin where published order by event_date desc limit 1;
$$;

-- Preset-only community avatars. Apply after 068. No Storage bucket or uploads.
create schema if not exists app_private;
revoke all on schema app_private from public;

create or replace function public.save_my_member_avatar(p_avatar jsonb, p_expected jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor public.members%rowtype; previous jsonb;
begin
  if auth.uid() is null or exists (select 1 from public.deleted_auth_users where auth_user_id=auth.uid()) then
    raise exception 'avatar_forbidden' using errcode='42501';
  end if;
  select * into actor from public.members where auth_user_id=auth.uid() for update;
  if not found or not coalesce(actor.status in ('active','care'),false) then raise exception 'avatar_forbidden' using errcode='42501'; end if;
  previous := nullif(actor.custom_fields->'profile_avatar','null'::jsonb);
  if previous is distinct from nullif(p_expected,'null'::jsonb) then raise exception 'avatar_conflict' using errcode='40001'; end if;
  if not coalesce(p_avatar->>'kind' = 'preset' and p_avatar->>'preset' in
    ('default','cross','church','bible','fish','wheat','grapes','heart','prayer','flame','sunrise','rainbow','anchor','crown','star','gift','praise','shield','footsteps','lamp','sprout')
    and p_avatar = jsonb_build_object('kind','preset','preset',p_avatar->>'preset'),false) then
    raise exception 'avatar_invalid' using errcode='22023';
  end if;
  update public.members set custom_fields=jsonb_set(coalesce(custom_fields,'{}'::jsonb),'{profile_avatar}',p_avatar),updated_at=now() where id=actor.id;
  perform public.record_audit_log('member.avatar.update','members',actor.id,
    jsonb_build_object('profile_avatar',previous),jsonb_build_object('profile_avatar',p_avatar));
  return p_avatar;
end;
$$;
revoke all on function public.save_my_member_avatar(jsonb,jsonb) from public,anon;
grant execute on function public.save_my_member_avatar(jsonb,jsonb) to authenticated;

-- Generic member edits must not bypass the self-service RPC or overwrite a newer picture.
create or replace function app_private.guard_member_avatar_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated','anon') and
    nullif(new.custom_fields->'profile_avatar','null'::jsonb) is distinct from nullif(old.custom_fields->'profile_avatar','null'::jsonb) then
    raise exception 'Use save_my_member_avatar' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function app_private.guard_member_avatar_update() from public;
create trigger guard_member_avatar_update before update of custom_fields on public.members
for each row execute function app_private.guard_member_avatar_update();

-- Registered directory shares only display fields; raw member RLS is unchanged.
create or replace function public.get_member_profile_directory()
returns table(id uuid, name text, group_id uuid, group_name text, profile_avatar jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null
    or exists(select 1 from public.deleted_auth_users d where d.auth_user_id=auth.uid())
    or not exists(select 1 from public.members a where a.auth_user_id=auth.uid() and a.status in ('active','care')) then
    raise exception 'directory_forbidden' using errcode='42501';
  end if;
  return query select m.id, m.name, m.group_id, g.name,
    jsonb_build_object('kind','preset','preset',
      case when m.custom_fields->'profile_avatar'->>'kind'='preset'
        and m.custom_fields->'profile_avatar'->>'preset' in
          ('default','cross','church','bible','fish','wheat','grapes','heart','prayer','flame','sunrise','rainbow','anchor','crown','star','gift','praise','shield','footsteps','lamp','sprout')
      then m.custom_fields->'profile_avatar'->>'preset' else 'default' end)
    from public.members m left join public.groups g on g.id=m.group_id
    where m.status in ('active','care') and coalesce(m.email,'') not ilike '%@merged.local'
    order by m.name,m.id;
end;
$$;
revoke all on function public.get_member_profile_directory() from public,anon;
grant execute on function public.get_member_profile_directory() to authenticated;

-- Apply before the app switches automatic and manual event creation to this RPC.
-- 069/070 are reserved by separate, not-yet-deployed audit branches.
create or replace function public.ensure_attendance_events(
  p_event_date date,
  p_titles text[] default array['주일 예배', '순모임'],
  p_only_if_empty boolean default false
) returns text[]
language plpgsql security invoker set search_path = ''
as $$
declare
  actor public.members%rowtype;
  inserted public.attendance_events%rowtype;
  event_title text;
  created_titles text[] := '{}';
  cron_actor boolean := current_user = 'service_role';
begin
  if not cron_actor then
    select * into actor from public.members where auth_user_id = auth.uid();
    if actor.id is null or actor.status not in ('active', 'care')
      or actor.role not in ('owner', 'admin', 'leader', 'staff')
      or exists(select 1 from public.deleted_auth_users where auth_user_id = auth.uid()) then
      raise exception 'Attendance event creation is not permitted' using errcode = '42501';
    end if;
  end if;
  if p_event_date is null or not isfinite(p_event_date) or p_only_if_empty is null
    or p_titles is null or cardinality(p_titles) not between 1 and 2
    or array_position(p_titles, null) is not null
    or not p_titles <@ array['주일 예배', '순모임']::text[]
    or (select count(distinct t) from unnest(p_titles) t) <> cardinality(p_titles) then
    raise exception 'Invalid attendance event input' using errcode = '22023';
  end if;

  -- The shared creation lock also covers the legacy empty-database bootstrap.
  -- Attendance recording itself is not serialized by this lock.
  perform pg_advisory_xact_lock(hashtextextended('newavely:attendance-event-provisioning', 0));
  if p_only_if_empty and exists(select 1 from public.attendance_events) then
    return created_titles;
  end if;
  foreach event_title in array p_titles loop
    if exists(select 1 from public.attendance_events e
      where e.event_date = p_event_date and e.title = event_title) then continue; end if;
    insert into public.attendance_events(event_date, title, created_by_member_id)
      values(p_event_date, event_title, actor.id) returning * into inserted;
    if cron_actor then
      insert into public.audit_logs(action, target_table, target_id, after_data, metadata)
        values('attendance_event.create', 'attendance_events', inserted.id, to_jsonb(inserted),
          jsonb_build_object('source', 'scheduled_attendance'));
    else
      perform public.record_audit_log('attendance_event.create', 'attendance_events', inserted.id,
        null, to_jsonb(inserted), jsonb_build_object('source', 'attendance_provisioning'));
    end if;
    created_titles := array_append(created_titles, event_title);
  end loop;
  return created_titles;
end;
$$;
revoke all on function public.ensure_attendance_events(date,text[],boolean) from public, anon;
grant execute on function public.ensure_attendance_events(date,text[],boolean) to authenticated, service_role;

-- Requests describe a role transition, never an independent permission override.
create table public.permission_requests (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  requester_id uuid not null references auth.users(id) on delete cascade,
  previous_role public.member_role not null,
  requested_role public.member_role not null check (requested_role <> previous_role),
  capability text not null,
  reason text not null check (char_length(btrim(reason)) between 1 and 400),
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  reviewer_id uuid references public.members(id) on delete set null
);
create unique index permission_request_pending on public.permission_requests(member_id) where status = 'pending';
create index permission_request_history on public.permission_requests(requester_id, created_at desc);
alter table public.permission_requests enable row level security;
revoke all on public.permission_requests from public, anon, authenticated;
grant select on public.permission_requests to authenticated;
create policy "own history and authorized review queue" on public.permission_requests
for select to authenticated using (
  public.is_registered_member() and (
    (requester_id = auth.uid() and member_id = public.current_member_id())
    or (status = 'pending' and (
      public.current_member_role() = 'owner' or
      (public.current_member_role() = 'admin' and previous_role <> 'owner' and requested_role <> 'owner')
    ))
  )
);

-- Check both the old and new row, including writes made through the member editor.
create policy "protect owner edits" on public.members as restrictive for update to authenticated
using (role <> 'owner' or public.current_member_role() = 'owner')
with check (role <> 'owner' or public.current_member_role() = 'owner');

-- A pending request must never follow a relinked account or survive an intervening role change.
create or replace function app_private.cancel_outdated_permission_request()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.permission_requests set status = 'cancelled', resolved_at = now()
  where member_id = new.id and status = 'pending';
  return new;
end $$;
revoke all on function app_private.cancel_outdated_permission_request() from public, anon, authenticated;
create trigger cancel_outdated_permission_request after update of role, auth_user_id, status on public.members
for each row when (old.role <> new.role or old.auth_user_id is distinct from new.auth_user_id or new.status not in ('active','care'))
execute function app_private.cancel_outdated_permission_request();

create or replace function public.manage_permission_request(
  p_operation text, p_member_id uuid, p_expected_role public.member_role, p_next_role public.member_role,
  p_request_id uuid default null, p_capability text default null, p_reason text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  actor public.members%rowtype;
  target public.members%rowtype;
  ticket public.permission_requests%rowtype;
  eligible public.member_role[];
  outcome text;
begin
  if p_operation is null or p_operation not in ('request','cancel','approve','reject','change')
    or p_expected_role is null or p_next_role is null or p_expected_role = p_next_role then
    raise exception 'invalid_transition';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('newavely:permissions', 0));
  select * into actor from public.members where auth_user_id = auth.uid() and status in ('active','care') for update;
  if not found or exists (select 1 from public.deleted_auth_users where auth_user_id = auth.uid()) then
    raise exception 'access_denied';
  end if;
  select * into target from public.members where id = p_member_id and status <> 'inactive' for update;
  if not found or target.role <> p_expected_role then raise exception 'stale_request'; end if;

  if p_operation in ('request','cancel') then
    if actor.id <> target.id then raise exception 'access_denied'; end if;
  elsif actor.role not in ('admin','owner') then
    if p_operation <> 'change' or actor.role not in ('leader','staff')
      or target.role not in ('member','assistant') or p_next_role not in ('member','assistant') then
      raise exception 'access_denied';
    end if;
    if actor.role = 'staff' then
      perform 1 from public.groups where id = target.group_id and leader_member_id = actor.id for share;
      if not found then raise exception 'access_denied'; end if;
    end if;
  elsif (target.role = 'owner' or p_next_role = 'owner') and actor.role <> 'owner' then
    raise exception 'access_denied';
  end if;

  if p_operation = 'request' then
    eligible := case
      when p_capability in ('members:write','links:write','roster','deputies','events') then array['staff','leader','admin']::public.member_role[]
      when p_capability = 'attendance:read' then array['assistant','welcome','staff','leader','admin']::public.member_role[]
      when p_capability = 'attendance:write' then array['assistant','staff','leader','admin']::public.member_role[]
      when p_capability in ('attendance:extras:read','attendance:extras:write','new-family:read','new-family:write')
        then array['welcome','admin']::public.member_role[]
      when p_capability in ('groups:write','roles:manage','sensitive:read','bulletin','calendar','feedback','audit','accounts','removeLinks')
        then array['admin']::public.member_role[]
      when p_capability = 'owner:manage' then array['owner']::public.member_role[]
    end;
    if eligible is null or not (p_next_role = any(eligible)) or actor.role = any(eligible) or actor.role = 'owner' then
      raise exception 'invalid_transition';
    end if;
    insert into public.permission_requests (member_id,requester_id,previous_role,requested_role,capability,reason)
    values (actor.id,auth.uid(),actor.role,p_next_role,p_capability,btrim(p_reason)) returning * into ticket;
  elsif p_operation <> 'change' then
    select * into ticket from public.permission_requests
    where id = p_request_id and member_id = target.id and requester_id = target.auth_user_id
      and previous_role = target.role and requested_role = p_next_role and status = 'pending' for update;
    if not found or target.status not in ('active','care') then raise exception 'stale_request'; end if;
    if p_operation <> 'cancel' and actor.id = target.id then raise exception 'access_denied'; end if;
    if p_operation = 'approve' and exists (select 1 from public.deleted_auth_users where auth_user_id = ticket.requester_id)
      then raise exception 'stale_request'; end if;
    outcome := case p_operation when 'approve' then 'approved' when 'reject' then 'rejected' else 'cancelled' end;
    update public.permission_requests set status = outcome, resolved_at = now(),
      reviewer_id = case when p_operation <> 'cancel' then actor.id end where id = ticket.id;
  end if;

  if p_operation in ('approve','change') then
    if target.role in ('admin','owner') and p_next_role <> 'owner' and not exists (
      select 1 from public.members where id <> target.id and role = target.role and status in ('active','care')
    ) then raise exception 'last_manager'; end if;
    update public.members set role = p_next_role, updated_at = now() where id = target.id;
    perform public.record_audit_log('member.role.update','members',target.id,
      jsonb_build_object('role',target.role),jsonb_build_object('role',p_next_role),
      jsonb_build_object('request_id',ticket.id));
  end if;
  if ticket.id is not null then
    perform public.record_audit_log('permission.' || p_operation,'permission_requests',ticket.id,
      null,jsonb_build_object('status',coalesce(outcome,'pending')),
      jsonb_build_object('member_id',target.id,'role',p_next_role,'capability',ticket.capability));
  end if;
end $$;
revoke all on function public.manage_permission_request(text,uuid,public.member_role,public.member_role,uuid,text,text) from public, anon, authenticated;
grant execute on function public.manage_permission_request(text,uuid,public.member_role,public.member_role,uuid,text,text) to authenticated;

-- Additive ministry access. No member role or existing request is converted.
create table public.individual_permissions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  account_id uuid not null references auth.users(id) on delete cascade,
  capability text not null check (capability in ('bulletin','publish','sheetSync','sermons','calendar')),
  status text not null check (status in ('pending','granted','cancelled','rejected','revoked','expired')),
  reason text check (char_length(reason) between 1 and 400),
  decision text check (char_length(decision) between 1 and 400),
  expires_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index one_open_permission on public.individual_permissions(member_id,capability)
  where status in ('pending','granted');
create index individual_permission_history on public.individual_permissions(member_id,updated_at desc);
alter table public.individual_permissions enable row level security;
revoke all on public.individual_permissions from public,anon,authenticated;

-- An inclusive Seattle calendar date works across both DST changes without a cron.
create function public.my_individual_permissions() returns text[]
language sql stable security definer set search_path = '' as $$
  select array(
    select p.capability from public.individual_permissions p
    join public.members m on m.id=p.member_id and m.auth_user_id=p.account_id
    where p.account_id=auth.uid() and m.status in ('active','care') and p.status='granted'
      and (p.expires_on is null or p.expires_on >= (now() at time zone 'America/Los_Angeles')::date)
      and not exists (select from public.deleted_auth_users where auth_user_id=auth.uid())
  )
$$;

-- No account IDs in the response. All current records, plus recent history per member.
create function public.individual_permission_overview() returns jsonb
language sql stable security definer set search_path = '' as $$
  with actor as (
    select id,role from public.members where auth_user_id=auth.uid() and status in ('active','care')
      and not exists (select from public.deleted_auth_users where auth_user_id=auth.uid())
  ), visible as (
    select p.id,p.member_id,p.capability,p.reason,p.decision,p.expires_on,p.updated_at,
      case when p.status='granted' and p.expires_on < (now() at time zone 'America/Los_Angeles')::date
        then 'expired' else p.status end as status,
      row_number() over (partition by p.member_id order by p.updated_at desc) as position
    from public.individual_permissions p join public.members m on m.id=p.member_id and m.auth_user_id=p.account_id
    cross join actor a
    where a.id=m.id or a.role='owner' or (a.role='admin' and m.role <> 'owner')
  )
  select coalesce(jsonb_agg(to_jsonb(v)-'position' order by updated_at desc),'[]'::jsonb)
  from visible v where position<=15 or status in ('pending','granted')
$$;

create function public.manage_individual_permission(
  p_operation text,p_member_id uuid,p_capability text,p_expected_role public.member_role,
  p_id uuid default null,p_reason text default null,p_expires_on date default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  actor public.members%rowtype;
  target public.members%rowtype;
  ticket public.individual_permissions%rowtype;
  today date := (now() at time zone 'America/Los_Angeles')::date;
  note text := nullif(btrim(p_reason),'');
  outcome text;
begin
  if p_capability is null or p_capability not in ('bulletin','publish','sheetSync','sermons','calendar')
    or p_operation is null or p_operation not in ('request','cancel','approve','reject','grant','revoke')
    or (p_operation='request' and note is null) or length(note)>400
    or (p_expires_on is not null and (p_operation not in ('grant','approve') or not isfinite(p_expires_on) or p_expires_on<today))
    then raise exception 'invalid_transition'; end if;

  perform pg_advisory_xact_lock(hashtextextended('newavely:permissions',0));
  select * into actor from public.members where auth_user_id=auth.uid() and status in ('active','care') for update;
  if not found or exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
    then raise exception 'access_denied'; end if;
  if p_operation in ('request','cancel') then
    if actor.id is distinct from p_member_id then raise exception 'access_denied'; end if;
  elsif actor.id=p_member_id or actor.role not in ('admin','owner') then
    raise exception 'access_denied';
  end if;
  select * into target from public.members where id=p_member_id and status in ('active','care') for update;
  if not found or target.role is distinct from p_expected_role or target.auth_user_id is null
    or exists(select from public.deleted_auth_users where auth_user_id=target.auth_user_id)
    then raise exception 'stale_request'; end if;
  -- Both roles have every delegable permission by default.
  if target.role in ('owner','admin') then raise exception 'access_denied'; end if;
  update public.individual_permissions set status='expired',updated_at=now()
    where member_id=target.id and capability=p_capability and status='granted' and expires_on<today;

  if p_operation in ('request','grant') then
    if p_id is not null then raise exception 'invalid_transition'; end if;
    insert into public.individual_permissions(member_id,account_id,capability,status,reason,decision,expires_on)
    values(target.id,target.auth_user_id,p_capability,case when p_operation='request' then 'pending' else 'granted' end,
      case when p_operation='request' then note end,case when p_operation='grant' then note end,p_expires_on)
    returning * into ticket;
  else
    outcome := case p_operation when 'cancel' then 'cancelled' when 'approve' then 'granted'
      when 'reject' then 'rejected' when 'revoke' then 'revoked' end;
    update public.individual_permissions set status=outcome,updated_at=now(),decision=note,
      expires_on=case when p_operation='approve' then p_expires_on else expires_on end
    where id=p_id and member_id=target.id and account_id=target.auth_user_id and capability=p_capability
      and status=case when p_operation='revoke' then 'granted' else 'pending' end
    returning * into ticket;
    if not found then raise exception 'stale_request'; end if;
  end if;
  perform public.record_audit_log('permission.individual.'||p_operation,'individual_permissions',ticket.id,null,
    jsonb_build_object('member_id',target.id,'capability',ticket.capability,'status',ticket.status,'expires_on',ticket.expires_on),
    jsonb_build_object('actor_id',actor.id));
end $$;

revoke all on function public.my_individual_permissions(), public.individual_permission_overview(),
  public.manage_individual_permission(text,uuid,text,public.member_role,uuid,text,date) from public,anon;
grant execute on function public.my_individual_permissions(), public.individual_permission_overview(),
  public.manage_individual_permission(text,uuid,text,public.member_role,uuid,text,date) to authenticated;

create function app_private.close_individual_permissions()
returns trigger language plpgsql security definer set search_path='' as $$
declare item record;
begin
  for item in
    update public.individual_permissions set updated_at=now(),
      status=case status when 'pending' then 'cancelled' else 'revoked' end
    where member_id=new.id and (status='pending' or (status='granted' and (
      new.auth_user_id is distinct from old.auth_user_id or new.status not in ('active','care') or new.role in ('owner','admin')
    ))) returning id,capability,status
  loop
    perform public.record_audit_log('permission.individual.close','individual_permissions',item.id,null,
      jsonb_build_object('member_id',new.id,'capability',item.capability,'status',item.status),'{}'::jsonb);
  end loop;
  return new;
end $$;
revoke all on function app_private.close_individual_permissions() from public,anon,authenticated;
create trigger close_individual_permissions after update of auth_user_id,status,role on public.members
for each row when (old.role<>new.role or old.auth_user_id is distinct from new.auth_user_id or new.status not in ('active','care'))
execute function app_private.close_individual_permissions();

-- Keep the 072 role-change checks and historical decisions, but retire new bundled requests.
create function app_private.retire_role_requests() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'role_requests_retired'; end $$;
revoke all on function app_private.retire_role_requests() from public,anon,authenticated;
create trigger retire_role_requests before insert on public.permission_requests
for each statement execute function app_private.retire_role_requests();

-- Some installations do not give authenticated clients any calendar writes.
-- The existing registration boundary and role policies remain in force.
grant insert(event_date,title,description,event_type,created_by_member_id),
  update(event_date,title,description,event_type,updated_at),delete on public.calendar_events to authenticated;
create policy "delegated calendar insert" on public.calendar_events for insert to authenticated
with check ('calendar'=any(public.my_individual_permissions()) and created_by_member_id=public.current_member_id());
create policy "delegated calendar update" on public.calendar_events for update to authenticated
using ('calendar'=any(public.my_individual_permissions())) with check ('calendar'=any(public.my_individual_permissions()));
create policy "delegated calendar delete" on public.calendar_events for delete to authenticated
using ('calendar'=any(public.my_individual_permissions()));
create policy "delegated sermon materials" on public.sermon_materials for select to authenticated
using ('sermons'=any(public.my_individual_permissions()));

create or replace function public.get_bulletin_history()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$ begin
  if not coalesce(public.can_manage_bulletin(),false) and not (public.my_individual_permissions() && array['bulletin','publish'])
    then raise exception 'access_denied'; end if;
  return coalesce((select jsonb_agg(to_jsonb(b) order by event_date desc) from public.bulletin b
    where public.can_manage_bulletin() or b.draft_content is not null or b.content is not null),'[]'::jsonb);
end; $$;

create or replace function public.save_web_bulletin(p_title text,p_date date,p_content jsonb,p_version integer,p_publish boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$ declare prior public.bulletin%rowtype; saved public.bulletin%rowtype; section jsonb; item jsonb; field text; section_index integer := 0;
begin
  if not coalesce(public.can_manage_bulletin(),false) and not (
    (case when p_publish then 'publish' else 'bulletin' end)=any(public.my_individual_permissions())
  ) then raise exception 'access_denied'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 1 and 120 or p_date is null
    or p_version is null or p_version < 0 or p_publish is null or p_content is null
    or jsonb_typeof(p_content) <> 'object' or octet_length(p_content::text)>500000
    or coalesce(p_content->>'time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    or jsonb_typeof(p_content->'sections') is distinct from 'array' then raise exception '주보 입력값을 확인해주세요.'; end if;
  if jsonb_array_length(p_content->'sections') <> 5 then raise exception '주보 영역을 확인해주세요.'; end if;
  for section in select value from jsonb_array_elements(p_content->'sections') loop
    section_index := section_index + 1;
    if section->>'title' is distinct from (array['예배 순서','광고','말씀노트','캘린더','섬기는 사람들'])[section_index] then raise exception '주보 영역을 확인해주세요.'; end if;
    if jsonb_typeof(section->'title') is distinct from 'string' or jsonb_typeof(section->'visible') is distinct from 'boolean'
      or jsonb_typeof(section->'rows') is distinct from 'array' then raise exception '주보 영역을 확인해주세요.'; end if;
    if jsonb_array_length(section->'rows')>50 then raise exception '항목은 영역당 50개까지 가능합니다.'; end if;
    for item in select value from jsonb_array_elements(section->'rows') loop
      if jsonb_typeof(item) <> 'object' or jsonb_typeof(item->'title') is distinct from 'string'
        or jsonb_typeof(item->'body') is distinct from 'string' or length(item->>'title')>120 or length(item->>'body')>10000 then
        raise exception '항목을 확인해주세요.'; end if;
      foreach field in array array['id','person','url','image'] loop
        if jsonb_typeof(item->field) is distinct from 'string' then raise exception '항목을 확인해주세요.'; end if;
      end loop;
      if length(item->>'id') not between 1 and 100 or length(item->>'person')>120
        or jsonb_typeof(item->'standing') is distinct from 'boolean' or length(item->>'url')>2000 or length(item->>'image')>2000 then raise exception '항목을 확인해주세요.'; end if;
    end loop;
    if (select count(*) <> count(distinct r->>'id') from jsonb_array_elements(section->'rows') r) then raise exception '중복 항목입니다.'; end if;
  end loop;
  perform pg_advisory_xact_lock(50050);
  select * into prior from public.bulletin where event_date=p_date;
  if coalesce(prior.version,0) <> p_version then raise exception '주보가 변경되었습니다. 다시 열어주세요.'; end if;
  if not coalesce(public.can_manage_bulletin(),false) then
    if prior.image_path<>'' and prior.content is null then raise exception 'access_denied'; end if;
    if p_publish and not ('bulletin'=any(public.my_individual_permissions())) and
      (prior.draft_content is distinct from p_content or prior.draft_title is distinct from p_title)
      then raise exception 'saved_draft_only'; end if;
  end if;
  insert into public.bulletin(title,event_date,image_path,version,content,draft_content,draft_title,published)
  values(btrim(p_title),p_date,'',p_version+1,case when p_publish then p_content end,p_content,btrim(p_title),p_publish)
  on conflict(event_date) do update set
    title=case when p_publish then excluded.title else bulletin.title end,
    content=case when p_publish then p_content else bulletin.content end,
    image_path=case when p_publish then '' else bulletin.image_path end,
    draft_content=p_content,draft_title=btrim(p_title),version=p_version+1,
    published=bulletin.published or p_publish,updated_at=now() returning * into saved;
  perform public.record_audit_log(case when p_publish then 'bulletin.publish' else 'bulletin.draft' end,'bulletin',null,
    case when prior.version is null then null else to_jsonb(prior) end,to_jsonb(saved));
  return to_jsonb(saved);
end; $$;
revoke all on function public.save_web_bulletin(text,date,jsonb,integer,boolean) from public,anon;
grant execute on function public.save_web_bulletin(text,date,jsonb,integer,boolean) to authenticated;

create or replace function public.save_sermon_material(p_id uuid,p_version integer,p_state text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare prior public.sermon_materials%rowtype; saved public.sermon_materials%rowtype; item jsonb; field text;
begin
  if not coalesce(public.can_manage_bulletin(),false) and not ('sermons'=any(public.my_individual_permissions())) then raise exception 'forbidden' using errcode='42501'; end if;
  if p_version is null or p_version<0 or p_state is null or p_state not in ('draft','ready')
    or jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>200000 then raise exception 'invalid_input'; end if;
  foreach field in array array['date','title','preacher','passage','bibleUrl','manuscript','introduction','applications'] loop
    if jsonb_typeof(p_data->field) is distinct from 'string' then raise exception 'invalid_input'; end if;
  end loop;
  if p_data->>'date' !~ '^\d{4}-\d{2}-\d{2}$' or (p_data->>'date')::date::text<>p_data->>'date'
    or length(btrim(p_data->>'title')) not between 1 and 120 or length(btrim(p_data->>'preacher')) not between 1 and 120
    or length(p_data->>'manuscript')>60000 or length(p_data->>'passage')>200 or length(p_data->>'bibleUrl')>2000
    or length(p_data->>'introduction')>6000 or length(p_data->>'applications')>6000
    or jsonb_typeof(p_data->'reflections') is distinct from 'array' then raise exception 'invalid_input'; end if;
  if jsonb_array_length(p_data->'reflections')>12 then raise exception 'invalid_input'; end if;
  for item in select value from jsonb_array_elements(p_data->'reflections') loop
    if jsonb_typeof(item->'text') is distinct from 'string' or jsonb_typeof(item->'answer') is distinct from 'string'
      or jsonb_typeof(item->'note') is distinct from 'string' or length(item->>'text')>1500
      or length(item->>'answer')>200 or length(item->>'note')>6000 then raise exception 'invalid_input'; end if;
    if p_state='ready' and (btrim(item->>'text')='' or btrim(item->>'note')='' or
      (item->>'answer'<>'' and position(item->>'answer' in item->>'text')=0)) then raise exception 'incomplete'; end if;
  end loop;
  if p_state='ready' and (btrim(p_data->>'passage')='' or btrim(p_data->>'bibleUrl')='' or btrim(p_data->>'manuscript')=''
    or btrim(p_data->>'introduction')='' or btrim(p_data->>'applications')='' or jsonb_array_length(p_data->'reflections')=0) then raise exception 'incomplete'; end if;
  perform pg_advisory_xact_lock(hashtextextended(coalesce(p_id::text,'sermon-new'),0));
  if p_id is not null then select * into prior from public.sermon_materials where id=p_id for update; end if;
  if (p_id is not null and prior.id is null) or coalesce(prior.version,0)<>p_version then raise exception 'conflict' using errcode='40001'; end if;
  insert into public.sermon_materials(id,version,state,data) values(coalesce(p_id,gen_random_uuid()),p_version+1,p_state,p_data)
    on conflict(id) do update set version=p_version+1,state=p_state,data=p_data,updated_at=now() returning * into saved;
  insert into public.sermon_material_revisions(sermon_id,version,data,state) values(saved.id,saved.version,saved.data,saved.state);
  -- Audit metadata, not an additional copy of the private manuscript.
  perform public.record_audit_log('sermon.save','sermon_materials',saved.id,
    case when prior.id is null then null else jsonb_build_object('version',prior.version,'state',prior.state) end,
    jsonb_build_object('version',saved.version,'state',saved.state,'date',p_data->>'date'));
  return to_jsonb(saved);
end; $$;
revoke all on function public.save_sermon_material(uuid,integer,text,jsonb) from public,anon;
grant execute on function public.save_sermon_material(uuid,integer,text,jsonb) to authenticated;

-- Extend the existing request/decision lifecycle; never assign a role or backfill grants.
alter table public.individual_permissions drop constraint individual_permissions_capability_check;
alter table public.individual_permissions add constraint individual_permissions_capability_check
  check (capability in ('bulletin','publish','sheetSync','sermons','calendar','attendanceCheck','attendanceManage','newFamily','linkManage'));

create or replace function public.manage_individual_permission(
  p_operation text,p_member_id uuid,p_capability text,p_expected_role public.member_role,
  p_id uuid default null,p_reason text default null,p_expires_on date default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  actor public.members%rowtype;
  target public.members%rowtype;
  ticket public.individual_permissions%rowtype;
  today date := (now() at time zone 'America/Los_Angeles')::date;
  note text := nullif(btrim(p_reason),'');
  outcome text;
begin
  if p_capability is null or p_capability not in ('bulletin','publish','sheetSync','sermons','calendar','attendanceCheck','attendanceManage','newFamily','linkManage')
    or p_operation is null or p_operation not in ('request','cancel','approve','reject','grant','revoke')
    or (p_operation='request' and note is null) or length(note)>400
    or (p_expires_on is not null and (p_operation not in ('grant','approve') or not isfinite(p_expires_on) or p_expires_on<today))
    then raise exception 'invalid_transition'; end if;

  perform pg_advisory_xact_lock(hashtextextended('newavely:permissions',0));
  select * into actor from public.members where auth_user_id=auth.uid() and status in ('active','care') for update;
  if not found or exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
    then raise exception 'access_denied'; end if;
  if p_operation in ('request','cancel') then
    if actor.id is distinct from p_member_id then raise exception 'access_denied'; end if;
  elsif actor.id=p_member_id or actor.role not in ('admin','owner') then
    raise exception 'access_denied';
  end if;
  select * into target from public.members where id=p_member_id and status in ('active','care') for update;
  if not found or target.role is distinct from p_expected_role or target.auth_user_id is null
    or exists(select from public.deleted_auth_users where auth_user_id=target.auth_user_id)
    then raise exception 'stale_request'; end if;
  if target.role in ('owner','admin') or (target.role='leader' and p_capability='attendanceCheck')
    or (target.role='welcome' and p_capability='newFamily') then raise exception 'access_denied'; end if;
  update public.individual_permissions set status='expired',updated_at=now()
    where member_id=target.id and capability=p_capability and status='granted' and expires_on<today;

  if p_operation in ('request','grant') then
    if p_id is not null then raise exception 'invalid_transition'; end if;
    insert into public.individual_permissions(member_id,account_id,capability,status,reason,decision,expires_on)
    values(target.id,target.auth_user_id,p_capability,case when p_operation='request' then 'pending' else 'granted' end,
      case when p_operation='request' then note end,case when p_operation='grant' then note end,p_expires_on)
    returning * into ticket;
  else
    outcome := case p_operation when 'cancel' then 'cancelled' when 'approve' then 'granted'
      when 'reject' then 'rejected' when 'revoke' then 'revoked' end;
    update public.individual_permissions set status=outcome,updated_at=now(),decision=note,
      expires_on=case when p_operation='approve' then p_expires_on else expires_on end
    where id=p_id and member_id=target.id and account_id=target.auth_user_id and capability=p_capability
      and status=case when p_operation='revoke' then 'granted' else 'pending' end
    returning * into ticket;
    if not found then raise exception 'stale_request'; end if;
  end if;
  perform public.record_audit_log('permission.individual.'||p_operation,'individual_permissions',ticket.id,null,
    jsonb_build_object('member_id',target.id,'capability',ticket.capability,'status',ticket.status,'expires_on',ticket.expires_on),
    jsonb_build_object('actor_id',actor.id));
end $$;
create or replace function app_private.close_individual_permissions()
returns trigger language plpgsql security definer set search_path='' as $$
declare item record;
begin
  for item in
    update public.individual_permissions set updated_at=now(),
      status=case status when 'pending' then 'cancelled' else 'revoked' end
    where member_id=new.id and (status='pending' or (status='granted' and (
      new.auth_user_id is distinct from old.auth_user_id or new.status not in ('active','care') or new.role in ('owner','admin')
      or (new.role='leader' and capability='attendanceCheck') or (new.role='welcome' and capability='newFamily')
    ))) returning id,capability,status
  loop
    perform public.record_audit_log('permission.individual.close','individual_permissions',item.id,null,
      jsonb_build_object('member_id',new.id,'capability',item.capability,'status',item.status),'{}'::jsonb);
  end loop;
  return new;
end $$;

-- Managers can provision events and record visitor/newcomer counts, not remove events or check members.
grant select, insert, update on public.attendance_extra_counts to authenticated;
create policy "individual event creation" on public.attendance_events for insert to authenticated
  with check ('attendanceManage'=any(public.my_individual_permissions()) and created_by_member_id=public.current_member_id()
    and title in ('주일 예배','순모임'));
create policy "individual extra read" on public.attendance_extra_counts for select to authenticated
  using ('attendanceManage'=any(public.my_individual_permissions()));
create policy "individual extra insert" on public.attendance_extra_counts for insert to authenticated
  with check ('attendanceManage'=any(public.my_individual_permissions()) and updated_by_member_id=public.current_member_id()
    and clergy_count=0 and team_leader_count=0);
create policy "individual extra update" on public.attendance_extra_counts for update to authenticated
  using ('attendanceManage'=any(public.my_individual_permissions()))
  with check ('attendanceManage'=any(public.my_individual_permissions()) and updated_by_member_id=public.current_member_id()
    and clergy_count=0 and team_leader_count=0);

create or replace function public.ensure_attendance_events(
  p_event_date date,
  p_titles text[] default array['주일 예배', '순모임'],
  p_only_if_empty boolean default false
) returns text[]
language plpgsql security invoker set search_path = ''
as $$
declare
  actor public.members%rowtype;
  inserted public.attendance_events%rowtype;
  event_title text;
  created_titles text[] := '{}';
  cron_actor boolean := current_user = 'service_role';
begin
  if not cron_actor then
    select * into actor from public.members where auth_user_id = auth.uid();
    if actor.id is null or actor.status not in ('active', 'care')
      or (actor.role not in ('owner', 'admin', 'leader', 'staff') and not ('attendanceManage'=any(public.my_individual_permissions())))
      or exists(select 1 from public.deleted_auth_users where auth_user_id = auth.uid()) then
      raise exception 'Attendance event creation is not permitted' using errcode = '42501';
    end if;
  end if;
  if p_event_date is null or not isfinite(p_event_date) or p_only_if_empty is null
    or p_titles is null or cardinality(p_titles) not between 1 and 2
    or array_position(p_titles, null) is not null
    or not p_titles <@ array['주일 예배', '순모임']::text[]
    or (select count(distinct t) from unnest(p_titles) t) <> cardinality(p_titles) then
    raise exception 'Invalid attendance event input' using errcode = '22023';
  end if;

  -- The shared creation lock also covers the legacy empty-database bootstrap.
  -- Attendance recording itself is not serialized by this lock.
  perform pg_advisory_xact_lock(hashtextextended('newavely:attendance-event-provisioning', 0));
  if p_only_if_empty and exists(select 1 from public.attendance_events) then
    return created_titles;
  end if;
  foreach event_title in array p_titles loop
    if exists(select 1 from public.attendance_events e
      where e.event_date = p_event_date and e.title = event_title) then continue; end if;
    insert into public.attendance_events(event_date, title, created_by_member_id)
      values(p_event_date, event_title, actor.id) returning * into inserted;
    if cron_actor then
      insert into public.audit_logs(action, target_table, target_id, after_data, metadata)
        values('attendance_event.create', 'attendance_events', inserted.id, to_jsonb(inserted),
          jsonb_build_object('source', 'scheduled_attendance'));
    else
      perform public.record_audit_log('attendance_event.create', 'attendance_events', inserted.id,
        null, to_jsonb(inserted), jsonb_build_object('source', 'attendance_provisioning'));
    end if;
    created_titles := array_append(created_titles, event_title);
  end loop;
  return created_titles;
end;
$$;
revoke all on function public.ensure_attendance_events(date,text[],boolean) from public, anon;
grant execute on function public.ensure_attendance_events(date,text[],boolean) to authenticated, service_role;

grant select,insert,delete on public.important_links to authenticated;
create policy "individual link insert" on public.important_links for insert to authenticated
  with check ('linkManage'=any(public.my_individual_permissions()) and created_by_member_id=public.current_member_id()
    and url ~* '^https?://');
create policy "individual link delete" on public.important_links for delete to authenticated
  using ('linkManage'=any(public.my_individual_permissions()));

grant select,insert,update on public.new_family_applicants to authenticated;
create policy "individual newcomer read" on public.new_family_applicants for select to authenticated
  using ('newFamily'=any(public.my_individual_permissions()));
create policy "individual newcomer sync" on public.new_family_applicants for insert to authenticated
  with check ('newFamily'=any(public.my_individual_permissions()) and converted_member_id is null and converted_at is null);
create policy "individual newcomer update" on public.new_family_applicants for update to authenticated
  using ('newFamily'=any(public.my_individual_permissions()))
  with check ('newFamily'=any(public.my_individual_permissions()));

-- An ordinary sheet upsert or edit cannot relink a conversion.
create function app_private.protect_newcomer_conversion()
returns trigger language plpgsql set search_path='' as $$
begin
  if current_user='authenticated' and (new.converted_member_id is distinct from old.converted_member_id
    or new.converted_at is distinct from old.converted_at)
    and 'newFamily'=any(public.my_individual_permissions()) then raise exception 'use_conversion_rpc'; end if;
  return new;
end $$;
revoke all on function app_private.protect_newcomer_conversion() from public,anon,authenticated;
create trigger protect_newcomer_conversion before update of converted_member_id,converted_at on public.new_family_applicants
  for each row execute function app_private.protect_newcomer_conversion();

-- One locked conversion, with no general INSERT/SELECT permission on members.
create function public.convert_new_family_applicant(
  p_applicant_id uuid, p_group_id uuid, p_updated_at timestamptz, p_address text, p_baptism text, p_fields jsonb
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  prior public.new_family_applicants%rowtype;
  saved public.new_family_applicants%rowtype;
  member uuid;
  fields jsonb;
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
      coalesce(nullif(prior.phone,''),'미입력'),p_group_id,'member','new',p_address,p_baptism,
      coalesce(nullif(prior.memo,''),'새가족 신청에서 멤버로 등록됨'),
      fields || jsonb_build_object('new_family_applicant_id',prior.id,'group_interest',prior.group_interest))
    returning id into member;
  update public.new_family_applicants set status='completed',converted_member_id=member,converted_at=now(),updated_at=now()
    where id=prior.id returning * into saved;
  perform public.record_audit_log('new_family.convert_to_member','new_family_applicants',prior.id,
    to_jsonb(prior),to_jsonb(saved),jsonb_build_object('memberId',member));
  return member;
end $$;
revoke all on function public.convert_new_family_applicant(uuid,uuid,timestamptz,text,text,jsonb) from public,anon;
grant execute on function public.convert_new_family_applicant(uuid,uuid,timestamptz,text,text,jsonb) to authenticated;

-- Mirror the checklist roster. No grants on members or attendance_records.
create function app_private.checklist_member(p_id uuid) returns boolean
language sql stable set search_path='' as $$
  select exists(select from public.members m left join public.groups g on g.id=m.group_id
    where m.id=p_id and (m.status in ('active','care') or (m.status='new' and m.group_id is not null))
      and (m.custom_fields->'test_account') is distinct from 'true'::jsonb
      and coalesce(trim(m.email),'') not ilike '%@merged.local'
      and coalesce(g.name,'') not like '%공동체 리더%')
$$;
revoke all on function app_private.checklist_member(uuid) from public,anon,authenticated;

create function public.delegated_attendance_notes(p_event_id uuid)
returns table(member_id uuid,event_id uuid,note text,excuse_start_date date,excuse_end_date date)
language sql stable security definer set search_path='' as $$
  select r.member_id,r.event_id,r.note,r.excuse_start_date,r.excuse_end_date
  from public.attendance_events e join public.attendance_records r on e.id=r.event_id
  where 'attendanceCheck'=any(public.my_individual_permissions())
    and e.event_date=(select event_date from public.attendance_events where id=p_event_id)
    and (r.note is not null or r.excuse_start_date is not null or r.excuse_end_date is not null)
    and app_private.checklist_member(r.member_id)
$$;

-- The native group-scoped path remains invoker-only. Delegation uses the same lock order
-- and preserves notes on toggles. A null present flag denotes a reason update.
create function public.set_delegated_attendance(
  p_member_id uuid,p_event_ids uuid[],p_present boolean,p_note text default null,
  p_start date default null,p_end date default null
) returns void language plpgsql security definer set search_path='' as $$
declare
  actor uuid := public.current_member_id();
  event uuid;
  prior public.attendance_records%rowtype;
  saved public.attendance_records%rowtype;
  n integer := cardinality(p_event_ids);
begin
  if actor is null or not ('attendanceCheck'=any(public.my_individual_permissions()))
    or not app_private.checklist_member(p_member_id) then raise exception 'access_denied'; end if;
  if n is null or n=0 or (select count(*) from public.attendance_events where id=any(p_event_ids))<>n
    or (p_start is not null and p_end is not null and p_start>p_end)
    then raise exception 'invalid_attendance'; end if;
  if p_present is not null and (n>2 or (n=2 and not (
    select count(distinct event_date)=1 and count(distinct title)=2 and bool_and(title in ('주일 예배','순모임'))
    from public.attendance_events where id=any(p_event_ids)
  ))) then raise exception 'invalid_pair'; end if;

  for event in select id from unnest(p_event_ids) id order by id loop
    perform pg_advisory_xact_lock(hashtextextended(p_member_id::text || ':' || event::text,0));
    select * into prior from public.attendance_records where member_id=p_member_id and event_id=event for update;
    insert into public.attendance_records as r(event_id,member_id,status,note,excuse_start_date,excuse_end_date,checked_by_member_id,checked_at)
    values(event,p_member_id,case when p_present is null then 'excused'::public.attendance_status
        when p_present then 'present'::public.attendance_status else 'absent'::public.attendance_status end,
      case when p_present is null then p_note end,case when p_present is null then p_start end,
      case when p_present is null then p_end end,actor,clock_timestamp())
    on conflict(event_id,member_id) do update set
      status=case when p_present=false and (coalesce(r.note,'')<>'' or r.excuse_start_date is not null or r.excuse_end_date is not null)
        then 'excused'::public.attendance_status else excluded.status end,
      note=case when p_present is null then excluded.note else r.note end,
      excuse_start_date=case when p_present is null then excluded.excuse_start_date else r.excuse_start_date end,
      excuse_end_date=case when p_present is null then excluded.excuse_end_date else r.excuse_end_date end,
      checked_by_member_id=actor,checked_at=excluded.checked_at returning * into saved;
    perform public.record_audit_log(case when p_present is null then 'attendance.reason.update' else 'attendance.toggle' end,
      'attendance_records',saved.id,case when prior.id is not null then to_jsonb(prior) end,to_jsonb(saved),
      jsonb_build_object('memberId',p_member_id,'eventId',event,'nextPresent',p_present,'combined',n=2,'delegated',true));
  end loop;
end $$;
revoke all on function public.delegated_attendance_notes(uuid),public.set_delegated_attendance(uuid,uuid[],boolean,text,date,date)
  from public,anon;
grant execute on function public.delegated_attendance_notes(uuid),public.set_delegated_attendance(uuid,uuid[],boolean,text,date,date)
  to authenticated;

-- Opt in separately after reviewing retention and check-in policy. No attendance backfill.
alter table public.bulletin add column edition_id uuid not null default gen_random_uuid() unique;
create table app_private.space_policy (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  access_days integer not null default 7 check (access_days between 1 and 14)
);
insert into app_private.space_policy default values;

-- An edition snapshot deliberately survives deletion/replacement of the publication.
create table app_private.sermon_notes (
  account uuid not null references auth.users on delete cascade,
  member uuid not null references public.members on delete cascade,
  edition uuid not null,
  event_date date not null,
  title text not null,
  body text not null check (length(body) between 1 and 10000),
  revision uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(account,member,edition)
);
create index notes_by_date on app_private.sermon_notes(account,member,event_date desc,edition);

create table app_private.gatherings (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.attendance_events on delete cascade,
  group_id uuid references public.groups on delete cascade,
  prayer_id uuid unique references public.prayer_meetings on delete cascade,
  event_date date not null,
  opened_by uuid references public.members on delete set null,
  opened_at timestamptz not null default now(),
  closes_at timestamptz not null,
  expires_at timestamptz not null,
  code_hash bytea not null,
  cancelled boolean not null default false,
  check ((prayer_id is null and event_id is not null and group_id is not null)
    or (prayer_id is not null and event_id is null and group_id is null)),
  unique(event_id,group_id)
);
create index gatherings_date on app_private.gatherings(event_date desc);
create table app_private.self_checkins (
  session_id uuid references app_private.gatherings on delete cascade,
  account uuid references auth.users on delete cascade,
  member uuid not null references public.members on delete cascade,
  attempts integer not null default 0,
  confirmed_at timestamptz,
  revoked_at timestamptz,
  primary key(session_id,account,member)
);
create index checkins_by_member on app_private.self_checkins(member,account);
create table app_private.shared_prayers (
  session_id uuid,
  account uuid,
  member uuid,
  body text not null check(length(body) between 1 and 1500),
  consent_at timestamptz not null default now(),
  revision uuid not null default gen_random_uuid(),
  primary key(session_id,account,member),
  foreign key(session_id,account,member) references app_private.self_checkins on delete cascade
);

alter table app_private.space_policy enable row level security;
alter table app_private.sermon_notes enable row level security;
alter table app_private.gatherings enable row level security;
alter table app_private.self_checkins enable row level security;
alter table app_private.shared_prayers enable row level security;
revoke all on app_private.space_policy,app_private.sermon_notes,app_private.gatherings,
  app_private.self_checkins,app_private.shared_prayers from public,anon,authenticated,service_role;

create function app_private.space_actor(expected_account uuid, expected_member uuid)
returns public.members language plpgsql stable set search_path='' as $$
declare me public.members;
begin
  select m.* into me from public.members m where m.auth_user_id=auth.uid()
    and m.auth_user_id=expected_account and m.id=expected_member and m.status in ('active','care')
    and coalesce(lower(trim(m.email)),'') not like '%@merged.local'
    and not exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
    and exists(select from app_private.space_policy where enabled);
  if not found then raise exception 'unavailable' using errcode='42501'; end if;
  return me;
end; $$;

create function public.my_sermon_notes(expected_account uuid, expected_member uuid, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account,expected_member);
  latest public.bulletin;
  n app_private.sermon_notes;
  eid uuid := (args->>'edition')::uuid;
  rev uuid := (args->>'revision')::uuid;
  term text := left(trim(coalesce(args->>'query','')),150);
  note_title text;
begin
  select * into latest from public.bulletin where published order by event_date desc limit 1;
  if not exists(select from jsonb_array_elements(latest.content->'sections') s
    where s->>'title'='말씀노트' and s->>'visible'='true') then latest.edition_id := null; end if;
  if op in ('recent','archive') then
    return coalesce((select jsonb_agg(r) from (
      select edition,event_date as date,title,
        case when op='archive' then left(body,95) end as excerpt
      from app_private.sermon_notes where member=me.id and account=auth.uid()
        and (op='recent' or term='' or strpos(lower(title),lower(term))>0 or strpos(lower(body),lower(term))>0)
      order by event_date desc,edition limit case when op='recent' then 3 else 12 end
      offset case when op='archive' then greatest(0,(args->>'offset')::integer) else 0 end
    ) r),'[]');
  end if;
  if op='current' then
    if latest.event_date is distinct from (args->>'date')::date or latest.edition_id is null then return null; end if;
    eid := latest.edition_id;
  end if;
  if op in ('save','delete') then
    -- Serialize create as well as update. A deleted note's revision can never match a new one.
    perform pg_advisory_xact_lock(hashtextextended(me.id::text||eid::text,0));
  end if;
  select * into n from app_private.sermon_notes where account=auth.uid() and member=me.id and edition=eid;
  if op in ('delete','save') and rev is distinct from n.revision then return '{"error":"conflict"}'; end if;
  if op='delete' and n.revision is not null then
    delete from app_private.sermon_notes where account=auth.uid() and member=me.id and edition=eid;
    return '{"ok":true}';
  elsif op='save' and length(trim(args->>'body')) between 1 and 10000 then
    if n.revision is null then
      if eid is null or eid is distinct from latest.edition_id then return null; end if;
      select nullif(trim(r->>'body'),'') into note_title
        from jsonb_array_elements(latest.content->'sections') s,
          lateral jsonb_array_elements(s->'rows') r
        where s->>'title'='예배 순서' and s->>'visible'='true' and r->>'title'='말씀' limit 1;
      insert into app_private.sermon_notes(account,member,edition,event_date,title,body)
        values(auth.uid(),me.id,eid,latest.event_date,coalesce(note_title,latest.title),args->>'body') returning * into n;
    else
      update app_private.sermon_notes set body=args->>'body',revision=gen_random_uuid(),updated_at=now()
        where account=auth.uid() and member=me.id and edition=eid returning * into n;
    end if;
    return jsonb_build_object('revision',n.revision);
  elsif op='current' or (op='note' and n.revision is not null) then
    return jsonb_build_object('edition',eid,'date',coalesce(n.event_date,latest.event_date),
      'title',n.title,'body',coalesce(n.body,''),'revision',n.revision,
      'current',coalesce(latest.edition_id=eid,false));
  end if;
  return null;
end; $$;

-- Invalidate old proof permanently, even if an administrative correction is later undone.
create function app_private.correct_checkin() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='attendance_records' then
    update app_private.self_checkins c set revoked_at=now() from app_private.gatherings g
      where g.event_id=old.event_id and c.session_id=g.id and c.member=old.member_id
      and c.confirmed_at is not null and c.revoked_at is null;
  elsif tg_table_name='members' then
    update app_private.self_checkins c set revoked_at=now() from app_private.gatherings g
      where c.member=old.id and c.session_id=g.id and c.revoked_at is null
        and (new.auth_user_id is distinct from old.auth_user_id or new.status not in ('active','care')
          or (g.group_id is not null and new.group_id is distinct from old.group_id));
  end if;
  return null;
end; $$;
create trigger correct_group_checkin after update of status,member_id,event_id on public.attendance_records
  for each row when (old.status='present' and (new.status<>'present' or old.member_id<>new.member_id or old.event_id<>new.event_id))
  execute function app_private.correct_checkin();
create trigger remove_group_checkin after delete on public.attendance_records
  for each row when (old.status='present') execute function app_private.correct_checkin();
create trigger correct_member_checkin after update of auth_user_id,status,group_id on public.members
  for each row execute function app_private.correct_checkin();

-- This predicate applies independently to the reader AND to each consenting author.
create function app_private.attended(g app_private.gatherings, person uuid, identity_id uuid)
returns boolean language sql stable set search_path='' as $$
  select not g.cancelled and g.expires_at>statement_timestamp() and exists (
    select from app_private.self_checkins c join public.members m on m.id=c.member and m.auth_user_id=c.account
    where c.session_id=g.id and c.member=person and c.account=identity_id
      and c.confirmed_at is not null and c.revoked_at is null and m.status in ('active','care')
      and coalesce(lower(trim(m.email)),'') not like '%@merged.local'
      and not exists(select from public.deleted_auth_users where auth_user_id=c.account)
      and (exists(select from public.prayer_meetings p where p.id=g.prayer_id and p.event_date=g.event_date)
        or (m.group_id=g.group_id and exists(select from public.attendance_events e
          join public.attendance_records r on r.event_id=e.id
          where e.id=g.event_id and e.event_date=g.event_date and e.title='순모임'
            and r.member_id=person and r.status='present')))
  );
$$;

-- Only today's eligible sources, current management windows and personally verified sessions.
create function app_private.space_sessions(me public.members)
returns table(source uuid,kind text,scope uuid,label text,meeting_day date,manager boolean)
language sql stable set search_path='' as $$
  with events as (
    select e.id source, 'group' kind, t.id scope,t.name label,e.event_date meeting_day,
      coalesce(t.leader_member_id=me.id and me.role in ('owner','admin','leader','staff'),false) manager
    from public.attendance_events e cross join public.groups t
    where e.title='순모임' and t.name not like '%공동체 리더%'
      and not (me.custom_fields @> '{"test_account":true}')
      and (t.id=me.group_id or (t.leader_member_id=me.id and me.role in ('owner','admin','leader','staff')))
    union all
    select p.id,'prayer',null::uuid,null::text,p.event_date,me.role in ('owner','admin')
    from public.prayer_meetings p
  )
  select e.* from events e left join app_private.gatherings g on
    coalesce(g.event_id,g.prayer_id)=e.source and g.group_id is not distinct from e.scope and g.event_date=e.meeting_day
  where e.meeting_day=(statement_timestamp() at time zone 'America/Los_Angeles')::date
    or (g.expires_at>statement_timestamp() and (app_private.attended(g,me.id,auth.uid())
      or (e.manager and (e.kind='group' or g.opened_by=me.id))));
$$;

create function public.my_gatherings(expected_account uuid,expected_member uuid,op text,args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account,expected_member);
  g app_private.gatherings;
  c app_private.self_checkins;
  ev record;
  token text;
  sid uuid := (args->>'session')::uuid;
  deadline timestamptz;
  target uuid;
  present_id uuid;
  sharing boolean;
  at_time timestamptz := statement_timestamp();
  today date := (at_time at time zone 'America/Los_Angeles')::date;
begin
  if op='history' then
    return coalesce((select jsonb_agg(h) from (
      select e.event_date as date,e.title,r.status::text status from public.attendance_records r
        join public.attendance_events e on e.id=r.event_id where r.member_id=me.id
      union all
      select s.event_date,null,'present' from app_private.self_checkins a join app_private.gatherings s on s.id=a.session_id
        join public.prayer_meetings p on p.id=s.prayer_id and p.event_date=s.event_date
        where a.member=me.id and a.account=auth.uid() and a.confirmed_at is not null and a.revoked_at is null and not s.cancelled
      order by date desc,title limit 24 offset greatest(0,(args->>'offset')::integer)
    ) h),'[]');
  end if;
  if op='sessions' then
    return jsonb_build_object('groupName',(select name from public.groups where id=me.group_id),
      'items',coalesce((select jsonb_agg(jsonb_build_object('source',e.source,'kind',e.kind,'scope',e.scope,
        'label',e.label,'date',e.meeting_day,'session',s.id,'today',e.meeting_day=today,'until',s.expires_at,
        'manager',e.manager and (s.id is null or e.kind='group' or s.opened_by=me.id),
        'eligible',e.kind='prayer' or e.scope=me.group_id,
        'confirmed',coalesce(app_private.attended(s,me.id,auth.uid()),false),
        'state',case when s.id is null then 'waiting' when s.cancelled then 'cancelled'
          when a.revoked_at is not null then 'revoked' when s.closes_at<=at_time then 'closed'
          when a.attempts>=5 and a.confirmed_at is null then 'limited' else 'open' end)
        order by e.meeting_day desc,e.kind,e.source,e.scope)
        from app_private.space_sessions(me) e left join app_private.gatherings s
          on coalesce(s.event_id,s.prayer_id)=e.source and s.group_id is not distinct from e.scope and s.event_date=e.meeting_day
        left join app_private.self_checkins a on a.session_id=s.id and a.member=me.id and a.account=auth.uid()),'[]'));
  end if;
  if op='open' then
    select * into ev from app_private.space_sessions(me) e where e.source=(args->>'source')::uuid
      and e.scope is not distinct from (args->>'scope')::uuid and e.manager and e.meeting_day=today;
    if not found then return null; end if;
    sid := gen_random_uuid();
    token := upper(left(gen_random_uuid()::text,6));
    deadline := least(at_time+interval '90 minutes',(today+1)::timestamp at time zone 'America/Los_Angeles');
    insert into app_private.gatherings(id,event_id,group_id,prayer_id,event_date,opened_by,closes_at,expires_at,code_hash)
      values(sid,case when ev.kind='group' then ev.source end,ev.scope,case when ev.kind='prayer' then ev.source end,
        today,me.id,deadline,deadline+(select access_days from app_private.space_policy)*interval '24 hours',
        sha256(convert_to(sid::text||token,'UTF8'))) on conflict do nothing;
    if not found then return '{"error":"changed"}'; end if;
    perform public.record_audit_log('checkin.open','gatherings',sid);
    return jsonb_build_object('code',token,'session',sid);
  end if;

  -- No expired session list, content, or count is returned.
  if op='erase_closed' then
    delete from app_private.shared_prayers p using app_private.gatherings s
      where s.id=p.session_id and p.member=me.id and p.account=auth.uid()
        and not app_private.attended(s,me.id,auth.uid());
    return '{"ok":true}';
  end if;
  -- Withdrawal is deletion. The owner can erase even after the sharing deadline.
  if op='withdraw' then
    delete from app_private.shared_prayers where session_id=sid and account=auth.uid() and member=me.id
      and revision=(args->>'revision')::uuid;
    if not found then return '{"error":"changed"}'; end if;
    return '{"ok":true}';
  end if;
  if op in ('prayers','roster') then
    select * into g from app_private.gatherings where id=sid;
  else
    select * into g from app_private.gatherings where id=sid for update;
  end if;
  if not found or g.cancelled or g.expires_at<=at_time then return null; end if;
  select * into ev from app_private.space_sessions(me) e where e.source=coalesce(g.event_id,g.prayer_id)
    and e.scope is not distinct from g.group_id and e.meeting_day=g.event_date;
  if not found then return null; end if;
  if op in ('cancel','rotate','roster','revoke') then
    if not ev.manager or (g.prayer_id is not null and g.opened_by is distinct from me.id) then return null; end if;
    if op='roster' then
      return coalesce((select jsonb_agg(jsonb_build_object('member',m.id,'name',m.name) order by m.name)
        from app_private.self_checkins a join public.members m on m.id=a.member
        where a.session_id=sid and app_private.attended(g,m.id,a.account)),'[]');
    elsif op='rotate' and g.closes_at>at_time and today=g.event_date then
      token := upper(left(gen_random_uuid()::text,6));
      update app_private.gatherings set code_hash=sha256(convert_to(sid::text||token,'UTF8')) where id=sid;
    elsif op='cancel' then
      update app_private.gatherings set cancelled=true where id=sid;
    elsif op='revoke' then
      target := (args->>'member')::uuid;
      update app_private.self_checkins set revoked_at=now() where session_id=sid and member=target
        and confirmed_at is not null and revoked_at is null;
      if not found then return null; end if;
    else return null;
    end if;
    perform public.record_audit_log('checkin.'||op,'gatherings',sid,null,null,jsonb_build_object('member',target));
    return jsonb_build_object('ok',true,'code',token);
  end if;

  sharing := app_private.attended(g,me.id,auth.uid());
  if op='check' then
    if sharing then return '{"ok":true}'; end if;
    if g.event_date<>today or at_time<g.opened_at or at_time>=g.closes_at
      or (g.group_id is not null and me.group_id is distinct from g.group_id) then return null; end if;
    insert into app_private.self_checkins(session_id,account,member) values(sid,auth.uid(),me.id) on conflict do nothing;
    select * into c from app_private.self_checkins where session_id=sid and account=auth.uid() and member=me.id for update;
    if c.revoked_at is not null or c.confirmed_at is not null then return null; end if;
    if c.attempts>=5 then return '{"error":"limited"}'; end if;
    if g.code_hash is distinct from sha256(convert_to(sid::text||upper(trim(args->>'code')),'UTF8')) then
      update app_private.self_checkins set attempts=attempts+1 where session_id=sid and account=auth.uid() and member=me.id;
      return jsonb_build_object('error',case when c.attempts>=4 then 'limited' else 'invalid' end);
    end if;
    if g.event_id is not null then
      -- Never overwrite administrative decisions, notes, or checker identity.
      insert into public.attendance_records(event_id,member_id,status,checked_by_member_id,checked_at)
        values(g.event_id,me.id,'present',me.id,now()) on conflict(event_id,member_id) do nothing returning id into present_id;
      if present_id is null then
        perform 1 from public.attendance_records where event_id=g.event_id and member_id=me.id and status='present' for update;
        if not found then return '{"error":"correction"}'; end if;
      end if;
    end if;
    update app_private.self_checkins set confirmed_at=now() where session_id=sid and account=auth.uid() and member=me.id;
    perform public.record_audit_log('checkin.confirm','gatherings',sid,null,null,jsonb_build_object('attendance',present_id));
    return '{"ok":true}';
  end if;
  if not sharing then return null; end if;
  if op='prayers' then
    return coalesce((select jsonb_agg(jsonb_build_object('name',m.name,'body',p.body,'mine',p.account=auth.uid(),
        'revision',p.revision) order by p.consent_at)
      from app_private.shared_prayers p join public.members m on m.id=p.member
      where p.session_id=sid and app_private.attended(g,p.member,p.account)),'[]');
  elsif op='share' and args->'consent'='true'::jsonb and length(trim(args->>'body')) between 1 and 1500 then
    if (args->>'revision')::uuid is distinct from (select revision from app_private.shared_prayers
      where session_id=sid and account=auth.uid() and member=me.id) then return '{"error":"changed"}'; end if;
    insert into app_private.shared_prayers(session_id,account,member,body) values(sid,auth.uid(),me.id,trim(args->>'body'))
      on conflict(session_id,account,member) do update set body=excluded.body,consent_at=now(),revision=gen_random_uuid();
    return '{"ok":true}';
  end if;
  return null;
end; $$;

revoke all on function app_private.space_actor(uuid,uuid),app_private.space_sessions(public.members),
  app_private.attended(app_private.gatherings,uuid,uuid),app_private.correct_checkin(),
  public.my_sermon_notes(uuid,uuid,text,jsonb),public.my_gatherings(uuid,uuid,text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.my_sermon_notes(uuid,uuid,text,jsonb),public.my_gatherings(uuid,uuid,text,jsonb)
  to authenticated;

-- Worship is an attendance event without a group. Only one code window per Seattle date.
alter table app_private.gatherings drop constraint gatherings_check,
  add constraint gatherings_source_check check (
    (event_id is not null and prayer_id is null)
    or (prayer_id is not null and event_id is null and group_id is null)
  );
create unique index gatherings_worship_day on app_private.gatherings(event_date)
  where event_id is not null and group_id is null;

-- This predicate applies independently to the reader AND to each consenting author.
create or replace function app_private.attended(g app_private.gatherings, person uuid, identity_id uuid)
returns boolean language sql stable set search_path='' as $$
  select not g.cancelled and g.expires_at>statement_timestamp() and exists (
    select from app_private.self_checkins c join public.members m on m.id=c.member and m.auth_user_id=c.account
    where c.session_id=g.id and c.member=person and c.account=identity_id
      and c.confirmed_at is not null and c.revoked_at is null and m.status in ('active','care')
      and coalesce(lower(trim(m.email)),'') not like '%@merged.local'
      and not exists(select from public.deleted_auth_users where auth_user_id=c.account)
      and (exists(select from public.prayer_meetings p where p.id=g.prayer_id and p.event_date=g.event_date)
        or exists(select from public.attendance_events e
          join public.attendance_records r on r.event_id=e.id
          where e.id=g.event_id and e.event_date=g.event_date and (
              (g.group_id is not null and m.group_id=g.group_id and e.title='순모임')
              or (g.group_id is null and e.title='주일 예배'))
            and r.member_id=person and r.status='present'))
  );
$$;

-- Only today's eligible sources, current management windows and personally verified sessions.
create or replace function app_private.space_sessions(me public.members)
returns table(source uuid,kind text,scope uuid,label text,meeting_day date,manager boolean)
language sql stable set search_path='' as $$
  with worship as (
    -- Prefer an already opened event if a legacy import duplicated today's service.
    select e.id,e.event_date
    from public.attendance_events e
    left join app_private.gatherings w on w.event_id=e.id and w.group_id is null
    where e.title='주일 예배' and e.event_date=(statement_timestamp() at time zone 'America/Los_Angeles')::date
      and not (me.custom_fields @> '{"test_account":true}')
    order by (w.id is not null) desc,e.created_at,e.id limit 1
  ), events as (
    select e.id source, 'group' kind, t.id scope,t.name label,e.event_date meeting_day,
      coalesce(t.leader_member_id=me.id and me.role in ('owner','admin','leader','staff'),false) manager
    from public.attendance_events e cross join public.groups t
    where e.title='순모임' and t.name not like '%공동체 리더%'
      and not (me.custom_fields @> '{"test_account":true}')
      and (t.id=me.group_id or (t.leader_member_id=me.id and me.role in ('owner','admin','leader','staff')))
    union all
    select w.id,'worship',null::uuid,null::text,w.event_date,me.role in ('owner','admin')
    from worship w
    union all
    select p.id,'prayer',null::uuid,null::text,p.event_date,me.role in ('owner','admin')
    from public.prayer_meetings p
  )
  select e.* from events e left join app_private.gatherings g on
    coalesce(g.event_id,g.prayer_id)=e.source and g.group_id is not distinct from e.scope and g.event_date=e.meeting_day
  where e.meeting_day=(statement_timestamp() at time zone 'America/Los_Angeles')::date
    or (g.expires_at>statement_timestamp() and (app_private.attended(g,me.id,auth.uid())
      or (e.manager and (e.kind='group' or g.opened_by=me.id))));
$$;

create or replace function public.my_gatherings(expected_account uuid,expected_member uuid,op text,args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account,expected_member);
  g app_private.gatherings;
  c app_private.self_checkins;
  ev record;
  token text;
  sid uuid := (args->>'session')::uuid;
  deadline timestamptz;
  target uuid;
  present_id uuid;
  confirmed boolean;
  at_time timestamptz := statement_timestamp();
  today date := (at_time at time zone 'America/Los_Angeles')::date;
begin
  if op='history' then
    return coalesce((select jsonb_agg(h) from (
      select e.event_date as date,e.title,r.status::text status from public.attendance_records r
        join public.attendance_events e on e.id=r.event_id where r.member_id=me.id
      union all
      select s.event_date,null,'present' from app_private.self_checkins a join app_private.gatherings s on s.id=a.session_id
        join public.prayer_meetings p on p.id=s.prayer_id and p.event_date=s.event_date
        where a.member=me.id and a.account=auth.uid() and a.confirmed_at is not null and a.revoked_at is null and not s.cancelled
      order by date desc,title limit 24 offset greatest(0,(args->>'offset')::integer)
    ) h),'[]');
  end if;
  if op='sessions' then
    -- Membership is independent of check-in. Never take a group id from the client.
    return (case when args->'includeGroup'='true'::jsonb and me.group_id is not null then
      jsonb_build_object('groupMembers',coalesce((
        select jsonb_agg(jsonb_build_object(
          'name',d.name,'avatar',d.profile_avatar,'self',d.id=me.id,
          'leader',coalesce(d.id=t.leader_member_id,false)
        ) order by (d.id=t.leader_member_id) desc,d.name,d.id)
        from public.get_member_profile_directory() d
        join public.groups t on t.id=d.group_id
        join public.members m on m.id=d.id
        where d.group_id=me.group_id and not (m.custom_fields @> '{"test_account":true}')
      ),'[]'::jsonb))
    else '{}'::jsonb end) || jsonb_build_object('groupName',(select name from public.groups where id=me.group_id),
      'items',coalesce((select jsonb_agg(jsonb_build_object('source',e.source,'kind',e.kind,'scope',e.scope,
        'label',e.label,'date',e.meeting_day,'session',s.id,'today',e.meeting_day=today,'until',s.expires_at,
        'manager',e.manager and (s.id is null or e.kind='group' or s.opened_by=me.id),
        'eligible',e.kind in ('prayer','worship') or e.scope=me.group_id,
        'confirmed',coalesce(app_private.attended(s,me.id,auth.uid()),false),
        'state',case when s.id is null then 'waiting' when s.cancelled then 'cancelled'
          when a.revoked_at is not null then 'revoked' when s.closes_at<=at_time then 'closed'
          when a.attempts>=5 and a.confirmed_at is null then 'limited' else 'open' end)
        order by e.meeting_day desc,(e.kind='worship') desc,e.kind,e.source,e.scope)
        from app_private.space_sessions(me) e left join app_private.gatherings s
          on coalesce(s.event_id,s.prayer_id)=e.source and s.group_id is not distinct from e.scope and s.event_date=e.meeting_day
        left join app_private.self_checkins a on a.session_id=s.id and a.member=me.id and a.account=auth.uid()),'[]'));
  end if;
  if op='open' then
    select * into ev from app_private.space_sessions(me) e where e.source=(args->>'source')::uuid
      and e.scope is not distinct from (args->>'scope')::uuid and e.manager and e.meeting_day=today;
    if not found then return null; end if;
    sid := gen_random_uuid();
    token := upper(left(gen_random_uuid()::text,6));
    deadline := least(at_time+interval '90 minutes',(today+1)::timestamp at time zone 'America/Los_Angeles');
    insert into app_private.gatherings(id,event_id,group_id,prayer_id,event_date,opened_by,closes_at,expires_at,code_hash)
      values(sid,case when ev.kind in ('group','worship') then ev.source end,ev.scope,case when ev.kind='prayer' then ev.source end,
        today,me.id,deadline,case when ev.kind='worship' then (today+1)::timestamp at time zone 'America/Los_Angeles'
          else deadline+(select access_days from app_private.space_policy)*interval '24 hours' end,
        sha256(convert_to(sid::text||token,'UTF8'))) on conflict do nothing;
    if not found then return '{"error":"changed"}'; end if;
    perform public.record_audit_log('checkin.open','gatherings',sid);
    return jsonb_build_object('code',token,'session',sid);
  end if;

  -- No expired session list, content, or count is returned.
  if op='erase_closed' then
    delete from app_private.shared_prayers p using app_private.gatherings s
      where s.id=p.session_id and p.member=me.id and p.account=auth.uid()
        and not app_private.attended(s,me.id,auth.uid());
    return '{"ok":true}';
  end if;
  -- Withdrawal is deletion. The owner can erase even after the sharing deadline.
  if op='withdraw' then
    delete from app_private.shared_prayers where session_id=sid and account=auth.uid() and member=me.id
      and revision=(args->>'revision')::uuid;
    if not found then return '{"error":"changed"}'; end if;
    return '{"ok":true}';
  end if;
  if op in ('prayers','roster') then
    select * into g from app_private.gatherings where id=sid;
  else
    select * into g from app_private.gatherings where id=sid for update;
  end if;
  if not found or g.cancelled or g.expires_at<=at_time then return null; end if;
  select * into ev from app_private.space_sessions(me) e where e.source=coalesce(g.event_id,g.prayer_id)
    and e.scope is not distinct from g.group_id and e.meeting_day=g.event_date;
  if not found then return null; end if;
  -- A worship check-in cannot create or unlock a prayer circle. Correct official
  -- attendance through the existing audited attendance tools, not a sharing revoke.
  if ev.kind='worship' and op not in ('check','cancel','rotate','roster') then return null; end if;
  if op in ('cancel','rotate','roster','revoke') then
    if not ev.manager or (g.group_id is null and g.opened_by is distinct from me.id) then return null; end if;
    if op='roster' then
      return coalesce((select jsonb_agg(jsonb_build_object('member',m.id,'name',m.name) order by m.name)
        from app_private.self_checkins a join public.members m on m.id=a.member
        where a.session_id=sid and app_private.attended(g,m.id,a.account)),'[]');
    elsif op='rotate' and g.closes_at>at_time and today=g.event_date then
      loop
        token := upper(left(gen_random_uuid()::text,6));
        exit when g.code_hash is distinct from sha256(convert_to(sid::text||token,'UTF8'));
      end loop;
      update app_private.gatherings set code_hash=sha256(convert_to(sid::text||token,'UTF8')) where id=sid;
    elsif op='cancel' then
      update app_private.gatherings set cancelled=true where id=sid;
    elsif op='revoke' then
      target := (args->>'member')::uuid;
      update app_private.self_checkins set revoked_at=now() where session_id=sid and member=target
        and confirmed_at is not null and revoked_at is null;
      if not found then return null; end if;
    else return null;
    end if;
    perform public.record_audit_log('checkin.'||op,'gatherings',sid,null,null,jsonb_build_object('member',target));
    return jsonb_build_object('ok',true,'code',token);
  end if;

  confirmed := app_private.attended(g,me.id,auth.uid());
  if op='check' then
    if confirmed then return '{"ok":true}'; end if;
    if g.event_date<>today or at_time<g.opened_at or at_time>=g.closes_at
      or (g.group_id is not null and me.group_id is distinct from g.group_id) then return null; end if;
    insert into app_private.self_checkins(session_id,account,member) values(sid,auth.uid(),me.id) on conflict do nothing;
    select * into c from app_private.self_checkins where session_id=sid and account=auth.uid() and member=me.id for update;
    if c.revoked_at is not null or c.confirmed_at is not null then return null; end if;
    if c.attempts>=5 then return '{"error":"limited"}'; end if;
    if g.code_hash is distinct from sha256(convert_to(sid::text||upper(trim(args->>'code')),'UTF8')) then
      update app_private.self_checkins set attempts=attempts+1 where session_id=sid and account=auth.uid() and member=me.id;
      return jsonb_build_object('error',case when c.attempts>=4 then 'limited' else 'invalid' end);
    end if;
    if g.event_id is not null then
      -- Never overwrite administrative decisions, notes, or checker identity.
      insert into public.attendance_records(event_id,member_id,status,checked_by_member_id,checked_at)
        values(g.event_id,me.id,'present',me.id,now()) on conflict(event_id,member_id) do nothing returning id into present_id;
      if present_id is null then
        perform 1 from public.attendance_records where event_id=g.event_id and member_id=me.id and status='present' for update;
        if not found then return '{"error":"correction"}'; end if;
      end if;
    end if;
    update app_private.self_checkins set confirmed_at=now() where session_id=sid and account=auth.uid() and member=me.id;
    perform public.record_audit_log('checkin.confirm','gatherings',sid,null,null,jsonb_build_object('attendance',present_id));
    return '{"ok":true}';
  end if;
  if not confirmed then return null; end if;
  if op='prayers' then
    return coalesce((select jsonb_agg(jsonb_build_object('name',m.name,'body',p.body,'mine',p.account=auth.uid(),
        'revision',p.revision) order by p.consent_at)
      from app_private.shared_prayers p join public.members m on m.id=p.member
      where p.session_id=sid and app_private.attended(g,p.member,p.account)),'[]');
  elsif op='share' and args->'consent'='true'::jsonb and length(trim(args->>'body')) between 1 and 1500 then
    if (args->>'revision')::uuid is distinct from (select revision from app_private.shared_prayers
      where session_id=sid and account=auth.uid() and member=me.id) then return '{"error":"changed"}'; end if;
    insert into app_private.shared_prayers(session_id,account,member,body) values(sid,auth.uid(),me.id,trim(args->>'body'))
      on conflict(session_id,account,member) do update set body=excluded.body,consent_at=now(),revision=gen_random_uuid();
    return '{"ok":true}';
  end if;
  return null;
end; $$;
-- The server picks the Seattle date. Clients cannot choose an event or another member.
create or replace function app_private.worship_seattle_date()
returns date language sql stable set search_path = '' as $$
  select (statement_timestamp() at time zone 'America/Los_Angeles')::date;
$$;
revoke all on function app_private.worship_seattle_date() from public, anon, authenticated, service_role;

create or replace function public.my_sunday_worship(expected_account uuid, expected_member uuid, op text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me public.members := app_private.space_actor(expected_account, expected_member);
  today date := app_private.worship_seattle_date();
  event public.attendance_events;
  existing_status public.attendance_records.status%type;
  inserted_id uuid;
begin
  if op is null or op not in ('worship_status', 'worship_check') then return null; end if;
  if coalesce(me.custom_fields @> '{"test_account":true}', false) then return '{"state":"unavailable"}'; end if;
  if extract(isodow from today) <> 7 then return '{"state":"closed"}'; end if;

  if op = 'worship_check' then
    -- Coordinate lazy event creation with the existing cron and manager RPC.
    perform pg_advisory_xact_lock(hashtextextended('newavely:attendance-event-provisioning', 0));
  end if;

  -- A legacy duplicate event must not allow a second check-in or bypass a correction.
  select r.status into existing_status
  from public.attendance_records r join public.attendance_events e on e.id = r.event_id
  where r.member_id = me.id and e.event_date = today and e.title = '주일 예배'
  order by (r.status <> 'present') desc limit 1;
  if found then
    return jsonb_build_object('state', case when existing_status = 'present' then 'confirmed' else 'correction' end);
  end if;
  if op = 'worship_status' then return '{"state":"open"}'; end if;

  select e.* into event from public.attendance_events e
  where e.event_date = today and e.title = '주일 예배'
  order by exists (
    select 1 from app_private.gatherings g where g.event_id = e.id and g.group_id is null
  ) desc, e.created_at, e.id limit 1 for key share;
  if not found then
    insert into public.attendance_events(event_date, title, created_by_member_id)
    values(today, '주일 예배', me.id) returning * into event;
    perform public.record_audit_log('attendance_event.create', 'attendance_events', event.id,
      null, to_jsonb(event), '{"source":"sunday_self_checkin"}');
  end if;

  insert into public.attendance_records(event_id, member_id, status, checked_by_member_id, checked_at)
  values(event.id, me.id, 'present', me.id, now())
  on conflict(event_id, member_id) do nothing returning id into inserted_id;
  if inserted_id is null then
    -- A concurrent administrator write wins and remains untouched.
    select r.status into existing_status from public.attendance_records r
    where r.event_id = event.id and r.member_id = me.id;
    return jsonb_build_object('state', case when existing_status = 'present' then 'confirmed' else 'correction' end);
  end if;

  perform public.record_audit_log('checkin.confirm', 'attendance_records', inserted_id,
    null, null, jsonb_build_object('source', 'sunday_self_checkin', 'event', event.id));
  return '{"state":"confirmed"}';
end;
$$;
revoke all on function public.my_sunday_worship(uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.my_sunday_worship(uuid, uuid, text) to authenticated;

-- Renew only the attendance window. Preserve confirmations and the original sharing deadline.
create or replace function public.reopen_group_checkin(expected_account uuid, expected_member uuid, session_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me public.members := app_private.space_actor(expected_account, expected_member);
  gathering app_private.gatherings;
  at_time timestamptz := statement_timestamp();
  today date := app_private.worship_seattle_date();
  deadline timestamptz;
  token text;
  token_hash bytea;
begin
  select g.* into gathering from app_private.gatherings g
  where g.id = session_id and g.event_date = today and g.group_id is not null
    and g.prayer_id is null and not g.cancelled and g.expires_at > at_time
    and g.closes_at <= at_time
    and exists (
      select 1 from app_private.space_sessions(me) e
      where e.kind = 'group' and e.manager and e.source = g.event_id
        and e.scope = g.group_id and e.meeting_day = g.event_date
    )
  for update of g;
  if not found then return null; end if;

  deadline := least(at_time + interval '90 minutes', gathering.expires_at,
    (today + 1)::timestamp at time zone 'America/Los_Angeles');
  loop
    token := upper(left(gen_random_uuid()::text, 6));
    token_hash := sha256(convert_to(gathering.id::text || token, 'UTF8'));
    exit when token_hash is distinct from gathering.code_hash;
  end loop;
  update app_private.gatherings set closes_at = deadline, code_hash = token_hash
  where id = gathering.id;
  perform public.record_audit_log('checkin.reopen', 'gatherings', gathering.id,
    null, null, jsonb_build_object('group_id', gathering.group_id, 'closes_at', deadline));
  return jsonb_build_object('code', token, 'session', gathering.id);
end;
$$;
revoke all on function public.reopen_group_checkin(uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.reopen_group_checkin(uuid, uuid, uuid) to authenticated;

-- Restore attendance on the same session. Cancellation of prayer sharing remains in effect.
alter table app_private.gatherings add column if not exists prayer_sharing_closed boolean not null default false;

create or replace function public.my_gatherings(expected_account uuid,expected_member uuid,op text,args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account,expected_member);
  g app_private.gatherings;
  c app_private.self_checkins;
  ev record;
  token text;
  sid uuid := (args->>'session')::uuid;
  deadline timestamptz;
  target uuid;
  present_id uuid;
  confirmed boolean;
  at_time timestamptz := statement_timestamp();
  today date := (at_time at time zone 'America/Los_Angeles')::date;
begin
  if op='history' then
    return coalesce((select jsonb_agg(h) from (
      select e.event_date as date,e.title,r.status::text status from public.attendance_records r
        join public.attendance_events e on e.id=r.event_id where r.member_id=me.id
      union all
      select s.event_date,null,'present' from app_private.self_checkins a join app_private.gatherings s on s.id=a.session_id
        join public.prayer_meetings p on p.id=s.prayer_id and p.event_date=s.event_date
        where a.member=me.id and a.account=auth.uid() and a.confirmed_at is not null and a.revoked_at is null and not s.cancelled
      order by date desc,title limit 24 offset greatest(0,(args->>'offset')::integer)
    ) h),'[]');
  end if;
  if op='sessions' then
    -- Membership is independent of check-in. Never take a group id from the client.
    return (case when args->'includeGroup'='true'::jsonb and me.group_id is not null then
      jsonb_build_object('groupMembers',coalesce((
        select jsonb_agg(jsonb_build_object(
          'name',d.name,'avatar',d.profile_avatar,'self',d.id=me.id,
          'leader',coalesce(d.id=t.leader_member_id,false)
        ) order by (d.id=t.leader_member_id) desc,d.name,d.id)
        from public.get_member_profile_directory() d
        join public.groups t on t.id=d.group_id
        join public.members m on m.id=d.id
        where d.group_id=me.group_id and not (m.custom_fields @> '{"test_account":true}')
      ),'[]'::jsonb))
    else '{}'::jsonb end) || jsonb_build_object('groupName',(select name from public.groups where id=me.group_id),
      'items',coalesce((select jsonb_agg(jsonb_build_object('source',e.source,'kind',e.kind,'scope',e.scope,
        'label',e.label,'date',e.meeting_day,'session',s.id,'today',e.meeting_day=today,'until',s.expires_at,
        'manager',e.manager and (s.id is null or e.kind='group' or s.opened_by=me.id),
        'eligible',e.kind in ('prayer','worship') or e.scope=me.group_id,
        'restoreAvailable',coalesce(e.kind='group' and e.manager and e.meeting_day=today
          and s.cancelled and s.expires_at>at_time,false),
        'attendanceClosed',coalesce(s.closes_at<=at_time,false),
        'sharingClosed',coalesce(s.prayer_sharing_closed,false),
        'confirmed',coalesce(app_private.attended(s,me.id,auth.uid()),false),
        'state',case when s.id is null then 'waiting' when s.cancelled then 'cancelled'
          when a.revoked_at is not null then 'revoked' when s.closes_at<=at_time then 'closed'
          when a.attempts>=5 and a.confirmed_at is null then 'limited' else 'open' end)
        order by e.meeting_day desc,(e.kind='worship') desc,e.kind,e.source,e.scope)
        from app_private.space_sessions(me) e left join app_private.gatherings s
          on coalesce(s.event_id,s.prayer_id)=e.source and s.group_id is not distinct from e.scope and s.event_date=e.meeting_day
        left join app_private.self_checkins a on a.session_id=s.id and a.member=me.id and a.account=auth.uid()),'[]'));
  end if;
  if op='open' then
    select * into ev from app_private.space_sessions(me) e where e.source=(args->>'source')::uuid
      and e.scope is not distinct from (args->>'scope')::uuid and e.manager and e.meeting_day=today;
    if not found then return null; end if;
    sid := gen_random_uuid();
    token := upper(left(gen_random_uuid()::text,6));
    deadline := least(at_time+interval '90 minutes',(today+1)::timestamp at time zone 'America/Los_Angeles');
    insert into app_private.gatherings(id,event_id,group_id,prayer_id,event_date,opened_by,closes_at,expires_at,code_hash)
      values(sid,case when ev.kind in ('group','worship') then ev.source end,ev.scope,case when ev.kind='prayer' then ev.source end,
        today,me.id,deadline,case when ev.kind='worship' then (today+1)::timestamp at time zone 'America/Los_Angeles'
          else deadline+(select access_days from app_private.space_policy)*interval '24 hours' end,
        sha256(convert_to(sid::text||token,'UTF8'))) on conflict do nothing;
    if not found then return '{"error":"changed"}'; end if;
    perform public.record_audit_log('checkin.open','gatherings',sid);
    return jsonb_build_object('code',token,'session',sid);
  end if;

  -- No expired session list, content, or count is returned.
  if op='erase_closed' then
    delete from app_private.shared_prayers p using app_private.gatherings s
      where s.id=p.session_id and p.member=me.id and p.account=auth.uid()
        and (s.prayer_sharing_closed or not app_private.attended(s,me.id,auth.uid()));
    return '{"ok":true}';
  end if;
  -- Withdrawal is deletion. The owner can erase even after the sharing deadline.
  if op='withdraw' then
    delete from app_private.shared_prayers where session_id=sid and account=auth.uid() and member=me.id
      and revision=(args->>'revision')::uuid;
    if not found then return '{"error":"changed"}'; end if;
    return '{"ok":true}';
  end if;
  if op in ('prayers','roster') then
    select * into g from app_private.gatherings where id=sid;
  else
    select * into g from app_private.gatherings where id=sid for update;
  end if;
  if not found or g.expires_at<=at_time or (g.cancelled and op is distinct from 'restore_group') then
    return null;
  end if;
  select * into ev from app_private.space_sessions(me) e where e.source=coalesce(g.event_id,g.prayer_id)
    and e.scope is not distinct from g.group_id and e.meeting_day=g.event_date;
  if not found then return null; end if;
  if op='restore_group' then
    if ev.kind<>'group' or not ev.manager or not g.cancelled or g.event_date<>today then return null; end if;
    update app_private.gatherings
    set cancelled=false, closes_at=least(g.closes_at,at_time), prayer_sharing_closed=true
    where id=sid;
    perform public.record_audit_log('checkin.cancel_corrected','gatherings',sid,
      jsonb_build_object('cancelled',true,'closes_at',g.closes_at),
      jsonb_build_object('cancelled',false,'closes_at',least(g.closes_at,at_time),'prayer_sharing_closed',true),
      jsonb_build_object('group_id',g.group_id));
    return '{"ok":true}';
  end if;
  -- A worship check-in cannot create or unlock a prayer circle. Correct official
  -- attendance through the existing audited attendance tools, not a sharing revoke.
  if ev.kind='worship' and op not in ('check','cancel','rotate','roster') then return null; end if;
  if op in ('cancel','rotate','roster','revoke') then
    if not ev.manager or (g.group_id is null and g.opened_by is distinct from me.id) then return null; end if;
    if op='roster' then
      return coalesce((select jsonb_agg(jsonb_build_object('member',m.id,'name',m.name) order by m.name)
        from app_private.self_checkins a join public.members m on m.id=a.member
        where a.session_id=sid and app_private.attended(g,m.id,a.account)),'[]');
    elsif op='rotate' and g.closes_at>at_time and today=g.event_date then
      loop
        token := upper(left(gen_random_uuid()::text,6));
        exit when g.code_hash is distinct from sha256(convert_to(sid::text||token,'UTF8'));
      end loop;
      update app_private.gatherings set code_hash=sha256(convert_to(sid::text||token,'UTF8')) where id=sid;
    elsif op='cancel' then
      update app_private.gatherings set cancelled=true where id=sid;
    elsif op='revoke' then
      target := (args->>'member')::uuid;
      update app_private.self_checkins set revoked_at=now() where session_id=sid and member=target
        and confirmed_at is not null and revoked_at is null;
      if not found then return null; end if;
    else return null;
    end if;
    perform public.record_audit_log('checkin.'||op,'gatherings',sid,null,null,jsonb_build_object('member',target));
    return jsonb_build_object('ok',true,'code',token);
  end if;

  confirmed := app_private.attended(g,me.id,auth.uid());
  if op='check' then
    if confirmed then return '{"ok":true}'; end if;
    if g.event_date<>today or at_time<g.opened_at or at_time>=g.closes_at
      or (g.group_id is not null and me.group_id is distinct from g.group_id) then return null; end if;
    insert into app_private.self_checkins(session_id,account,member) values(sid,auth.uid(),me.id) on conflict do nothing;
    select * into c from app_private.self_checkins where session_id=sid and account=auth.uid() and member=me.id for update;
    if c.revoked_at is not null or c.confirmed_at is not null then return null; end if;
    if c.attempts>=5 then return '{"error":"limited"}'; end if;
    if g.code_hash is distinct from sha256(convert_to(sid::text||upper(trim(args->>'code')),'UTF8')) then
      update app_private.self_checkins set attempts=attempts+1 where session_id=sid and account=auth.uid() and member=me.id;
      return jsonb_build_object('error',case when c.attempts>=4 then 'limited' else 'invalid' end);
    end if;
    if g.event_id is not null then
      -- Never overwrite administrative decisions, notes, or checker identity.
      insert into public.attendance_records(event_id,member_id,status,checked_by_member_id,checked_at)
        values(g.event_id,me.id,'present',me.id,now()) on conflict(event_id,member_id) do nothing returning id into present_id;
      if present_id is null then
        perform 1 from public.attendance_records where event_id=g.event_id and member_id=me.id and status='present' for update;
        if not found then return '{"error":"correction"}'; end if;
      end if;
    end if;
    update app_private.self_checkins set confirmed_at=now() where session_id=sid and account=auth.uid() and member=me.id;
    perform public.record_audit_log('checkin.confirm','gatherings',sid,null,null,jsonb_build_object('attendance',present_id));
    return '{"ok":true}';
  end if;
  if not confirmed or g.prayer_sharing_closed then return null; end if;
  if op='prayers' then
    return coalesce((select jsonb_agg(jsonb_build_object('name',m.name,'body',p.body,'mine',p.account=auth.uid(),
        'revision',p.revision) order by p.consent_at)
      from app_private.shared_prayers p join public.members m on m.id=p.member
      where p.session_id=sid and app_private.attended(g,p.member,p.account)),'[]');
  elsif op='share' and args->'consent'='true'::jsonb and length(trim(args->>'body')) between 1 and 1500 then
    if (args->>'revision')::uuid is distinct from (select revision from app_private.shared_prayers
      where session_id=sid and account=auth.uid() and member=me.id) then return '{"error":"changed"}'; end if;
    insert into app_private.shared_prayers(session_id,account,member,body) values(sid,auth.uid(),me.id,trim(args->>'body'))
      on conflict(session_id,account,member) do update set body=excluded.body,consent_at=now(),revision=gen_random_uuid();
    return '{"ok":true}';
  end if;
  return null;
end; $$;

revoke all on function public.my_gatherings(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.my_gatherings(uuid,uuid,text,jsonb) to authenticated;

-- Extend private notes and same-session attendance. Do not backfill older sharing circles.
alter table app_private.sermon_notes add column if not exists prayer boolean not null default false;
alter table app_private.gatherings add column if not exists prayer_board boolean not null default false;
alter table app_private.shared_prayers add column if not exists managed boolean not null default false;
alter table app_private.shared_prayers add column if not exists hidden boolean not null default false;

create or replace function public.my_sermon_notes(expected_account uuid, expected_member uuid, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account,expected_member);
  latest public.bulletin;
  n app_private.sermon_notes;
  eid uuid := (args->>'edition')::uuid;
  rev uuid := (args->>'revision')::uuid;
  term text := left(trim(coalesce(args->>'query','')),150);
  note_title text;
  meeting public.prayer_meetings;
begin
  select * into latest from public.bulletin where published order by event_date desc limit 1;
  if not exists(select from jsonb_array_elements(latest.content->'sections') s
    where s->>'title'='말씀노트' and s->>'visible'='true') then latest.edition_id := null; end if;
  if op='reflection' or (op='save' and args->'prayer'='true'::jsonb) then
    select * into meeting from public.prayer_meetings where id=eid;
    if op='reflection' and meeting.id is null then return null; end if;
  end if;
  if op in ('recent','archive') then
    return coalesce((select jsonb_agg(r) from (
      select edition,event_date as date,title,prayer,
        case when op='archive' then left(body,95) end as excerpt
      from app_private.sermon_notes where member=me.id and account=auth.uid()
        and (op='recent' or term='' or strpos(lower(title),lower(term))>0 or strpos(lower(body),lower(term))>0)
      order by event_date desc,edition limit case when op='recent' then 3 else 12 end
      offset case when op='archive' then greatest(0,(args->>'offset')::integer) else 0 end
    ) r),'[]');
  end if;
  if op='current' then
    if latest.event_date is distinct from (args->>'date')::date or latest.edition_id is null then return null; end if;
    eid := latest.edition_id;
  end if;
  if op in ('save','delete') then
    -- Serialize create as well as update. A deleted note's revision can never match a new one.
    perform pg_advisory_xact_lock(hashtextextended(me.id::text||eid::text,0));
  end if;
  select * into n from app_private.sermon_notes where account=auth.uid() and member=me.id and edition=eid;
  if op in ('delete','save') and rev is distinct from n.revision then return '{"error":"conflict"}'; end if;
  if op='delete' and n.revision is not null then
    delete from app_private.sermon_notes where account=auth.uid() and member=me.id and edition=eid;
    return '{"ok":true}';
  elsif op='save' and length(trim(args->>'body')) between 1 and 10000 then
    if n.revision is null then
      if args->'prayer'='true'::jsonb then
        if meeting.id is null then return null; end if;
        select nullif(trim(split_part(entry->>'detail', E'\n', 1)), '') into note_title
          from jsonb_array_elements(meeting.entries) entry where entry->>'title'='묵상/나눔' limit 1;
        insert into app_private.sermon_notes(account,member,edition,event_date,title,body,prayer)
          values(auth.uid(),me.id,eid,meeting.event_date,coalesce(note_title,'묵상노트'),args->>'body',true) returning * into n;
      else
        if eid is null or eid is distinct from latest.edition_id then return null; end if;
        select nullif(trim(r->>'body'),'') into note_title
          from jsonb_array_elements(latest.content->'sections') s,
            lateral jsonb_array_elements(s->'rows') r
          where s->>'title'='예배 순서' and s->>'visible'='true' and r->>'title'='말씀' limit 1;
        insert into app_private.sermon_notes(account,member,edition,event_date,title,body)
          values(auth.uid(),me.id,eid,latest.event_date,coalesce(note_title,latest.title),args->>'body') returning * into n;
      end if;
    else
      update app_private.sermon_notes set body=args->>'body',revision=gen_random_uuid(),updated_at=now()
        where account=auth.uid() and member=me.id and edition=eid returning * into n;
    end if;
    return jsonb_build_object('revision',n.revision);
  elsif op in ('current','reflection') or (op='note' and n.revision is not null) then
    return jsonb_build_object('edition',eid,'date',coalesce(n.event_date,meeting.event_date,latest.event_date),
      'prayer',coalesce(n.prayer,op='reflection'),
      'title',n.title,'body',coalesce(n.body,''),'revision',n.revision,
      'current',case when n.prayer or op='reflection' then exists(select from public.prayer_meetings where id=eid)
        else coalesce(latest.edition_id=eid,false) end);
  end if;
  return null;
end; $$;

create or replace function app_private.space_sessions(me public.members)
returns table(source uuid,kind text,scope uuid,label text,meeting_day date,manager boolean)
language sql stable set search_path='' as $$
  with worship as (
    -- Prefer an already opened event if a legacy import duplicated today's service.
    select e.id,e.event_date
    from public.attendance_events e
    left join app_private.gatherings w on w.event_id=e.id and w.group_id is null
    where e.title='주일 예배' and e.event_date=(statement_timestamp() at time zone 'America/Los_Angeles')::date
      and not (me.custom_fields @> '{"test_account":true}')
    order by (w.id is not null) desc,e.created_at,e.id limit 1
  ), events as (
    select e.id source, 'group' kind, t.id scope,t.name label,e.event_date meeting_day,
      coalesce(t.leader_member_id=me.id and me.role in ('owner','admin','leader','staff'),false) manager
    from public.attendance_events e cross join public.groups t
    where e.title='순모임' and t.name not like '%공동체 리더%'
      and not (me.custom_fields @> '{"test_account":true}')
      and (t.id=me.group_id or (t.leader_member_id=me.id and me.role in ('owner','admin','leader','staff')))
    union all
    select w.id,'worship',null::uuid,null::text,w.event_date,me.role in ('owner','admin')
    from worship w
    union all
    select p.id,'prayer',null::uuid,null::text,p.event_date,me.role in ('owner','admin','leader','staff')
    from public.prayer_meetings p
  )
  select e.source,e.kind,e.scope,e.label,e.meeting_day,
    e.manager and (e.kind<>'prayer' or g.id is null or g.prayer_board
      or (g.opened_by=me.id and me.role in ('owner','admin')))
  from events e left join app_private.gatherings g on
    coalesce(g.event_id,g.prayer_id)=e.source and g.group_id is not distinct from e.scope and g.event_date=e.meeting_day
  where e.meeting_day=(statement_timestamp() at time zone 'America/Los_Angeles')::date
    or (g.expires_at>statement_timestamp() and (app_private.attended(g,me.id,auth.uid())
      or (e.manager and (e.kind='group' or (e.kind='prayer' and g.prayer_board) or g.opened_by=me.id))));
$$;

create or replace function public.my_gatherings(expected_account uuid,expected_member uuid,op text,args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account,expected_member);
  g app_private.gatherings;
  c app_private.self_checkins;
  ev record;
  token text;
  sid uuid := (args->>'session')::uuid;
  deadline timestamptz;
  target uuid;
  target_account uuid;
  prior app_private.shared_prayers;
  present_id uuid;
  confirmed boolean;
  at_time timestamptz := statement_timestamp();
  today date := (at_time at time zone 'America/Los_Angeles')::date;
begin
  if op='history' then
    return coalesce((select jsonb_agg(h) from (
      select e.event_date as date,e.title,r.status::text status from public.attendance_records r
        join public.attendance_events e on e.id=r.event_id where r.member_id=me.id
      union all
      select s.event_date,null,'present' from app_private.self_checkins a join app_private.gatherings s on s.id=a.session_id
        join public.prayer_meetings p on p.id=s.prayer_id and p.event_date=s.event_date
        where a.member=me.id and a.account=auth.uid() and a.confirmed_at is not null and a.revoked_at is null and not s.cancelled
      order by date desc,title limit 24 offset greatest(0,(args->>'offset')::integer)
    ) h),'[]');
  end if;
  if op='sessions' then
    -- Membership is independent of check-in. Never take a group id from the client.
    return (case when args->'includeGroup'='true'::jsonb and me.group_id is not null then
      jsonb_build_object('groupMembers',coalesce((
        select jsonb_agg(jsonb_build_object(
          'name',d.name,'avatar',d.profile_avatar,'self',d.id=me.id,
          'leader',coalesce(d.id=t.leader_member_id,false)
        ) order by (d.id=t.leader_member_id) desc,d.name,d.id)
        from public.get_member_profile_directory() d
        join public.groups t on t.id=d.group_id
        join public.members m on m.id=d.id
        where d.group_id=me.group_id and not (m.custom_fields @> '{"test_account":true}')
      ),'[]'::jsonb))
    else '{}'::jsonb end) || jsonb_build_object('groupName',(select name from public.groups where id=me.group_id),
      'items',coalesce((select jsonb_agg(jsonb_build_object('source',e.source,'kind',e.kind,'scope',e.scope,
        'label',e.label,'date',e.meeting_day,'session',s.id,'today',e.meeting_day=today,'until',s.expires_at,
        'manager',e.manager and (s.id is null or e.kind in ('group','prayer') or s.opened_by=me.id),
        'board',coalesce(s.prayer_board,false),'canCancel',e.kind<>'prayer' or s.opened_by=me.id,'closesAt',s.closes_at,
        'eligible',e.kind in ('prayer','worship') or e.scope=me.group_id,
        'restoreAvailable',coalesce(e.kind='group' and e.manager and e.meeting_day=today
          and s.cancelled and s.expires_at>at_time,false),
        'attendanceClosed',coalesce(s.closes_at<=at_time,false),
        'sharingClosed',coalesce(s.prayer_sharing_closed,false),
        'confirmed',coalesce(app_private.attended(s,me.id,auth.uid()),false),
        'state',case when s.id is null then 'waiting' when s.cancelled then 'cancelled'
          when a.revoked_at is not null then 'revoked' when s.closes_at<=at_time then 'closed'
          when a.attempts>=5 and a.confirmed_at is null then 'limited' else 'open' end)
        order by e.meeting_day desc,(e.kind='worship') desc,e.kind,e.source,e.scope)
        from app_private.space_sessions(me) e left join app_private.gatherings s
          on coalesce(s.event_id,s.prayer_id)=e.source and s.group_id is not distinct from e.scope and s.event_date=e.meeting_day
        left join app_private.self_checkins a on a.session_id=s.id and a.member=me.id and a.account=auth.uid()),'[]'));
  end if;
  if op='open' then
    select * into ev from app_private.space_sessions(me) e where e.source=(args->>'source')::uuid
      and e.scope is not distinct from (args->>'scope')::uuid and e.manager and e.meeting_day=today;
    if not found then return null; end if;
    sid := gen_random_uuid();
    token := upper(left(gen_random_uuid()::text,6));
    deadline := least(at_time+interval '90 minutes',(today+1)::timestamp at time zone 'America/Los_Angeles');
    insert into app_private.gatherings(id,event_id,group_id,prayer_id,event_date,opened_by,closes_at,expires_at,code_hash,prayer_board)
      values(sid,case when ev.kind in ('group','worship') then ev.source end,ev.scope,case when ev.kind='prayer' then ev.source end,
        today,me.id,deadline,case when ev.kind='worship' then (today+1)::timestamp at time zone 'America/Los_Angeles'
          else deadline+(select access_days from app_private.space_policy)*interval '24 hours' end,
        sha256(convert_to(sid::text||token,'UTF8')),ev.kind='prayer' and coalesce(args->'board'='true'::jsonb,false)) on conflict do nothing;
    if not found then return '{"error":"changed"}'; end if;
    perform public.record_audit_log('checkin.open','gatherings',sid);
    return jsonb_build_object('code',token,'session',sid);
  end if;

  -- No expired session list, content, or count is returned.
  if op='erase_closed' then
    delete from app_private.shared_prayers p using app_private.gatherings s
      where s.id=p.session_id and p.member=me.id and p.account=auth.uid()
        and (p.hidden or s.prayer_sharing_closed or not app_private.attended(s,me.id,auth.uid()));
    return '{"ok":true}';
  end if;
  -- Withdrawal is deletion. The owner can erase even after the sharing deadline.
  if op='withdraw' then
    delete from app_private.shared_prayers where session_id=sid and account=auth.uid() and member=me.id
      and revision=(args->>'revision')::uuid;
    if not found then return '{"error":"changed"}'; end if;
    return '{"ok":true}';
  end if;
  if op in ('prayers','roster','board','candidates') then
    select * into g from app_private.gatherings where id=sid;
  else
    select * into g from app_private.gatherings where id=sid for update;
  end if;
  if not found or g.expires_at<=at_time or (g.cancelled and op is distinct from 'restore_group') then
    return null;
  end if;
  select * into ev from app_private.space_sessions(me) e where e.source=coalesce(g.event_id,g.prayer_id)
    and e.scope is not distinct from g.group_id and e.meeting_day=g.event_date;
  if not found then return null; end if;
  if op='restore_group' then
    if ev.kind<>'group' or not ev.manager or not g.cancelled or g.event_date<>today then return null; end if;
    update app_private.gatherings
    set cancelled=false, closes_at=least(g.closes_at,at_time), prayer_sharing_closed=true
    where id=sid;
    perform public.record_audit_log('checkin.cancel_corrected','gatherings',sid,
      jsonb_build_object('cancelled',true,'closes_at',g.closes_at),
      jsonb_build_object('cancelled',false,'closes_at',least(g.closes_at,at_time),'prayer_sharing_closed',true),
      jsonb_build_object('group_id',g.group_id));
    return '{"ok":true}';
  end if;
  -- A worship check-in cannot create or unlock a prayer circle. Correct official
  -- attendance through the existing audited attendance tools, not a sharing revoke.
  if ev.kind='worship' and op not in ('check','cancel','rotate','roster') then return null; end if;
  -- Only today's prayer roster can be supplemented; never grant yourself access.
  if op in ('candidates','confirm_prayer') then
    if ev.kind<>'prayer' or not ev.manager or not g.prayer_board or g.event_date<>today then return null; end if;
    if op='candidates' then
      if nullif(trim(args->>'query'),'') is null then return '[]'; end if;
      return coalesce((select jsonb_agg(candidate) from (
        select m.id member,m.name,d.group_name from public.get_member_profile_directory() d
          join public.members m on m.id=d.id
          where m.id<>me.id and m.auth_user_id is not null
            and not exists(select from public.deleted_auth_users where auth_user_id=m.auth_user_id)
            and not app_private.attended(g,m.id,m.auth_user_id)
            and strpos(lower(m.name),lower(trim(args->>'query')))=1
          order by m.name,m.id limit 10
      ) candidate),'[]');
    end if;
    target := (args->>'member')::uuid;
    select m.auth_user_id into target_account from public.members m
      where m.id=target and m.id<>me.id and m.status in ('active','care')
        and coalesce(lower(trim(m.email)),'') not like '%@merged.local'
        and not exists(select from public.deleted_auth_users where auth_user_id=m.auth_user_id)
      for share;
    if target_account is null then return null; end if;
    insert into app_private.self_checkins as a(session_id,account,member,confirmed_at)
      values(sid,target_account,target,now())
      on conflict(session_id,account,member) do update set confirmed_at=now(),revoked_at=null
      where a.confirmed_at is null or a.revoked_at is not null;
    if not found then return '{"error":"changed"}'; end if;
    perform public.record_audit_log('checkin.add','gatherings',sid,null,null,jsonb_build_object('member',target));
    return '{"ok":true}';
  end if;
  if op in ('cancel','rotate','roster','revoke') then
    if not ev.manager or (ev.kind='worship' and g.opened_by is distinct from me.id) then return null; end if;
    if ev.kind='prayer' and op='cancel' and g.opened_by is distinct from me.id then return null; end if;
    if op='roster' then
      return coalesce((select jsonb_agg(jsonb_build_object('member',m.id,'name',m.name) order by m.name)
        from app_private.self_checkins a join public.members m on m.id=a.member
        where a.session_id=sid and app_private.attended(g,m.id,a.account)),'[]');
    elsif op='rotate' and g.closes_at>at_time and today=g.event_date then
      loop
        token := upper(left(gen_random_uuid()::text,6));
        exit when g.code_hash is distinct from sha256(convert_to(sid::text||token,'UTF8'));
      end loop;
      update app_private.gatherings set code_hash=sha256(convert_to(sid::text||token,'UTF8')) where id=sid;
    elsif op='cancel' then
      update app_private.gatherings set cancelled=true where id=sid;
    elsif op='revoke' then
      target := (args->>'member')::uuid;
      update app_private.self_checkins set revoked_at=now() where session_id=sid and member=target
        and confirmed_at is not null and revoked_at is null;
      if not found then return null; end if;
      if g.prayer_board then
        -- Restoring attendance must not silently republish the person's previous words.
        update app_private.shared_prayers set hidden=true,revision=gen_random_uuid()
          where session_id=sid and member=target;
      end if;
    else return null;
    end if;
    perform public.record_audit_log('checkin.'||op,'gatherings',sid,null,null,jsonb_build_object('member',target));
    return jsonb_build_object('ok',true,'code',token);
  end if;

  confirmed := app_private.attended(g,me.id,auth.uid());
  if op='check' then
    if confirmed then return '{"ok":true}'; end if;
    if g.event_date<>today or at_time<g.opened_at or at_time>=g.closes_at
      or (g.group_id is not null and me.group_id is distinct from g.group_id) then return null; end if;
    insert into app_private.self_checkins(session_id,account,member) values(sid,auth.uid(),me.id) on conflict do nothing;
    select * into c from app_private.self_checkins where session_id=sid and account=auth.uid() and member=me.id for update;
    if c.revoked_at is not null or c.confirmed_at is not null then return null; end if;
    if c.attempts>=5 then return '{"error":"limited"}'; end if;
    if g.code_hash is distinct from sha256(convert_to(sid::text||upper(trim(args->>'code')),'UTF8')) then
      update app_private.self_checkins set attempts=attempts+1 where session_id=sid and account=auth.uid() and member=me.id;
      return jsonb_build_object('error',case when c.attempts>=4 then 'limited' else 'invalid' end);
    end if;
    if g.event_id is not null then
      -- Never overwrite administrative decisions, notes, or checker identity.
      insert into public.attendance_records(event_id,member_id,status,checked_by_member_id,checked_at)
        values(g.event_id,me.id,'present',me.id,now()) on conflict(event_id,member_id) do nothing returning id into present_id;
      if present_id is null then
        perform 1 from public.attendance_records where event_id=g.event_id and member_id=me.id and status='present' for update;
        if not found then return '{"error":"correction"}'; end if;
      end if;
    end if;
    update app_private.self_checkins set confirmed_at=now() where session_id=sid and account=auth.uid() and member=me.id;
    perform public.record_audit_log('checkin.confirm','gatherings',sid,null,null,jsonb_build_object('attendance',present_id));
    return '{"ok":true}';
  end if;
  if not confirmed or g.prayer_sharing_closed then return null; end if;
  if op='board' and g.prayer_board and ev.kind='prayer' then
    return coalesce((select jsonb_agg(jsonb_build_object(
      'name',m.name,'mine',m.id=me.id,'member',case when ev.manager then m.id end,
      'body',p.body,'revision',p.revision,'managed',coalesce(p.managed,false))
      order by (m.id=me.id) desc,m.name,m.id)
      from app_private.self_checkins a join public.members m on m.id=a.member
      left join app_private.shared_prayers p on p.session_id=a.session_id and p.member=a.member
        and p.account=a.account and not p.hidden
      where a.session_id=sid and app_private.attended(g,m.id,a.account)),'[]');
  end if;
  if op='prayers' then
    return coalesce((select jsonb_agg(jsonb_build_object('name',m.name,'body',p.body,'mine',p.account=auth.uid(),
        'revision',p.revision) order by p.consent_at)
      from app_private.shared_prayers p join public.members m on m.id=p.member
      where p.session_id=sid and not p.hidden and app_private.attended(g,p.member,p.account)),'[]');
  elsif op in ('share','share_for') and args->'consent'='true'::jsonb and length(trim(args->>'body')) between 1 and 1500 then
    target := me.id;
    target_account := auth.uid();
    if op='share_for' then
      if ev.kind<>'prayer' or not g.prayer_board or not ev.manager then return null; end if;
      target := (args->>'member')::uuid;
      select account into target_account from app_private.self_checkins a
        where a.session_id=sid and a.member=target and a.member<>me.id
          and app_private.attended(g,a.member,a.account);
      if not found then return null; end if;
    end if;
    select * into prior from app_private.shared_prayers
      where session_id=sid and account=target_account and member=target for update;
    if (args->>'revision')::uuid is distinct from (case when not prior.hidden then prior.revision end)
      then return '{"error":"changed"}'; end if;
    insert into app_private.shared_prayers(session_id,account,member,body,managed)
      values(sid,target_account,target,trim(args->>'body'),op='share_for')
      on conflict(session_id,account,member) do update set body=excluded.body,managed=excluded.managed,
        consent_at=now(),revision=gen_random_uuid(),hidden=false;
    if op='share_for' then
      perform public.record_audit_log('prayer.edit_for','gatherings',sid,null,null,jsonb_build_object('member',target));
    end if;
    return '{"ok":true}';
  end if;
  return null;
end; $$;

revoke all on function public.my_gatherings(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.my_gatherings(uuid,uuid,text,jsonb) to authenticated;

-- Apply after 080 and the audit table bootstrap (003). No purge or archive job.
do $policy$
begin
  if to_regclass('public.audit_logs') is not null then
    comment on table public.audit_logs is
      'Append-only application audit log. Keep at least 3 years searchable. No automatic deletion; older records remain searchable until a separate retention review.';
  end if;
end $policy$;

create or replace function public.search_audit_logs(
  p_name text default '', p_category text default 'all', p_period text default 'all',
  p_start date default null, p_end date default null, p_page integer default 1
) returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  today date := (statement_timestamp() at time zone 'America/Los_Angeles')::date;
  first_day date;
  last_day date;
  term text := lower(btrim(coalesce(p_name,'')));
  people text[];
  result jsonb;
begin
  if not coalesce(public.current_member_role() in ('owner','admin') and public.is_registered_member(),false) then
    raise exception 'unavailable' using errcode='42501';
  end if;
  if length(term)>80 or p_page is null or p_page<1 or p_period is null
    or p_period not in ('all','today','week','month','custom') then
    raise exception 'invalid filter' using errcode='22023';
  end if;
  if p_period='custom' then
    if p_start is null or p_end is null or p_start>p_end then
      raise exception 'invalid dates' using errcode='22023';
    end if;
    first_day := p_start;
    last_day := p_end;
  elsif p_period<>'all' then
    first_day := today - case p_period when 'week' then 6 when 'month' then 29 else 0 end;
    last_day := today;
  end if;

  -- Match literal names, not wildcard patterns or arbitrary private JSON text.
  if term<>'' then
    people := array(select m.id::text from public.members m where strpos(lower(m.name),term)>0);
  end if;
  with matches as materialized (
    select a.id, a.created_at from public.audit_logs a
    where (first_day is null or a.created_at >= (first_day::timestamp at time zone 'America/Los_Angeles'))
      and (last_day is null or a.created_at < ((last_day+1)::timestamp at time zone 'America/Los_Angeles'))
      and (p_category='all' or p_category=case
        when a.action like 'member.role.%' or split_part(a.action,'.',1) in
          ('permission','role','role_lab','member_link_request','ministry_permission') then 'permissions'
        when split_part(a.action,'.',1) in ('attendance','attendance_event','attendance_extra_counts','checkin') then 'attendance'
        when a.target_table='members' then 'members'
        when a.target_table='groups' then 'groups'
        when a.target_table='new_family_applicants' then 'newcomers'
        when split_part(a.action,'.',1) in ('prayer','prayer_generation','prayer_template') then 'prayer'
        when a.target_table in ('bulletin','bulletin_generation_runs') then 'bulletin'
        when a.target_table='sermon_materials' then 'sermons'
        else 'other' end)
      and (term='' or a.actor_member_id::text=any(people)
        or (a.target_table='members' and (a.target_id::text=any(people)
          or strpos(lower(a.before_data->>'name'),term)>0 or strpos(lower(a.after_data->>'name'),term)>0))
        or (a.metadata->'memberIds') ?| people
        or array[a.metadata->>'memberId',a.metadata->>'member',a.metadata->>'targetMemberId',
          a.before_data->>'member_id',a.after_data->>'member_id',
          a.before_data->>'target_member_id',a.after_data->>'target_member_id'] && people)
  ), stats as (
    select count(*) total,least(p_page,greatest(1,(count(*)+14)/15)) page from matches
  ), selected as (
    select id,created_at from matches order by created_at desc,id desc
      limit 15 offset (select (page-1)*15 from stats)
  )
  select jsonb_build_object('total',total,'page',page,'items',coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',a.id,'action',a.action,'target_table',a.target_table,'target_id',a.target_id,
      'actor',jsonb_build_object('name',m.name),'created_at',a.created_at,
      'before_data',a.before_data,'after_data',a.after_data,'metadata',a.metadata
    ) order by a.created_at desc,a.id desc)
    from selected s join public.audit_logs a on a.id=s.id
      left join public.members m on m.id=a.actor_member_id
  ),'[]'::jsonb)) into result from stats;
  return result;
end; $$;
revoke all on function public.search_audit_logs(text,text,text,date,date,integer) from public,anon,service_role;
grant execute on function public.search_audit_logs(text,text,text,date,date,integer) to authenticated;

-- Keep 081 clients on the same RLS-bound implementation during rollout.
create or replace function public.search_audit_logs_by_person(
  p_scope text,
  p_name text default '', p_category text default 'all', p_period text default 'all',
  p_start date default null, p_end date default null, p_page integer default 1
) returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  today date := (statement_timestamp() at time zone 'America/Los_Angeles')::date;
  first_day date;
  last_day date;
  term text := lower(btrim(coalesce(p_name,'')));
  people text[];
  result jsonb;
begin
  if not coalesce(public.current_member_role() in ('owner','admin') and public.is_registered_member(),false) then
    raise exception 'unavailable' using errcode='42501';
  end if;
  if p_scope is null or p_scope not in ('all','actor','target')
    or length(term)>80 or p_page is null or p_page<1 or p_period is null
    or p_period not in ('all','today','week','month','custom') then
    raise exception 'invalid filter' using errcode='22023';
  end if;
  if p_period='custom' then
    if p_start is null or p_end is null or p_start>p_end then
      raise exception 'invalid dates' using errcode='22023';
    end if;
    first_day := p_start;
    last_day := p_end;
  elsif p_period<>'all' then
    first_day := today - case p_period when 'week' then 6 when 'month' then 29 else 0 end;
    last_day := today;
  end if;

  -- Match literal names, not wildcard patterns or arbitrary private JSON text.
  if term<>'' then
    people := array(select m.id::text from public.members m where strpos(lower(m.name),term)>0);
  end if;
  with matches as materialized (
    select a.id, a.created_at from public.audit_logs a
    where (first_day is null or a.created_at >= (first_day::timestamp at time zone 'America/Los_Angeles'))
      and (last_day is null or a.created_at < ((last_day+1)::timestamp at time zone 'America/Los_Angeles'))
      and (p_category='all' or p_category=case
        when a.action like 'member.role.%' or split_part(a.action,'.',1) in
          ('permission','role','role_lab','member_link_request','ministry_permission') then 'permissions'
        when split_part(a.action,'.',1) in ('attendance','attendance_event','attendance_extra_counts','checkin') then 'attendance'
        when a.target_table='members' then 'members'
        when a.target_table='groups' then 'groups'
        when a.target_table='new_family_applicants' then 'newcomers'
        when split_part(a.action,'.',1) in ('prayer','prayer_generation','prayer_template') then 'prayer'
        when a.target_table in ('bulletin','bulletin_generation_runs') then 'bulletin'
        when a.target_table='sermon_materials' then 'sermons'
        else 'other' end)
      and (term=''
        or (p_scope in ('all','actor') and a.actor_member_id::text=any(people))
        or (p_scope in ('all','target') and (
          (a.target_table='members' and (a.target_id::text=any(people)
            or strpos(lower(a.before_data->>'name'),term)>0 or strpos(lower(a.after_data->>'name'),term)>0))
          or (a.metadata->'memberIds') ?| people
          or array[a.metadata->>'memberId',a.metadata->>'member',a.metadata->>'targetMemberId',
            a.before_data->>'member_id',a.after_data->>'member_id',
            a.before_data->>'target_member_id',a.after_data->>'target_member_id'] && people
        )))
  ), stats as (
    select count(*) total,least(p_page,greatest(1,(count(*)+14)/15)) page from matches
  ), selected as (
    select id,created_at from matches order by created_at desc,id desc
      limit 15 offset (select (page-1)*15 from stats)
  )
  select jsonb_build_object('total',total,'page',page,'items',coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',a.id,'action',a.action,'target_table',a.target_table,'target_id',a.target_id,
      'actor',jsonb_build_object('name',m.name),'created_at',a.created_at,
      'before_data',a.before_data,'after_data',a.after_data,'metadata',a.metadata
    ) order by a.created_at desc,a.id desc)
    from selected s join public.audit_logs a on a.id=s.id
      left join public.members m on m.id=a.actor_member_id
  ),'[]'::jsonb)) into result from stats;
  return result;
end; $$;
revoke all on function public.search_audit_logs_by_person(text,text,text,text,date,date,integer) from public,anon,service_role;
grant execute on function public.search_audit_logs_by_person(text,text,text,text,date,date,integer) to authenticated;

create or replace function public.search_audit_logs(
  p_name text default '', p_category text default 'all', p_period text default 'all',
  p_start date default null, p_end date default null, p_page integer default 1
) returns jsonb language sql stable security invoker set search_path = '' as $$
  select public.search_audit_logs_by_person('all', p_name, p_category, p_period, p_start, p_end, p_page);
$$;

-- Assign attendance duties per prayer meeting without changing the member's app role.
create table app_private.prayer_attendance_delegates (
  prayer_id uuid not null references public.prayer_meetings on delete cascade,
  member_id uuid not null references public.members on delete cascade,
  account_id uuid not null references auth.users on delete cascade,
  primary key (prayer_id, member_id)
);

-- Unlinked members belong on the attendance roster without gaining account-based sharing access.
create table app_private.prayer_attendance_unlinked (
  session_id uuid not null references app_private.gatherings on delete cascade,
  member_id uuid not null references public.members on delete cascade,
  primary key (session_id, member_id)
);

alter table app_private.prayer_attendance_delegates enable row level security;
alter table app_private.prayer_attendance_unlinked enable row level security;
revoke all on app_private.prayer_attendance_delegates, app_private.prayer_attendance_unlinked
  from public, anon, authenticated, service_role;

-- A change of meeting date must not move past attendance or sharing into the new date.
alter table app_private.gatherings drop constraint gatherings_prayer_id_key;
alter table app_private.gatherings add unique (prayer_id, event_date);

alter function public.my_gatherings(uuid, uuid, text, jsonb) set schema app_private;
revoke all on function app_private.my_gatherings(uuid, uuid, text, jsonb) from public, anon, authenticated, service_role;

create function public.my_gatherings(expected_account uuid, expected_member uuid, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  payload jsonb;
  upcoming jsonb;
begin
  -- Keep the published RPC for group, worship and prayer sharing. Old clients cannot use prayer codes.
  if op in ('open', 'check', 'rotate', 'roster', 'revoke', 'cancel', 'candidates', 'confirm_prayer') then
    perform app_private.space_actor(expected_account, expected_member);
    if op in ('candidates', 'confirm_prayer') or (op='open' and exists (
      select from public.prayer_meetings where id=(args->>'source')::uuid
    )) or exists (
      select from app_private.gatherings where id=(args->>'session')::uuid and prayer_id is not null
    ) then return null; end if;
  end if;
  payload := app_private.my_gatherings(expected_account, expected_member, op, args);
  if op='sessions' and args->'includeUpcomingPrayers'='true'::jsonb then
    select coalesce(jsonb_agg(jsonb_build_object('source', p.id, 'kind', 'prayer', 'scope', null,
      'date', p.event_date, 'session', null, 'today', false, 'eligible', true,
      'manager', false, 'confirmed', false, 'state', 'waiting') order by p.event_date), '[]'::jsonb)
    into upcoming from public.prayer_meetings p
    where p.event_date>(statement_timestamp() at time zone 'America/Los_Angeles')::date;
    payload := jsonb_set(payload, '{items}', (payload->'items') || upcoming);
  end if;
  return payload;
end; $$;

create function public.my_prayer_attendance(expected_account uuid, expected_member uuid, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account, expected_member);
  prayer public.prayer_meetings;
  gathering app_private.gatherings;
  target public.members;
  now_at timestamptz := statement_timestamp();
  today date := (now_at at time zone 'America/Los_Angeles')::date;
  deadline timestamptz;
  can_assign boolean := me.role in ('owner', 'admin');
  can_record boolean;
  marking boolean := op='prayer_attendance_mark';
  roster jsonb;
  delegates jsonb;
  removed_linked integer;
begin
  if op in ('prayer_attendance_grant', 'prayer_attendance_revoke', 'prayer_attendance_mark', 'prayer_attendance_remove') then
    -- Serialize grants, attendance writes and date edits for this meeting.
    select * into prayer from public.prayer_meetings where id=(args->>'prayer')::uuid for update;
  else
    select * into prayer from public.prayer_meetings where id=(args->>'prayer')::uuid;
  end if;
  if not found then return null; end if;
  select * into gathering from app_private.gatherings where prayer_id=prayer.id and event_date=prayer.event_date;

  can_record := prayer.event_date=today and not coalesce(gathering.cancelled, false) and (can_assign or exists (
    select from app_private.prayer_attendance_delegates d
    where d.prayer_id=prayer.id and d.member_id=me.id and d.account_id=auth.uid()
  ));
  can_assign := can_assign and prayer.event_date>=today and not coalesce(gathering.cancelled, false);

  if op='prayer_attendance_view' then
    if can_record or me.role in ('owner', 'admin') then
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'group', t.name)
        order by m.name, m.id), '[]'::jsonb) into roster
      from public.members m left join public.groups t on t.id=m.group_id
      where exists (select from app_private.prayer_attendance_unlinked a
        where a.session_id=gathering.id and a.member_id=m.id)
        or exists (select from app_private.self_checkins c
          where c.session_id=gathering.id and c.member=m.id and c.confirmed_at is not null and c.revoked_at is null);
    end if;
    if can_assign then
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'group', t.name)
        order by m.name, m.id), '[]'::jsonb) into delegates
      from app_private.prayer_attendance_delegates d join public.members m on m.id=d.member_id
      left join public.groups t on t.id=m.group_id where d.prayer_id=prayer.id;
    end if;
    return jsonb_build_object('date', prayer.event_date, 'upcoming', prayer.event_date>today,
      'canAssign', can_assign, 'canRecord', can_record, 'cancelled', coalesce(gathering.cancelled, false),
      'confirmed', coalesce(not gathering.cancelled and (exists (select from app_private.self_checkins c
        where c.session_id=gathering.id and c.account=auth.uid() and c.member=me.id
          and c.confirmed_at is not null and c.revoked_at is null) or exists (
        select from app_private.prayer_attendance_unlinked a where a.session_id=gathering.id and a.member_id=me.id
      )), false),
      'canShare', coalesce(app_private.attended(gathering, me.id, auth.uid()) and not gathering.prayer_sharing_closed, false),
      'roster', roster, 'delegates', delegates);
  end if;

  if op='prayer_attendance_revoke' and can_assign then
    delete from app_private.prayer_attendance_delegates
    where prayer_id=prayer.id and member_id=(args->>'member')::uuid returning member_id into target.id;
    if found then
      perform public.record_audit_log('permission.prayer_attendance.revoke', 'prayer_meetings', prayer.id,
        jsonb_build_object('member_id', target.id));
    end if;
    return '{"ok":true}';
  end if;

  if op='prayer_attendance_find' then
    if (args->>'purpose'='delegate' and not can_assign)
      or (args->>'purpose'='attendance' and not can_record)
      or coalesce(args->>'purpose','') not in ('delegate', 'attendance') then return null; end if;
    if nullif(trim(args->>'query'), '') is null then return '[]'; end if;
    return coalesce((select jsonb_agg(row) from (
      select m.id, m.name, t.name as "group" from public.members m left join public.groups t on t.id=m.group_id
      where m.id<>me.id and m.status in ('active','care')
        and not (coalesce(m.custom_fields, '{}'::jsonb) @> '{"test_account":true}')
        and coalesce(lower(trim(m.email)),'') not like '%@merged.local'
        and not exists (select from public.deleted_auth_users u where u.auth_user_id=m.auth_user_id)
        and strpos(lower(m.name), lower(trim(args->>'query')))>0
        and (args->>'purpose'<>'delegate' or (m.auth_user_id is not null and m.role not in ('owner', 'admin')
          and not exists (select from app_private.prayer_attendance_delegates d
            where d.prayer_id=prayer.id and d.member_id=m.id and d.account_id=m.auth_user_id)))
      order by m.name, m.id limit 12
    ) row), '[]'::jsonb);
  end if;

  if ((op='prayer_attendance_grant' and can_assign)
    or (op in ('prayer_attendance_mark', 'prayer_attendance_remove') and can_record)) is not true then return null; end if;

  select * into target from public.members m where m.id=(args->>'member')::uuid and m.id<>me.id for share;
  if not found then return null; end if;
  if op<>'prayer_attendance_remove' and (target.status not in ('active','care')
    or coalesce(target.custom_fields, '{}'::jsonb) @> '{"test_account":true}'
    or coalesce(lower(trim(target.email)),'') like '%@merged.local'
    or exists (select from public.deleted_auth_users u where u.auth_user_id=target.auth_user_id)) then return null; end if;

  if op='prayer_attendance_grant' then
    if target.auth_user_id is null or target.role in ('owner', 'admin') then return null; end if;
    insert into app_private.prayer_attendance_delegates as d(prayer_id, member_id, account_id)
    values (prayer.id, target.id, target.auth_user_id)
    on conflict (prayer_id, member_id) do update set account_id=excluded.account_id
    where d.account_id<>excluded.account_id;
    if found then
      perform public.record_audit_log('permission.prayer_attendance.grant', 'prayer_meetings', prayer.id,
        null, jsonb_build_object('member_id', target.id));
    end if;
    return '{"ok":true}';
  end if;

  if marking and gathering.id is null then
    deadline := (today+1)::timestamp at time zone 'America/Los_Angeles';
    insert into app_private.gatherings(prayer_id, event_date, opened_by, closes_at, expires_at, code_hash, prayer_board)
    values (prayer.id, today, me.id, deadline, deadline+(select access_days from app_private.space_policy)*interval '24 hours',
      sha256(convert_to(gen_random_uuid()::text, 'UTF8')), true) returning * into gathering;
  end if;
  if gathering.id is null then return '{"ok":true}'; end if;

  if marking then
    if target.auth_user_id is null then
      insert into app_private.prayer_attendance_unlinked(session_id, member_id) values (gathering.id, target.id)
      on conflict do nothing;
    else
      delete from app_private.prayer_attendance_unlinked where session_id=gathering.id and member_id=target.id;
      insert into app_private.self_checkins as c(session_id, account, member, confirmed_at)
      values(gathering.id, target.auth_user_id, target.id, now_at)
      on conflict(session_id, account, member) do update set confirmed_at=excluded.confirmed_at, revoked_at=null
      where c.confirmed_at is null or c.revoked_at is not null;
    end if;
    if not found then return '{"ok":true}'; end if;
  else
    update app_private.self_checkins set revoked_at=now_at where session_id=gathering.id and member=target.id
      and confirmed_at is not null and revoked_at is null;
    get diagnostics removed_linked = row_count;
    delete from app_private.prayer_attendance_unlinked where session_id=gathering.id and member_id=target.id;
    if removed_linked>0 then
      update app_private.shared_prayers set hidden=true, revision=gen_random_uuid()
      where session_id=gathering.id and member=target.id;
    elsif not found then return '{"ok":true}'; end if;
  end if;
  perform public.record_audit_log(case when marking then 'checkin.add' else 'checkin.revoke' end,
    'gatherings', gathering.id, null, null, jsonb_build_object('member', target.id));
  return '{"ok":true}';
end; $$;

revoke all on function public.my_gatherings(uuid, uuid, text, jsonb), public.my_prayer_attendance(uuid, uuid, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.my_gatherings(uuid, uuid, text, jsonb), public.my_prayer_attendance(uuid, uuid, text, jsonb)
  to authenticated;

-- Extend the existing request/decision lifecycle; never assign a role or backfill grants.
alter table public.individual_permissions drop constraint individual_permissions_capability_check;
alter table public.individual_permissions add constraint individual_permissions_capability_check
  check (capability in ('bulletin','publish','sheetSync','sermons','calendar','attendanceCheck','attendanceManage','newFamily','linkManage','ministryLead'));

create or replace function public.manage_individual_permission(
  p_operation text,p_member_id uuid,p_capability text,p_expected_role public.member_role,
  p_id uuid default null,p_reason text default null,p_expires_on date default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  actor public.members%rowtype;
  target public.members%rowtype;
  ticket public.individual_permissions%rowtype;
  today date := (now() at time zone 'America/Los_Angeles')::date;
  note text := nullif(btrim(p_reason),'');
  outcome text;
begin
  if p_capability is null or p_capability not in ('bulletin','publish','sheetSync','sermons','calendar','attendanceCheck','attendanceManage','newFamily','linkManage','ministryLead')
    or p_operation is null or p_operation not in ('request','cancel','approve','reject','grant','revoke')
    or (p_operation='request' and note is null) or length(note)>400
    or (p_expires_on is not null and (p_operation not in ('grant','approve') or not isfinite(p_expires_on) or p_expires_on<today))
    then raise exception 'invalid_transition'; end if;

  perform pg_advisory_xact_lock(hashtextextended('newavely:permissions',0));
  select * into actor from public.members where auth_user_id=auth.uid() and status in ('active','care') for update;
  if not found or exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
    then raise exception 'access_denied'; end if;
  if p_operation in ('request','cancel') then
    if actor.id is distinct from p_member_id then raise exception 'access_denied'; end if;
  elsif actor.id=p_member_id or actor.role not in ('admin','owner') then
    raise exception 'access_denied';
  end if;
  select * into target from public.members where id=p_member_id and status in ('active','care') for update;
  if not found or target.role is distinct from p_expected_role or target.auth_user_id is null
    or exists(select from public.deleted_auth_users where auth_user_id=target.auth_user_id)
    then raise exception 'stale_request'; end if;
  if target.role in ('owner','admin') or (target.role='leader' and p_capability='attendanceCheck')
    or (target.role='welcome' and p_capability='newFamily') then raise exception 'access_denied'; end if;
  update public.individual_permissions set status='expired',updated_at=now()
    where member_id=target.id and capability=p_capability and status='granted' and expires_on<today;

  if p_operation in ('request','grant') then
    if p_id is not null then raise exception 'invalid_transition'; end if;
    insert into public.individual_permissions(member_id,account_id,capability,status,reason,decision,expires_on)
    values(target.id,target.auth_user_id,p_capability,case when p_operation='request' then 'pending' else 'granted' end,
      case when p_operation='request' then note end,case when p_operation='grant' then note end,p_expires_on)
    returning * into ticket;
  else
    outcome := case p_operation when 'cancel' then 'cancelled' when 'approve' then 'granted'
      when 'reject' then 'rejected' when 'revoke' then 'revoked' end;
    update public.individual_permissions set status=outcome,updated_at=now(),decision=note,
      expires_on=case when p_operation='approve' then p_expires_on else expires_on end
    where id=p_id and member_id=target.id and account_id=target.auth_user_id and capability=p_capability
      and status=case when p_operation='revoke' then 'granted' else 'pending' end
    returning * into ticket;
    if not found then raise exception 'stale_request'; end if;
  end if;
  perform public.record_audit_log('permission.individual.'||p_operation,'individual_permissions',ticket.id,null,
    jsonb_build_object('member_id',target.id,'capability',ticket.capability,'status',ticket.status,'expires_on',ticket.expires_on),
    jsonb_build_object('actor_id',actor.id));
end $$;

-- Keep one revision per step, so independent teams can save concurrently.
create table app_private.worship_tasks (
  sunday date not null check (isfinite(sunday) and extract(isodow from sunday)=7),
  step text not null check (step in ('sermon','music','ads','sermonSlides','adSlides','bulletin','script')),
  state text not null check (state in ('todo','working','review','done')),
  assignee text not null check (length(assignee)<=60),
  note text not null check (length(note)<=500),
  script text check (script is null or (step='script' and length(script)<=30000)),
  host jsonb,
  published text,
  published_basis text,
  review_id uuid,
  reviewer uuid,
  reviewed_at timestamptz,
  basis text,
  revision integer not null default 1,
  updated_by uuid references public.members(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (sunday,step)
);
alter table app_private.worship_tasks enable row level security;
revoke all on app_private.worship_tasks from public,anon,authenticated,service_role;

-- Only metadata. Source documents, raw announcements and credentials never live here.
create table app_private.worship_materials (
  sunday date primary key,
  revision integer not null,
  snapshot jsonb not null,
  checked_at timestamptz not null default now()
);
alter table app_private.worship_materials enable row level security;
revoke all on app_private.worship_materials from public,anon,authenticated,service_role;

create table app_private.worship_script_versions (
  sunday date not null, revision integer not null, state text not null,
  script text, host jsonb, edited_at timestamptz not null,
  edited_by uuid references public.members(id) on delete set null,
  primary key(sunday,revision)
);
alter table app_private.worship_script_versions enable row level security;
revoke all on app_private.worship_script_versions from public,anon,authenticated,service_role;

-- A server check can attest to an existing revision, never write content or publish.
create function public.review_worship_script(p_day date,p_revision integer,p_user uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare token uuid;
begin
  update app_private.worship_tasks set review_id=gen_random_uuid(),reviewer=p_user,reviewed_at=now()
    where sunday=p_day and step='script' and revision=p_revision and state='review'
    returning review_id into token;
  return token;
end $$;
revoke all on function public.review_worship_script(date,integer,uuid) from public,anon,authenticated;
grant execute on function public.review_worship_script(date,integer,uuid) to service_role;

create function public.worship_week(p_day date, p_step text default null,
  p_revision integer default null, p_state text default null,
  p_assignee text default '', p_note text default '', p_script text default null,
  p_materials jsonb default null, p_basis text default null, p_host jsonb default null,
  p_review uuid default null, p_history boolean default false, p_before integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.members;
  permissions text[] := coalesce(public.my_individual_permissions(),'{}');
  editor boolean;
  saved app_private.worship_tasks;
  src app_private.worship_materials;
  snapshot jsonb;
  local_day date := (now() at time zone 'America/Los_Angeles')::date;
  sermon text;
  sermon_ref text;
  sermon_info jsonb;
  import_allowed boolean;
  issue text;
  issue_ref text;
  refs jsonb;
  k text;
begin
  select * into actor from public.members where auth_user_id=auth.uid() and status in ('active','care')
    and not exists(select from public.deleted_auth_users where auth_user_id=auth.uid());
  if not found then raise exception 'forbidden' using errcode='42501'; end if;
  editor := actor.role in ('owner','admin') or 'ministryLead'=any(permissions);
  import_allowed := editor and (actor.role in ('owner','admin') or 'sheetSync'=any(permissions));
  if not editor and actor.role<>'leader' and not (permissions && array['sermons','bulletin','publish','sheetSync'])
    then raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 then raise exception 'invalid_day'; end if;

  if (p_step is not null or p_materials is not null or p_history) and not editor then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_step is not null or p_materials is not null then
    perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  end if;
  select * into src from app_private.worship_materials where sunday=p_day;
  if p_materials is not null then
    if p_step is not null or p_day not between local_day and local_day+6 or
       jsonb_typeof(p_materials)<>'object' or octet_length(p_materials::text)>1024 then raise exception 'invalid'; end if;
    if p_revision is distinct from coalesce(src.revision,0) then raise exception 'changed'; end if;
    for k in select jsonb_object_keys(p_materials) loop
      if not (case
        when k in ('docsError','driveError','sheetError') then p_materials->k='true'::jsonb
        when k='sheetId' then jsonb_typeof(p_materials->k)='number' and p_materials->>k ~ '^(0|[1-9][0-9]{0,9})$'
        when k='sheetIssue' then p_materials ? 'sheetError' and p_materials->>k in ('wrong_week','ambiguous_link','no_opening','layout')
        when k in ('tab','folder') then jsonb_typeof(p_materials->k)='string' and p_materials->>k ~ '^[a-zA-Z0-9_.-]{1,160}$'
        when k in ('sermonZip','adsZip','digest') then jsonb_typeof(p_materials->k)='string' and p_materials->>k ~ '^[a-f0-9]{64}$'
        when k='count' then jsonb_typeof(p_materials->k)='number' and p_materials->>k ~ '^([1-9]|[1-4][0-9]|50)$'
        else false end) then raise exception 'invalid'; end if;
    end loop;
    if not (p_materials ? 'sheetError' or p_materials ?& array['digest','count']) then raise exception 'invalid'; end if;
    snapshot:=p_materials;
    -- Failed checks retain prior evidence, visibly flagged as unverified.
    if snapshot ? 'sheetError' then
      snapshot:=snapshot || jsonb_build_object('digest',src.snapshot->'digest','count',src.snapshot->'count',
        'sheetId',coalesce(snapshot->'sheetId',src.snapshot->'sheetId'));
    end if;
    if snapshot ? 'docsError' then snapshot:=snapshot || jsonb_build_object('tab',src.snapshot->'tab'); end if;
    if snapshot ? 'driveError' then
      snapshot:=snapshot || jsonb_build_object('folder',src.snapshot->'folder',
        'sermonZip',src.snapshot->'sermonZip','adsZip',src.snapshot->'adsZip');
    end if;
    insert into app_private.worship_materials(sunday,revision,snapshot)
      values(p_day,p_revision+1,jsonb_strip_nulls(snapshot))
      on conflict(sunday) do update set revision=excluded.revision,snapshot=excluded.snapshot,checked_at=now()
      returning * into src;
    perform public.record_audit_log('worship.sync','worship_materials',null,null,null,
      jsonb_build_object('sunday',p_day,'revision',src.revision));
  end if;
  snapshot:=src.snapshot;
  select state,id::text||':'||version,
    case when editor and (actor.role in ('owner','admin') or 'sermons'=any(permissions))
      then jsonb_build_object('title',data->>'title','passage',data->>'passage') end
    into sermon,sermon_ref,sermon_info
    from public.sermon_materials where data->>'date'=to_char(p_day,'YYYY-MM-DD')
    order by (state='ready') desc,updated_at desc,id limit 1;
  select case when published and (draft_content is null or
    (draft_content=content and draft_title is not distinct from title)) then 'published' else 'draft' end,
    version::text into issue,issue_ref from public.bulletin where event_date=p_day;
  refs:=jsonb_strip_nulls(jsonb_build_object(
    'sermon',md5(sermon_ref),'music',snapshot->>'tab','ads',snapshot->>'digest',
    'script',md5(jsonb_build_array(p_day,sermon_ref,snapshot->>'digest')::text),
    'sermonSlides',md5(jsonb_build_array(sermon_ref,snapshot->>'sermonZip')::text),
    'adSlides',md5(jsonb_build_array(snapshot->>'digest',snapshot->>'adsZip')::text),
    'bulletin',md5(jsonb_build_array(sermon_ref,issue_ref,snapshot->>'tab',snapshot->>'digest')::text)));
  if p_step is not null then
    if p_state='done' and p_basis is distinct from refs->>p_step then raise exception 'changed'; end if;
    if p_step='ads' and p_state='done' and p_day between local_day and local_day+6
      and snapshot->>'digest' is null then raise exception 'check_ads'; end if;
    if p_host is not null and (p_step<>'script' or jsonb_typeof(p_host)<>'object'
      or octet_length(p_host::text)>20000) then raise exception 'invalid'; end if;
    if p_state='done' and p_step in ('ads','adSlides','script','bulletin') and snapshot is not null and
      (snapshot ? 'sheetError' or (p_step<>'ads' and not exists (
        select from app_private.worship_tasks where sunday=p_day and step='ads' and state='done' and basis=snapshot->>'digest'
      ))) then raise exception 'check_ads'; end if;
    if p_step='script' and p_state='done' then
      if not import_allowed or p_day not between local_day and local_day+6 or snapshot->>'digest' is null
        or not exists (select from app_private.worship_tasks t where t.sunday=p_day and t.step='script'
          and t.revision=p_revision and t.state='review' and t.review_id=p_review and t.reviewer=auth.uid()
          and t.reviewed_at>now()-interval '60 seconds' and t.host=p_host and t.script=p_script
          and t.host->>'source'=refs->>'script' and t.script like '할렐루야!%')
        then raise exception 'review_required'; end if;
    end if;
    if p_revision=0 then
      insert into app_private.worship_tasks(sunday,step,state,assignee,note,updated_by,script,basis)
      values(p_day,p_step,p_state,trim(p_assignee),trim(p_note),actor.id,p_script,refs->>p_step)
      on conflict do nothing returning * into saved;
    else
      update app_private.worship_tasks set state=p_state,assignee=trim(p_assignee),note=trim(p_note),
        revision=revision+1,updated_at=now(),updated_by=actor.id,script=p_script,basis=refs->>p_step
      where sunday=p_day and step=p_step and revision=p_revision returning * into saved;
    end if;
    if not found then raise exception 'changed'; end if;
    if p_step='script' then
      update app_private.worship_tasks set host=p_host,review_id=null,reviewer=null,reviewed_at=null,
        published=case when p_state='done' then p_script else published end,
        published_basis=case when p_state='done' then refs->>'script' else published_basis end
        where sunday=p_day and step='script';
      insert into app_private.worship_script_versions(sunday,revision,state,script,host,edited_by,edited_at)
        values(p_day,saved.revision,p_state,p_script,p_host,actor.id,saved.updated_at);
    end if;
    perform public.record_audit_log('worship.update','worship_tasks',null,null,null,
      jsonb_build_object('sunday',p_day,'step',p_step,'state',saved.state,'revision',saved.revision));
  end if;
  return jsonb_build_object('day',p_day,'editor',editor,
    'canSermon',actor.role in ('owner','admin') or 'sermons'=any(permissions),
    'canBulletin',actor.role in ('owner','admin') or permissions && array['bulletin','publish'],
    'canImport',import_allowed,'sermonInfo',sermon_info,
    'versions',case when p_history and editor then (select coalesce(jsonb_agg(jsonb_build_object(
      'revision',v.revision,'script',coalesce(v.script,''),'host',v.host,'state',v.state,
      'who',m.name,'at',v.edited_at) order by v.revision desc),'[]'::jsonb)
      from (select * from app_private.worship_script_versions where sunday=p_day
        and (p_before is null or revision<p_before) order by revision desc limit 10) v
      left join public.members m on m.id=v.edited_by) else '[]'::jsonb end,
    'sermon',sermon,'bulletin',issue,'basis',refs,'materials',snapshot,
    'checked',src.checked_at,'sourceRevision',coalesce(src.revision,0),'tasks',coalesce((
    select jsonb_object_agg(t.step,jsonb_strip_nulls(jsonb_build_object('state',t.state,'assignee',t.assignee,'note',t.note,
      'revision',t.revision,'at',t.updated_at,'who',m.name,'basis',t.basis,
      'script',case when editor then t.script end,'host',case when editor then t.host end,
      'published',case when t.published_basis=refs->>'script' and not (snapshot ? 'sheetError')
        and exists(select from app_private.worship_tasks a where a.sunday=p_day and a.step='ads'
          and a.state='done' and a.basis=snapshot->>'digest') then t.published end)))
    from app_private.worship_tasks t left join public.members m on m.id=t.updated_by where t.sunday=p_day
  ),'{}'::jsonb));
end $$;
revoke all on function public.worship_week(date,text,integer,text,text,text,text,jsonb,text,jsonb,uuid,boolean,integer) from public,anon,authenticated,service_role;
grant execute on function public.worship_week(date,text,integer,text,text,text,text,jsonb,text,jsonb,uuid,boolean,integer) to authenticated;

create function public.claim_worship_edit(p_day date,p_basis text)
returns void language plpgsql security definer set search_path='' as $$
declare board jsonb; today date := (now() at time zone 'America/Los_Angeles')::date;
begin
  perform pg_advisory_xact_lock(hashtextextended('worship-edit:'||auth.uid()::text,0));
  board:=public.worship_week(p_day);
  if p_day not between today and today+6 or not (board->>'canImport')::boolean
    or board#>>'{basis,script}' is distinct from p_basis
    or board#>>'{tasks,ads,state}' is distinct from 'done'
    or board#>>'{tasks,ads,basis}' is distinct from board#>>'{materials,digest}'
    or board#>>'{materials,digest}' is null or board#>>'{materials,sheetError}'='true'
    then raise exception 'forbidden' using errcode='42501'; end if;
  if (select count(*) from public.audit_logs where action='worship.ai.request'
    and actor_auth_user_id=auth.uid() and created_at>now()-interval '1 hour')>=12
    then raise exception 'rate_limit'; end if;
  perform public.record_audit_log('worship.ai.request','worship_tasks',null,null,null,jsonb_build_object('sunday',p_day));
end $$;
revoke all on function public.claim_worship_edit(date,text) from public,anon,authenticated,service_role;
grant execute on function public.claim_worship_edit(date,text) to authenticated;

-- A grant applies to one Sunday, never to the week that follows it.
create table app_private.worship_early_openings (
  sunday date primary key check (extract(isodow from sunday)=7),
  opened_at timestamptz not null default now()
);
alter table app_private.worship_early_openings enable row level security;
revoke all on app_private.worship_early_openings from public,anon,authenticated,service_role;

create function public.set_worship_week_open(p_day date,p_open boolean)
returns void language plpgsql security definer set search_path='' as $$
declare today date := (now() at time zone 'America/Los_Angeles')::date;
begin
  if not exists (
    select from public.members m where m.auth_user_id=auth.uid()
      and m.status in ('active','care') and m.role in ('owner','admin')
      and not exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
  ) then raise exception 'forbidden' using errcode='42501'; end if;
  if p_open is null or p_day is distinct from today+(14-extract(isodow from today)::integer)
    then raise exception 'invalid_day'; end if;
  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  if p_open then
    insert into app_private.worship_early_openings(sunday) values(p_day) on conflict do nothing;
  else
    delete from app_private.worship_early_openings where sunday=p_day;
  end if;
  if found then
    perform public.record_audit_log('worship.opening','worship_early_openings',null,null,null,
      jsonb_build_object('sunday',p_day,'open',p_open));
  end if;
end $$;
revoke all on function public.set_worship_week_open(date,boolean) from public,anon,authenticated,service_role;
grant execute on function public.set_worship_week_open(date,boolean) to authenticated;

create or replace function public.review_worship_script(p_day date,p_revision integer,p_user uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare token uuid; today date := (now() at time zone 'America/Los_Angeles')::date;
begin
  if p_day not between today and today+6 then raise exception 'week_locked'; end if;
  update app_private.worship_tasks set review_id=gen_random_uuid(),reviewer=p_user,reviewed_at=now()
    where sunday=p_day and step='script' and revision=p_revision and state='review'
    returning review_id into token;
  return token;
end $$;
revoke all on function public.review_worship_script(date,integer,uuid) from public,anon,authenticated;
grant execute on function public.review_worship_script(date,integer,uuid) to service_role;

create or replace function public.worship_week(p_day date, p_step text default null,
  p_revision integer default null, p_state text default null,
  p_assignee text default '', p_note text default '', p_script text default null,
  p_materials jsonb default null, p_basis text default null, p_host jsonb default null,
  p_review uuid default null, p_history boolean default false, p_before integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.members;
  permissions text[] := coalesce(public.my_individual_permissions(),'{}');
  editor boolean;
  saved app_private.worship_tasks;
  src app_private.worship_materials;
  snapshot jsonb;
  local_day date := (now() at time zone 'America/Los_Angeles')::date;
  current_sunday date := local_day + (7-extract(isodow from local_day)::integer);
  next_open boolean;
  sermon text;
  sermon_ref text;
  sermon_info jsonb;
  import_allowed boolean;
  issue text;
  issue_ref text;
  refs jsonb;
  k text;
begin
  select * into actor from public.members where auth_user_id=auth.uid() and status in ('active','care')
    and not exists(select from public.deleted_auth_users where auth_user_id=auth.uid());
  if not found then raise exception 'forbidden' using errcode='42501'; end if;
  editor := actor.role in ('owner','admin') or 'ministryLead'=any(permissions);
  import_allowed := editor and (actor.role in ('owner','admin') or 'sheetSync'=any(permissions));
  if not editor and actor.role<>'leader' and not (permissions && array['sermons','bulletin','publish','sheetSync'])
    then raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 then raise exception 'invalid_day'; end if;

  if (p_step is not null or p_materials is not null or p_history) and not editor then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_step is not null or p_materials is not null then
    perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  end if;
  -- Serialize the access decision with a simultaneous close or re-open.
  next_open := exists(select from app_private.worship_early_openings where sunday=current_sunday+7);
  if p_day>current_sunday and (p_day<>current_sunday+7 or not next_open) then
    raise exception 'week_locked';
  end if;
  if p_day<current_sunday and (p_step is not null or p_materials is not null) then
    raise exception 'week_read_only';
  end if;
  select * into src from app_private.worship_materials where sunday=p_day;
  if p_materials is not null then
    if p_step is not null or
       jsonb_typeof(p_materials)<>'object' or octet_length(p_materials::text)>1024 then raise exception 'invalid'; end if;
    if p_revision is distinct from coalesce(src.revision,0) then raise exception 'changed'; end if;
    for k in select jsonb_object_keys(p_materials) loop
      if not (case
        when k in ('docsError','driveError','sheetError') then p_materials->k='true'::jsonb
        when k='sheetId' then jsonb_typeof(p_materials->k)='number' and p_materials->>k ~ '^(0|[1-9][0-9]{0,9})$'
        when k='sheetIssue' then p_materials ? 'sheetError' and p_materials->>k in ('wrong_week','ambiguous_link','no_opening','layout')
        when k in ('tab','folder') then jsonb_typeof(p_materials->k)='string' and p_materials->>k ~ '^[a-zA-Z0-9_.-]{1,160}$'
        when k in ('sermonZip','adsZip','digest') then jsonb_typeof(p_materials->k)='string' and p_materials->>k ~ '^[a-f0-9]{64}$'
        when k='count' then jsonb_typeof(p_materials->k)='number' and p_materials->>k ~ '^([1-9]|[1-4][0-9]|50)$'
        else false end) then raise exception 'invalid'; end if;
    end loop;
    if p_day>current_sunday then
      -- The live announcement sheet cannot be attributed to another week.
      if p_materials ?| array['sheetError','sheetId','sheetIssue','digest','count'] then raise exception 'invalid'; end if;
      snapshot:=p_materials || '{"sheetPending":true}'::jsonb;
    else
      if not (p_materials ? 'sheetError' or p_materials ?& array['digest','count']) then raise exception 'invalid'; end if;
      snapshot:=p_materials;
    end if;
    -- Failed checks retain prior evidence, visibly flagged as unverified.
    if snapshot ? 'sheetError' then
      snapshot:=snapshot || jsonb_build_object('digest',src.snapshot->'digest','count',src.snapshot->'count',
        'sheetId',coalesce(snapshot->'sheetId',src.snapshot->'sheetId'));
    end if;
    if snapshot ? 'docsError' then snapshot:=snapshot || jsonb_build_object('tab',src.snapshot->'tab'); end if;
    if snapshot ? 'driveError' then
      snapshot:=snapshot || jsonb_build_object('folder',src.snapshot->'folder',
        'sermonZip',src.snapshot->'sermonZip','adsZip',src.snapshot->'adsZip');
    end if;
    insert into app_private.worship_materials(sunday,revision,snapshot)
      values(p_day,p_revision+1,jsonb_strip_nulls(snapshot))
      on conflict(sunday) do update set revision=excluded.revision,snapshot=excluded.snapshot,checked_at=now()
      returning * into src;
    perform public.record_audit_log('worship.sync','worship_materials',null,null,null,
      jsonb_build_object('sunday',p_day,'revision',src.revision));
  end if;
  snapshot:=src.snapshot;
  select state,id::text||':'||version,
    case when editor and (actor.role in ('owner','admin') or 'sermons'=any(permissions))
      then jsonb_build_object('title',data->>'title','passage',data->>'passage') end
    into sermon,sermon_ref,sermon_info
    from public.sermon_materials where data->>'date'=to_char(p_day,'YYYY-MM-DD')
    order by (state='ready') desc,updated_at desc,id limit 1;
  select case when published and (draft_content is null or
    (draft_content=content and draft_title is not distinct from title)) then 'published' else 'draft' end,
    version::text into issue,issue_ref from public.bulletin where event_date=p_day;
  refs:=jsonb_strip_nulls(jsonb_build_object(
    'sermon',md5(sermon_ref),'music',snapshot->>'tab','ads',snapshot->>'digest',
    'script',md5(jsonb_build_array(p_day,sermon_ref,snapshot->>'digest')::text),
    'sermonSlides',md5(jsonb_build_array(sermon_ref,snapshot->>'sermonZip')::text),
    'adSlides',md5(jsonb_build_array(snapshot->>'digest',snapshot->>'adsZip')::text),
    'bulletin',md5(jsonb_build_array(sermon_ref,issue_ref,snapshot->>'tab',snapshot->>'digest')::text)));
  if p_step is not null then
    if p_state='done' and p_basis is distinct from refs->>p_step then raise exception 'changed'; end if;
    if p_state='done' and ((p_step='ads' and snapshot->>'digest' is null)
      or (p_day>current_sunday and p_step in ('ads','adSlides','script','bulletin'))) then
      raise exception 'check_ads';
    end if;
    if p_host is not null and (p_step<>'script' or jsonb_typeof(p_host)<>'object'
      or octet_length(p_host::text)>20000) then raise exception 'invalid'; end if;
    if p_state='done' and p_step in ('ads','adSlides','script','bulletin') and snapshot is not null and
      (snapshot ? 'sheetError' or (p_step<>'ads' and not exists (
        select from app_private.worship_tasks where sunday=p_day and step='ads' and state='done' and basis=snapshot->>'digest'
      ))) then raise exception 'check_ads'; end if;
    if p_step='script' and p_state='done' then
      if not import_allowed or p_day not between local_day and local_day+6 or snapshot->>'digest' is null
        or not exists (select from app_private.worship_tasks t where t.sunday=p_day and t.step='script'
          and t.revision=p_revision and t.state='review' and t.review_id=p_review and t.reviewer=auth.uid()
          and t.reviewed_at>now()-interval '60 seconds' and t.host=p_host and t.script=p_script
          and t.host->>'source'=refs->>'script' and t.script like '할렐루야!%')
        then raise exception 'review_required'; end if;
    end if;
    if p_revision=0 then
      insert into app_private.worship_tasks(sunday,step,state,assignee,note,updated_by,script,basis)
      values(p_day,p_step,p_state,trim(p_assignee),trim(p_note),actor.id,p_script,refs->>p_step)
      on conflict do nothing returning * into saved;
    else
      update app_private.worship_tasks set state=p_state,assignee=trim(p_assignee),note=trim(p_note),
        revision=revision+1,updated_at=now(),updated_by=actor.id,script=p_script,basis=refs->>p_step
      where sunday=p_day and step=p_step and revision=p_revision returning * into saved;
    end if;
    if not found then raise exception 'changed'; end if;
    if p_step='script' then
      update app_private.worship_tasks set host=p_host,review_id=null,reviewer=null,reviewed_at=null,
        published=case when p_state='done' then p_script else published end,
        published_basis=case when p_state='done' then refs->>'script' else published_basis end
        where sunday=p_day and step='script';
      insert into app_private.worship_script_versions(sunday,revision,state,script,host,edited_by,edited_at)
        values(p_day,saved.revision,p_state,p_script,p_host,actor.id,saved.updated_at);
    end if;
    perform public.record_audit_log('worship.update','worship_tasks',null,null,null,
      jsonb_build_object('sunday',p_day,'step',p_step,'state',saved.state,'revision',saved.revision));
  end if;
  return jsonb_build_object('day',p_day,'editor',editor and p_day>=current_sunday,
    'canManageOpening',actor.role in ('owner','admin'),'nextOpen',next_open,
    'canSermon',actor.role in ('owner','admin') or 'sermons'=any(permissions),
    'canBulletin',actor.role in ('owner','admin') or permissions && array['bulletin','publish'],
    'canImport',import_allowed and p_day=current_sunday,'sermonInfo',sermon_info,
    'versions',case when p_history and editor then (select coalesce(jsonb_agg(jsonb_build_object(
      'revision',v.revision,'script',coalesce(v.script,''),'host',v.host,'state',v.state,
      'who',m.name,'at',v.edited_at) order by v.revision desc),'[]'::jsonb)
      from (select * from app_private.worship_script_versions where sunday=p_day
        and (p_before is null or revision<p_before) order by revision desc limit 10) v
      left join public.members m on m.id=v.edited_by) else '[]'::jsonb end,
    'sermon',sermon,'bulletin',issue,'basis',refs,'materials',snapshot,
    'checked',src.checked_at,'sourceRevision',coalesce(src.revision,0),'tasks',coalesce((
    select jsonb_object_agg(t.step,jsonb_strip_nulls(jsonb_build_object('state',t.state,'assignee',t.assignee,'note',t.note,
      'revision',t.revision,'at',t.updated_at,'who',m.name,'basis',t.basis,
      'script',case when editor then t.script end,'host',case when editor then t.host end,
      'published',case when t.published_basis=refs->>'script' and not (snapshot ? 'sheetError')
        and exists(select from app_private.worship_tasks a where a.sunday=p_day and a.step='ads'
          and a.state='done' and a.basis=snapshot->>'digest') then t.published end)))
    from app_private.worship_tasks t left join public.members m on m.id=t.updated_by where t.sunday=p_day
  ),'{}'::jsonb));
end $$;
revoke all on function public.worship_week(date,text,integer,text,text,text,text,jsonb,text,jsonb,uuid,boolean,integer) from public,anon,authenticated,service_role;
grant execute on function public.worship_week(date,text,integer,text,text,text,text,jsonb,text,jsonb,uuid,boolean,integer) to authenticated;

-- A coordinator can record their own attendance. Another coordinator confirms it for prayer sharing.
alter table app_private.self_checkins add column self_reported boolean not null default false;

-- A self report counts in attendance and history before it qualifies for prayer sharing.
create or replace function app_private.attended(g app_private.gatherings, person uuid, identity_id uuid)
returns boolean language sql stable set search_path='' as $$
  select not g.cancelled and g.expires_at>statement_timestamp() and exists (
    select from app_private.self_checkins c join public.members m on m.id=c.member and m.auth_user_id=c.account
    where c.session_id=g.id and c.member=person and c.account=identity_id
      and c.confirmed_at is not null and c.revoked_at is null and not c.self_reported
      and m.status in ('active','care')
      and coalesce(lower(trim(m.email)),'') not like '%@merged.local'
      and not exists(select from public.deleted_auth_users where auth_user_id=c.account)
      and (exists(select from public.prayer_meetings p where p.id=g.prayer_id and p.event_date=g.event_date)
        or exists(select from public.attendance_events e
          join public.attendance_records r on r.event_id=e.id
          where e.id=g.event_id and e.event_date=g.event_date and (
              (g.group_id is not null and m.group_id=g.group_id and e.title='순모임')
              or (g.group_id is null and e.title='주일 예배'))
            and r.member_id=person and r.status='present'))
  );
$$;

create or replace function public.my_prayer_attendance(expected_account uuid, expected_member uuid, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account, expected_member);
  prayer public.prayer_meetings;
  gathering app_private.gatherings;
  target public.members;
  now_at timestamptz := statement_timestamp();
  today date := (now_at at time zone 'America/Los_Angeles')::date;
  deadline timestamptz;
  can_assign boolean := me.role in ('owner', 'admin');
  can_record boolean;
  can_self_record boolean;
  self_reporting boolean := op='prayer_attendance_self';
  marking boolean := op in ('prayer_attendance_mark', 'prayer_attendance_self');
  roster jsonb;
  delegates jsonb;
  removed_linked integer;
begin
  if op in ('prayer_attendance_grant', 'prayer_attendance_revoke', 'prayer_attendance_remove') or marking then
    -- Serialize grants, attendance writes and date edits for this meeting.
    select * into prayer from public.prayer_meetings where id=(args->>'prayer')::uuid for update;
  else
    select * into prayer from public.prayer_meetings where id=(args->>'prayer')::uuid;
  end if;
  if not found then return null; end if;
  select * into gathering from app_private.gatherings where prayer_id=prayer.id and event_date=prayer.event_date;

  can_record := prayer.event_date=today and not coalesce(gathering.cancelled, false) and (can_assign or exists (
    select from app_private.prayer_attendance_delegates d
    where d.prayer_id=prayer.id and d.member_id=me.id and d.account_id=auth.uid()
  ));
  can_assign := can_assign and prayer.event_date>=today and not coalesce(gathering.cancelled, false);
  can_self_record := can_record and not (coalesce(me.custom_fields, '{}'::jsonb) @> '{"test_account":true}');

  if op='prayer_attendance_view' then
    if can_record or me.role in ('owner', 'admin') then
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'group', t.name,
        'selfReported', exists (
          select from app_private.self_checkins c
          where c.session_id=gathering.id and c.member=m.id and c.account=m.auth_user_id
            and c.confirmed_at is not null and c.revoked_at is null and c.self_reported
        )) order by m.name, m.id), '[]'::jsonb) into roster
      from public.members m left join public.groups t on t.id=m.group_id
      where exists (select from app_private.prayer_attendance_unlinked a
        where a.session_id=gathering.id and a.member_id=m.id)
        or exists (select from app_private.self_checkins c
          where c.session_id=gathering.id and c.member=m.id and c.confirmed_at is not null and c.revoked_at is null);
    end if;
    if can_assign then
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'group', t.name)
        order by m.name, m.id), '[]'::jsonb) into delegates
      from app_private.prayer_attendance_delegates d join public.members m on m.id=d.member_id
      left join public.groups t on t.id=m.group_id where d.prayer_id=prayer.id;
    end if;
    return jsonb_build_object('date', prayer.event_date, 'upcoming', prayer.event_date>today,
      'canAssign', can_assign, 'canRecord', can_record, 'canSelfRecord', can_self_record,
      'cancelled', coalesce(gathering.cancelled, false),
      'selfReported', coalesce(not gathering.cancelled and exists (
        select from app_private.self_checkins c
        where c.session_id=gathering.id and c.member=me.id and c.account=auth.uid()
          and c.confirmed_at is not null and c.revoked_at is null and c.self_reported
      ), false),
      'confirmed', coalesce(not gathering.cancelled and (exists (select from app_private.self_checkins c
        where c.session_id=gathering.id and c.account=auth.uid() and c.member=me.id
          and c.confirmed_at is not null and c.revoked_at is null) or exists (
        select from app_private.prayer_attendance_unlinked a where a.session_id=gathering.id and a.member_id=me.id
      )), false),
      'canShare', coalesce(app_private.attended(gathering, me.id, auth.uid()) and not gathering.prayer_sharing_closed, false),
      'roster', roster, 'delegates', delegates);
  end if;

  if op='prayer_attendance_revoke' and can_assign then
    delete from app_private.prayer_attendance_delegates
    where prayer_id=prayer.id and member_id=(args->>'member')::uuid returning member_id into target.id;
    if found then
      perform public.record_audit_log('permission.prayer_attendance.revoke', 'prayer_meetings', prayer.id,
        jsonb_build_object('member_id', target.id));
    end if;
    return '{"ok":true}';
  end if;

  if op='prayer_attendance_find' then
    if (args->>'purpose'='delegate' and not can_assign)
      or (args->>'purpose'='attendance' and not can_record)
      or coalesce(args->>'purpose','') not in ('delegate', 'attendance') then return null; end if;
    if nullif(trim(args->>'query'), '') is null then return '[]'; end if;
    return coalesce((select jsonb_agg(row) from (
      select m.id, m.name, t.name as "group" from public.members m left join public.groups t on t.id=m.group_id
      where m.id<>me.id and m.status in ('active','care')
        and not (coalesce(m.custom_fields, '{}'::jsonb) @> '{"test_account":true}')
        and coalesce(lower(trim(m.email)),'') not like '%@merged.local'
        and not exists (select from public.deleted_auth_users u where u.auth_user_id=m.auth_user_id)
        and strpos(lower(m.name), lower(trim(args->>'query')))>0
        and (args->>'purpose'<>'delegate' or (m.auth_user_id is not null and m.role not in ('owner', 'admin')
          and not exists (select from app_private.prayer_attendance_delegates d
            where d.prayer_id=prayer.id and d.member_id=m.id and d.account_id=m.auth_user_id)))
      order by m.name, m.id limit 12
    ) row), '[]'::jsonb);
  end if;

  if ((op='prayer_attendance_grant' and can_assign)
    or (op in ('prayer_attendance_mark', 'prayer_attendance_remove') and can_record)
    or (self_reporting and can_self_record and not (args ? 'member'))) is not true then return null; end if;

  -- A self check targets only the caller's current linked roster entry.
  select * into target from public.members m
  where m.id=case when self_reporting then me.id else (args->>'member')::uuid end
    and (self_reporting or m.id<>me.id) for share;
  if not found or (self_reporting and target.auth_user_id is distinct from auth.uid()) then return null; end if;
  if op<>'prayer_attendance_remove' and (target.status not in ('active','care')
    or coalesce(target.custom_fields, '{}'::jsonb) @> '{"test_account":true}'
    or coalesce(lower(trim(target.email)),'') like '%@merged.local'
    or exists (select from public.deleted_auth_users u where u.auth_user_id=target.auth_user_id)) then return null; end if;

  if op='prayer_attendance_grant' then
    if target.auth_user_id is null or target.role in ('owner', 'admin') then return null; end if;
    insert into app_private.prayer_attendance_delegates as d(prayer_id, member_id, account_id)
    values (prayer.id, target.id, target.auth_user_id)
    on conflict (prayer_id, member_id) do update set account_id=excluded.account_id
    where d.account_id<>excluded.account_id;
    if found then
      perform public.record_audit_log('permission.prayer_attendance.grant', 'prayer_meetings', prayer.id,
        null, jsonb_build_object('member_id', target.id));
    end if;
    return '{"ok":true}';
  end if;

  if marking and gathering.id is null then
    deadline := (today+1)::timestamp at time zone 'America/Los_Angeles';
    insert into app_private.gatherings(prayer_id, event_date, opened_by, closes_at, expires_at, code_hash, prayer_board)
    values (prayer.id, today, me.id, deadline, deadline+(select access_days from app_private.space_policy)*interval '24 hours',
      sha256(convert_to(gen_random_uuid()::text, 'UTF8')), true) returning * into gathering;
  end if;
  if gathering.id is null then return '{"ok":true}'; end if;

  if marking then
    if target.auth_user_id is null then
      insert into app_private.prayer_attendance_unlinked(session_id, member_id) values (gathering.id, target.id)
      on conflict do nothing;
    else
      delete from app_private.prayer_attendance_unlinked where session_id=gathering.id and member_id=target.id;
      insert into app_private.self_checkins as c(session_id, account, member, confirmed_at, self_reported)
      values(gathering.id, target.auth_user_id, target.id, now_at, self_reporting)
      on conflict(session_id, account, member) do update set
        confirmed_at=case when c.revoked_at is null then coalesce(c.confirmed_at, excluded.confirmed_at)
          else excluded.confirmed_at end,
        revoked_at=null, self_reported=excluded.self_reported
      where c.confirmed_at is null or c.revoked_at is not null or (c.self_reported and not excluded.self_reported);
    end if;
    if not found then return '{"ok":true}'; end if;
  else
    update app_private.self_checkins set revoked_at=now_at where session_id=gathering.id and member=target.id
      and confirmed_at is not null and revoked_at is null;
    get diagnostics removed_linked = row_count;
    delete from app_private.prayer_attendance_unlinked where session_id=gathering.id and member_id=target.id;
    if removed_linked>0 then
      update app_private.shared_prayers set hidden=true, revision=gen_random_uuid()
      where session_id=gathering.id and member=target.id;
    elsif not found then return '{"ok":true}'; end if;
  end if;
  perform public.record_audit_log(case when marking then 'checkin.add' else 'checkin.revoke' end,
    'gatherings', gathering.id, null, null, jsonb_build_object('member', target.id) ||
      case when marking then jsonb_build_object('self_reported', self_reporting) else '{}'::jsonb end);
  return '{"ok":true}';
end; $$;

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

-- Extend the existing preset allowlist. Saved values, grants, and row policies are preserved.
create or replace function app_private.is_member_avatar_preset(p_preset text)
returns boolean language sql immutable set search_path = '' as $$
  select p_preset in (
    'default', 'cross', 'church', 'bible', 'fish', 'wheat', 'grapes',
    'heart', 'prayer', 'flame', 'sunrise', 'rainbow', 'anchor', 'crown',
    'star', 'gift', 'praise', 'shield', 'footsteps', 'lamp', 'sprout',
    'bible-noah', 'bible-moses', 'bible-david', 'bible-daniel', 'bible-esther',
    'bible-ruth', 'bible-jonah', 'bible-peter', 'bible-mary', 'bible-joseph',
    'bible-lamb', 'bible-dove', 'bible-lion', 'bible-fish', 'bible-ark',
    'bible-bible', 'bible-lamp', 'bible-crown', 'bible-cross', 'bible-anchor'
  );
$$;
revoke all on function app_private.is_member_avatar_preset(text) from public, anon, authenticated;

create or replace function public.save_my_member_avatar(p_avatar jsonb, p_expected jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor public.members%rowtype; previous jsonb;
begin
  if auth.uid() is null or exists (select 1 from public.deleted_auth_users where auth_user_id=auth.uid()) then
    raise exception 'avatar_forbidden' using errcode='42501';
  end if;
  select * into actor from public.members where auth_user_id=auth.uid() for update;
  if not found or not coalesce(actor.status in ('active','care'),false) then raise exception 'avatar_forbidden' using errcode='42501'; end if;
  previous := nullif(actor.custom_fields->'profile_avatar','null'::jsonb);
  if previous is distinct from nullif(p_expected,'null'::jsonb) then raise exception 'avatar_conflict' using errcode='40001'; end if;
  if not coalesce(p_avatar->>'kind' = 'preset' and app_private.is_member_avatar_preset(p_avatar->>'preset')
    and p_avatar = jsonb_build_object('kind','preset','preset',p_avatar->>'preset'),false) then
    raise exception 'avatar_invalid' using errcode='22023';
  end if;
  update public.members set custom_fields=jsonb_set(coalesce(custom_fields,'{}'::jsonb),'{profile_avatar}',p_avatar),updated_at=now() where id=actor.id;
  perform public.record_audit_log('member.avatar.update','members',actor.id,
    jsonb_build_object('profile_avatar',previous),jsonb_build_object('profile_avatar',p_avatar));
  return p_avatar;
end;
$$;

create or replace function public.get_member_profile_directory()
returns table(id uuid, name text, group_id uuid, group_name text, profile_avatar jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null
    or exists(select 1 from public.deleted_auth_users d where d.auth_user_id=auth.uid())
    or not exists(select 1 from public.members a where a.auth_user_id=auth.uid() and a.status in ('active','care')) then
    raise exception 'directory_forbidden' using errcode='42501';
  end if;
  return query select m.id, m.name, m.group_id, g.name,
    jsonb_build_object('kind','preset','preset',
      case when m.custom_fields->'profile_avatar'->>'kind'='preset'
        and app_private.is_member_avatar_preset(m.custom_fields->'profile_avatar'->>'preset')
      then m.custom_fields->'profile_avatar'->>'preset' else 'default' end)
    from public.members m left join public.groups g on g.id=m.group_id
    where m.status in ('active','care') and coalesce(m.email,'') not ilike '%@merged.local'
    order by m.name,m.id;
end;
$$;

-- Admin self-checks count as confirmed. Delegates still need independent confirmation.
-- Reuse the original meeting date and expiry for late corrections.
create or replace function public.my_prayer_attendance(expected_account uuid, expected_member uuid, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account, expected_member);
  prayer public.prayer_meetings;
  gathering app_private.gatherings;
  target public.members;
  now_at timestamptz := statement_timestamp();
  today date := (now_at at time zone 'America/Los_Angeles')::date;
  deadline timestamptz;
  is_admin boolean := coalesce(me.role in ('owner', 'admin'), false);
  can_assign boolean;
  can_record boolean;
  can_self_record boolean;
  self_reporting boolean := op='prayer_attendance_self';
  marking boolean := op in ('prayer_attendance_mark', 'prayer_attendance_self');
  roster jsonb;
  delegates jsonb;
  removed_linked integer;
begin
  if op in ('prayer_attendance_grant', 'prayer_attendance_revoke', 'prayer_attendance_remove') or marking then
    -- Serialize grants, attendance writes and date edits for this meeting.
    select * into prayer from public.prayer_meetings where id=(args->>'prayer')::uuid for update;
  else
    select * into prayer from public.prayer_meetings where id=(args->>'prayer')::uuid;
  end if;
  if not found then return null; end if;
  select * into gathering from app_private.gatherings where prayer_id=prayer.id and event_date=prayer.event_date;

  can_record := prayer.event_date<=today and not coalesce(gathering.cancelled, false)
    and (is_admin or (prayer.event_date=today and exists (
    select from app_private.prayer_attendance_delegates d
    where d.prayer_id=prayer.id and d.member_id=me.id and d.account_id=auth.uid()
  )));
  can_assign := is_admin and prayer.event_date>=today and not coalesce(gathering.cancelled, false);
  can_self_record := can_record and not (coalesce(me.custom_fields, '{}'::jsonb) @> '{"test_account":true}');

  if op='prayer_attendance_view' then
    if can_record or is_admin then
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'group', t.name,
        'selfReported', exists (
          select from app_private.self_checkins c
          where c.session_id=gathering.id and c.member=m.id and c.account=m.auth_user_id
            and c.confirmed_at is not null and c.revoked_at is null and c.self_reported
        )) order by m.name, m.id), '[]'::jsonb) into roster
      from public.members m left join public.groups t on t.id=m.group_id
      where exists (select from app_private.prayer_attendance_unlinked a
        where a.session_id=gathering.id and a.member_id=m.id)
        or exists (select from app_private.self_checkins c
          where c.session_id=gathering.id and c.member=m.id and c.confirmed_at is not null and c.revoked_at is null);
    end if;
    if can_assign then
      select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'group', t.name)
        order by m.name, m.id), '[]'::jsonb) into delegates
      from app_private.prayer_attendance_delegates d join public.members m on m.id=d.member_id
      left join public.groups t on t.id=m.group_id where d.prayer_id=prayer.id;
    end if;
    return jsonb_build_object('date', prayer.event_date, 'upcoming', prayer.event_date>today,
      'canAssign', can_assign, 'canRecord', can_record, 'canSelfRecord', can_self_record,
      'canConfirmSelf', is_admin and can_self_record,
      'canRemoveSelf', is_admin and can_record,
      'past', prayer.event_date<today,
      'cancelled', coalesce(gathering.cancelled, false),
      'selfReported', coalesce(not gathering.cancelled and exists (
        select from app_private.self_checkins c
        where c.session_id=gathering.id and c.member=me.id and c.account=auth.uid()
          and c.confirmed_at is not null and c.revoked_at is null and c.self_reported
      ), false),
      'confirmed', coalesce(not gathering.cancelled and (exists (select from app_private.self_checkins c
        where c.session_id=gathering.id and c.account=auth.uid() and c.member=me.id
          and c.confirmed_at is not null and c.revoked_at is null) or exists (
        select from app_private.prayer_attendance_unlinked a where a.session_id=gathering.id and a.member_id=me.id
      )), false),
      'canShare', coalesce(app_private.attended(gathering, me.id, auth.uid()) and not gathering.prayer_sharing_closed, false),
      'roster', roster, 'delegates', delegates);
  end if;

  if op='prayer_attendance_revoke' and can_assign then
    delete from app_private.prayer_attendance_delegates
    where prayer_id=prayer.id and member_id=(args->>'member')::uuid returning member_id into target.id;
    if found then
      perform public.record_audit_log('permission.prayer_attendance.revoke', 'prayer_meetings', prayer.id,
        jsonb_build_object('member_id', target.id));
    end if;
    return '{"ok":true}';
  end if;

  if op='prayer_attendance_find' then
    if (args->>'purpose'='delegate' and not can_assign)
      or (args->>'purpose'='attendance' and not can_record)
      or coalesce(args->>'purpose','') not in ('delegate', 'attendance') then return null; end if;
    if nullif(trim(args->>'query'), '') is null then return '[]'; end if;
    return coalesce((select jsonb_agg(row) from (
      select m.id, m.name, t.name as "group" from public.members m left join public.groups t on t.id=m.group_id
      where m.id<>me.id and m.status in ('active','care')
        and not (coalesce(m.custom_fields, '{}'::jsonb) @> '{"test_account":true}')
        and coalesce(lower(trim(m.email)),'') not like '%@merged.local'
        and not exists (select from public.deleted_auth_users u where u.auth_user_id=m.auth_user_id)
        and strpos(lower(m.name), lower(trim(args->>'query')))>0
        and (args->>'purpose'<>'delegate' or (m.auth_user_id is not null and m.role not in ('owner', 'admin')
          and not exists (select from app_private.prayer_attendance_delegates d
            where d.prayer_id=prayer.id and d.member_id=m.id and d.account_id=m.auth_user_id)))
      order by m.name, m.id limit 12
    ) row), '[]'::jsonb);
  end if;

  if ((op='prayer_attendance_grant' and can_assign)
    or (op in ('prayer_attendance_mark', 'prayer_attendance_remove') and can_record)
    or (self_reporting and can_self_record and not (args ? 'member'))) is not true then return null; end if;

  -- A self check targets only the caller's current linked roster entry.
  select * into target from public.members m
  where m.id=case when self_reporting then me.id else (args->>'member')::uuid end
    and (self_reporting or m.id<>me.id or (is_admin and op='prayer_attendance_remove')) for share;
  if not found or (self_reporting and target.auth_user_id is distinct from auth.uid()) then return null; end if;
  if op<>'prayer_attendance_remove' and (target.status not in ('active','care')
    or coalesce(target.custom_fields, '{}'::jsonb) @> '{"test_account":true}'
    or coalesce(lower(trim(target.email)),'') like '%@merged.local'
    or exists (select from public.deleted_auth_users u where u.auth_user_id=target.auth_user_id)) then return null; end if;

  if op='prayer_attendance_grant' then
    if target.auth_user_id is null or target.role in ('owner', 'admin') then return null; end if;
    insert into app_private.prayer_attendance_delegates as d(prayer_id, member_id, account_id)
    values (prayer.id, target.id, target.auth_user_id)
    on conflict (prayer_id, member_id) do update set account_id=excluded.account_id
    where d.account_id<>excluded.account_id;
    if found then
      perform public.record_audit_log('permission.prayer_attendance.grant', 'prayer_meetings', prayer.id,
        null, jsonb_build_object('member_id', target.id));
    end if;
    return '{"ok":true}';
  end if;

  if marking and gathering.id is null then
    deadline := (prayer.event_date+1)::timestamp at time zone 'America/Los_Angeles';
    insert into app_private.gatherings(prayer_id, event_date, opened_by, closes_at, expires_at, code_hash, prayer_board)
    values (prayer.id, prayer.event_date, me.id, deadline, deadline+(select access_days from app_private.space_policy)*interval '24 hours',
      sha256(convert_to(gen_random_uuid()::text, 'UTF8')), true) returning * into gathering;
  end if;
  if gathering.id is null then return '{"ok":true}'; end if;

  if marking then
    if target.auth_user_id is null then
      insert into app_private.prayer_attendance_unlinked(session_id, member_id) values (gathering.id, target.id)
      on conflict do nothing;
    else
      delete from app_private.prayer_attendance_unlinked where session_id=gathering.id and member_id=target.id;
      insert into app_private.self_checkins as c(session_id, account, member, confirmed_at, self_reported)
      values(gathering.id, target.auth_user_id, target.id, now_at, self_reporting and not is_admin)
      on conflict(session_id, account, member) do update set
        confirmed_at=case when c.revoked_at is null then coalesce(c.confirmed_at, excluded.confirmed_at)
          else excluded.confirmed_at end,
        revoked_at=null, self_reported=excluded.self_reported
      where c.confirmed_at is null or c.revoked_at is not null or (c.self_reported and not excluded.self_reported);
    end if;
    if not found then return '{"ok":true}'; end if;
  else
    update app_private.self_checkins set revoked_at=now_at where session_id=gathering.id and member=target.id
      and confirmed_at is not null and revoked_at is null;
    get diagnostics removed_linked = row_count;
    delete from app_private.prayer_attendance_unlinked where session_id=gathering.id and member_id=target.id;
    if removed_linked>0 then
      update app_private.shared_prayers set hidden=true, revision=gen_random_uuid()
      where session_id=gathering.id and member=target.id;
    elsif not found then return '{"ok":true}'; end if;
  end if;
  perform public.record_audit_log(case when marking then 'checkin.add' else 'checkin.revoke' end,
    'gatherings', gathering.id, null, null, jsonb_build_object('member', target.id, 'event_date', prayer.event_date,
      'retroactive', prayer.event_date<today, 'self_check', self_reporting) ||
      case when marking then jsonb_build_object('self_reported', self_reporting and not is_admin) else '{}'::jsonb end);
  return '{"ok":true}';
end; $$;

-- 083 moved the 080 implementation behind the public attendance guard.
-- Only add a sanitized avatar to the two already-authorized topic projections.
create or replace function app_private.my_gatherings(expected_account uuid,expected_member uuid,op text,args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account,expected_member);
  g app_private.gatherings;
  c app_private.self_checkins;
  ev record;
  token text;
  sid uuid := (args->>'session')::uuid;
  deadline timestamptz;
  target uuid;
  target_account uuid;
  prior app_private.shared_prayers;
  present_id uuid;
  confirmed boolean;
  at_time timestamptz := statement_timestamp();
  today date := (at_time at time zone 'America/Los_Angeles')::date;
begin
  if op='history' then
    return coalesce((select jsonb_agg(h) from (
      select e.event_date as date,e.title,r.status::text status from public.attendance_records r
        join public.attendance_events e on e.id=r.event_id where r.member_id=me.id
      union all
      select s.event_date,null,'present' from app_private.self_checkins a join app_private.gatherings s on s.id=a.session_id
        join public.prayer_meetings p on p.id=s.prayer_id and p.event_date=s.event_date
        where a.member=me.id and a.account=auth.uid() and a.confirmed_at is not null and a.revoked_at is null and not s.cancelled
      order by date desc,title limit 24 offset greatest(0,(args->>'offset')::integer)
    ) h),'[]');
  end if;
  if op='sessions' then
    -- Membership is independent of check-in. Never take a group id from the client.
    return (case when args->'includeGroup'='true'::jsonb and me.group_id is not null then
      jsonb_build_object('groupMembers',coalesce((
        select jsonb_agg(jsonb_build_object(
          'name',d.name,'avatar',d.profile_avatar,'self',d.id=me.id,
          'leader',coalesce(d.id=t.leader_member_id,false)
        ) order by (d.id=t.leader_member_id) desc,d.name,d.id)
        from public.get_member_profile_directory() d
        join public.groups t on t.id=d.group_id
        join public.members m on m.id=d.id
        where d.group_id=me.group_id and not (m.custom_fields @> '{"test_account":true}')
      ),'[]'::jsonb))
    else '{}'::jsonb end) || jsonb_build_object('groupName',(select name from public.groups where id=me.group_id),
      'items',coalesce((select jsonb_agg(jsonb_build_object('source',e.source,'kind',e.kind,'scope',e.scope,
        'label',e.label,'date',e.meeting_day,'session',s.id,'today',e.meeting_day=today,'until',s.expires_at,
        'manager',e.manager and (s.id is null or e.kind in ('group','prayer') or s.opened_by=me.id),
        'board',coalesce(s.prayer_board,false),'canCancel',e.kind<>'prayer' or s.opened_by=me.id,'closesAt',s.closes_at,
        'eligible',e.kind in ('prayer','worship') or e.scope=me.group_id,
        'restoreAvailable',coalesce(e.kind='group' and e.manager and e.meeting_day=today
          and s.cancelled and s.expires_at>at_time,false),
        'attendanceClosed',coalesce(s.closes_at<=at_time,false),
        'sharingClosed',coalesce(s.prayer_sharing_closed,false),
        'confirmed',coalesce(app_private.attended(s,me.id,auth.uid()),false),
        'state',case when s.id is null then 'waiting' when s.cancelled then 'cancelled'
          when a.revoked_at is not null then 'revoked' when s.closes_at<=at_time then 'closed'
          when a.attempts>=5 and a.confirmed_at is null then 'limited' else 'open' end)
        order by e.meeting_day desc,(e.kind='worship') desc,e.kind,e.source,e.scope)
        from app_private.space_sessions(me) e left join app_private.gatherings s
          on coalesce(s.event_id,s.prayer_id)=e.source and s.group_id is not distinct from e.scope and s.event_date=e.meeting_day
        left join app_private.self_checkins a on a.session_id=s.id and a.member=me.id and a.account=auth.uid()),'[]'));
  end if;
  if op='open' then
    select * into ev from app_private.space_sessions(me) e where e.source=(args->>'source')::uuid
      and e.scope is not distinct from (args->>'scope')::uuid and e.manager and e.meeting_day=today;
    if not found then return null; end if;
    sid := gen_random_uuid();
    token := upper(left(gen_random_uuid()::text,6));
    deadline := least(at_time+interval '90 minutes',(today+1)::timestamp at time zone 'America/Los_Angeles');
    insert into app_private.gatherings(id,event_id,group_id,prayer_id,event_date,opened_by,closes_at,expires_at,code_hash,prayer_board)
      values(sid,case when ev.kind in ('group','worship') then ev.source end,ev.scope,case when ev.kind='prayer' then ev.source end,
        today,me.id,deadline,case when ev.kind='worship' then (today+1)::timestamp at time zone 'America/Los_Angeles'
          else deadline+(select access_days from app_private.space_policy)*interval '24 hours' end,
        sha256(convert_to(sid::text||token,'UTF8')),ev.kind='prayer' and coalesce(args->'board'='true'::jsonb,false)) on conflict do nothing;
    if not found then return '{"error":"changed"}'; end if;
    perform public.record_audit_log('checkin.open','gatherings',sid);
    return jsonb_build_object('code',token,'session',sid);
  end if;

  -- No expired session list, content, or count is returned.
  if op='erase_closed' then
    delete from app_private.shared_prayers p using app_private.gatherings s
      where s.id=p.session_id and p.member=me.id and p.account=auth.uid()
        and (p.hidden or s.prayer_sharing_closed or not app_private.attended(s,me.id,auth.uid()));
    return '{"ok":true}';
  end if;
  -- Withdrawal is deletion. The owner can erase even after the sharing deadline.
  if op='withdraw' then
    delete from app_private.shared_prayers where session_id=sid and account=auth.uid() and member=me.id
      and revision=(args->>'revision')::uuid;
    if not found then return '{"error":"changed"}'; end if;
    return '{"ok":true}';
  end if;
  if op in ('prayers','roster','board','candidates') then
    select * into g from app_private.gatherings where id=sid;
  else
    select * into g from app_private.gatherings where id=sid for update;
  end if;
  if not found or g.expires_at<=at_time or (g.cancelled and op is distinct from 'restore_group') then
    return null;
  end if;
  select * into ev from app_private.space_sessions(me) e where e.source=coalesce(g.event_id,g.prayer_id)
    and e.scope is not distinct from g.group_id and e.meeting_day=g.event_date;
  if not found then return null; end if;
  if op='restore_group' then
    if ev.kind<>'group' or not ev.manager or not g.cancelled or g.event_date<>today then return null; end if;
    update app_private.gatherings
    set cancelled=false, closes_at=least(g.closes_at,at_time), prayer_sharing_closed=true
    where id=sid;
    perform public.record_audit_log('checkin.cancel_corrected','gatherings',sid,
      jsonb_build_object('cancelled',true,'closes_at',g.closes_at),
      jsonb_build_object('cancelled',false,'closes_at',least(g.closes_at,at_time),'prayer_sharing_closed',true),
      jsonb_build_object('group_id',g.group_id));
    return '{"ok":true}';
  end if;
  -- A worship check-in cannot create or unlock a prayer circle. Correct official
  -- attendance through the existing audited attendance tools, not a sharing revoke.
  if ev.kind='worship' and op not in ('check','cancel','rotate','roster') then return null; end if;
  -- Only today's prayer roster can be supplemented; never grant yourself access.
  if op in ('candidates','confirm_prayer') then
    if ev.kind<>'prayer' or not ev.manager or not g.prayer_board or g.event_date<>today then return null; end if;
    if op='candidates' then
      if nullif(trim(args->>'query'),'') is null then return '[]'; end if;
      return coalesce((select jsonb_agg(candidate) from (
        select m.id member,m.name,d.group_name from public.get_member_profile_directory() d
          join public.members m on m.id=d.id
          where m.id<>me.id and m.auth_user_id is not null
            and not exists(select from public.deleted_auth_users where auth_user_id=m.auth_user_id)
            and not app_private.attended(g,m.id,m.auth_user_id)
            and strpos(lower(m.name),lower(trim(args->>'query')))=1
          order by m.name,m.id limit 10
      ) candidate),'[]');
    end if;
    target := (args->>'member')::uuid;
    select m.auth_user_id into target_account from public.members m
      where m.id=target and m.id<>me.id and m.status in ('active','care')
        and coalesce(lower(trim(m.email)),'') not like '%@merged.local'
        and not exists(select from public.deleted_auth_users where auth_user_id=m.auth_user_id)
      for share;
    if target_account is null then return null; end if;
    insert into app_private.self_checkins as a(session_id,account,member,confirmed_at)
      values(sid,target_account,target,now())
      on conflict(session_id,account,member) do update set confirmed_at=now(),revoked_at=null
      where a.confirmed_at is null or a.revoked_at is not null;
    if not found then return '{"error":"changed"}'; end if;
    perform public.record_audit_log('checkin.add','gatherings',sid,null,null,jsonb_build_object('member',target));
    return '{"ok":true}';
  end if;
  if op in ('cancel','rotate','roster','revoke') then
    if not ev.manager or (ev.kind='worship' and g.opened_by is distinct from me.id) then return null; end if;
    if ev.kind='prayer' and op='cancel' and g.opened_by is distinct from me.id then return null; end if;
    if op='roster' then
      return coalesce((select jsonb_agg(jsonb_build_object('member',m.id,'name',m.name) order by m.name)
        from app_private.self_checkins a join public.members m on m.id=a.member
        where a.session_id=sid and app_private.attended(g,m.id,a.account)),'[]');
    elsif op='rotate' and g.closes_at>at_time and today=g.event_date then
      loop
        token := upper(left(gen_random_uuid()::text,6));
        exit when g.code_hash is distinct from sha256(convert_to(sid::text||token,'UTF8'));
      end loop;
      update app_private.gatherings set code_hash=sha256(convert_to(sid::text||token,'UTF8')) where id=sid;
    elsif op='cancel' then
      update app_private.gatherings set cancelled=true where id=sid;
    elsif op='revoke' then
      target := (args->>'member')::uuid;
      update app_private.self_checkins set revoked_at=now() where session_id=sid and member=target
        and confirmed_at is not null and revoked_at is null;
      if not found then return null; end if;
      if g.prayer_board then
        -- Restoring attendance must not silently republish the person's previous words.
        update app_private.shared_prayers set hidden=true,revision=gen_random_uuid()
          where session_id=sid and member=target;
      end if;
    else return null;
    end if;
    perform public.record_audit_log('checkin.'||op,'gatherings',sid,null,null,jsonb_build_object('member',target));
    return jsonb_build_object('ok',true,'code',token);
  end if;

  confirmed := app_private.attended(g,me.id,auth.uid());
  if op='check' then
    if confirmed then return '{"ok":true}'; end if;
    if g.event_date<>today or at_time<g.opened_at or at_time>=g.closes_at
      or (g.group_id is not null and me.group_id is distinct from g.group_id) then return null; end if;
    insert into app_private.self_checkins(session_id,account,member) values(sid,auth.uid(),me.id) on conflict do nothing;
    select * into c from app_private.self_checkins where session_id=sid and account=auth.uid() and member=me.id for update;
    if c.revoked_at is not null or c.confirmed_at is not null then return null; end if;
    if c.attempts>=5 then return '{"error":"limited"}'; end if;
    if g.code_hash is distinct from sha256(convert_to(sid::text||upper(trim(args->>'code')),'UTF8')) then
      update app_private.self_checkins set attempts=attempts+1 where session_id=sid and account=auth.uid() and member=me.id;
      return jsonb_build_object('error',case when c.attempts>=4 then 'limited' else 'invalid' end);
    end if;
    if g.event_id is not null then
      -- Never overwrite administrative decisions, notes, or checker identity.
      insert into public.attendance_records(event_id,member_id,status,checked_by_member_id,checked_at)
        values(g.event_id,me.id,'present',me.id,now()) on conflict(event_id,member_id) do nothing returning id into present_id;
      if present_id is null then
        perform 1 from public.attendance_records where event_id=g.event_id and member_id=me.id and status='present' for update;
        if not found then return '{"error":"correction"}'; end if;
      end if;
    end if;
    update app_private.self_checkins set confirmed_at=now() where session_id=sid and account=auth.uid() and member=me.id;
    perform public.record_audit_log('checkin.confirm','gatherings',sid,null,null,jsonb_build_object('attendance',present_id));
    return '{"ok":true}';
  end if;
  if not confirmed or g.prayer_sharing_closed then return null; end if;
  if op='board' and g.prayer_board and ev.kind='prayer' then
    return coalesce((select jsonb_agg(jsonb_build_object(
      'avatar',jsonb_build_object('kind','preset','preset',
        case when m.custom_fields->'profile_avatar'->>'kind'='preset'
          and app_private.is_member_avatar_preset(m.custom_fields->'profile_avatar'->>'preset')
        then m.custom_fields->'profile_avatar'->>'preset' else 'default' end),
      'name',m.name,'mine',m.id=me.id,'member',case when ev.manager then m.id end,
      'body',p.body,'revision',p.revision,'managed',coalesce(p.managed,false))
      order by (m.id=me.id) desc,m.name,m.id)
      from app_private.self_checkins a join public.members m on m.id=a.member
      left join app_private.shared_prayers p on p.session_id=a.session_id and p.member=a.member
        and p.account=a.account and not p.hidden
      where a.session_id=sid and app_private.attended(g,m.id,a.account)),'[]');
  end if;
  if op='prayers' then
    return coalesce((select jsonb_agg(jsonb_build_object(
      'avatar',jsonb_build_object('kind','preset','preset',
        case when m.custom_fields->'profile_avatar'->>'kind'='preset'
          and app_private.is_member_avatar_preset(m.custom_fields->'profile_avatar'->>'preset')
        then m.custom_fields->'profile_avatar'->>'preset' else 'default' end),
      'name',m.name,'body',p.body,'mine',p.account=auth.uid(),
        'revision',p.revision) order by p.consent_at)
      from app_private.shared_prayers p join public.members m on m.id=p.member
      where p.session_id=sid and not p.hidden and app_private.attended(g,p.member,p.account)),'[]');
  elsif op in ('share','share_for') and args->'consent'='true'::jsonb and length(trim(args->>'body')) between 1 and 1500 then
    target := me.id;
    target_account := auth.uid();
    if op='share_for' then
      if ev.kind<>'prayer' or not g.prayer_board or not ev.manager then return null; end if;
      target := (args->>'member')::uuid;
      select account into target_account from app_private.self_checkins a
        where a.session_id=sid and a.member=target and a.member<>me.id
          and app_private.attended(g,a.member,a.account);
      if not found then return null; end if;
    end if;
    select * into prior from app_private.shared_prayers
      where session_id=sid and account=target_account and member=target for update;
    if (args->>'revision')::uuid is distinct from (case when not prior.hidden then prior.revision end)
      then return '{"error":"changed"}'; end if;
    insert into app_private.shared_prayers(session_id,account,member,body,managed)
      values(sid,target_account,target,trim(args->>'body'),op='share_for')
      on conflict(session_id,account,member) do update set body=excluded.body,managed=excluded.managed,
        consent_at=now(),revision=gen_random_uuid(),hidden=false;
    if op='share_for' then
      perform public.record_audit_log('prayer.edit_for','gatherings',sid,null,null,jsonb_build_object('member',target));
    end if;
    return '{"ok":true}';
  end if;
  return null;
end; $$;
revoke all on function app_private.my_gatherings(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;

-- Capability-scoped research memory. No public result includes this checkpoint.
alter table public.prayer_generation_requests
  add column if not exists resource_retry_checkpoint jsonb,
  add column if not exists resource_review jsonb;

create or replace function public.get_prayer_resource_research(p_id uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype;
        history jsonb; usage jsonb; archive jsonb;
begin
  request := public.lock_prayer_generation_callback(p_id, p_token);
  if request.status not in ('queued','running') or request.api_trigger_id is distinct from 'responses_v1' then
    raise exception 'Research request is no longer active.';
  end if;
  -- Only previously published material from the last 90 days, with four public link/identity fields.
  -- No account IDs, private drafts, dates, old asset URLs, or devotional metadata leave this RPC.
  with wanted as (
    select distinct nullif(lower(regexp_replace(split_part(regexp_replace(value, ' +[-–—/] +', ' / '), ' / ', 1), '[[:space:][:punct:]]+', '', 'g')), '') as title
    from jsonb_array_elements_text((request.input->'beforeSongs') || (request.input->'afterSongs'))
  ), recent as (
    select r.result
    from public.prayer_generation_requests r join public.prayer_meetings m on m.id=r.meeting_id
    where r.status='completed' and r.event_date >= request.event_date - 90
      and r.event_date < request.event_date and jsonb_typeof(r.result->'songs')='array'
    order by r.event_date desc, r.created_at desc limit 40
  ), links as (
    select distinct song.value->>'title' as title, song.value->>'artist' as artist,
      song.value->>'lyricsUrl' as "lyricsUrl", song.value->>'scoreSourceUrl' as "scoreSourceUrl"
    from recent r cross join lateral jsonb_array_elements(r.result->'songs') as song
    join wanted w on w.title = lower(regexp_replace(song.value->>'title', '[[:space:][:punct:]]+', '', 'g'))
      or w.title = lower(regexp_replace(split_part(regexp_replace(song.value->>'requestedTitle', ' +[-–—/] +', ' / '), ' / ', 1), '[[:space:][:punct:]]+', '', 'g'))
    where song.value->'lyricsVerified'='true' and song.value->'scoreImageVerified'='true'
  )
  select coalesce(jsonb_agg(to_jsonb(bounded)), '[]') into history
    from (select * from links order by title, artist, "lyricsUrl", "scoreSourceUrl" limit 24) bounded;
  -- A saved manual program is a hint, not evidence. Only canonical track
  -- URLs for an unambiguous exact slot can leave this capability boundary.
  with wanted as (
    select (ord - 1)::int as idx, lower(regexp_replace(value, '[[:space:]]+', '', 'g')) as title
    from jsonb_array_elements_text((request.input->'beforeSongs') || (request.input->'afterSongs')) with ordinality s(value,ord)
  ), recent as (
    select m.entries from public.prayer_meetings m
    where m.event_date >= request.event_date - 90 and m.event_date < request.event_date
      and m.event_date <= (now() at time zone 'America/Los_Angeles')::date
    order by m.event_date desc limit 40
  ), tracks as (
    select w.idx, min(link) as track
    from recent m cross join lateral jsonb_array_elements(m.entries) song
    join wanted w on lower(regexp_replace(song->>'detail','[[:space:]]+', '', 'g')) = w.title
    cross join lateral jsonb_array_elements_text(jsonb_build_array(song->>'sourceUrl')
      || coalesce(song->'additionalSourceUrls','[]'::jsonb)) as links(link)
    where song->>'title'='찬양'
      and link ~ '^https://(music[.]bugs[.]co[.]kr/track/[0-9]{1,18}/?|www[.]melon[.]com/song/detail[.]htm[?]songId=[0-9]{1,18}|www[.]genie[.]co[.]kr/detail/songInfo[?]xgnm=[0-9]{1,18})$'
    group by w.idx having count(distinct link) = 1
  )
  select coalesce(jsonb_agg(jsonb_build_object('index',idx,'url',track) order by idx),'[]') into archive from tracks;
  select jsonb_build_object(
    'searches', coalesce(sum(u.search_calls),0),
    'researchResponses', count(*) filter(where u.stage='research'),
    'outputTokens', coalesce(sum(u.output_tokens) filter(where u.stage='research'),0)
  ) into usage from public.prayer_api_usage u where u.request_id=p_id;
  return jsonb_build_object('archive',archive,'history',history,'usage',usage,'checkpoint',request.resource_retry_checkpoint,
    'reviewCheckpoint',case when request.resource_review->>'responseId'=request.run_id then request.resource_review->'checkpoint' end);
end;
$$;
revoke all on function public.get_prayer_resource_research(uuid,text) from public;
grant execute on function public.get_prayer_resource_research(uuid,text) to anon, authenticated;

-- A charged image inspection can run once per provider response. A resumed worker
-- can read a completed checkpoint or continue with source-only validation.
create or replace function public.checkpoint_prayer_resource_review(p_id uuid, p_token text, p_response_id text, p_checkpoint jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype;
begin
  request := public.lock_prayer_generation_callback(p_id, p_token);
  if request.status not in ('queued','running') or request.api_trigger_id is distinct from 'responses_v1'
    or p_response_id is null or request.run_id is distinct from p_response_id then raise exception 'Research response is no longer active.'; end if;
  if p_checkpoint is null then
    if request.resource_review->>'responseId' = p_response_id then
      return jsonb_build_object('claimed',false,'checkpoint',request.resource_review->'checkpoint',
        'pending',not (request.resource_review ? 'checkpoint') and
          (request.resource_review->>'reservedAt')::timestamptz > clock_timestamp()-interval '75 seconds');
    end if;
    update public.prayer_generation_requests set resource_review=jsonb_build_object('responseId',p_response_id,'reservedAt',clock_timestamp()) where id=p_id;
    return jsonb_build_object('claimed',true,'checkpoint',null);
  end if;
  if request.resource_review->>'responseId' is distinct from p_response_id or jsonb_typeof(p_checkpoint) <> 'object'
    or (p_checkpoint - array['songs','devotional','verifiedAt']) <> '{}'
    or octet_length(p_checkpoint::text) > 180000 or strpos(p_checkpoint::text,p_token) > 0
    or jsonb_typeof(p_checkpoint->'songs') is distinct from 'array' then raise exception 'Invalid research review.'; end if;
  if jsonb_array_length(p_checkpoint->'songs') <> jsonb_array_length(request.input->'beforeSongs') + jsonb_array_length(request.input->'afterSongs') then
    raise exception 'Invalid research review.';
  end if;
  if not (request.resource_review ? 'checkpoint') then
    update public.prayer_generation_requests set resource_review=request.resource_review||jsonb_build_object('checkpoint',p_checkpoint)
      where id=p_id returning * into request;
  end if;
  return jsonb_build_object('claimed',false,'checkpoint',request.resource_review->'checkpoint');
end;
$$;
revoke all on function public.checkpoint_prayer_resource_review(uuid,text,text,jsonb) from public;
grant execute on function public.checkpoint_prayer_resource_review(uuid,text,text,jsonb) to anon, authenticated;

-- Persist verified sibling results in the same transaction that reserves the one retry.
-- Missing acknowledgements may replay only the existing idempotent commit, never the paid POST.
create or replace function public.reserve_prayer_resource_retry(p_id uuid, p_token text, p_previous_response_id text, p_checkpoint jsonb)
returns boolean language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype;
begin
  request := public.lock_prayer_generation_callback(p_id, p_token);
  if request.status not in ('queued','running') or request.api_trigger_id is distinct from 'responses_v1'
    or request.resource_retry_checkpoint is not null or request.run_id is distinct from p_previous_response_id then return false; end if;
  if p_checkpoint is null or jsonb_typeof(p_checkpoint) <> 'object'
    or (p_checkpoint - array['songs','devotional','verifiedAt']) <> '{}'
    or octet_length(p_checkpoint::text) > 180000 or strpos(p_checkpoint::text, p_token) > 0
    or jsonb_typeof(p_checkpoint->'songs') is distinct from 'array' then raise exception 'Invalid research checkpoint.'; end if;
  if jsonb_array_length(p_checkpoint->'songs') <> jsonb_array_length(request.input->'beforeSongs') + jsonb_array_length(request.input->'afterSongs') then
    raise exception 'Invalid research checkpoint.';
  end if;
  if not public.reserve_prayer_research_step(p_id, p_token, p_previous_response_id) then return false; end if;
  update public.prayer_generation_requests set resource_retry_checkpoint=p_checkpoint where id=p_id;
  return true;
end;
$$;
revoke all on function public.reserve_prayer_resource_retry(uuid,text,text,jsonb) from public;
grant execute on function public.reserve_prayer_resource_retry(uuid,text,text,jsonb) to anon, authenticated;

-- Preserve all checks from 059 and allow only canonical, server-verified alternate track pages.
create or replace function public.valid_prayer_generation_result(p_input jsonb, p_entries jsonb, p_result jsonb)
returns boolean language plpgsql immutable set search_path = pg_catalog, public
as $$
declare song jsonb; entry jsonb; devotional jsonb; note jsonb; position integer; row_index integer;
  before_count integer; song_count integer; requested_title text; url_key text; bible_url text; verse_match text[]; end_chapter integer;
  score_pages jsonb; score_labels jsonb; score_page jsonb; page_index integer;
  book_names text[] := array['창세기','출애굽기','레위기','민수기','신명기','여호수아','사사기','룻기','사무엘상','사무엘하','열왕기상','열왕기하','역대상','역대하','에스라','느헤미야','에스더','욥기','시편','잠언','전도서','아가','이사야','예레미야','예레미야애가','에스겔','다니엘','호세아','요엘','아모스','오바댜','요나','미가','나훔','하박국','스바냐','학개','스가랴','말라기','마태복음','마가복음','누가복음','요한복음','사도행전','로마서','고린도전서','고린도후서','갈라디아서','에베소서','빌립보서','골로새서','데살로니가전서','데살로니가후서','디모데전서','디모데후서','디도서','빌레몬서','히브리서','야고보서','베드로전서','베드로후서','요한일서','요한이서','요한삼서','유다서','요한계시록'];
begin
  if jsonb_typeof(p_input->'beforeSongs') is distinct from 'array' or jsonb_typeof(p_input->'afterSongs') is distinct from 'array' then return false; end if;
  before_count := jsonb_array_length(p_input->'beforeSongs');
  song_count := before_count + jsonb_array_length(p_input->'afterSongs');
  if song_count not between 1 and 8 then return false; end if;
  if jsonb_typeof(p_entries) is distinct from 'array' or jsonb_typeof(p_result) is distinct from 'object' then return false; end if;
  if jsonb_array_length(p_entries) <> song_count + 4 or octet_length(p_entries::text) > 60000
    or octet_length(p_result::text) > 65000
    or (p_result - array['songs','devotional','notes']) <> '{}'::jsonb
    or jsonb_typeof(p_result->'songs') is distinct from 'array'
    or jsonb_typeof(p_result->'devotional') is distinct from 'object'
    or jsonb_typeof(p_result->'notes') is distinct from 'array' then return false; end if;
  if jsonb_array_length(p_result->'songs') <> song_count or jsonb_array_length(p_result->'notes') > 8 then return false; end if;
  if p_entries->0 <> jsonb_build_object('title','기도','detail','시작기도')
    or p_entries->(before_count + 1) <> jsonb_build_object('title','기도','detail',E'릴레이 기도\n마무리 기도')
    or p_entries->(song_count + 3) <> jsonb_build_object('title','기도','detail',E'통성기도\n마무리 기도') then return false; end if;
  for position in 0..(song_count - 1) loop
    song := p_result->'songs'->position;
    row_index := case when position < before_count then position + 1 else position + 3 end;
    entry := p_entries->row_index;
    requested_title := case when position < before_count then p_input->'beforeSongs'->>position else p_input->'afterSongs'->>(position - before_count) end;
    if jsonb_typeof(song) is distinct from 'object' or jsonb_typeof(entry) is distinct from 'object' then return false; end if;
    if (song - array['requestedTitle','title','artist','lyricsUrl','scoreImageUrl','additionalScoreImageUrls','scoreSourceUrl','scoreKey','lyricsVerified','scoreImageVerified','verifiedAt']) <> '{}'::jsonb
      or song->>'requestedTitle' is distinct from requested_title
      or jsonb_typeof(song->'requestedTitle') is distinct from 'string'
      or jsonb_typeof(song->'title') is distinct from 'string'
      or char_length(btrim(song->>'title')) not between 1 and 120 or (song->>'title') ~ '[[:cntrl:]]'
      or jsonb_typeof(song->'artist') is distinct from 'string'
      or char_length(btrim(song->>'artist')) not between 1 and 120 or (song->>'artist') ~ '[[:cntrl:]]'
      or song->'lyricsVerified' is distinct from 'true'::jsonb
      or song->'scoreImageVerified' is distinct from 'true'::jsonb
      or jsonb_typeof(song->'verifiedAt') is distinct from 'string'
      or char_length(song->>'verifiedAt') > 64
      or (song->>'verifiedAt') !~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9]([.][0-9]+)?)?Z$'
      or (song ? 'scoreKey' and (jsonb_typeof(song->'scoreKey') is distinct from 'string' or char_length(btrim(song->>'scoreKey')) not between 1 and 40 or (song->>'scoreKey') ~ '[[:cntrl:]]'))
      then return false; end if;
    foreach url_key in array array['lyricsUrl','scoreImageUrl','scoreSourceUrl'] loop
      if jsonb_typeof(song->url_key) is distinct from 'string' or char_length(song->>url_key) > 2000
        or (song->>url_key) !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$' then return false; end if;
    end loop;
    if song ? 'additionalScoreImageUrls' then
      if jsonb_typeof(song->'additionalScoreImageUrls') is distinct from 'array' then return false; end if;
      if jsonb_array_length(song->'additionalScoreImageUrls') > 8 then return false; end if;
    end if;
    score_pages := jsonb_build_array(song->>'scoreImageUrl') || coalesce(song->'additionalScoreImageUrls','[]'::jsonb);
    if (select count(distinct value) from jsonb_array_elements(score_pages)) <> jsonb_array_length(score_pages) then return false; end if;
    score_labels := jsonb_build_object(song->>'lyricsUrl','가사');
    page_index := 0;
    for score_page in select value from jsonb_array_elements(score_pages) loop
      page_index := page_index + 1;
      if jsonb_typeof(score_page) is distinct from 'string'
        or char_length(score_page #>> '{}') > 2000
        or (score_page #>> '{}') !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$'
        or (score_page #>> '{}') in (song->>'lyricsUrl',song->>'scoreSourceUrl',p_result#>>'{devotional,sourceUrl}')
        or (score_page #>> '{}') ~* '^https://([A-Za-z0-9-]+[.])*(duranno[.]com|fondant[.]kr|cgntv[.]net)([:/?#]|$)'
        then return false; end if;
      score_labels := score_labels || jsonb_build_object(score_page #>> '{}',case when jsonb_array_length(score_pages)=1 then '악보' else '악보 '||page_index end);
    end loop;
    if ((song->>'lyricsUrl') !~ '^https://music[.]bugs[.]co[.]kr/track/[0-9]+/?$'
      and (song->>'lyricsUrl') !~ '^https://www[.]melon[.]com/song/detail[.]htm[?]songId=[0-9]{1,18}$'
      and (song->>'lyricsUrl') !~ '^https://www[.]genie[.]co[.]kr/detail/songInfo[?]xgnm=[0-9]{1,18}$')
      or entry->>'title' is distinct from '찬양' or entry->>'detail' is distinct from song->>'title'
      or song->>'scoreImageUrl' = song->>'lyricsUrl' or song->>'scoreImageUrl' = song->>'scoreSourceUrl'
      or (song->>'scoreImageUrl') ~* '^https://([A-Za-z0-9-]+[.])*(duranno[.]com|fondant[.]kr|cgntv[.]net)([:/?#]|$)'
      or song->>'scoreImageUrl' = p_result#>>'{devotional,sourceUrl}'
      or (entry - array['title','detail','sourceUrl','additionalSourceUrls','sourceLabels']) <> '{}'::jsonb
      or entry->>'sourceUrl' is distinct from song->>'lyricsUrl'
      or entry->'additionalSourceUrls' is distinct from score_pages
      or entry->'sourceLabels' is distinct from score_labels
      then return false; end if;
  end loop;
  devotional := p_result->'devotional';
  if (devotional - array['date','title','book','chapter','passage','sourceUrl','verifiedAt']) <> '{}'::jsonb
    or devotional->>'date' is distinct from p_input->>'eventDate'
    or jsonb_typeof(devotional->'date') is distinct from 'string'
    or jsonb_typeof(devotional->'title') is distinct from 'string'
    or char_length(btrim(devotional->>'title')) not between 1 and 120 or (devotional->>'title') ~ '[[:cntrl:]]'
    or jsonb_typeof(devotional->'passage') is distinct from 'string'
    or char_length(btrim(devotional->>'passage')) not between 1 and 120 or (devotional->>'passage') ~ '[[:cntrl:]]'
    or jsonb_typeof(devotional->'book') is distinct from 'number' or (devotional->>'book') !~ '^[1-9][0-9]?$'
    or jsonb_typeof(devotional->'chapter') is distinct from 'number' or (devotional->>'chapter') !~ '^[1-9][0-9]{0,2}$'
    or jsonb_typeof(devotional->'sourceUrl') is distinct from 'string' or char_length(devotional->>'sourceUrl') > 2000
    or (devotional->>'sourceUrl') !~ '^https://(www[.])?(duranno[.]com|fondant[.]kr)([/?#][^[:space:]]*)?$'
    or jsonb_typeof(devotional->'verifiedAt') is distinct from 'string' or char_length(devotional->>'verifiedAt') > 64
    or (devotional->>'verifiedAt') !~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9]([.][0-9]+)?)?Z$' then return false; end if;
  bible_url := 'http://www.holybible.or.kr/mobile/B_GAE/cgi-m/bibleftxt.php?VR=GAE&VL='
    || (devotional->>'book') || '&CN=' || (devotional->>'chapter') || '&CV=99';
  if not public.is_prayer_bible_link(bible_url) then return false; end if;
  verse_match := regexp_match(devotional->>'passage', '^' || book_names[(devotional->>'book')::integer]
    || ' ' || (devotional->>'chapter') || ':([1-9][0-9]{0,2})(?:[-–](?:([1-9][0-9]{0,2}):)?([1-9][0-9]{0,2}))?$');
  if verse_match is null then return false; end if;
  end_chapter := coalesce(verse_match[2]::integer,(devotional->>'chapter')::integer);
  if end_chapter < (devotional->>'chapter')::integer
    or not public.is_prayer_bible_link('http://www.holybible.or.kr/mobile/B_GAE/cgi-m/bibleftxt.php?VR=GAE&VL='
      ||(devotional->>'book')||'&CN='||end_chapter||'&CV=99')
    or (end_chapter = (devotional->>'chapter')::integer and coalesce(verse_match[3]::integer,verse_match[1]::integer) < verse_match[1]::integer)
    then return false; end if;
  entry := p_entries->(before_count + 2);
  if not public.is_prayer_bible_link(bible_url) or jsonb_typeof(entry) is distinct from 'object'
    or (entry - array['title','detail','sourceUrl','additionalSourceUrls','sourceLabels']) <> '{}'::jsonb
    or entry->>'title' is distinct from '묵상/나눔'
    or entry->>'detail' is distinct from (devotional->>'passage') || E'\n생명의삶 — ' || (devotional->>'title')
    or entry->>'sourceUrl' is distinct from bible_url
    or (entry ? 'additionalSourceUrls' and entry->'additionalSourceUrls' <> '[]'::jsonb) then return false; end if;
  for note in select * from jsonb_array_elements(p_result->'notes') loop
    if jsonb_typeof(note) is distinct from 'string' or char_length(btrim(note #>> '{}')) not between 1 and 300 then return false; end if;
  end loop;
  return true;
end;
$$;
revoke all on function public.valid_prayer_generation_result(jsonb, jsonb, jsonb) from public, anon, authenticated;

-- Published prayer regeneration always ends in a private, version-bound draft.
create or replace function public.create_prayer_generation_request(p_id uuid, p_input jsonb, p_token_hash text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare v_member_id uuid; request public.prayer_generation_requests%rowtype; v_event_date date; song jsonb; replacement jsonb;
begin
  v_member_id := public.require_prayer_generation_member();
  if p_id is null or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$'
    or jsonb_typeof(p_input) is distinct from 'object' then raise exception '생성 요청을 확인해주세요.'; end if;
  if (p_input - array['eventDate','beforeSongs','afterSongs','replacement']) <> '{}'::jsonb
    or jsonb_typeof(p_input->'eventDate') is distinct from 'string' or (p_input->>'eventDate') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or jsonb_typeof(p_input->'beforeSongs') is distinct from 'array'
    or jsonb_typeof(p_input->'afterSongs') is distinct from 'array' then raise exception '날짜와 찬양을 확인해주세요.'; end if;
  if jsonb_array_length(p_input->'beforeSongs') + jsonb_array_length(p_input->'afterSongs') not between 1 and 8 then
    raise exception '찬양은 총 1~8곡을 입력해주세요.';
  end if;
  begin v_event_date := (p_input->>'eventDate')::date;
  exception when invalid_datetime_format or datetime_field_overflow then raise exception '올바른 날짜를 선택해주세요.'; end;
  for song in select * from jsonb_array_elements((p_input->'beforeSongs') || (p_input->'afterSongs')) loop
    if jsonb_typeof(song) is distinct from 'string' or char_length(btrim(song #>> '{}')) not between 1 and 120
      or (song #>> '{}') <> btrim(song #>> '{}') or (song #>> '{}') ~ '[[:cntrl:]]' then
      raise exception '찬양 제목을 120자 이내로 입력해주세요.';
    end if;
  end loop;
  -- Serialize a member's admissions so simultaneous requests cannot evade limits.
  perform pg_advisory_xact_lock(hashtext('newavely.prayer_generation'), hashtext(v_member_id::text));
  perform public.expire_prayer_generation_requests(v_member_id);
  select * into request from public.prayer_generation_requests where id = p_id;
  if found then
    if request.member_id is distinct from v_member_id or request.requester_auth_user_id is distinct from auth.uid()
      or request.input is distinct from p_input or request.token_hash is distinct from p_token_hash then
      raise exception '같은 요청 번호의 입력이 다릅니다. 새로 요청해주세요.';
    end if;
    return public.prayer_generation_public(request);
  end if;
  if p_input ? 'replacement' then
    replacement := p_input->'replacement';
    if jsonb_typeof(replacement) is distinct from 'object' or (replacement - 'id' - 'version') <> '{}'
      or jsonb_typeof(replacement->'id') is distinct from 'string'
      or replacement->>'id' !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      or jsonb_typeof(replacement->'version') is distinct from 'number'
      or replacement->>'version' !~ '^[1-9][0-9]{0,9}$' then
      raise exception '다시 생성할 기도회와 버전을 확인해주세요.';
    end if;
    if not exists (select 1 from public.prayer_meetings as meeting
      where meeting.id=(replacement->>'id')::uuid and meeting.event_date=v_event_date
        and meeting.version::text=replacement->>'version') then
      raise exception '공개된 기도회가 변경됐습니다. 최신 순서에서 다시 생성해주세요.';
    end if;
  elsif exists (select 1 from public.prayer_meetings as meeting where meeting.event_date = v_event_date) then
    raise exception '해당 날짜의 기도회가 이미 있습니다. 기존 기도회를 확인해주세요.';
  end if;
  update public.prayer_generation_requests as expired
    set status = 'failed', message = '요청 시간이 만료되었습니다. 새로 생성해주세요.', updated_at = clock_timestamp()
    where expired.event_date = v_event_date and expired.status in ('queued','running')
      and expired.expires_at <= clock_timestamp();
  if (select count(*) from public.prayer_generation_requests as recent
    where recent.member_id = v_member_id and recent.created_at >= clock_timestamp() - interval '1 hour') >= 5 then
    raise exception '기도회 자동 생성은 한 시간에 다섯 번까지 요청할 수 있습니다.';
  end if;
  if (select count(*) from public.prayer_generation_requests as pending
    where pending.member_id = v_member_id and pending.status in ('queued','running')) >= 2 then
    raise exception '진행 중인 생성 요청을 마치거나 취소한 뒤 다시 요청해주세요.';
  end if;
  insert into public.prayer_generation_requests(id, member_id, requester_auth_user_id, event_date, input, token_hash)
    values(p_id, v_member_id, auth.uid(), v_event_date, p_input, p_token_hash) returning * into request;
  perform public.record_audit_log('prayer_generation.create', 'prayer_generation_requests', request.id, null,
    jsonb_build_object('event_date',request.event_date,'input',request.input,'status',request.status), '{}'::jsonb);
  return public.prayer_generation_public(request);
exception when unique_violation then
  raise exception '해당 날짜의 생성 요청이 이미 진행 중입니다. 잠시 후 기도회를 확인해주세요.';
end;
$$;
revoke all on function public.create_prayer_generation_request(uuid, jsonb, text) from public, anon;
grant execute on function public.create_prayer_generation_request(uuid, jsonb, text) to authenticated;

create or replace function public.complete_prayer_generation_request(p_id uuid, p_token text, p_entries jsonb, p_result jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype; saved jsonb;
  prior_sub text; prior_claims text; date_conflict boolean := false; checked jsonb; verified_at timestamptz;
begin
  request := public.lock_prayer_generation_callback(p_id, p_token);
  if request.status = 'completed'
    or (request.input ? 'replacement' and request.status = 'needs_input' and request.draft is not null) then return public.prayer_generation_public(request); end if;
  if request.status not in ('queued','running') then raise exception '종료된 생성 요청입니다. 새로 요청해주세요.'; end if;
  if strpos(p_entries::text,p_token) > 0 or strpos(p_result::text,p_token) > 0
    or not public.valid_prayer_generation_result(request.input, p_entries, p_result) then
    raise exception '찬양, 악보, 말씀의 확인 결과를 다시 확인해주세요.';
  end if;
  for checked in select * from jsonb_array_elements((p_result->'songs') || jsonb_build_array(p_result->'devotional')) loop
    begin verified_at := (checked->>'verifiedAt')::timestamptz;
    exception when invalid_datetime_format or datetime_field_overflow then
      raise exception '자료를 이번 요청에서 다시 확인해주세요.';
    end;
    if verified_at > clock_timestamp() + interval '5 minutes'
      or verified_at < greatest(request.created_at - interval '5 minutes', clock_timestamp() - interval '24 hours') then
      raise exception '자료를 이번 요청에서 다시 확인해주세요.';
    end if;
  end loop;
  -- A delegated AI run can only prepare a private replacement. Publishing
  -- still requires the registered editor and its original version check.
  if request.input ? 'replacement' then
    update public.prayer_generation_requests set status='needs_input',
      draft=jsonb_build_object('eventDate',request.event_date,'entries',p_entries,'issues','[]'::jsonb),
      message='새 순서지 초안이 준비됐습니다. 검토 후 게시하면 공개본에 반영됩니다.',
      updated_at=clock_timestamp()
      where id=request.id returning * into request;
    return public.prayer_generation_public(request);
  end if;
  if exists (select 1 from public.prayer_meetings where event_date = request.event_date) then
    date_conflict := true;
  else
    -- The capability has already been checked and its original member is locked.
    -- Delegate only this new, fixed-date save to the existing validation/audit RPC.
    -- No caller-supplied identity, meeting ID, version or event date is accepted.
    prior_sub := current_setting('request.jwt.claim.sub', true);
    prior_claims := current_setting('request.jwt.claims', true);
    begin
      perform set_config('request.jwt.claim.sub', request.requester_auth_user_id::text, true);
      perform set_config('request.jwt.claims', jsonb_build_object('sub',request.requester_auth_user_id,'role','authenticated')::text, true);
      saved := public.save_prayer_meeting(null, 0, request.event_date, p_entries);
      perform public.record_audit_log('prayer_generation.complete','prayer_generation_requests',request.id,
        null,jsonb_build_object('meeting_id',saved->'id','status','completed'),jsonb_build_object('source','workspace_agent'));
      perform set_config('request.jwt.claim.sub', coalesce(prior_sub,''), true);
      perform set_config('request.jwt.claims', coalesce(prior_claims,''), true);
    exception when others then
      perform set_config('request.jwt.claim.sub', coalesce(prior_sub,''), true);
      perform set_config('request.jwt.claims', coalesce(prior_claims,''), true);
      -- A manual save may win the date uniqueness race after the first check.
      -- Preserve that meeting and expose a conflict; all other save errors escape.
      if sqlstate = 'P0001' and exists (select 1 from public.prayer_meetings where event_date = request.event_date) then
        date_conflict := true;
      else raise; end if;
    end;
  end if;
  if date_conflict then
    update public.prayer_generation_requests set status = 'needs_input',
      message = '해당 날짜의 기도회가 이미 만들어졌습니다. 기존 기도회를 확인해주세요.', updated_at = clock_timestamp()
      where id = request.id returning * into request;
  else
    update public.prayer_generation_requests set status = 'completed', message = '기도회를 생성하고 저장했습니다.',
      meeting_id = (saved->>'id')::uuid, result = p_result, updated_at = clock_timestamp()
      where id = request.id returning * into request;
  end if;
  return public.prayer_generation_public(request);
end;
$$;
revoke all on function public.complete_prayer_generation_request(uuid, text, jsonb, jsonb) from public;
grant execute on function public.complete_prayer_generation_request(uuid, text, jsonb, jsonb) to anon, authenticated;

-- Filter the shared board before applying its row limit, across all member roles.
create or replace function public.get_community_notes()
returns table(member_id uuid, member_name text, group_name text, message text, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.is_registered_member() is not true
    or exists (select 1 from public.deleted_auth_users d where d.auth_user_id = auth.uid()) then
    raise exception 'community_notes_forbidden' using errcode = '42501';
  end if;
  return query
    select n.member_id, m.name, g.name, n.message, n.updated_at
    from public.member_status_messages n
    join public.members m on m.id = n.member_id
    left join public.groups g on g.id = m.group_id
    where m.status in ('active','care')
      and coalesce(m.email, '') not ilike '%@merged.local'
      and not (coalesce(m.custom_fields, '{}'::jsonb) @> '{"test_account":true}')
    order by n.updated_at desc, n.member_id
    limit 24;
end;
$$;
revoke all on function public.get_community_notes() from public, anon;
grant execute on function public.get_community_notes() to authenticated;

-- Project only locally hosted preset keys for lines in the current public order.
-- No caller-supplied meeting or name can be used to look up a profile.
create or replace function public.get_latest_prayer_meeting()
returns jsonb language sql stable security definer set search_path = ''
as $$
  with latest as (
    select id, event_date, entries, version, created_at, updated_at
    from public.prayer_meetings
    order by event_date desc limit 1
  ), lines as (
    select (entry.position - 1)::text || ':' || (line.position - 1)::text as slot,
      regexp_replace(line.text, '^[[:space:]]+|[[:space:]]+$', '', 'g') as text
    from latest
    cross join lateral jsonb_array_elements(latest.entries) with ordinality as entry(value, position)
    cross join lateral regexp_split_to_table(entry.value->>'detail', E'\n') with ordinality as line(text, position)
    where entry.value->>'title' = '기도'
  ), names as (
    select slot, parsed[3] is not null as assigned,
      normalize(regexp_replace(case when parsed is null then text else coalesce(parsed[4], '') end,
        '^[[:space:]]+|[[:space:]]+$', '', 'g')) as name
    from (
      select slot, text, regexp_match(text,
        '^((시작|릴레이|통성|마무리|대표|오프닝) ?기도|기도)(?:(?:[[:space:]]*([-:：])[[:space:]]*|[[:space:]]+)(.*))?$') as parsed
      from lines
    ) parsed_lines
  ), assignments as (
    select slot, assigned, name,
      regexp_replace(name, '[[:space:]]+(형제|자매|목사|장로|집사|간사|순장|팀장)님?$', '') as bare_name
    from names where name <> ''
  ), roster as (
    select normalize(regexp_replace(m.name, '^[[:space:]]+|[[:space:]]+$', '', 'g')) as name,
      case
        when m.custom_fields->'profile_avatar'->>'kind' = 'preset'
          and app_private.is_member_avatar_preset(m.custom_fields->'profile_avatar'->>'preset')
        then m.custom_fields->'profile_avatar'->>'preset'
        else 'default'
      end as preset
    from public.members m
    where m.status in ('active','care') and coalesce(m.email, '') not ilike '%@merged.local'
  ), candidates as (
    select a.slot, r.preset,
      rank() over (partition by a.slot order by
        case when r.name = a.name then 1 when r.name = a.bare_name then 2 else 3 end) as preference
    from assignments a
    join roster r on r.name in (a.name, a.bare_name)
      or (a.assigned and a.name ~ '^[가-힣]{2}$' and r.name ~ '^[가-힣]{3}$' and right(r.name, 2) = a.name)
  ), unique_matches as (
    select slot, min(preset) as preset
    from candidates where preference = 1
    group by slot having count(*) = 1
  )
  select jsonb_build_object('id', id, 'event_date', event_date, 'entries', entries,
    'version', version, 'created_at', created_at, 'updated_at', updated_at,
    'leader_avatars', coalesce((select jsonb_object_agg(slot, preset) from unique_matches), '{}'::jsonb))
  from latest;
$$;
revoke all on function public.get_latest_prayer_meeting() from public;
grant execute on function public.get_latest_prayer_meeting() to anon, authenticated;

-- Only extend the preset allowlist. Existing selections and visibility rules stay unchanged.
create or replace function app_private.is_member_avatar_preset(p_preset text)
returns boolean language sql immutable set search_path = '' as $$
  select p_preset in (
    'default', 'cross', 'church', 'bible', 'fish', 'wheat', 'grapes',
    'heart', 'prayer', 'flame', 'sunrise', 'rainbow', 'anchor', 'crown',
    'star', 'gift', 'praise', 'shield', 'footsteps', 'lamp', 'sprout',
    'bible-noah', 'bible-moses', 'bible-david', 'bible-daniel', 'bible-esther',
    'bible-ruth', 'bible-jonah', 'bible-peter', 'bible-mary', 'bible-joseph',
    'bible-lamb', 'bible-dove', 'bible-lion', 'bible-fish', 'bible-ark',
    'bible-bible', 'bible-lamp', 'bible-crown', 'bible-cross', 'bible-anchor',
    'newave-vocal', 'newave-guitar', 'newave-keys', 'newave-drums', 'newave-violin',
    'newave-prayer', 'newave-scripture', 'newave-message', 'newave-worship', 'newave-sound',
    'newave-welcome', 'newave-camera', 'newave-journal', 'newave-coffee', 'newave-bread',
    'newave-seedling', 'newave-heart', 'newave-cross', 'newave-flowers', 'newave-lantern'
  );
$$;
revoke all on function app_private.is_member_avatar_preset(text) from public, anon, authenticated;

-- Add the nature and everyday collections and allow fixed frame variants.
create or replace function app_private.is_member_avatar_preset(p_preset text)
returns boolean language sql immutable set search_path = '' as $$
  select base_preset in (
    'default', 'cross', 'church', 'bible', 'fish', 'wheat', 'grapes',
    'heart', 'prayer', 'flame', 'sunrise', 'rainbow', 'anchor', 'crown',
    'star', 'gift', 'praise', 'shield', 'footsteps', 'lamp', 'sprout',
    'bible-noah', 'bible-moses', 'bible-david', 'bible-daniel', 'bible-esther',
    'bible-ruth', 'bible-jonah', 'bible-peter', 'bible-mary', 'bible-joseph',
    'bible-lamb', 'bible-dove', 'bible-lion', 'bible-fish', 'bible-ark',
    'bible-bible', 'bible-lamp', 'bible-crown', 'bible-cross', 'bible-anchor',
    'newave-vocal', 'newave-guitar', 'newave-keys', 'newave-drums', 'newave-violin',
    'newave-prayer', 'newave-scripture', 'newave-message', 'newave-worship', 'newave-sound',
    'newave-welcome', 'newave-camera', 'newave-journal', 'newave-coffee', 'newave-bread',
    'newave-seedling', 'newave-heart', 'newave-cross', 'newave-flowers', 'newave-lantern',
    'creation-corgi', 'creation-cat', 'creation-rabbit', 'creation-fox', 'creation-bear',
    'creation-penguin', 'creation-otter', 'creation-owl', 'creation-deer', 'creation-turtle',
    'creation-sunflower', 'creation-maple', 'creation-cactus', 'creation-mushroom', 'creation-mountain',
    'creation-wave', 'creation-moon', 'creation-cloud', 'creation-snowflake', 'creation-blossom',
    'everyday-paint', 'everyday-headphones', 'everyday-soccer', 'everyday-basketball', 'everyday-bicycle',
    'everyday-backpack', 'everyday-telescope', 'everyday-film', 'everyday-chess', 'everyday-origami',
    'everyday-teapot', 'everyday-strawberry', 'everyday-bento', 'everyday-donut', 'everyday-icecream',
    'everyday-clock', 'everyday-umbrella', 'everyday-puzzle', 'everyday-letter', 'everyday-popcorn'
  ) and p_preset in (base_preset, base_preset || ':thin', base_preset || ':bold', base_preset || ':double')
  from (select split_part(p_preset, ':', 1) as base_preset) as avatar;
$$;
revoke all on function app_private.is_member_avatar_preset(text) from public, anon, authenticated;

-- Capture these changes in the same transaction as the existing writes.
-- A blocked account has no roster member, so record its authenticated actor directly.
create or replace function app_private.audit_deleted_account_restore_request()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is distinct from old.auth_user_id then
    return new;
  end if;

  insert into public.audit_logs (actor_auth_user_id, action, target_table, target_id, after_data)
  values (auth.uid(), 'member.restore_deleted_auth_user.request', 'members', old.deleted_member_id,
    jsonb_build_object('name', old.deleted_member_name, 'restore_requested_at', new.restore_requested_at));
  return new;
end;
$$;

revoke all on function app_private.audit_deleted_account_restore_request() from public, anon, authenticated, service_role;

-- A requester can only edit the request fields on their own block.
revoke update on public.deleted_auth_users from authenticated;
grant update (restore_requested_at, restore_request_note) on public.deleted_auth_users to authenticated;

drop trigger if exists audit_deleted_account_restore_request on public.deleted_auth_users;
create trigger audit_deleted_account_restore_request
after update of restore_requested_at, restore_request_note on public.deleted_auth_users
for each row when (
  new.restore_requested_at is not null and (
    old.restore_requested_at is distinct from new.restore_requested_at or
    old.restore_request_note is distinct from new.restore_request_note
  )
)
execute function app_private.audit_deleted_account_restore_request();

create or replace function app_private.audit_member_status_message()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  subject uuid := coalesce(new.member_id, old.member_id);
begin
  -- Cascade cleanup is part of member deletion, which has its own audit event.
  if subject is distinct from public.current_member_id() then
    return null;
  end if;
  if tg_op = 'UPDATE' and old.message is not distinct from new.message then
    return null;
  end if;

  perform public.record_audit_log(
    case tg_op
      when 'INSERT' then 'member.status_message.create'
      when 'UPDATE' then 'member.status_message.update'
      else 'member.status_message.delete'
    end,
    'members', subject,
    case when tg_op <> 'INSERT' then jsonb_build_object('updated_at', old.updated_at) end,
    case when tg_op <> 'DELETE' then jsonb_build_object('updated_at', new.updated_at) end
  );
  return null;
end;
$$;

revoke all on function app_private.audit_member_status_message() from public, anon, authenticated, service_role;

drop trigger if exists audit_member_status_message on public.member_status_messages;
create trigger audit_member_status_message
after insert or update or delete on public.member_status_messages
for each row execute function app_private.audit_member_status_message();

-- Snapshot the gathering and subject together with each successful sharing action.
create or replace function app_private.audit_shared_prayer(p_action text, p_session uuid, p_member uuid)
returns void language plpgsql security invoker set search_path='' as $$
begin
  perform public.record_audit_log(p_action, 'gatherings', g.id, null, null, jsonb_strip_nulls(
    jsonb_build_object('member', p_member, 'meetingDate', g.event_date,
      'meetingKind', case when g.prayer_id is not null then 'prayer' else 'group' end,
      'groupName', t.name)
  ))
  from app_private.gatherings g left join public.groups t on t.id=g.group_id
  where g.id=p_session;
end; $$;
revoke all on function app_private.audit_shared_prayer(text,uuid,uuid) from public,anon,authenticated,service_role;

-- Preserve the existing sharing and attendance checks while recording the writes.
create or replace function app_private.my_gatherings(expected_account uuid,expected_member uuid,op text,args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account,expected_member);
  g app_private.gatherings;
  c app_private.self_checkins;
  ev record;
  token text;
  sid uuid := (args->>'session')::uuid;
  deadline timestamptz;
  target uuid;
  target_account uuid;
  prior app_private.shared_prayers;
  removed_session uuid;
  present_id uuid;
  confirmed boolean;
  at_time timestamptz := statement_timestamp();
  today date := (at_time at time zone 'America/Los_Angeles')::date;
begin
  if op='history' then
    return coalesce((select jsonb_agg(h) from (
      select e.event_date as date,e.title,r.status::text status from public.attendance_records r
        join public.attendance_events e on e.id=r.event_id where r.member_id=me.id
      union all
      select s.event_date,null,'present' from app_private.self_checkins a join app_private.gatherings s on s.id=a.session_id
        join public.prayer_meetings p on p.id=s.prayer_id and p.event_date=s.event_date
        where a.member=me.id and a.account=auth.uid() and a.confirmed_at is not null and a.revoked_at is null and not s.cancelled
      order by date desc,title limit 24 offset greatest(0,(args->>'offset')::integer)
    ) h),'[]');
  end if;
  if op='sessions' then
    -- Membership is independent of check-in. Never take a group id from the client.
    return (case when args->'includeGroup'='true'::jsonb and me.group_id is not null then
      jsonb_build_object('groupMembers',coalesce((
        select jsonb_agg(jsonb_build_object(
          'name',d.name,'avatar',d.profile_avatar,'self',d.id=me.id,
          'leader',coalesce(d.id=t.leader_member_id,false)
        ) order by (d.id=t.leader_member_id) desc,d.name,d.id)
        from public.get_member_profile_directory() d
        join public.groups t on t.id=d.group_id
        join public.members m on m.id=d.id
        where d.group_id=me.group_id and not (m.custom_fields @> '{"test_account":true}')
      ),'[]'::jsonb))
    else '{}'::jsonb end) || jsonb_build_object('groupName',(select name from public.groups where id=me.group_id),
      'items',coalesce((select jsonb_agg(jsonb_build_object('source',e.source,'kind',e.kind,'scope',e.scope,
        'label',e.label,'date',e.meeting_day,'session',s.id,'today',e.meeting_day=today,'until',s.expires_at,
        'manager',e.manager and (s.id is null or e.kind in ('group','prayer') or s.opened_by=me.id),
        'board',coalesce(s.prayer_board,false),'canCancel',e.kind<>'prayer' or s.opened_by=me.id,'closesAt',s.closes_at,
        'eligible',e.kind in ('prayer','worship') or e.scope=me.group_id,
        'restoreAvailable',coalesce(e.kind='group' and e.manager and e.meeting_day=today
          and s.cancelled and s.expires_at>at_time,false),
        'attendanceClosed',coalesce(s.closes_at<=at_time,false),
        'sharingClosed',coalesce(s.prayer_sharing_closed,false),
        'confirmed',coalesce(app_private.attended(s,me.id,auth.uid()),false),
        'state',case when s.id is null then 'waiting' when s.cancelled then 'cancelled'
          when a.revoked_at is not null then 'revoked' when s.closes_at<=at_time then 'closed'
          when a.attempts>=5 and a.confirmed_at is null then 'limited' else 'open' end)
        order by e.meeting_day desc,(e.kind='worship') desc,e.kind,e.source,e.scope)
        from app_private.space_sessions(me) e left join app_private.gatherings s
          on coalesce(s.event_id,s.prayer_id)=e.source and s.group_id is not distinct from e.scope and s.event_date=e.meeting_day
        left join app_private.self_checkins a on a.session_id=s.id and a.member=me.id and a.account=auth.uid()),'[]'));
  end if;
  if op='open' then
    select * into ev from app_private.space_sessions(me) e where e.source=(args->>'source')::uuid
      and e.scope is not distinct from (args->>'scope')::uuid and e.manager and e.meeting_day=today;
    if not found then return null; end if;
    sid := gen_random_uuid();
    token := upper(left(gen_random_uuid()::text,6));
    deadline := least(at_time+interval '90 minutes',(today+1)::timestamp at time zone 'America/Los_Angeles');
    insert into app_private.gatherings(id,event_id,group_id,prayer_id,event_date,opened_by,closes_at,expires_at,code_hash,prayer_board)
      values(sid,case when ev.kind in ('group','worship') then ev.source end,ev.scope,case when ev.kind='prayer' then ev.source end,
        today,me.id,deadline,case when ev.kind='worship' then (today+1)::timestamp at time zone 'America/Los_Angeles'
          else deadline+(select access_days from app_private.space_policy)*interval '24 hours' end,
        sha256(convert_to(sid::text||token,'UTF8')),ev.kind='prayer' and coalesce(args->'board'='true'::jsonb,false)) on conflict do nothing;
    if not found then return '{"error":"changed"}'; end if;
    perform public.record_audit_log('checkin.open','gatherings',sid);
    return jsonb_build_object('code',token,'session',sid);
  end if;

  -- No expired session list, content, or count is returned.
  if op='erase_closed' then
    for removed_session in
      delete from app_private.shared_prayers p using app_private.gatherings s
        where s.id=p.session_id and p.member=me.id and p.account=auth.uid()
          and (p.hidden or s.prayer_sharing_closed or not app_private.attended(s,me.id,auth.uid()))
      returning p.session_id
    loop
      perform app_private.audit_shared_prayer('prayer.share.withdraw', removed_session, me.id);
    end loop;
    return '{"ok":true}';
  end if;
  -- Withdrawal is deletion. The owner can erase even after the sharing deadline.
  if op='withdraw' then
    delete from app_private.shared_prayers where session_id=sid and account=auth.uid() and member=me.id
      and revision=(args->>'revision')::uuid;
    if not found then return '{"error":"changed"}'; end if;
    perform app_private.audit_shared_prayer('prayer.share.withdraw', sid, me.id);
    return '{"ok":true}';
  end if;
  if op in ('prayers','roster','board','candidates') then
    select * into g from app_private.gatherings where id=sid;
  else
    select * into g from app_private.gatherings where id=sid for update;
  end if;
  if not found or g.expires_at<=at_time or (g.cancelled and op is distinct from 'restore_group') then
    return null;
  end if;
  select * into ev from app_private.space_sessions(me) e where e.source=coalesce(g.event_id,g.prayer_id)
    and e.scope is not distinct from g.group_id and e.meeting_day=g.event_date;
  if not found then return null; end if;
  if op='restore_group' then
    if ev.kind<>'group' or not ev.manager or not g.cancelled or g.event_date<>today then return null; end if;
    update app_private.gatherings
    set cancelled=false, closes_at=least(g.closes_at,at_time), prayer_sharing_closed=true
    where id=sid;
    perform public.record_audit_log('checkin.cancel_corrected','gatherings',sid,
      jsonb_build_object('cancelled',true,'closes_at',g.closes_at),
      jsonb_build_object('cancelled',false,'closes_at',least(g.closes_at,at_time),'prayer_sharing_closed',true),
      jsonb_build_object('group_id',g.group_id));
    return '{"ok":true}';
  end if;
  -- A worship check-in cannot create or unlock a prayer circle. Correct official
  -- attendance through the existing audited attendance tools, not a sharing revoke.
  if ev.kind='worship' and op not in ('check','cancel','rotate','roster') then return null; end if;
  -- Only today's prayer roster can be supplemented; never grant yourself access.
  if op in ('candidates','confirm_prayer') then
    if ev.kind<>'prayer' or not ev.manager or not g.prayer_board or g.event_date<>today then return null; end if;
    if op='candidates' then
      if nullif(trim(args->>'query'),'') is null then return '[]'; end if;
      return coalesce((select jsonb_agg(candidate) from (
        select m.id member,m.name,d.group_name from public.get_member_profile_directory() d
          join public.members m on m.id=d.id
          where m.id<>me.id and m.auth_user_id is not null
            and not exists(select from public.deleted_auth_users where auth_user_id=m.auth_user_id)
            and not app_private.attended(g,m.id,m.auth_user_id)
            and strpos(lower(m.name),lower(trim(args->>'query')))=1
          order by m.name,m.id limit 10
      ) candidate),'[]');
    end if;
    target := (args->>'member')::uuid;
    select m.auth_user_id into target_account from public.members m
      where m.id=target and m.id<>me.id and m.status in ('active','care')
        and coalesce(lower(trim(m.email)),'') not like '%@merged.local'
        and not exists(select from public.deleted_auth_users where auth_user_id=m.auth_user_id)
      for share;
    if target_account is null then return null; end if;
    insert into app_private.self_checkins as a(session_id,account,member,confirmed_at)
      values(sid,target_account,target,now())
      on conflict(session_id,account,member) do update set confirmed_at=now(),revoked_at=null
      where a.confirmed_at is null or a.revoked_at is not null;
    if not found then return '{"error":"changed"}'; end if;
    perform public.record_audit_log('checkin.add','gatherings',sid,null,null,jsonb_build_object('member',target));
    return '{"ok":true}';
  end if;
  if op in ('cancel','rotate','roster','revoke') then
    if not ev.manager or (ev.kind='worship' and g.opened_by is distinct from me.id) then return null; end if;
    if ev.kind='prayer' and op='cancel' and g.opened_by is distinct from me.id then return null; end if;
    if op='roster' then
      return coalesce((select jsonb_agg(jsonb_build_object('member',m.id,'name',m.name) order by m.name)
        from app_private.self_checkins a join public.members m on m.id=a.member
        where a.session_id=sid and app_private.attended(g,m.id,a.account)),'[]');
    elsif op='rotate' and g.closes_at>at_time and today=g.event_date then
      loop
        token := upper(left(gen_random_uuid()::text,6));
        exit when g.code_hash is distinct from sha256(convert_to(sid::text||token,'UTF8'));
      end loop;
      update app_private.gatherings set code_hash=sha256(convert_to(sid::text||token,'UTF8')) where id=sid;
    elsif op='cancel' then
      update app_private.gatherings set cancelled=true where id=sid;
    elsif op='revoke' then
      target := (args->>'member')::uuid;
      update app_private.self_checkins set revoked_at=now() where session_id=sid and member=target
        and confirmed_at is not null and revoked_at is null;
      if not found then return null; end if;
      if g.prayer_board then
        -- Restoring attendance must not silently republish the person's previous words.
        update app_private.shared_prayers set hidden=true,revision=gen_random_uuid()
          where session_id=sid and member=target;
      end if;
    else return null;
    end if;
    perform public.record_audit_log('checkin.'||op,'gatherings',sid,null,null,jsonb_build_object('member',target));
    return jsonb_build_object('ok',true,'code',token);
  end if;

  confirmed := app_private.attended(g,me.id,auth.uid());
  if op='check' then
    if confirmed then return '{"ok":true}'; end if;
    if g.event_date<>today or at_time<g.opened_at or at_time>=g.closes_at
      or (g.group_id is not null and me.group_id is distinct from g.group_id) then return null; end if;
    insert into app_private.self_checkins(session_id,account,member) values(sid,auth.uid(),me.id) on conflict do nothing;
    select * into c from app_private.self_checkins where session_id=sid and account=auth.uid() and member=me.id for update;
    if c.revoked_at is not null or c.confirmed_at is not null then return null; end if;
    if c.attempts>=5 then return '{"error":"limited"}'; end if;
    if g.code_hash is distinct from sha256(convert_to(sid::text||upper(trim(args->>'code')),'UTF8')) then
      update app_private.self_checkins set attempts=attempts+1 where session_id=sid and account=auth.uid() and member=me.id;
      return jsonb_build_object('error',case when c.attempts>=4 then 'limited' else 'invalid' end);
    end if;
    if g.event_id is not null then
      -- Never overwrite administrative decisions, notes, or checker identity.
      insert into public.attendance_records(event_id,member_id,status,checked_by_member_id,checked_at)
        values(g.event_id,me.id,'present',me.id,now()) on conflict(event_id,member_id) do nothing returning id into present_id;
      if present_id is null then
        perform 1 from public.attendance_records where event_id=g.event_id and member_id=me.id and status='present' for update;
        if not found then return '{"error":"correction"}'; end if;
      end if;
    end if;
    update app_private.self_checkins set confirmed_at=now() where session_id=sid and account=auth.uid() and member=me.id;
    perform public.record_audit_log('checkin.confirm','gatherings',sid,null,null,jsonb_build_object('attendance',present_id));
    return '{"ok":true}';
  end if;
  if not confirmed or g.prayer_sharing_closed then return null; end if;
  if op='board' and g.prayer_board and ev.kind='prayer' then
    return coalesce((select jsonb_agg(jsonb_build_object(
      'avatar',jsonb_build_object('kind','preset','preset',
        case when m.custom_fields->'profile_avatar'->>'kind'='preset'
          and app_private.is_member_avatar_preset(m.custom_fields->'profile_avatar'->>'preset')
        then m.custom_fields->'profile_avatar'->>'preset' else 'default' end),
      'name',m.name,'mine',m.id=me.id,'member',case when ev.manager then m.id end,
      'body',p.body,'revision',p.revision,'managed',coalesce(p.managed,false))
      order by (m.id=me.id) desc,m.name,m.id)
      from app_private.self_checkins a join public.members m on m.id=a.member
      left join app_private.shared_prayers p on p.session_id=a.session_id and p.member=a.member
        and p.account=a.account and not p.hidden
      where a.session_id=sid and app_private.attended(g,m.id,a.account)),'[]');
  end if;
  if op='prayers' then
    return coalesce((select jsonb_agg(jsonb_build_object(
      'avatar',jsonb_build_object('kind','preset','preset',
        case when m.custom_fields->'profile_avatar'->>'kind'='preset'
          and app_private.is_member_avatar_preset(m.custom_fields->'profile_avatar'->>'preset')
        then m.custom_fields->'profile_avatar'->>'preset' else 'default' end),
      'name',m.name,'body',p.body,'mine',p.account=auth.uid(),
        'revision',p.revision) order by p.consent_at)
      from app_private.shared_prayers p join public.members m on m.id=p.member
      where p.session_id=sid and not p.hidden and app_private.attended(g,p.member,p.account)),'[]');
  elsif op in ('share','share_for') and args->'consent'='true'::jsonb and length(trim(args->>'body')) between 1 and 1500 then
    target := me.id;
    target_account := auth.uid();
    if op='share_for' then
      if ev.kind<>'prayer' or not g.prayer_board or not ev.manager then return null; end if;
      target := (args->>'member')::uuid;
      select account into target_account from app_private.self_checkins a
        where a.session_id=sid and a.member=target and a.member<>me.id
          and app_private.attended(g,a.member,a.account);
      if not found then return null; end if;
    end if;
    select * into prior from app_private.shared_prayers
      where session_id=sid and account=target_account and member=target for update;
    if (args->>'revision')::uuid is distinct from (case when not prior.hidden then prior.revision end)
      then return '{"error":"changed"}'; end if;
    insert into app_private.shared_prayers(session_id,account,member,body,managed)
      values(sid,target_account,target,trim(args->>'body'),op='share_for')
      on conflict(session_id,account,member) do update set body=excluded.body,managed=excluded.managed,
        consent_at=now(),revision=gen_random_uuid(),hidden=false;
    perform app_private.audit_shared_prayer(
      case when op='share_for' then
        case when prior.revision is null or prior.hidden then 'prayer.share_for.create' else 'prayer.share_for.update' end
      else
        case when prior.revision is null or prior.hidden then 'prayer.share.create' else 'prayer.share.update' end
      end,
      sid, target
    );
    return '{"ok":true}';
  end if;
  return null;
end; $$;
revoke all on function app_private.my_gatherings(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;

-- Preserve the initial share time on edit without changing the consent timestamp.
-- Existing rows use the last recorded consent until their next edit. No backfill.
alter table app_private.shared_prayers add column if not exists first_shared_at timestamptz;

create or replace function app_private.my_gatherings(expected_account uuid,expected_member uuid,op text,args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account,expected_member);
  g app_private.gatherings;
  c app_private.self_checkins;
  ev record;
  token text;
  sid uuid := (args->>'session')::uuid;
  deadline timestamptz;
  target uuid;
  target_account uuid;
  prior app_private.shared_prayers;
  removed_session uuid;
  present_id uuid;
  confirmed boolean;
  at_time timestamptz := statement_timestamp();
  today date := (at_time at time zone 'America/Los_Angeles')::date;
begin
  if op='history' then
    return coalesce((select jsonb_agg(h) from (
      select e.event_date as date,e.title,r.status::text status from public.attendance_records r
        join public.attendance_events e on e.id=r.event_id where r.member_id=me.id
      union all
      select s.event_date,null,'present' from app_private.self_checkins a join app_private.gatherings s on s.id=a.session_id
        join public.prayer_meetings p on p.id=s.prayer_id and p.event_date=s.event_date
        where a.member=me.id and a.account=auth.uid() and a.confirmed_at is not null and a.revoked_at is null and not s.cancelled
      order by date desc,title limit 24 offset greatest(0,(args->>'offset')::integer)
    ) h),'[]');
  end if;
  if op='sessions' then
    -- Membership is independent of check-in. Never take a group id from the client.
    return (case when args->'includeGroup'='true'::jsonb and me.group_id is not null then
      jsonb_build_object('groupMembers',coalesce((
        select jsonb_agg(jsonb_build_object(
          'name',d.name,'avatar',d.profile_avatar,'self',d.id=me.id,
          'leader',coalesce(d.id=t.leader_member_id,false)
        ) order by (d.id=t.leader_member_id) desc,d.name,d.id)
        from public.get_member_profile_directory() d
        join public.groups t on t.id=d.group_id
        join public.members m on m.id=d.id
        where d.group_id=me.group_id and not (m.custom_fields @> '{"test_account":true}')
      ),'[]'::jsonb))
    else '{}'::jsonb end) || jsonb_build_object('groupName',(select name from public.groups where id=me.group_id),
      'items',coalesce((select jsonb_agg(jsonb_build_object('source',e.source,'kind',e.kind,'scope',e.scope,
        'label',e.label,'date',e.meeting_day,'session',s.id,'today',e.meeting_day=today,'until',s.expires_at,
        'manager',e.manager and (s.id is null or e.kind in ('group','prayer') or s.opened_by=me.id),
        'board',coalesce(s.prayer_board,false),'canCancel',e.kind<>'prayer' or s.opened_by=me.id,'closesAt',s.closes_at,
        'eligible',e.kind in ('prayer','worship') or e.scope=me.group_id,
        'restoreAvailable',coalesce(e.kind='group' and e.manager and e.meeting_day=today
          and s.cancelled and s.expires_at>at_time,false),
        'attendanceClosed',coalesce(s.closes_at<=at_time,false),
        'sharingClosed',coalesce(s.prayer_sharing_closed,false),
        'confirmed',coalesce(app_private.attended(s,me.id,auth.uid()),false),
        'state',case when s.id is null then 'waiting' when s.cancelled then 'cancelled'
          when a.revoked_at is not null then 'revoked' when s.closes_at<=at_time then 'closed'
          when a.attempts>=5 and a.confirmed_at is null then 'limited' else 'open' end)
        order by e.meeting_day desc,(e.kind='worship') desc,e.kind,e.source,e.scope)
        from app_private.space_sessions(me) e left join app_private.gatherings s
          on coalesce(s.event_id,s.prayer_id)=e.source and s.group_id is not distinct from e.scope and s.event_date=e.meeting_day
        left join app_private.self_checkins a on a.session_id=s.id and a.member=me.id and a.account=auth.uid()),'[]'));
  end if;
  if op='open' then
    select * into ev from app_private.space_sessions(me) e where e.source=(args->>'source')::uuid
      and e.scope is not distinct from (args->>'scope')::uuid and e.manager and e.meeting_day=today;
    if not found then return null; end if;
    sid := gen_random_uuid();
    token := upper(left(gen_random_uuid()::text,6));
    deadline := least(at_time+interval '90 minutes',(today+1)::timestamp at time zone 'America/Los_Angeles');
    insert into app_private.gatherings(id,event_id,group_id,prayer_id,event_date,opened_by,closes_at,expires_at,code_hash,prayer_board)
      values(sid,case when ev.kind in ('group','worship') then ev.source end,ev.scope,case when ev.kind='prayer' then ev.source end,
        today,me.id,deadline,case when ev.kind='worship' then (today+1)::timestamp at time zone 'America/Los_Angeles'
          else deadline+(select access_days from app_private.space_policy)*interval '24 hours' end,
        sha256(convert_to(sid::text||token,'UTF8')),ev.kind='prayer' and coalesce(args->'board'='true'::jsonb,false)) on conflict do nothing;
    if not found then return '{"error":"changed"}'; end if;
    perform public.record_audit_log('checkin.open','gatherings',sid);
    return jsonb_build_object('code',token,'session',sid);
  end if;

  -- No expired session list, content, or count is returned.
  if op='erase_closed' then
    for removed_session in
      delete from app_private.shared_prayers p using app_private.gatherings s
        where s.id=p.session_id and p.member=me.id and p.account=auth.uid()
          and (p.hidden or s.prayer_sharing_closed or not app_private.attended(s,me.id,auth.uid()))
      returning p.session_id
    loop
      perform app_private.audit_shared_prayer('prayer.share.withdraw', removed_session, me.id);
    end loop;
    return '{"ok":true}';
  end if;
  -- Withdrawal is deletion. The owner can erase even after the sharing deadline.
  if op='withdraw' then
    delete from app_private.shared_prayers where session_id=sid and account=auth.uid() and member=me.id
      and revision=(args->>'revision')::uuid;
    if not found then return '{"error":"changed"}'; end if;
    perform app_private.audit_shared_prayer('prayer.share.withdraw', sid, me.id);
    return '{"ok":true}';
  end if;
  if op in ('prayers','roster','board','candidates') then
    select * into g from app_private.gatherings where id=sid;
  else
    select * into g from app_private.gatherings where id=sid for update;
  end if;
  if not found or g.expires_at<=at_time or (g.cancelled and op is distinct from 'restore_group') then
    return null;
  end if;
  select * into ev from app_private.space_sessions(me) e where e.source=coalesce(g.event_id,g.prayer_id)
    and e.scope is not distinct from g.group_id and e.meeting_day=g.event_date;
  if not found then return null; end if;
  if op='restore_group' then
    if ev.kind<>'group' or not ev.manager or not g.cancelled or g.event_date<>today then return null; end if;
    update app_private.gatherings
    set cancelled=false, closes_at=least(g.closes_at,at_time), prayer_sharing_closed=true
    where id=sid;
    perform public.record_audit_log('checkin.cancel_corrected','gatherings',sid,
      jsonb_build_object('cancelled',true,'closes_at',g.closes_at),
      jsonb_build_object('cancelled',false,'closes_at',least(g.closes_at,at_time),'prayer_sharing_closed',true),
      jsonb_build_object('group_id',g.group_id));
    return '{"ok":true}';
  end if;
  -- A worship check-in cannot create or unlock a prayer circle. Correct official
  -- attendance through the existing audited attendance tools, not a sharing revoke.
  if ev.kind='worship' and op not in ('check','cancel','rotate','roster') then return null; end if;
  -- Only today's prayer roster can be supplemented; never grant yourself access.
  if op in ('candidates','confirm_prayer') then
    if ev.kind<>'prayer' or not ev.manager or not g.prayer_board or g.event_date<>today then return null; end if;
    if op='candidates' then
      if nullif(trim(args->>'query'),'') is null then return '[]'; end if;
      return coalesce((select jsonb_agg(candidate) from (
        select m.id member,m.name,d.group_name from public.get_member_profile_directory() d
          join public.members m on m.id=d.id
          where m.id<>me.id and m.auth_user_id is not null
            and not exists(select from public.deleted_auth_users where auth_user_id=m.auth_user_id)
            and not app_private.attended(g,m.id,m.auth_user_id)
            and strpos(lower(m.name),lower(trim(args->>'query')))=1
          order by m.name,m.id limit 10
      ) candidate),'[]');
    end if;
    target := (args->>'member')::uuid;
    select m.auth_user_id into target_account from public.members m
      where m.id=target and m.id<>me.id and m.status in ('active','care')
        and coalesce(lower(trim(m.email)),'') not like '%@merged.local'
        and not exists(select from public.deleted_auth_users where auth_user_id=m.auth_user_id)
      for share;
    if target_account is null then return null; end if;
    insert into app_private.self_checkins as a(session_id,account,member,confirmed_at)
      values(sid,target_account,target,now())
      on conflict(session_id,account,member) do update set confirmed_at=now(),revoked_at=null
      where a.confirmed_at is null or a.revoked_at is not null;
    if not found then return '{"error":"changed"}'; end if;
    perform public.record_audit_log('checkin.add','gatherings',sid,null,null,jsonb_build_object('member',target));
    return '{"ok":true}';
  end if;
  if op in ('cancel','rotate','roster','revoke') then
    if not ev.manager or (ev.kind='worship' and g.opened_by is distinct from me.id) then return null; end if;
    if ev.kind='prayer' and op='cancel' and g.opened_by is distinct from me.id then return null; end if;
    if op='roster' then
      return coalesce((select jsonb_agg(jsonb_build_object('member',m.id,'name',m.name) order by m.name)
        from app_private.self_checkins a join public.members m on m.id=a.member
        where a.session_id=sid and app_private.attended(g,m.id,a.account)),'[]');
    elsif op='rotate' and g.closes_at>at_time and today=g.event_date then
      loop
        token := upper(left(gen_random_uuid()::text,6));
        exit when g.code_hash is distinct from sha256(convert_to(sid::text||token,'UTF8'));
      end loop;
      update app_private.gatherings set code_hash=sha256(convert_to(sid::text||token,'UTF8')) where id=sid;
    elsif op='cancel' then
      update app_private.gatherings set cancelled=true where id=sid;
    elsif op='revoke' then
      target := (args->>'member')::uuid;
      update app_private.self_checkins set revoked_at=now() where session_id=sid and member=target
        and confirmed_at is not null and revoked_at is null;
      if not found then return null; end if;
      if g.prayer_board then
        -- Restoring attendance must not silently republish the person's previous words.
        update app_private.shared_prayers set hidden=true,revision=gen_random_uuid()
          where session_id=sid and member=target;
      end if;
    else return null;
    end if;
    perform public.record_audit_log('checkin.'||op,'gatherings',sid,null,null,jsonb_build_object('member',target));
    return jsonb_build_object('ok',true,'code',token);
  end if;

  confirmed := app_private.attended(g,me.id,auth.uid());
  if op='check' then
    if confirmed then return '{"ok":true}'; end if;
    if g.event_date<>today or at_time<g.opened_at or at_time>=g.closes_at
      or (g.group_id is not null and me.group_id is distinct from g.group_id) then return null; end if;
    insert into app_private.self_checkins(session_id,account,member) values(sid,auth.uid(),me.id) on conflict do nothing;
    select * into c from app_private.self_checkins where session_id=sid and account=auth.uid() and member=me.id for update;
    if c.revoked_at is not null or c.confirmed_at is not null then return null; end if;
    if c.attempts>=5 then return '{"error":"limited"}'; end if;
    if g.code_hash is distinct from sha256(convert_to(sid::text||upper(trim(args->>'code')),'UTF8')) then
      update app_private.self_checkins set attempts=attempts+1 where session_id=sid and account=auth.uid() and member=me.id;
      return jsonb_build_object('error',case when c.attempts>=4 then 'limited' else 'invalid' end);
    end if;
    if g.event_id is not null then
      -- Never overwrite administrative decisions, notes, or checker identity.
      insert into public.attendance_records(event_id,member_id,status,checked_by_member_id,checked_at)
        values(g.event_id,me.id,'present',me.id,now()) on conflict(event_id,member_id) do nothing returning id into present_id;
      if present_id is null then
        perform 1 from public.attendance_records where event_id=g.event_id and member_id=me.id and status='present' for update;
        if not found then return '{"error":"correction"}'; end if;
      end if;
    end if;
    update app_private.self_checkins set confirmed_at=now() where session_id=sid and account=auth.uid() and member=me.id;
    perform public.record_audit_log('checkin.confirm','gatherings',sid,null,null,jsonb_build_object('attendance',present_id));
    return '{"ok":true}';
  end if;
  if not confirmed or g.prayer_sharing_closed then return null; end if;
  if op='board' and g.prayer_board and ev.kind='prayer' then
    return coalesce((select jsonb_agg(jsonb_build_object(
      'avatar',jsonb_build_object('kind','preset','preset',
        case when m.custom_fields->'profile_avatar'->>'kind'='preset'
          and app_private.is_member_avatar_preset(m.custom_fields->'profile_avatar'->>'preset')
        then m.custom_fields->'profile_avatar'->>'preset' else 'default' end),
      'name',m.name,'mine',m.id=me.id,'member',case when ev.manager then m.id end,
      'body',p.body,'revision',p.revision,'managed',coalesce(p.managed,false))
      order by coalesce(p.first_shared_at,p.consent_at) asc nulls last,m.name,m.id)
      from app_private.self_checkins a join public.members m on m.id=a.member
      left join app_private.shared_prayers p on p.session_id=a.session_id and p.member=a.member
        and p.account=a.account and not p.hidden
      where a.session_id=sid and app_private.attended(g,m.id,a.account)),'[]');
  end if;
  if op='prayers' then
    return coalesce((select jsonb_agg(jsonb_build_object(
      'avatar',jsonb_build_object('kind','preset','preset',
        case when m.custom_fields->'profile_avatar'->>'kind'='preset'
          and app_private.is_member_avatar_preset(m.custom_fields->'profile_avatar'->>'preset')
        then m.custom_fields->'profile_avatar'->>'preset' else 'default' end),
      'name',m.name,'body',p.body,'mine',p.account=auth.uid(),
        'revision',p.revision) order by p.consent_at)
      from app_private.shared_prayers p join public.members m on m.id=p.member
      where p.session_id=sid and not p.hidden and app_private.attended(g,p.member,p.account)),'[]');
  elsif op in ('share','share_for') and args->'consent'='true'::jsonb and length(trim(args->>'body')) between 1 and 1500 then
    target := me.id;
    target_account := auth.uid();
    if op='share_for' then
      if ev.kind<>'prayer' or not g.prayer_board or not ev.manager then return null; end if;
      target := (args->>'member')::uuid;
      select account into target_account from app_private.self_checkins a
        where a.session_id=sid and a.member=target and a.member<>me.id
          and app_private.attended(g,a.member,a.account);
      if not found then return null; end if;
    end if;
    select * into prior from app_private.shared_prayers
      where session_id=sid and account=target_account and member=target for update;
    if (args->>'revision')::uuid is distinct from (case when not prior.hidden then prior.revision end)
      then return '{"error":"changed"}'; end if;
    insert into app_private.shared_prayers as previous(session_id,account,member,body,managed)
      values(sid,target_account,target,trim(args->>'body'),op='share_for')
      on conflict(session_id,account,member) do update set body=excluded.body,managed=excluded.managed,
        first_shared_at=case when previous.hidden then excluded.consent_at
          else coalesce(previous.first_shared_at,previous.consent_at) end,
        consent_at=now(),revision=gen_random_uuid(),hidden=false;
    perform app_private.audit_shared_prayer(
      case when op='share_for' then
        case when prior.revision is null or prior.hidden then 'prayer.share_for.create' else 'prayer.share_for.update' end
      else
        case when prior.revision is null or prior.hidden then 'prayer.share.create' else 'prayer.share.update' end
      end,
      sid, target
    );
    return '{"ok":true}';
  end if;
  return null;
end; $$;
revoke all on function app_private.my_gatherings(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;

-- Use the same calendar month representation for both private history views.
create or replace function app_private.space_history_month(p_month text)
returns date language plpgsql immutable set search_path='' as $$
begin
  if p_month is null then return null; end if;
  if char_length(p_month)<>7 or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or left(p_month,4)='0000' then
    raise exception 'invalid history month' using errcode='22023';
  end if;
  return (p_month || '-01')::date;
end; $$;
revoke all on function app_private.space_history_month(text) from public,anon,authenticated,service_role;

-- Look up a member's retained contributions without scanning other members' posts.
create index if not exists shared_prayers_personal_history_idx
  on app_private.shared_prayers(account, member) where not hidden and not managed;

create or replace function public.my_shared_prayer_history(
  expected_account uuid, expected_member uuid, p_kind text, p_offset integer, p_month text default null
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account, expected_member);
  month_start date := app_private.space_history_month(p_month);
  result jsonb;
begin
  if p_kind is null or p_kind not in ('prayer','group')
    or p_offset is null or p_offset < 0 then
    raise exception 'invalid prayer history filter' using errcode='22023';
  end if;

  -- The board still uses attended(), including its sharing deadline. Only this
  -- identity-bound read can retrieve the author's own retained past posts.
  with mine as materialized (
    select p.session_id, g.event_date, t.name as group_name,
      case when g.prayer_id is not null then 'prayer' else 'group' end as kind
    from app_private.shared_prayers p
    join app_private.gatherings g on g.id=p.session_id
    join app_private.self_checkins c on (c.session_id,c.account,c.member)=(p.session_id,p.account,p.member)
    left join public.groups t on t.id=g.group_id
    where p.account=auth.uid() and p.member=me.id and not p.hidden and not p.managed
      and (month_start is null or (g.event_date >= month_start and g.event_date < month_start + interval '1 month'))
      and not g.cancelled and not g.prayer_sharing_closed
      and c.confirmed_at is not null and c.revoked_at is null and not c.self_reported
      and (
        exists (select from public.prayer_meetings m where m.id=g.prayer_id and m.event_date=g.event_date)
        or (g.group_id=me.group_id and exists (
          select from public.attendance_events e join public.attendance_records a on a.event_id=e.id
          where e.id=g.event_id and e.event_date=g.event_date and e.title='순모임'
            and a.member_id=me.id and a.status='present'
        ))
      )
  ), counts as (
    select count(*) filter (where kind='prayer') as prayer,
      count(*) filter (where kind='group') as groups,
      count(*) filter (where kind=p_kind) as selected
    from mine
  ), page as (
    select * from mine where kind=p_kind
    order by event_date desc, session_id desc limit 8 offset p_offset
  )
  select jsonb_build_object(
    'counts', jsonb_build_object('prayer', counts.prayer, 'group', counts.groups),
    'more', counts.selected > p_offset::bigint + 8,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('session', page.session_id, 'date', page.event_date,
        'groupName', page.group_name, 'body', p.body) order by page.event_date desc, page.session_id desc)
      from page join app_private.shared_prayers p
        on p.session_id=page.session_id and p.account=auth.uid() and p.member=me.id
    ), '[]'::jsonb)
  ) into result from counts;
  return result;
end; $$;
revoke all on function public.my_shared_prayer_history(uuid,uuid,text,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.my_shared_prayer_history(uuid,uuid,text,integer,text) to authenticated;

-- Restrict filtering to the personal note list. The editor keeps its existing RPC contract.
create or replace function public.my_sermon_notes(expected_account uuid, expected_member uuid, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account,expected_member);
  latest public.bulletin;
  n app_private.sermon_notes;
  eid uuid := (args->>'edition')::uuid;
  rev uuid := (args->>'revision')::uuid;
  term text := left(trim(coalesce(args->>'query','')),150);
  note_title text;
  meeting public.prayer_meetings;
  history_kind text := 'all';
  month_start date;
begin
  if op='filtered_archive' then
    history_kind := coalesce(args->>'kind','all');
    if history_kind not in ('all','reflection','sermon') then
      raise exception 'invalid note history filter' using errcode='22023';
    end if;
    month_start := app_private.space_history_month(args->>'month');
  end if;
  if op in ('recent','archive','filtered_archive') then
    return coalesce((select jsonb_agg(r order by r.date desc,r.edition) from (
      select edition,event_date as date,title,prayer,
        case when op<>'recent' then left(body,95) end as excerpt
      from app_private.sermon_notes where member=me.id and account=auth.uid()
        and (history_kind='all' or prayer=(history_kind='reflection'))
        and (month_start is null or (event_date >= month_start and event_date < month_start + interval '1 month'))
        and (op='recent' or term='' or strpos(lower(title),lower(term))>0 or strpos(lower(body),lower(term))>0)
      order by event_date desc,edition limit case when op='recent' then 3 else 12 end
      offset case when op<>'recent' then greatest(0,(args->>'offset')::integer) else 0 end
    ) r),'[]');
  end if;
  select * into latest from public.bulletin where published order by event_date desc limit 1;
  if not exists(select from jsonb_array_elements(latest.content->'sections') s
    where s->>'title'='말씀노트' and s->>'visible'='true') then latest.edition_id := null; end if;
  if op='reflection' or (op='save' and args->'prayer'='true'::jsonb) then
    select * into meeting from public.prayer_meetings where id=eid;
    if op='reflection' and meeting.id is null then return null; end if;
  end if;
  if op='current' then
    if latest.event_date is distinct from (args->>'date')::date or latest.edition_id is null then return null; end if;
    eid := latest.edition_id;
  end if;
  if op in ('save','delete') then
    -- Serialize create as well as update. A deleted note's revision can never match a new one.
    perform pg_advisory_xact_lock(hashtextextended(me.id::text||eid::text,0));
  end if;
  select * into n from app_private.sermon_notes where account=auth.uid() and member=me.id and edition=eid;
  if op in ('delete','save') and rev is distinct from n.revision then return '{"error":"conflict"}'; end if;
  if op='delete' and n.revision is not null then
    delete from app_private.sermon_notes where account=auth.uid() and member=me.id and edition=eid;
    return '{"ok":true}';
  elsif op='save' and length(trim(args->>'body')) between 1 and 10000 then
    if n.revision is null then
      if args->'prayer'='true'::jsonb then
        if meeting.id is null then return null; end if;
        select nullif(trim(split_part(entry->>'detail', E'\n', 1)), '') into note_title
          from jsonb_array_elements(meeting.entries) entry where entry->>'title'='묵상/나눔' limit 1;
        insert into app_private.sermon_notes(account,member,edition,event_date,title,body,prayer)
          values(auth.uid(),me.id,eid,meeting.event_date,coalesce(note_title,'묵상노트'),args->>'body',true) returning * into n;
      else
        if eid is null or eid is distinct from latest.edition_id then return null; end if;
        select nullif(trim(r->>'body'),'') into note_title
          from jsonb_array_elements(latest.content->'sections') s,
            lateral jsonb_array_elements(s->'rows') r
          where s->>'title'='예배 순서' and s->>'visible'='true' and r->>'title'='말씀' limit 1;
        insert into app_private.sermon_notes(account,member,edition,event_date,title,body)
          values(auth.uid(),me.id,eid,latest.event_date,coalesce(note_title,latest.title),args->>'body') returning * into n;
      end if;
    else
      update app_private.sermon_notes set body=args->>'body',revision=gen_random_uuid(),updated_at=now()
        where account=auth.uid() and member=me.id and edition=eid returning * into n;
    end if;
    return jsonb_build_object('revision',n.revision);
  elsif op in ('current','reflection') or (op='note' and n.revision is not null) then
    return jsonb_build_object('edition',eid,'date',coalesce(n.event_date,meeting.event_date,latest.event_date),
      'prayer',coalesce(n.prayer,op='reflection'),
      'title',n.title,'body',coalesce(n.body,''),'revision',n.revision,
      'current',case when n.prayer or op='reflection' then exists(select from public.prayer_meetings where id=eid)
        else coalesce(latest.edition_id=eid,false) end);
  end if;
  return null;
end; $$;

-- Kept outside public bulletin snapshots and their revision history.
create table public.bulletin_prayer_roster (
  singleton boolean primary key default true check (singleton),
  start_date date not null check (extract(dow from start_date) = 0),
  names text[] not null check (cardinality(names) <= 100),
  version integer not null check (version > 0)
);
alter table public.bulletin_prayer_roster enable row level security;
revoke all on public.bulletin_prayer_roster from public, anon, authenticated;

-- No arguments reads the current settings. An empty list stops future rotation.
create function public.bulletin_prayer_roster_settings(
  p_version integer default null, p_start date default null, p_names text[] default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  roster public.bulletin_prayer_roster%rowtype;
begin
  if auth.uid() is null or not (coalesce(public.can_manage_bulletin(), false)
      or coalesce('bulletin' = any(public.my_individual_permissions()), false)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_version is null and p_start is null and p_names is null then
    select * into roster from public.bulletin_prayer_roster;
  else
    if p_version is null or p_version < 0 or p_start is null or not isfinite(p_start)
      or extract(dow from p_start) <> 0 or p_names is null or cardinality(p_names) > 100
      or array_ndims(p_names) > 1 or array_lower(p_names, 1) <> 1
      or exists (select from unnest(p_names) n where n is null or length(n) not between 1 and 120
        or n ~ '[,[:cntrl:]]|^[[:space:]]|[[:space:]]$') then
      raise exception 'invalid roster' using errcode = '22023';
    end if;
    if p_version = 0 then
      insert into public.bulletin_prayer_roster(start_date,names,version)
        values (p_start,p_names,1) on conflict do nothing returning * into roster;
    else
      update public.bulletin_prayer_roster set start_date=p_start, names=p_names, version=version+1
        where version=p_version returning * into roster;
    end if;
    if not found then raise exception 'roster changed' using errcode = '40001'; end if;
    perform public.record_audit_log('bulletin.prayer_roster','bulletin',null,null,
      jsonb_build_object('version',roster.version,'count',cardinality(roster.names),'start',roster.start_date));
  end if;
  return jsonb_build_object('version',coalesce(roster.version,0),'start',coalesce(roster.start_date::text,''),
    'names',coalesce(roster.names,'{}'::text[]));
end; $$;
revoke all on function public.bulletin_prayer_roster_settings(integer,date,text[]) from public, anon;
grant execute on function public.bulletin_prayer_roster_settings(integer,date,text[]) to authenticated;

-- A withdrawal closes app access through the existing inactive-member boundary.
-- It preserves the member row, authentication link, and existing activity records.
create table app_private.account_withdrawal_requests (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  account_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'cancelled', 'approved', 'declined')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  check ((status = 'pending') = (resolved_at is null))
);

alter table app_private.account_withdrawal_requests enable row level security;
revoke all on app_private.account_withdrawal_requests from public, anon, authenticated, service_role;
create unique index account_withdrawal_pending_member on app_private.account_withdrawal_requests(member_id)
where status = 'pending';
create index account_withdrawal_member_history on app_private.account_withdrawal_requests(member_id, created_at desc);

create function app_private.cancel_stale_account_withdrawals()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update app_private.account_withdrawal_requests
  set status = 'cancelled', resolved_at = now()
  where member_id = new.id and status = 'pending';
  return null;
end;
$$;
revoke all on function app_private.cancel_stale_account_withdrawals() from public, anon, authenticated, service_role;

create trigger cancel_stale_account_withdrawals
after update of auth_user_id, status on public.members
for each row when (
  old.auth_user_id is distinct from new.auth_user_id or
  (old.status is distinct from new.status and new.status not in ('active', 'care'))
)
execute function app_private.cancel_stale_account_withdrawals();

-- Authenticated callers use this scoped entry point. The underlying table is private.
create function public.account_withdrawal(p_operation text, p_request_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor public.members%rowtype;
  target public.members%rowtype;
  ticket app_private.account_withdrawal_requests%rowtype;
begin
  if auth.uid() is null then
    raise exception 'access_denied' using errcode = '42501';
  end if;
  if p_operation is null or p_operation not in ('mine', 'queue', 'request', 'cancel', 'approve', 'decline')
    or ((p_operation in ('cancel', 'approve', 'decline')) <> (p_request_id is not null)) then
    raise exception 'invalid_operation' using errcode = '22023';
  end if;
  if p_operation not in ('mine', 'queue') then
    -- Serialize with role changes and recheck the actor and target while locked.
    perform pg_advisory_xact_lock(hashtextextended('newavely:permissions', 0));
    perform 1 from public.members where auth_user_id = auth.uid() for update;
  end if;
  select * into actor from public.members where auth_user_id = auth.uid() and status in ('active', 'care');
  if not found or exists (select 1 from public.deleted_auth_users where auth_user_id = auth.uid()) then
    raise exception 'access_denied' using errcode = '42501';
  end if;

  if p_operation in ('queue', 'approve', 'decline') and actor.role not in ('admin', 'owner') then
    raise exception 'access_denied' using errcode = '42501';
  end if;

  if p_operation = 'mine' then
    select * into ticket from app_private.account_withdrawal_requests
    where member_id = actor.id and account_id = auth.uid()
    order by (status = 'pending') desc, created_at desc, id desc limit 1;
    if not found then return null; end if;
    return jsonb_build_object('id', ticket.id, 'status', ticket.status, 'created_at', ticket.created_at);
  end if;

  if p_operation = 'queue' then
    return (
      select coalesce(jsonb_agg(jsonb_build_object('id', entry.id, 'name', entry.name,
        'created_at', entry.created_at) order by entry.created_at, entry.id), '[]'::jsonb)
      from (
        select request.id, member.name, request.created_at
        from app_private.account_withdrawal_requests request
        join public.members member on member.id = request.member_id and member.auth_user_id = request.account_id
        where request.status = 'pending' and member.status in ('active', 'care') and member.id <> actor.id
          and (actor.role = 'owner' or member.role not in ('owner', 'admin'))
          and not exists (select 1 from public.deleted_auth_users blocked where blocked.auth_user_id = request.account_id)
        order by request.created_at, request.id limit 100
      ) entry
    );
  end if;

  if p_operation = 'request' then
    insert into app_private.account_withdrawal_requests (member_id, account_id)
    values (actor.id, auth.uid())
    on conflict (member_id) where status = 'pending' do nothing
    returning * into ticket;
    if not found then return null; end if;
  elsif p_operation = 'cancel' then
    update app_private.account_withdrawal_requests
    set status = 'cancelled', resolved_at = now()
    where id = p_request_id and member_id = actor.id and account_id = auth.uid() and status = 'pending'
    returning * into ticket;
    if not found then raise exception 'stale_request' using errcode = '40001'; end if;
  else
    select * into ticket from app_private.account_withdrawal_requests where id = p_request_id and status = 'pending';
    if not found then raise exception 'stale_request' using errcode = '40001'; end if;
    select * into target from public.members where id = ticket.member_id
      and auth_user_id = ticket.account_id and status in ('active', 'care') for update;
    if not found or exists (select 1 from public.deleted_auth_users where auth_user_id = ticket.account_id) then
      raise exception 'stale_request' using errcode = '40001';
    end if;
    if actor.id = target.id or (actor.role <> 'owner' and target.role in ('owner', 'admin')) then
      raise exception 'access_denied' using errcode = '42501';
    end if;

    update app_private.account_withdrawal_requests
    set status = case when p_operation = 'approve' then 'approved' else 'declined' end, resolved_at = now()
    where id = ticket.id and status = 'pending' returning * into ticket;
    if not found then raise exception 'stale_request' using errcode = '40001'; end if;
    if p_operation = 'approve' then
      update public.members set status = 'inactive', updated_at = now() where id = target.id;
    end if;
  end if;

  perform public.record_audit_log('member.withdrawal.' || p_operation, 'members', ticket.member_id,
    case when p_operation = 'approve' then jsonb_build_object('member_status', target.status) end,
    jsonb_build_object('request_status', ticket.status) ||
      case when p_operation = 'approve' then jsonb_build_object('member_status', 'inactive') else '{}'::jsonb end,
    jsonb_build_object('request_id', ticket.id));
  return null;
end;
$$;
revoke all on function public.account_withdrawal(text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.account_withdrawal(text, uuid) to authenticated;

-- 103: fresh installs already have the link indexes and 044/061/062 functions above.
create index if not exists attendance_records_excuse_period_idx
  on public.attendance_records(excuse_start_date, excuse_end_date) where status = 'excused';
create index if not exists care_followups_created_at_idx on public.care_followups(created_at desc);
create index if not exists attendance_events_date_title_idx on public.attendance_events(event_date, title);
create index if not exists attendance_records_status_idx on public.attendance_records(status);
create index if not exists deleted_auth_users_restore_requested_at_idx
  on public.deleted_auth_users(restore_requested_at desc) where restore_requested_at is not null;

-- Preserve any customized field definition (including its sensitivity).
insert into public.member_custom_field_definitions (key, label, field_type, is_sensitive)
values ('community_leader_role', '공동체 리더 구분', 'text', false)
on conflict (key) do nothing;

create index if not exists members_community_leader_role_idx
  on public.members ((custom_fields ->> 'community_leader_role'))
  where custom_fields ? 'community_leader_role';

-- Supabase default grants can survive a revoke from PUBLIC.
revoke execute on function public.claim_prayer_source_search() from anon;
revoke execute on function public.save_prayer_meeting(uuid, integer, date, jsonb) from public, anon;
revoke execute on function public.save_prayer_template(uuid, integer, text, jsonb) from public, anon;

-- Keep application snapshots on the private, revision-checked note. No backfill.
alter table app_private.sermon_notes
  add column if not exists applications jsonb not null default '[]'::jsonb;
alter table app_private.sermon_notes
  drop constraint sermon_notes_body_check,
  add constraint sermon_notes_body_check check (
    length(body) <= 10000 and (length(body) > 0 or jsonb_array_length(applications) > 0)
    and (not prayer or applications = '[]'::jsonb)
  );

create or replace function public.my_sermon_notes(expected_account uuid, expected_member uuid, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account,expected_member);
  latest public.bulletin;
  n app_private.sermon_notes;
  eid uuid := (args->>'edition')::uuid;
  rev uuid := (args->>'revision')::uuid;
  term text := left(trim(coalesce(args->>'query','')),150);
  note_title text;
  meeting public.prayer_meetings;
  history_kind text := 'all';
  month_start date;
  items jsonb;
  answer_text text;
begin
  if op='filtered_archive' then
    history_kind := coalesce(args->>'kind','all');
    if history_kind not in ('all','reflection','sermon') then
      raise exception 'invalid note history filter' using errcode='22023';
    end if;
    month_start := app_private.space_history_month(args->>'month');
  end if;
  if op in ('recent','archive','filtered_archive') then
    return coalesce((select jsonb_agg(r order by r.date desc,r.edition) from (
      select edition,event_date as date,title,prayer,
        case when op<>'recent' then left(coalesce(nullif(btrim(body),''),
          (select a->>'answer' from jsonb_array_elements(applications) a where btrim(a->>'answer')<>'' limit 1)),95) end as excerpt
      from app_private.sermon_notes where member=me.id and account=auth.uid()
        and (history_kind='all' or prayer=(history_kind='reflection'))
        and (month_start is null or (event_date >= month_start and event_date < month_start + interval '1 month'))
        and (op='recent' or term='' or strpos(lower(title),lower(term))>0 or strpos(lower(body),lower(term))>0
          or exists(select from jsonb_array_elements(applications) a
            where strpos(lower(a->>'answer'),lower(term))>0))
      order by event_date desc,edition limit case when op='recent' then 3 else 12 end
      offset case when op<>'recent' then greatest(0,(args->>'offset')::integer) else 0 end
    ) r),'[]');
  end if;
  select * into latest from public.bulletin where published order by event_date desc limit 1;
  if not exists(select from jsonb_array_elements(latest.content->'sections') s
    where s->>'title'='말씀노트' and s->>'visible'='true') then latest.edition_id := null; end if;
  if op='reflection' or (op='save' and args->'prayer'='true'::jsonb) then
    select * into meeting from public.prayer_meetings where id=eid;
    if op='reflection' and meeting.id is null then return null; end if;
  end if;
  if op='current' then
    if latest.event_date is distinct from (args->>'date')::date or latest.edition_id is null then return null; end if;
    eid := latest.edition_id;
  end if;
  if op in ('save','delete') then
    -- Serialize create as well as update. A deleted note's revision can never match a new one.
    perform pg_advisory_xact_lock(hashtextextended(me.id::text||eid::text,0));
  end if;
  select * into n from app_private.sermon_notes where account=auth.uid() and member=me.id and edition=eid;
  if op in ('delete','save') and rev is distinct from n.revision then return '{"error":"conflict"}'; end if;
  if op='delete' and n.revision is not null then
    delete from app_private.sermon_notes where account=auth.uid() and member=me.id and edition=eid;
    return '{"ok":true}';
  elsif op='save' then
    -- Older clients omit applications: editing the memo must preserve existing answers.
    items := coalesce(args->'applications',n.applications,'[]'::jsonb);
    if jsonb_typeof(args->'body') is distinct from 'string' or length(args->>'body') > 10000
      or jsonb_typeof(items) <> 'array' or octet_length(items::text) > 125000 then return null; end if;
    if jsonb_array_length(items) > 100 or
      (items <> '[]'::jsonb and (n.prayer or args->'prayer'='true'::jsonb)) then return null; end if;
    if exists(select from jsonb_array_elements(items) a where
      jsonb_typeof(a) <> 'object' or jsonb_typeof(a->'question') is distinct from 'string'
      or length(btrim(a->>'question')) not between 1 and 10000
      or jsonb_typeof(a->'answer') is distinct from 'string'
      or (a ? 'en' and jsonb_typeof(a->'en') <> 'string')
      or (a - 'question' - 'en' - 'answer') <> '{}') then return null; end if;
    select coalesce(string_agg(a->>'answer',''),'') into answer_text from jsonb_array_elements(items) a;
    if length(answer_text)>10000 or ((args->>'body')||answer_text) !~ '[^[:space:]]' then return null; end if;
    if n.revision is null then
      if args->'prayer'='true'::jsonb then
        if meeting.id is null then return null; end if;
        select nullif(trim(split_part(entry->>'detail', E'\n', 1)), '') into note_title
          from jsonb_array_elements(meeting.entries) entry where entry->>'title'='묵상/나눔' limit 1;
        insert into app_private.sermon_notes(account,member,edition,event_date,title,body,prayer)
          values(auth.uid(),me.id,eid,meeting.event_date,coalesce(note_title,'묵상노트'),args->>'body',true) returning * into n;
      else
        if eid is null or eid is distinct from latest.edition_id then return null; end if;
        select nullif(trim(r->>'body'),'') into note_title
          from jsonb_array_elements(latest.content->'sections') s,
            lateral jsonb_array_elements(s->'rows') r
          where s->>'title'='예배 순서' and s->>'visible'='true' and r->>'title'='말씀' limit 1;
        insert into app_private.sermon_notes(account,member,edition,event_date,title,body,applications)
          values(auth.uid(),me.id,eid,latest.event_date,coalesce(note_title,latest.title),args->>'body',items) returning * into n;
      end if;
    else
      update app_private.sermon_notes set body=args->>'body',applications=items,revision=gen_random_uuid(),updated_at=now()
        where account=auth.uid() and member=me.id and edition=eid returning * into n;
    end if;
    return jsonb_build_object('revision',n.revision);
  elsif op in ('current','reflection') or (op='note' and n.revision is not null) then
    return jsonb_build_object('edition',eid,'date',coalesce(n.event_date,meeting.event_date,latest.event_date),
      'prayer',coalesce(n.prayer,op='reflection'),
      'title',n.title,'applications',coalesce(n.applications,'[]'::jsonb),'body',coalesce(n.body,''),'revision',n.revision,
      'current',case when n.prayer or op='reflection' then exists(select from public.prayer_meetings where id=eid)
        else coalesce(latest.edition_id=eid,false) end);
  end if;
  return null;
end; $$;

-- The signed-in home only receives this month's names and birthday days.
create or replace function public.get_dashboard_birthdays()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  current_month integer := extract(month from now() at time zone 'America/Los_Angeles');
  birthdays jsonb;
begin
  if auth.uid() is null or public.is_registered_member() is not true
    or exists (select from public.deleted_auth_users d where d.auth_user_id = auth.uid()) then
    raise exception 'dashboard_birthdays_forbidden' using errcode = '42501';
  end if;

  select jsonb_agg(
    jsonb_build_object('name', m.name, 'day', split_part(b.birthdate, '-', 3)::integer)
    order by split_part(b.birthdate, '-', 3)::integer, m.name, m.id
  ) into birthdays
  from public.members m
  cross join lateral (values (btrim(m.custom_fields->>'birthdate'))) b(birthdate)
  where m.status in ('active', 'care')
    and coalesce(m.email, '') not ilike '%@merged.local'
    and not (coalesce(m.custom_fields, '{}'::jsonb) @> '{"test_account":true}')
    and not exists (select from public.deleted_auth_users d where d.auth_user_id = m.auth_user_id)
    and lpad(split_part(b.birthdate, '-', 2), 2, '0') = lpad(current_month::text, 2, '0')
    and b.birthdate ~ '^[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}$'
    and pg_input_is_valid(b.birthdate, 'date');

  return jsonb_build_object('month', current_month, 'members', coalesce(birthdays, '[]'::jsonb));
end;
$$;
revoke all on function public.get_dashboard_birthdays() from public, anon, authenticated, service_role;
grant execute on function public.get_dashboard_birthdays() to authenticated;

-- In-app only. No message bodies, member names or free-form destinations are stored.
create table app_private.inbox_events (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null,
  kind text not null check (kind in ('bulletin','prayer','worshipDuty','prayerDuty')),
  member_id uuid references public.members(id) on delete cascade,
  account_id uuid references auth.users(id) on delete cascade,
  important boolean not null default false,
  version int not null,
  occurred_at timestamptz not null default now(),
  check ((member_id is null and account_id is null and kind in ('bulletin','prayer'))
    or (member_id is not null and account_id is not null and kind in ('worshipDuty','prayerDuty'))),
  unique nulls not distinct(source_id,kind,account_id)
);
create index inbox_events_recent on app_private.inbox_events(occurred_at);
create table app_private.inbox_reads (
  account_id uuid not null references auth.users(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  event_key text not null, occurred_at timestamptz not null,
  primary key(account_id,member_id,event_key)
);
create index inbox_reads_expiry on app_private.inbox_reads(occurred_at);
create table app_private.inbox_preferences (
  account_id uuid not null references auth.users(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  muted text[] not null default '{}',
  primary key(account_id,member_id)
);
alter table app_private.inbox_events enable row level security;
alter table app_private.inbox_reads enable row level security;
alter table app_private.inbox_preferences enable row level security;
revoke all on app_private.inbox_events, app_private.inbox_reads, app_private.inbox_preferences
  from public, anon, authenticated, service_role;

create function app_private.capture_publication() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  is_sheet boolean := tg_table_name = 'bulletin';
  source uuid;
  topic text;
  duty text;
  first_publish boolean := tg_op = 'INSERT';
  names text[];
  recipients uuid[];
begin
  if is_sheet then
    if not new.published then return new; end if;
    if tg_op = 'UPDATE' then
      first_publish := not old.published;
      if old.published and old.content is not distinct from new.content then return new; end if;
    end if;
    if exists (select from public.bulletin where published and event_date > new.event_date) then return new; end if;
    source := new.edition_id; topic := 'bulletin'; duty := 'worshipDuty';
    select array_agg(r->>'person') into names
    from jsonb_array_elements(new.content->'sections') s
    cross join lateral jsonb_array_elements(s->'rows') r
    where s->>'visible'='true' and s->>'title'='예배 순서'
      and regexp_replace(r->>'title','[[:space:]]','','g') in ('기도','대표기도','환영및광고','예배후광고','말씀','성경봉독','인도','축도');
  else
    source := new.id; topic := 'prayer'; duty := 'prayerDuty';
    if exists (select from public.prayer_meetings where event_date > new.event_date) then
      delete from app_private.inbox_events where source_id=source and kind=duty;
      return new;
    end if;
    select array_agg(regexp_replace(btrim(line),'^((시작|릴레이|통성|마무리|대표|오프닝) ?)?기도[[:space:]]*[-:：][[:space:]]*',''))
    into names from jsonb_array_elements(new.entries) e
    cross join lateral regexp_split_to_table(e->>'detail', E'\n') line
    where e->>'title'='기도';
  end if;
  -- Ignore backfills. Edits do not change the broadcast's identity or read status.
  if first_publish and new.event_date >= (now() at time zone 'America/Los_Angeles')::date then
    insert into app_private.inbox_events(source_id,kind,version) values(source,topic,new.version)
      on conflict do nothing;
  end if;
  -- Only an unambiguous full name on a visible order may identify an assignment.
  with matched as (
    select m.id, m.auth_user_id, count(*) over(partition by btrim(m.name)) as matches
    from public.members m where m.status in ('active','care')
      and btrim(m.name) in (select regexp_replace(btrim(n),'[[:space:]]+(형제|자매|목사|장로|집사|간사|순장|팀장)님?$','') from unnest(names) n)
      and btrim(m.name) not in ('','다 함께','다같이','인도자','미정')
      and new.event_date >= (now() at time zone 'America/Los_Angeles')::date
  )
  select coalesce(array_agg(auth_user_id),'{}') into recipients from matched
    where matches=1 and auth_user_id is not null;
  delete from app_private.inbox_events e where e.source_id=source and e.kind=duty
    and not exists (select from public.members m where m.id=e.member_id and m.auth_user_id=e.account_id and m.auth_user_id=any(recipients));
  insert into app_private.inbox_events(source_id,kind,member_id,account_id,version)
    select source,duty,m.id,m.auth_user_id,new.version from public.members m
    where m.auth_user_id=any(recipients) on conflict do nothing;

  -- Physical pruning piggybacks on publishing; the read boundary is always exactly 30 days.
  delete from app_private.inbox_events where occurred_at <= now()-interval '30 days';
  delete from app_private.inbox_reads where occurred_at <= now()-interval '30 days';
  return new;
end $$;
revoke all on function app_private.capture_publication() from public, anon, authenticated, service_role;
create trigger inbox_bulletin after insert or update of published,content on public.bulletin
  for each row execute function app_private.capture_publication();
create trigger inbox_prayer after insert or update of entries,event_date on public.prayer_meetings
  for each row execute function app_private.capture_publication();

-- Re-alert only for an administrator-confirmed, current, saved revision.
create function public.announce_important_change(p_kind text,p_date date,p_version int)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  source uuid;
  resource text;
begin
  if auth.uid() is null or public.is_registered_member() is not true
    or coalesce(public.current_member_role() in ('owner','admin'),false) is not true
    or exists(select from public.deleted_auth_users where auth_user_id=auth.uid()) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_kind='bulletin' then
    resource := 'bulletin';
    select edition_id into source from public.bulletin where published and event_date=p_date
      and version=p_version and (draft_content is null or draft_content=content)
      and (draft_title is null or draft_title=title)
      and event_date=(select max(event_date) from public.bulletin where published) for update;
  elsif p_kind='prayer' then
    resource := 'prayer_meetings';
    select id into source from public.prayer_meetings where event_date=p_date and version=p_version
      and event_date=(select max(event_date) from public.prayer_meetings) for update;
  end if;
  if source is null or p_version<2 or p_date < (now() at time zone 'America/Los_Angeles')::date then return false; end if;
  insert into app_private.inbox_events as e(source_id,kind,version,important)
    values(source,p_kind,p_version,true)
    on conflict(source_id,kind,account_id) do update
    set id=gen_random_uuid(),important=true,version=excluded.version,occurred_at=now()
    where e.version < excluded.version;
  if not found then return false; end if;
  perform public.record_audit_log('notification.important',resource,source,null,null,
    jsonb_build_object('version',p_version,'date',p_date));
  return true;
end $$;
revoke all on function public.announce_important_change(text,date,int) from public,anon,authenticated,service_role;
grant execute on function public.announce_important_change(text,date,int) to authenticated;

-- Re-evaluate authorization on every read, never copy request details into the inbox.
create function public.member_inbox(p_read text[] default '{}',p_muted text[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  account uuid := auth.uid();
  actor uuid;
  actor_role public.member_role;
  manager boolean;
  muted_topics text[];
  result jsonb;
begin
  select m.id,m.role into actor,actor_role from public.members m
    where m.auth_user_id=account and m.status in ('active','care')
    and not exists(select from public.deleted_auth_users where auth_user_id=account);
  if actor is null then raise exception 'forbidden' using errcode='42501'; end if;
  manager := actor_role in ('owner','admin');
  if p_muted is not null then
    if cardinality(p_muted)>5 or not (p_muted <@ array['bulletin','prayer','duty','access','admin']) then
      raise exception 'invalid topics';
    end if;
    insert into app_private.inbox_preferences(account_id,member_id,muted) values(account,actor,p_muted)
      on conflict(account_id,member_id) do update set muted=excluded.muted;
  end if;
  select muted into muted_topics from app_private.inbox_preferences where account_id=account and member_id=actor;
  muted_topics := coalesce(muted_topics,'{}');
  with events as (
    select e.id::text as key, e.kind, e.occurred_at as at_time,e.important,
      coalesce(b.event_date,p.event_date) as event_date,p.id as prayer_id,
      case when e.member_id is null then e.kind else 'duty' end as topic
    from app_private.inbox_events e
    left join public.bulletin b on e.kind in ('bulletin','worshipDuty') and b.edition_id=e.source_id and b.published
      and b.event_date=(select max(event_date) from public.bulletin where published)
    left join public.prayer_meetings p on e.kind in ('prayer','prayerDuty') and p.id=e.source_id
    where (b.edition_id is not null or p.id is not null)
      and (e.account_id is null or (e.member_id=actor and e.account_id=account))
    union all
    select 'role:'||r.id,r.status,r.resolved_at,false,null,null,'access' from public.permission_requests r
      where r.member_id=actor and r.requester_id=account and r.status in ('approved','rejected')
    union all
    select 'access:'||i.id||':'||i.status,i.status,i.updated_at,false,null,null,'access' from public.individual_permissions i
      where i.member_id=actor and i.account_id=account and i.status in ('granted','rejected','revoked')
    union all
    select 'request:'||r.id,'request',r.created_at,false,null,null,'admin' from public.permission_requests r
      where manager and r.member_id<>actor and r.status='pending' and (actor_role='owner' or (r.previous_role<>'owner' and r.requested_role<>'owner'))
    union all
    select 'grant:'||i.id,'request',i.created_at,false,null,null,'admin' from public.individual_permissions i
      join public.members m on m.id=i.member_id and m.auth_user_id=i.account_id
      where manager and i.member_id<>actor and i.status='pending' and (actor_role='owner' or m.role<>'owner')
    union all
    select 'link:'||l.id,'link',l.created_at,false,null,null,'admin' from public.member_link_requests l
      join public.members m on m.id=l.requester_member_id
      where manager and l.status='pending' and m.status='new' and m.name<>'알 수 없음'
    union all
    select 'feedback:'||f.id,'feedback',f.created_at,false,null,null,'admin' from public.admin_feedback_messages f
      where manager and f.status in ('open','reviewing')
  ), visible as materialized (
    select * from events where at_time > now()-interval '30 days' and not (topic=any(muted_topics))
  ), marked as (
    insert into app_private.inbox_reads(account_id,member_id,event_key,occurred_at)
      select account,actor,key,at_time from visible where key=any(p_read)
      on conflict do nothing returning event_key
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',v.key,'kind',v.kind,'important',v.important,'at',v.at_time,'date',v.event_date,'prayerId',v.prayer_id,
    'read',r.event_key is not null or k.event_key is not null
  ) order by v.at_time desc,v.key),'[]'::jsonb) into result from visible v
  left join app_private.inbox_reads r on r.account_id=account and r.member_id=actor and r.event_key=v.key
  left join marked k on k.event_key=v.key;
  return jsonb_build_object('items',result,'muted',muted_topics,'manager',manager);
end $$;
revoke all on function public.member_inbox(text[],text[]) from public,anon,authenticated,service_role;
grant execute on function public.member_inbox(text[],text[]) to authenticated;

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

-- Keep 106 available to older clients: they cannot render the new event kinds.
alter table app_private.inbox_preferences add column ministry_muted text[] not null default '{}';

-- Only new arrivals. A move replaces the old assignment, not the member's profile.
create table app_private.inbox_arrivals (
  id uuid primary key default gen_random_uuid(),
  member_id uuid unique references public.members(id) on delete cascade,
  group_id uuid references public.groups(id) on delete cascade,
  applicant_id uuid unique references public.new_family_applicants(id) on delete cascade,
  occurred_at timestamptz not null default now(),
  check ((member_id is not null and group_id is not null and applicant_id is null)
    or (member_id is null and group_id is null and applicant_id is not null))
);
create index inbox_arrivals_recent on app_private.inbox_arrivals(occurred_at);
alter table app_private.inbox_arrivals enable row level security;
revoke all on app_private.inbox_arrivals from public,anon,authenticated,service_role;

create function app_private.capture_ministry_arrival() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='members' then
    if tg_op='UPDATE' and old.group_id is not distinct from new.group_id then return new; end if;
    delete from app_private.inbox_arrivals where member_id=new.id;
    if new.group_id is not null and new.status in ('active','care','new') then
      insert into app_private.inbox_arrivals(member_id,group_id) values(new.id,new.group_id);
    end if;
  elsif new.status='new' then
    insert into app_private.inbox_arrivals(applicant_id) values(new.id);
  end if;
  delete from app_private.inbox_arrivals where occurred_at<=now()-interval '30 days';
  return new;
end $$;
revoke all on function app_private.capture_ministry_arrival() from public,anon,authenticated,service_role;
create trigger inbox_group_arrival after insert or update of group_id on public.members
  for each row execute function app_private.capture_ministry_arrival();
create trigger inbox_new_family after insert on public.new_family_applicants
  for each row execute function app_private.capture_ministry_arrival();

-- No caller-supplied identity, team or permission. Team labels can narrow, never grant access.
create function public.member_inbox_v2(p_read text[] default '{}', p_muted text[] default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  account uuid := auth.uid();
  actor uuid;
  actor_role public.member_role;
  actor_group uuid;
  full_name text;
  teams jsonb;
  capabilities text[];
  manager boolean;
  can_edit boolean;
  can_prepare boolean;
  can_import boolean;
  operations boolean;
  group_lead boolean;
  welcome boolean;
  seattle date := (now() at time zone 'America/Los_Angeles')::date;
  week_day date := seattle + (7-extract(isodow from seattle)::int);
  extra_topics text[] := array['group','family','worship','system'];
  available text[];
  muted_extra text[];
  base jsonb;
  items jsonb;
begin
  if p_muted is not null and (cardinality(p_muted)>9 or
     not (p_muted <@ (array['bulletin','prayer','duty','access','admin'] || extra_topics))) then
    raise exception 'invalid topics';
  end if;
  -- 106 validates registration, including deleted accounts, before any reads or writes.
  base := public.member_inbox(p_read,case when p_muted is not null then
    array(select k from unnest(p_muted) k where not k=any(extra_topics)) end);
  select m.id,m.role,m.group_id,btrim(m.name),
    coalesce(m.custom_fields->'ministries','[]'::jsonb) ||
    jsonb_build_array(m.custom_fields->>'ministry_1',m.custom_fields->>'ministry_2')
    into strict actor,actor_role,actor_group,full_name,teams
    from public.members m where m.auth_user_id=account and m.status in ('active','care');

  capabilities := public.my_individual_permissions();
  manager := actor_role in ('owner','admin');
  can_edit := manager or 'ministryLead'=any(capabilities);
  can_prepare := can_edit or actor_role='leader' or capabilities && array['sermons','bulletin','publish','sheetSync'];
  can_import := can_edit and (manager or 'sheetSync'=any(capabilities));
  operations := manager or capabilities && array['bulletin','publish','sheetSync']
    or teams ?| array['예배운영팀','예배 진행팀'];
  welcome := manager or actor_role='welcome' or 'newFamily'=any(capabilities);
  group_lead := (actor_role='assistant' and actor_group is not null) or
    (actor_role in ('owner','admin','leader','staff') and exists(select from public.groups where leader_member_id=actor));
  available := array_remove(array[case when group_lead then 'group' end, case when welcome then 'family' end,
    case when can_prepare then 'worship' end,case when actor_role='owner' then 'system' end],null);
  if p_muted is not null then
    update app_private.inbox_preferences set ministry_muted=array(select k from unnest(p_muted) k where k=any(extra_topics))
      where account_id=account and member_id=actor;
  end if;
  select ministry_muted into muted_extra from app_private.inbox_preferences where account_id=account and member_id=actor;
  muted_extra := coalesce(muted_extra,'{}');

  with assignments as materialized (
    select step,state,updated_at,basis,
      case when btrim(assignee)='' then null else
        regexp_replace(btrim(assignee),'[[:space:]]+(형제|자매|목사|장로|집사|간사|순장|팀장)님?$','')=full_name
        and full_name not in ('','미정','다 함께','다같이','사회자')
        and not exists(select from public.members where status in ('active','care') and id<>actor and btrim(name)=full_name)
      end as mine
    from app_private.worship_tasks where can_prepare and sunday=week_day
  ), materials as materialized (
    select snapshot,checked_at from app_private.worship_materials
    where can_prepare and sunday=week_day
  ), confirmed as (
    select a.updated_at from assignments a cross join materials m where a.step='ads'
      and a.state='done' and a.basis=m.snapshot->>'digest' and not (m.snapshot ?| array['sheetError','sheetPending'])
  ), events(topic,kind,event_key,at_time,event_date) as (
    select 'group','groupArrival','group:'||a.id,a.occurred_at,null::date
    from app_private.inbox_arrivals a join public.groups g on g.id=a.group_id
    join public.members m on m.id=a.member_id and m.group_id=a.group_id
    where group_lead and m.id<>actor and m.status in ('active','care','new')
      and m.custom_fields->>'test_account' is distinct from 'true' and m.name<>'알 수 없음'
      and coalesce(btrim(m.email),'') not ilike '%@merged.local' and g.name not like '%공동체 리더%'
      and ((actor_role='assistant' and actor_group=a.group_id) or (actor_role<>'assistant' and g.leader_member_id=actor))
    union all
    select 'family','familyArrival','family:'||a.id,a.occurred_at,null
    from app_private.inbox_arrivals a join public.new_family_applicants f on f.id=a.applicant_id
    where welcome and f.status='new' and f.converted_member_id is null
    union all
    select 'worship','sermonReady','sermon:'||week_day,max(s.updated_at),week_day
    from public.sermon_materials s where can_prepare and s.state='ready' and s.data->>'date'=week_day::text
      and (operations or exists(select from assignments where mine and step in ('sermonSlides','bulletin')))
    having count(*)>0
    union all
    select 'worship','musicNeeded','music:'||week_day,m.checked_at,week_day from materials m
    left join assignments t on t.step='music'
    where not (m.snapshot ?| array['docsError','tab']) and t.state is distinct from 'done'
      and coalesce(t.mine,teams ? '찬양팀')
    union all
    select 'worship','adsReady','ads:'||week_day,c.updated_at,week_day from confirmed c
    where (operations or exists(select from assignments where mine and step in ('adSlides','bulletin','script')))
      and not exists(select from assignments where step='script' and mine and state<>'done' and can_import)
    union all
    select 'worship','scriptReady','script:'||week_day,greatest(c.updated_at,t.updated_at),week_day
    from confirmed c join assignments t on t.step='script' and t.mine
    where can_import and t.state<>'done'
    union all
    select 'system','sourceError','source:'||week_day,m.checked_at,week_day from materials m
    where actor_role='owner' and m.snapshot ?| array['docsError','driveError','sheetError']
    union all
    select 'system','prayerFailed','prayerFail:'||seattle,max(updated_at),null
    from public.prayer_generation_requests where actor_role='owner' and status='failed'
      and updated_at >= (seattle::timestamp at time zone 'America/Los_Angeles') having count(*)>0
    union all
    select 'system','bulletinFailed','bulletinFail:'||seattle,max(updated_at),null
    from public.bulletin_generation_runs where actor_role='owner' and state='failed'
      and updated_at >= (seattle::timestamp at time zone 'America/Los_Angeles') having count(*)>0
    union all
    select 'system','prayerUsage','usage:'||to_char(seattle,'YYYY-MM'),max(u.created_at),null
    from public.prayer_api_usage u join public.prayer_generation_requests r on r.id=u.request_id
    where actor_role='owner' and r.created_at>=now()-interval '30 days' having sum(u.estimated_usd)>=5
  ), visible as materialized (
    select * from events where at_time>now()-interval '30 days' and topic=any(available) and not topic=any(muted_extra)
  ), marked as (
    insert into app_private.inbox_reads(account_id,member_id,event_key,occurred_at)
      select account,actor,event_key,at_time from visible where event_key=any(p_read)
      on conflict do nothing returning event_key
  ), combined as (
    select item from jsonb_array_elements(base->'items') item
    union all
    select jsonb_build_object('id',v.event_key,'kind',v.kind,'at',v.at_time,'date',v.event_date,
      'important',false,'prayerId',null,'read',r.event_key is not null or k.event_key is not null)
    from visible v left join app_private.inbox_reads r
      on r.account_id=account and r.member_id=actor and r.event_key=v.event_key
    left join marked k on k.event_key=v.event_key
  )
  select coalesce(jsonb_agg(item order by (item->>'at')::timestamptz desc,item->>'id'),'[]'::jsonb)
    into items from combined;
  return base || jsonb_build_object('items',items,'available',available,'muted',(base->'muted')||to_jsonb(muted_extra));
end $$;
revoke all on function public.member_inbox_v2(text[],text[]) from public,anon,authenticated,service_role;
grant execute on function public.member_inbox_v2(text[],text[]) to authenticated;


-- 109_worship_team_assignments.sql
-- Legacy ministry labels could be edited in profiles. Only explicitly confirmed
-- assignments authorize the new read-only team workspaces.
create table app_private.worship_team_assignments (
  member_id uuid not null references public.members(id) on delete cascade,
  team text not null check (team in ('music','service','welcome','groups','admin')),
  primary key (member_id, team)
);
alter table app_private.worship_team_assignments enable row level security;
revoke all on app_private.worship_team_assignments from public, anon, authenticated, service_role;

create function app_private.worship_assignment_actor()
returns public.members language sql stable security definer set search_path='' as $$
  select m from public.members m where m.auth_user_id=auth.uid() and m.status in ('active','care')
    and not exists (select from public.deleted_auth_users d where d.auth_user_id=auth.uid());
$$;
revoke all on function app_private.worship_assignment_actor() from public, anon, authenticated, service_role;

create function public.worship_team_assignments(p_member uuid default null)
returns text[] language plpgsql stable security definer set search_path='' as $$
declare actor public.members := app_private.worship_assignment_actor();
begin
  if actor.id is null or (p_member is not null and p_member<>actor.id and actor.role not in ('owner','admin')) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return array(select a.team from app_private.worship_team_assignments a
    where a.member_id=coalesce(p_member,actor.id) order by a.team);
end $$;
revoke all on function public.worship_team_assignments(uuid) from public, anon, authenticated, service_role;
grant execute on function public.worship_team_assignments(uuid) to authenticated;

create function public.set_worship_team_assignments(p_member uuid,p_teams text[],p_expected text[])
returns void language plpgsql security definer set search_path='' as $$
declare
  actor public.members := app_private.worship_assignment_actor();
  target public.members;
  previous text[];
  requested text[];
  legacy text[];
  labels text[];
  fields jsonb;
begin
  if actor.id is null or actor.role not in ('owner','admin') then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_teams is null or p_expected is null or cardinality(p_teams)>5 or cardinality(p_expected)>5
    or exists (select from unnest(p_teams || p_expected) t(team)
      where t.team is null or t.team not in ('music','service','welcome','groups','admin')) then
    raise exception 'invalid';
  end if;
  select * into target from public.members where id=p_member for update;
  if not found or (target.role='owner' and actor.role<>'owner') then
    raise exception 'forbidden' using errcode='42501';
  end if;
  requested:=array(select distinct t.team from unnest(p_teams) t(team) order by t.team);
  if cardinality(requested)>0 and (target.status not in ('active','care')
    or exists(select from public.deleted_auth_users d where d.auth_user_id=target.auth_user_id)) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  previous:=array(select a.team from app_private.worship_team_assignments a where a.member_id=p_member order by a.team);
  if previous is distinct from array(select distinct t.team from unnest(p_expected) t(team) order by t.team) then
    raise exception 'changed';
  end if;
  -- Keep historical custom labels while synchronizing the five supported teams.
  legacy:=array(select distinct btrim(entry) from unnest(
    case when jsonb_typeof(target.custom_fields->'ministries')='array'
      then array(select jsonb_array_elements_text(target.custom_fields->'ministries'))
      else array[target.custom_fields->>'ministries'] end
      || array[target.custom_fields->>'ministry_1',target.custom_fields->>'ministry_2']) as label(entry)
    where btrim(entry)<>'' and btrim(entry) not in ('찬양팀','예배운영팀','예배 진행팀','웰컴팀','순팀','행정팀')
    order by btrim(entry));
  labels:=array(select l.label from (values (1,'music','찬양팀'),(2,'service','예배운영팀'),(3,'welcome','웰컴팀'),
    (4,'groups','순팀'),(5,'admin','행정팀')) l(position,team,label) where l.team=any(requested) order by l.position) || legacy;
  fields:=case when jsonb_typeof(target.custom_fields)='object' then target.custom_fields else '{}'::jsonb end ||
    jsonb_build_object('ministries',labels,'ministry_1',labels[1],'ministry_2',labels[2]);
  if previous=requested and fields is not distinct from target.custom_fields then return; end if;

  delete from app_private.worship_team_assignments where member_id=p_member and not (team=any(requested));
  insert into app_private.worship_team_assignments(member_id,team)
    select p_member,t.team from unnest(requested) t(team) on conflict do nothing;
  if fields is distinct from target.custom_fields then
    update public.members set custom_fields=fields,updated_at=now() where id=p_member;
  end if;
  perform public.record_audit_log('worship.teams.assign','members',p_member,
    jsonb_build_object('teams',previous),jsonb_build_object('teams',requested),'{}'::jsonb);
end $$;
revoke all on function public.set_worship_team_assignments(uuid,text[],text[]) from public, anon, authenticated, service_role;
grant execute on function public.set_worship_team_assignments(uuid,text[],text[]) to authenticated;

create function app_private.guard_ministry_profile_fields()
returns trigger language plpgsql security definer set search_path='' as $$
declare previous jsonb;
begin
  previous:=case when tg_op='UPDATE' then old.custom_fields else '{}'::jsonb end;
  if (new.custom_fields->'ministries' is distinct from previous->'ministries'
    or new.custom_fields->'ministry_1' is distinct from previous->'ministry_1'
    or new.custom_fields->'ministry_2' is distinct from previous->'ministry_2')
    and auth.uid() is not null
    and not coalesce((app_private.worship_assignment_actor()).role in ('owner','admin'),false) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return new;
end $$;
revoke all on function app_private.guard_ministry_profile_fields() from public, anon, authenticated, service_role;
create trigger guard_ministry_profile_fields
before insert or update of custom_fields on public.members
for each row execute function app_private.guard_ministry_profile_fields();

create function app_private.worship_week_for_viewer(p_day date, p_step text default null,
  p_revision integer default null, p_state text default null,
  p_assignee text default '', p_note text default '', p_script text default null,
  p_materials jsonb default null, p_basis text default null, p_host jsonb default null,
  p_review uuid default null, p_history boolean default false, p_before integer default null,p_team text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.members;
  permissions text[] := coalesce(public.my_individual_permissions(),'{}');
  editor boolean;
  saved app_private.worship_tasks;
  src app_private.worship_materials;
  snapshot jsonb;
  local_day date := (now() at time zone 'America/Los_Angeles')::date;
  current_sunday date := local_day + (7-extract(isodow from local_day)::integer);
  next_open boolean;
  sermon text;
  sermon_ref text;
  sermon_info jsonb;
  import_allowed boolean;
  issue text;
  issue_ref text;
  refs jsonb;
  k text;
  team_steps text[];
  material_keys text[];
begin
  select * into actor from public.members where auth_user_id=auth.uid() and status in ('active','care')
    and not exists(select from public.deleted_auth_users where auth_user_id=auth.uid());
  if not found then raise exception 'forbidden' using errcode='42501'; end if;
  editor := actor.role in ('owner','admin') or 'ministryLead'=any(permissions);
  import_allowed := editor and (actor.role in ('owner','admin') or 'sheetSync'=any(permissions));
  if p_team is not null then
    if not exists (select from app_private.worship_team_assignments a where a.member_id=actor.id and a.team=p_team)
      or p_step is not null or p_materials is not null or p_history then
      raise exception 'forbidden' using errcode='42501';
    end if;
    editor:=false;
    import_allowed:=false;
    team_steps:=case p_team when 'music' then array['music'] when 'service' then array['sermonSlides','adSlides','bulletin']
      when 'admin' then array['ads'] else '{}'::text[] end;
    material_keys:=case p_team when 'music' then array['tab','docsError']
      when 'service' then array['folder','sermonZip','adsZip','driveError','digest','sheetPending']
      when 'admin' then array['digest','count','sheetId','sheetError','sheetIssue','sheetPending'] else '{}'::text[] end;
  elsif not editor and actor.role<>'leader' and not (permissions && array['sermons','bulletin','publish','sheetSync'])
    then raise exception 'forbidden' using errcode='42501';
  end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 then raise exception 'invalid_day'; end if;

  if (p_step is not null or p_materials is not null or p_history) and not editor then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_step is not null or p_materials is not null then
    perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  end if;
  -- Serialize the access decision with a simultaneous close or re-open.
  next_open := exists(select from app_private.worship_early_openings where sunday=current_sunday+7);
  if p_day>current_sunday and (p_day<>current_sunday+7 or not next_open) then
    raise exception 'week_locked';
  end if;
  if p_day<current_sunday and (p_step is not null or p_materials is not null) then
    raise exception 'week_read_only';
  end if;
  select * into src from app_private.worship_materials where sunday=p_day;
  if p_materials is not null then
    if p_step is not null or
       jsonb_typeof(p_materials)<>'object' or octet_length(p_materials::text)>1024 then raise exception 'invalid'; end if;
    if p_revision is distinct from coalesce(src.revision,0) then raise exception 'changed'; end if;
    for k in select jsonb_object_keys(p_materials) loop
      if not (case
        when k in ('docsError','driveError','sheetError') then p_materials->k='true'::jsonb
        when k='sheetId' then jsonb_typeof(p_materials->k)='number' and p_materials->>k ~ '^(0|[1-9][0-9]{0,9})$'
        when k='sheetIssue' then p_materials ? 'sheetError' and p_materials->>k in ('wrong_week','ambiguous_link','no_opening','layout')
        when k in ('tab','folder') then jsonb_typeof(p_materials->k)='string' and p_materials->>k ~ '^[a-zA-Z0-9_.-]{1,160}$'
        when k in ('sermonZip','adsZip','digest') then jsonb_typeof(p_materials->k)='string' and p_materials->>k ~ '^[a-f0-9]{64}$'
        when k='count' then jsonb_typeof(p_materials->k)='number' and p_materials->>k ~ '^([1-9]|[1-4][0-9]|50)$'
        else false end) then raise exception 'invalid'; end if;
    end loop;
    if p_day>current_sunday then
      -- The live announcement sheet cannot be attributed to another week.
      if p_materials ?| array['sheetError','sheetId','sheetIssue','digest','count'] then raise exception 'invalid'; end if;
      snapshot:=p_materials || '{"sheetPending":true}'::jsonb;
    else
      if not (p_materials ? 'sheetError' or p_materials ?& array['digest','count']) then raise exception 'invalid'; end if;
      snapshot:=p_materials;
    end if;
    -- Failed checks retain prior evidence, visibly flagged as unverified.
    if snapshot ? 'sheetError' then
      snapshot:=snapshot || jsonb_build_object('digest',src.snapshot->'digest','count',src.snapshot->'count',
        'sheetId',coalesce(snapshot->'sheetId',src.snapshot->'sheetId'));
    end if;
    if snapshot ? 'docsError' then snapshot:=snapshot || jsonb_build_object('tab',src.snapshot->'tab'); end if;
    if snapshot ? 'driveError' then
      snapshot:=snapshot || jsonb_build_object('folder',src.snapshot->'folder',
        'sermonZip',src.snapshot->'sermonZip','adsZip',src.snapshot->'adsZip');
    end if;
    insert into app_private.worship_materials(sunday,revision,snapshot)
      values(p_day,p_revision+1,jsonb_strip_nulls(snapshot))
      on conflict(sunday) do update set revision=excluded.revision,snapshot=excluded.snapshot,checked_at=now()
      returning * into src;
    perform public.record_audit_log('worship.sync','worship_materials',null,null,null,
      jsonb_build_object('sunday',p_day,'revision',src.revision));
  end if;
  snapshot:=src.snapshot;
  if p_team is null or p_team='service' then
    select state,id::text||':'||version,
      case when editor and (actor.role in ('owner','admin') or 'sermons'=any(permissions))
        then jsonb_build_object('title',data->>'title','passage',data->>'passage') end
      into sermon,sermon_ref,sermon_info
      from public.sermon_materials where data->>'date'=to_char(p_day,'YYYY-MM-DD')
      order by (state='ready') desc,updated_at desc,id limit 1;
    select case when published and (draft_content is null or
      (draft_content=content and draft_title is not distinct from title)) then 'published' else 'draft' end,
      version::text into issue,issue_ref from public.bulletin where event_date=p_day;
  end if;
  refs:=jsonb_strip_nulls(jsonb_build_object(
    'sermon',md5(sermon_ref),'music',snapshot->>'tab','ads',snapshot->>'digest',
    'script',md5(jsonb_build_array(p_day,sermon_ref,snapshot->>'digest')::text),
    'sermonSlides',md5(jsonb_build_array(sermon_ref,snapshot->>'sermonZip')::text),
    'adSlides',md5(jsonb_build_array(snapshot->>'digest',snapshot->>'adsZip')::text),
    'bulletin',md5(jsonb_build_array(sermon_ref,issue_ref,snapshot->>'tab',snapshot->>'digest')::text)));
  if p_step is not null then
    if p_state='done' and p_basis is distinct from refs->>p_step then raise exception 'changed'; end if;
    if p_state='done' and ((p_step='ads' and snapshot->>'digest' is null)
      or (p_day>current_sunday and p_step in ('ads','adSlides','script','bulletin'))) then
      raise exception 'check_ads';
    end if;
    if p_host is not null and (p_step<>'script' or jsonb_typeof(p_host)<>'object'
      or octet_length(p_host::text)>20000) then raise exception 'invalid'; end if;
    if p_state='done' and p_step in ('ads','adSlides','script','bulletin') and snapshot is not null and
      (snapshot ? 'sheetError' or (p_step<>'ads' and not exists (
        select from app_private.worship_tasks where sunday=p_day and step='ads' and state='done' and basis=snapshot->>'digest'
      ))) then raise exception 'check_ads'; end if;
    if p_step='script' and p_state='done' then
      if not import_allowed or p_day not between local_day and local_day+6 or snapshot->>'digest' is null
        or not exists (select from app_private.worship_tasks t where t.sunday=p_day and t.step='script'
          and t.revision=p_revision and t.state='review' and t.review_id=p_review and t.reviewer=auth.uid()
          and t.reviewed_at>now()-interval '60 seconds' and t.host=p_host and t.script=p_script
          and t.host->>'source'=refs->>'script' and t.script like '할렐루야!%')
        then raise exception 'review_required'; end if;
    end if;
    if p_revision=0 then
      insert into app_private.worship_tasks(sunday,step,state,assignee,note,updated_by,script,basis)
      values(p_day,p_step,p_state,trim(p_assignee),trim(p_note),actor.id,p_script,refs->>p_step)
      on conflict do nothing returning * into saved;
    else
      update app_private.worship_tasks set state=p_state,assignee=trim(p_assignee),note=trim(p_note),
        revision=revision+1,updated_at=now(),updated_by=actor.id,script=p_script,basis=refs->>p_step
      where sunday=p_day and step=p_step and revision=p_revision returning * into saved;
    end if;
    if not found then raise exception 'changed'; end if;
    if p_step='script' then
      update app_private.worship_tasks set host=p_host,review_id=null,reviewer=null,reviewed_at=null,
        published=case when p_state='done' then p_script else published end,
        published_basis=case when p_state='done' then refs->>'script' else published_basis end
        where sunday=p_day and step='script';
      insert into app_private.worship_script_versions(sunday,revision,state,script,host,edited_by,edited_at)
        values(p_day,saved.revision,p_state,p_script,p_host,actor.id,saved.updated_at);
    end if;
    perform public.record_audit_log('worship.update','worship_tasks',null,null,null,
      jsonb_build_object('sunday',p_day,'step',p_step,'state',saved.state,'revision',saved.revision));
  end if;
  return jsonb_build_object('day',p_day,'editor',editor and p_day>=current_sunday,
    'canManageOpening',p_team is null and actor.role in ('owner','admin'),'nextOpen',next_open,
    'canSermon',p_team is null and (actor.role in ('owner','admin') or 'sermons'=any(permissions)),
    'canBulletin',p_team is null and (actor.role in ('owner','admin') or permissions && array['bulletin','publish']),
    'canImport',import_allowed and p_day=current_sunday,'sermonInfo',sermon_info,
    'versions',case when p_history and editor then (select coalesce(jsonb_agg(jsonb_build_object(
      'revision',v.revision,'script',coalesce(v.script,''),'host',v.host,'state',v.state,
      'who',m.name,'at',v.edited_at) order by v.revision desc),'[]'::jsonb)
      from (select * from app_private.worship_script_versions where sunday=p_day
        and (p_before is null or revision<p_before) order by revision desc limit 10) v
      left join public.members m on m.id=v.edited_by) else '[]'::jsonb end,
    'sermon',case when p_team is null then sermon end,
    'bulletin',case when p_team is null or p_team='service' then issue end,
    'basis',case when p_team is null then refs else
      (select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) from jsonb_each(refs) where key=any(team_steps)) end,
    'materials',case when p_team is null or snapshot is null then snapshot else
      (select jsonb_object_agg(key,value) from jsonb_each(snapshot) where key=any(material_keys)) end,
    'advertisementsConfirmed',case when p_team in ('admin','service') then
      coalesce(not (snapshot ? 'sheetError') and exists(select from app_private.worship_tasks a
        where a.sunday=p_day and a.step='ads' and a.state='done' and a.basis=snapshot->>'digest'),false) end,
    'checked',src.checked_at,'sourceRevision',case when p_team is null then coalesce(src.revision,0) end,'tasks',coalesce((
    select jsonb_object_agg(t.step,jsonb_strip_nulls(jsonb_build_object('state',t.state,'assignee',t.assignee,'note',t.note,
      'revision',t.revision,'at',t.updated_at,'who',m.name,'basis',t.basis,
      'script',case when editor then t.script end,'host',case when editor then t.host end,
      'published',case when t.published_basis=refs->>'script' and not (snapshot ? 'sheetError')
        and exists(select from app_private.worship_tasks a where a.sunday=p_day and a.step='ads'
          and a.state='done' and a.basis=snapshot->>'digest') then t.published end)))
    from app_private.worship_tasks t left join public.members m on m.id=t.updated_by where t.sunday=p_day and (p_team is null or t.step=any(team_steps))
  ),'{}'::jsonb));
end $$;

revoke all on function app_private.worship_week_for_viewer(date,text,integer,text,text,text,text,jsonb,text,jsonb,uuid,boolean,integer,text) from public, anon, authenticated, service_role;

-- Preserve the existing API, including its argument defaults and write rules.
create or replace function public.worship_week(p_day date, p_step text default null,
  p_revision integer default null, p_state text default null,
  p_assignee text default '', p_note text default '', p_script text default null,
  p_materials jsonb default null, p_basis text default null, p_host jsonb default null,
  p_review uuid default null, p_history boolean default false, p_before integer default null)
returns jsonb language sql security definer set search_path='' as $$
  select app_private.worship_week_for_viewer(p_day,p_step,p_revision,p_state,p_assignee,p_note,
    p_script,p_materials,p_basis,p_host,p_review,p_history,p_before,null);
$$;
revoke all on function public.worship_week(date,text,integer,text,text,text,text,jsonb,text,jsonb,uuid,boolean,integer) from public, anon, authenticated, service_role;
grant execute on function public.worship_week(date,text,integer,text,text,text,text,jsonb,text,jsonb,uuid,boolean,integer) to authenticated;

create function public.worship_team_week(p_day date,p_team text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if p_team is null or p_team not in ('music','service','welcome','groups','admin') then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return app_private.worship_week_for_viewer(p_day,p_team=>p_team);
end $$;
revoke all on function public.worship_team_week(date,text) from public, anon, authenticated, service_role;
grant execute on function public.worship_team_week(date,text) to authenticated;

-- Private reconciliation history, independent of public and draft content.
create table app_private.bulletin_worship_sync (
  event_date date primary key references public.bulletin(event_date) on delete cascade,
  revision integer not null,
  entries jsonb not null
);
alter table app_private.bulletin_worship_sync enable row level security;
revoke all on app_private.bulletin_worship_sync from public,anon,authenticated,service_role;

create function app_private.bulletin_worship_source(p_day date)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object(
    'sermon', (
      select jsonb_build_object('id',s.id,'version',s.version,'title',s.data->>'title',
        'passage',s.data->>'passage','url',s.data->>'bibleUrl')
      from public.sermon_materials s
      where s.state='ready' and s.data->>'date'=to_char(p_day,'YYYY-MM-DD')
      order by s.updated_at desc,s.id limit 1
    ),
    'adsDigest', (
      select m.snapshot->>'digest' from app_private.worship_materials m
      join app_private.worship_tasks t on t.sunday=m.sunday and t.step='ads' and
        t.state='done' and t.basis=m.snapshot->>'digest'
      where m.sunday=p_day and not (m.snapshot ?| array['sheetError','sheetPending'])
    )
  )
$$;
revoke all on function app_private.bulletin_worship_source(date) from public,anon,authenticated,service_role;

create function app_private.bulletin_worship_sync_open(p_day date)
returns boolean language sql stable set search_path='' as $$
  with today as (select (now() at time zone 'America/Los_Angeles')::date as day),
    week as (select day + (7-extract(isodow from day)::integer) as sunday from today)
  select p_day=sunday or (p_day=sunday+7 and exists(
    select from app_private.worship_early_openings where sunday=p_day
  )) from week
$$;
revoke all on function app_private.bulletin_worship_sync_open(date) from public,anon,authenticated,service_role;

create function public.read_bulletin_worship_sync(p_day date)
returns jsonb language sql stable security definer set search_path='' as $$
  select case when app_private.bulletin_worship_sync_open(p_day) then jsonb_build_object(
    'source',app_private.bulletin_worship_source(p_day),
    'draft',(select jsonb_build_object('title',coalesce(b.draft_title,b.title),
      'content',coalesce(b.draft_content,b.content),'version',b.version,
      'imageOnly',b.image_path<>'' and b.content is null and b.draft_content is null)
      from public.bulletin b where b.event_date=p_day),
    'history',(select jsonb_build_object('revision',s.revision,'entries',s.entries)
      from app_private.bulletin_worship_sync s where s.event_date=p_day)
  ) end
$$;
revoke all on function public.read_bulletin_worship_sync(date) from public,anon,authenticated,service_role;
grant execute on function public.read_bulletin_worship_sync(date) to service_role;

-- The server computes field-level changes. Commit only against the exact draft,
-- reconciliation revision and confirmed sources that it inspected.
create function public.commit_bulletin_worship_sync(p_day date,p_version integer,p_revision integer,
  p_source jsonb,p_content jsonb,p_entries jsonb,p_actor uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  prior public.bulletin;
  baseline app_private.bulletin_worship_sync;
  new_version integer;
  changed boolean;
  new_revision integer:=p_revision;
  actor_member uuid;
begin
  if p_day is null or p_version is null or p_revision is null or p_source is null
    or jsonb_typeof(p_content) is distinct from 'object' or octet_length(p_content::text)>500000
    or jsonb_typeof(p_entries) is distinct from 'object' or octet_length(p_entries::text)>2000000
    then raise exception 'invalid_input'; end if;

  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  perform pg_advisory_xact_lock(50050);
  if not app_private.bulletin_worship_sync_open(p_day)
    or p_source is distinct from app_private.bulletin_worship_source(p_day)
    then raise exception 'changed' using errcode='40001'; end if;

  select * into prior from public.bulletin where event_date=p_day;
  select * into baseline from app_private.bulletin_worship_sync where event_date=p_day;
  if coalesce(prior.version,0)<>p_version or coalesce(baseline.revision,0)<>p_revision
    or (prior.image_path<>'' and prior.content is null and prior.draft_content is null)
    then raise exception 'changed' using errcode='40001'; end if;
  if p_actor is not null then
    select m.id into actor_member from public.members m where m.auth_user_id=p_actor
      and m.status in ('active','care') and not exists(
        select from public.deleted_auth_users d where d.auth_user_id=p_actor
      );
    if not found then raise exception 'forbidden' using errcode='42501'; end if;
  end if;

  changed:=coalesce(prior.draft_content,prior.content) is distinct from p_content;
  new_version:=p_version;
  if changed then
    new_version:=p_version+1;
    if p_version=0 then
      insert into public.bulletin(event_date,title,draft_title,draft_content,version,published)
      values(p_day,'뉴웨이브 주일 주보','뉴웨이브 주일 주보',p_content,new_version,false);
    else
      update public.bulletin set draft_content=p_content,draft_title=coalesce(draft_title,title),
        version=new_version,updated_at=now() where event_date=p_day;
    end if;
    insert into public.audit_logs(actor_member_id,actor_auth_user_id,action,target_table,metadata)
    values(actor_member,p_actor,'bulletin.worship_sync','bulletin',
      jsonb_build_object('date',p_day,'previousVersion',p_version,'version',new_version));
  end if;

  if coalesce(baseline.entries,'{}'::jsonb) is distinct from p_entries then
    new_revision:=p_revision+1;
    insert into app_private.bulletin_worship_sync(event_date,revision,entries)
      values(p_day,new_revision,p_entries)
      on conflict (event_date) do update set revision=excluded.revision,entries=excluded.entries;
  end if;
  return jsonb_build_object('version',new_version,'revision',new_revision,'changed',changed);
end $$;
revoke all on function public.commit_bulletin_worship_sync(date,integer,integer,jsonb,jsonb,jsonb,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.commit_bulletin_worship_sync(date,integer,integer,jsonb,jsonb,jsonb,uuid)
  to service_role;

-- Reassign the read-only announcements task, not edit rights or the source sheet URL.
create or replace function app_private.worship_week_for_viewer(p_day date, p_step text default null,
  p_revision integer default null, p_state text default null,
  p_assignee text default '', p_note text default '', p_script text default null,
  p_materials jsonb default null, p_basis text default null, p_host jsonb default null,
  p_review uuid default null, p_history boolean default false, p_before integer default null,p_team text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.members;
  permissions text[] := coalesce(public.my_individual_permissions(),'{}');
  editor boolean;
  saved app_private.worship_tasks;
  src app_private.worship_materials;
  snapshot jsonb;
  local_day date := (now() at time zone 'America/Los_Angeles')::date;
  current_sunday date := local_day + (7-extract(isodow from local_day)::integer);
  next_open boolean;
  sermon text;
  sermon_ref text;
  sermon_info jsonb;
  import_allowed boolean;
  issue text;
  issue_ref text;
  refs jsonb;
  k text;
  team_steps text[];
  material_keys text[];
begin
  select * into actor from public.members where auth_user_id=auth.uid() and status in ('active','care')
    and not exists(select from public.deleted_auth_users where auth_user_id=auth.uid());
  if not found then raise exception 'forbidden' using errcode='42501'; end if;
  editor := actor.role in ('owner','admin') or 'ministryLead'=any(permissions);
  import_allowed := editor and (actor.role in ('owner','admin') or 'sheetSync'=any(permissions));
  if p_team is not null then
    if not exists (select from app_private.worship_team_assignments a where a.member_id=actor.id and a.team=p_team)
      or p_step is not null or p_materials is not null or p_history then
      raise exception 'forbidden' using errcode='42501';
    end if;
    editor:=false;
    import_allowed:=false;
    team_steps:=case p_team when 'music' then array['music'] when 'service' then array['ads','sermonSlides','adSlides','bulletin']
      else '{}'::text[] end;
    material_keys:=case p_team when 'music' then array['tab','docsError']
      when 'service' then array['folder','sermonZip','adsZip','driveError','digest','count','sheetError','sheetIssue','sheetPending']
      else '{}'::text[] end;
  elsif not editor and actor.role<>'leader' and not (permissions && array['sermons','bulletin','publish','sheetSync'])
    then raise exception 'forbidden' using errcode='42501';
  end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 then raise exception 'invalid_day'; end if;

  if (p_step is not null or p_materials is not null or p_history) and not editor then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_step is not null or p_materials is not null then
    perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  end if;
  -- Serialize the access decision with a simultaneous close or re-open.
  next_open := exists(select from app_private.worship_early_openings where sunday=current_sunday+7);
  if p_day>current_sunday and (p_day<>current_sunday+7 or not next_open) then
    raise exception 'week_locked';
  end if;
  if p_day<current_sunday and (p_step is not null or p_materials is not null) then
    raise exception 'week_read_only';
  end if;
  select * into src from app_private.worship_materials where sunday=p_day;
  if p_materials is not null then
    if p_step is not null or
       jsonb_typeof(p_materials)<>'object' or octet_length(p_materials::text)>1024 then raise exception 'invalid'; end if;
    if p_revision is distinct from coalesce(src.revision,0) then raise exception 'changed'; end if;
    for k in select jsonb_object_keys(p_materials) loop
      if not (case
        when k in ('docsError','driveError','sheetError') then p_materials->k='true'::jsonb
        when k='sheetId' then jsonb_typeof(p_materials->k)='number' and p_materials->>k ~ '^(0|[1-9][0-9]{0,9})$'
        when k='sheetIssue' then p_materials ? 'sheetError' and p_materials->>k in ('wrong_week','ambiguous_link','no_opening','layout')
        when k in ('tab','folder') then jsonb_typeof(p_materials->k)='string' and p_materials->>k ~ '^[a-zA-Z0-9_.-]{1,160}$'
        when k in ('sermonZip','adsZip','digest') then jsonb_typeof(p_materials->k)='string' and p_materials->>k ~ '^[a-f0-9]{64}$'
        when k='count' then jsonb_typeof(p_materials->k)='number' and p_materials->>k ~ '^([1-9]|[1-4][0-9]|50)$'
        else false end) then raise exception 'invalid'; end if;
    end loop;
    if p_day>current_sunday then
      -- The live announcement sheet cannot be attributed to another week.
      if p_materials ?| array['sheetError','sheetId','sheetIssue','digest','count'] then raise exception 'invalid'; end if;
      snapshot:=p_materials || '{"sheetPending":true}'::jsonb;
    else
      if not (p_materials ? 'sheetError' or p_materials ?& array['digest','count']) then raise exception 'invalid'; end if;
      snapshot:=p_materials;
    end if;
    -- Failed checks retain prior evidence, visibly flagged as unverified.
    if snapshot ? 'sheetError' then
      snapshot:=snapshot || jsonb_build_object('digest',src.snapshot->'digest','count',src.snapshot->'count',
        'sheetId',coalesce(snapshot->'sheetId',src.snapshot->'sheetId'));
    end if;
    if snapshot ? 'docsError' then snapshot:=snapshot || jsonb_build_object('tab',src.snapshot->'tab'); end if;
    if snapshot ? 'driveError' then
      snapshot:=snapshot || jsonb_build_object('folder',src.snapshot->'folder',
        'sermonZip',src.snapshot->'sermonZip','adsZip',src.snapshot->'adsZip');
    end if;
    insert into app_private.worship_materials(sunday,revision,snapshot)
      values(p_day,p_revision+1,jsonb_strip_nulls(snapshot))
      on conflict(sunday) do update set revision=excluded.revision,snapshot=excluded.snapshot,checked_at=now()
      returning * into src;
    perform public.record_audit_log('worship.sync','worship_materials',null,null,null,
      jsonb_build_object('sunday',p_day,'revision',src.revision));
  end if;
  snapshot:=src.snapshot;
  if p_team is null or p_team='service' then
    select state,id::text||':'||version,
      case when editor and (actor.role in ('owner','admin') or 'sermons'=any(permissions))
        then jsonb_build_object('title',data->>'title','passage',data->>'passage') end
      into sermon,sermon_ref,sermon_info
      from public.sermon_materials where data->>'date'=to_char(p_day,'YYYY-MM-DD')
      order by (state='ready') desc,updated_at desc,id limit 1;
    select case when published and (draft_content is null or
      (draft_content=content and draft_title is not distinct from title)) then 'published' else 'draft' end,
      version::text into issue,issue_ref from public.bulletin where event_date=p_day;
  end if;
  refs:=jsonb_strip_nulls(jsonb_build_object(
    'sermon',md5(sermon_ref),'music',snapshot->>'tab','ads',snapshot->>'digest',
    'script',md5(jsonb_build_array(p_day,sermon_ref,snapshot->>'digest')::text),
    'sermonSlides',md5(jsonb_build_array(sermon_ref,snapshot->>'sermonZip')::text),
    'adSlides',md5(jsonb_build_array(snapshot->>'digest',snapshot->>'adsZip')::text),
    'bulletin',md5(jsonb_build_array(sermon_ref,issue_ref,snapshot->>'tab',snapshot->>'digest')::text)));
  if p_step is not null then
    if p_state='done' and p_basis is distinct from refs->>p_step then raise exception 'changed'; end if;
    if p_state='done' and ((p_step='ads' and snapshot->>'digest' is null)
      or (p_day>current_sunday and p_step in ('ads','adSlides','script','bulletin'))) then
      raise exception 'check_ads';
    end if;
    if p_host is not null and (p_step<>'script' or jsonb_typeof(p_host)<>'object'
      or octet_length(p_host::text)>20000) then raise exception 'invalid'; end if;
    if p_state='done' and p_step in ('ads','adSlides','script','bulletin') and snapshot is not null and
      (snapshot ? 'sheetError' or (p_step<>'ads' and not exists (
        select from app_private.worship_tasks where sunday=p_day and step='ads' and state='done' and basis=snapshot->>'digest'
      ))) then raise exception 'check_ads'; end if;
    if p_step='script' and p_state='done' then
      if not import_allowed or p_day not between local_day and local_day+6 or snapshot->>'digest' is null
        or not exists (select from app_private.worship_tasks t where t.sunday=p_day and t.step='script'
          and t.revision=p_revision and t.state='review' and t.review_id=p_review and t.reviewer=auth.uid()
          and t.reviewed_at>now()-interval '60 seconds' and t.host=p_host and t.script=p_script
          and t.host->>'source'=refs->>'script' and t.script like '할렐루야!%')
        then raise exception 'review_required'; end if;
    end if;
    if p_revision=0 then
      insert into app_private.worship_tasks(sunday,step,state,assignee,note,updated_by,script,basis)
      values(p_day,p_step,p_state,trim(p_assignee),trim(p_note),actor.id,p_script,refs->>p_step)
      on conflict do nothing returning * into saved;
    else
      update app_private.worship_tasks set state=p_state,assignee=trim(p_assignee),note=trim(p_note),
        revision=revision+1,updated_at=now(),updated_by=actor.id,script=p_script,basis=refs->>p_step
      where sunday=p_day and step=p_step and revision=p_revision returning * into saved;
    end if;
    if not found then raise exception 'changed'; end if;
    if p_step='script' then
      update app_private.worship_tasks set host=p_host,review_id=null,reviewer=null,reviewed_at=null,
        published=case when p_state='done' then p_script else published end,
        published_basis=case when p_state='done' then refs->>'script' else published_basis end
        where sunday=p_day and step='script';
      insert into app_private.worship_script_versions(sunday,revision,state,script,host,edited_by,edited_at)
        values(p_day,saved.revision,p_state,p_script,p_host,actor.id,saved.updated_at);
    end if;
    perform public.record_audit_log('worship.update','worship_tasks',null,null,null,
      jsonb_build_object('sunday',p_day,'step',p_step,'state',saved.state,'revision',saved.revision));
  end if;
  return jsonb_build_object('day',p_day,'editor',editor and p_day>=current_sunday,
    'canManageOpening',p_team is null and actor.role in ('owner','admin'),'nextOpen',next_open,
    'canSermon',p_team is null and (actor.role in ('owner','admin') or 'sermons'=any(permissions)),
    'canBulletin',p_team is null and (actor.role in ('owner','admin') or permissions && array['bulletin','publish']),
    'canImport',import_allowed and p_day=current_sunday,'sermonInfo',sermon_info,
    'versions',case when p_history and editor then (select coalesce(jsonb_agg(jsonb_build_object(
      'revision',v.revision,'script',coalesce(v.script,''),'host',v.host,'state',v.state,
      'who',m.name,'at',v.edited_at) order by v.revision desc),'[]'::jsonb)
      from (select * from app_private.worship_script_versions where sunday=p_day
        and (p_before is null or revision<p_before) order by revision desc limit 10) v
      left join public.members m on m.id=v.edited_by) else '[]'::jsonb end,
    'sermon',case when p_team is null then sermon end,
    'bulletin',case when p_team is null or p_team='service' then issue end,
    'basis',case when p_team is null then refs else
      (select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) from jsonb_each(refs) where key=any(team_steps)) end,
    'materials',case when p_team is null or snapshot is null then snapshot else
      (select jsonb_object_agg(key,value) from jsonb_each(snapshot) where key=any(material_keys)) end,
    'advertisementsConfirmed',case when p_team='service' then
      coalesce(not (snapshot ? 'sheetError') and exists(select from app_private.worship_tasks a
        where a.sunday=p_day and a.step='ads' and a.state='done' and a.basis=snapshot->>'digest'),false) end,
    'checked',src.checked_at,'sourceRevision',case when p_team is null then coalesce(src.revision,0) end,'tasks',coalesce((
    select jsonb_object_agg(t.step,jsonb_strip_nulls(jsonb_build_object('state',t.state,'assignee',t.assignee,'note',t.note,
      'revision',t.revision,'at',t.updated_at,'who',m.name,'basis',t.basis,
      'script',case when editor then t.script end,'host',case when editor then t.host end,
      'published',case when t.published_basis=refs->>'script' and not (snapshot ? 'sheetError')
        and exists(select from app_private.worship_tasks a where a.sunday=p_day and a.step='ads'
          and a.state='done' and a.basis=snapshot->>'digest') then t.published end)))
    from app_private.worship_tasks t left join public.members m on m.id=t.updated_by where t.sunday=p_day and (p_team is null or t.step=any(team_steps))
  ),'{}'::jsonb));
end $$;

revoke all on function app_private.worship_week_for_viewer(date,text,integer,text,text,text,text,jsonb,text,jsonb,uuid,boolean,integer,text) from public, anon, authenticated, service_role;

-- App-native worship setlists. Team assignments grant writes only to this plan.
create table app_private.worship_music_plans (
  sunday date primary key check (isfinite(sunday) and extract(isodow from sunday)=7),
  revision integer not null check (revision>0),
  ready boolean not null,
  songs jsonb not null,
  memo text not null check (length(memo)<=1000)
);
alter table app_private.worship_music_plans enable row level security;
revoke all on app_private.worship_music_plans from public,anon,authenticated,service_role;

create function app_private.worship_music_actor()
returns public.members language sql stable set search_path='' as $$
  select m from app_private.worship_assignment_actor() m
  where m.role in ('owner','admin') or 'ministryLead'=any(public.my_individual_permissions())
    or exists(select from app_private.worship_team_assignments a where a.member_id=m.id and a.team='music')
$$;
revoke all on function app_private.worship_music_actor() from public,anon,authenticated,service_role;

create function app_private.worship_music_view(p_day date)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('day',p_day,'editable',app_private.bulletin_worship_sync_open(p_day),
    'version',coalesce(p.revision,0),'ready',coalesce(p.ready,false),
    'songs',coalesce(p.songs,'[]'::jsonb),'memo',coalesce(p.memo,''),
    'task',case when t.step is not null then jsonb_build_object('state',t.state,'basis',t.basis,'revision',t.revision,
      'assignee',t.assignee,'note',t.note,'at',t.updated_at,'who',m.name) end)
  from (values (p_day)) as day(sunday)
  left join app_private.worship_music_plans p on p.sunday=day.sunday
  left join app_private.worship_tasks t on t.sunday=p.sunday and t.step='music'
  left join public.members m on m.id=t.updated_by
$$;
revoke all on function app_private.worship_music_view(date) from public,anon,authenticated,service_role;

create function public.read_worship_music_plan(p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date := (now() at time zone 'America/Los_Angeles')::date;
begin
  if (app_private.worship_music_actor()).id is null then raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 then raise exception 'invalid_day'; end if;
  if p_day>today+(7-extract(isodow from today)::int) and not app_private.bulletin_worship_sync_open(p_day)
    then raise exception 'week_locked'; end if;
  return app_private.worship_music_view(p_day);
end $$;
revoke all on function public.read_worship_music_plan(date) from public,anon,authenticated,service_role;
grant execute on function public.read_worship_music_plan(date) to authenticated;

create function public.save_worship_music_plan(p_day date,p_version integer,p_ready boolean,p_songs jsonb,p_memo text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid;
  current_plan jsonb;
  song jsonb;
  field text;
  song_link text;
  next_version integer;
begin
  actor:=(app_private.worship_music_actor()).id;
  if actor is null then raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 or p_version is null or p_version<0 or p_ready is null or p_memo is null
    or length(p_memo)>1000 or jsonb_typeof(p_songs) is distinct from 'array'
    or octet_length(p_songs::text)>150000 then raise exception 'invalid_input'; end if;
  if jsonb_array_length(p_songs)>20 or (p_ready and jsonb_array_length(p_songs)=0)
    then raise exception 'invalid_input'; end if;
  for song in select value from jsonb_array_elements(p_songs) loop
    if jsonb_typeof(song) is distinct from 'object' then raise exception 'invalid_input'; end if;
    if exists(select from jsonb_object_keys(song) k where k not in ('title','key','flow','scoreUrl','referenceUrl'))
      then raise exception 'invalid_input'; end if;
    foreach field in array array['title','key','flow','scoreUrl','referenceUrl'] loop
      if jsonb_typeof(song->field) is distinct from 'string' then raise exception 'invalid_input'; end if;
    end loop;
    if length(btrim(song->>'title')) not between 1 and 120 or length(song->>'key')>12
      or length(song->>'flow')>300 then raise exception 'invalid_input'; end if;
    foreach song_link in array array[song->>'scoreUrl',song->>'referenceUrl'] loop
      if song_link<>'' and (length(song_link)>2000 or song_link ~ '[[:space:][:cntrl:]]' or strpos(song_link,chr(92))>0
        or song_link !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*([/?#].*)?$')
        then raise exception 'invalid_input'; end if;
    end loop;
  end loop;

  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  -- Assignment changes lock the same member row. Recheck after acquiring it.
  perform 1 from public.members where id=actor for share;
  if (app_private.worship_music_actor()).id is distinct from actor then raise exception 'forbidden' using errcode='42501'; end if;
  current_plan:=app_private.worship_music_view(p_day);
  if current_plan->>'editable' <> 'true' then raise exception 'week_read_only'; end if;
  if p_version<>(current_plan->>'version')::integer then raise exception 'changed' using errcode='40001'; end if;
  if p_version>0 and (current_plan->>'ready')::boolean=p_ready and current_plan->'songs'=p_songs
    and current_plan->>'memo'=btrim(p_memo) then return current_plan; end if;
  next_version:=p_version+1;

  insert into app_private.worship_music_plans(sunday,revision,ready,songs,memo)
  values(p_day,next_version,p_ready,p_songs,btrim(p_memo))
  on conflict(sunday) do update set revision=excluded.revision,ready=excluded.ready,songs=excluded.songs,memo=excluded.memo;

  insert into app_private.worship_tasks(sunday,step,state,assignee,note,basis,updated_by)
  values(p_day,'music',case when p_ready then 'done' else 'working' end,'','','native-music:'||next_version,actor)
  on conflict(sunday,step) do update set state=excluded.state,basis=excluded.basis,updated_by=excluded.updated_by,
    revision=app_private.worship_tasks.revision+1,updated_at=now();

  perform public.record_audit_log('worship.music.save','worship_music_plans',null,null,null,
    jsonb_build_object('sunday',p_day,'revision',next_version,'ready',p_ready,'songCount',jsonb_array_length(p_songs)));
  return app_private.worship_music_view(p_day);
end $$;
revoke all on function public.save_worship_music_plan(date,integer,boolean,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.save_worship_music_plan(date,integer,boolean,jsonb,text) to authenticated;

-- The legacy status RPC still serves older clients. Once a native plan
-- exists, the plan transaction owns its completion snapshot.
create function app_private.guard_worship_music_task()
returns trigger language plpgsql set search_path='' as $$
declare plan app_private.worship_music_plans;
begin
  select * into plan from app_private.worship_music_plans p where p.sunday=new.sunday;
  if found and (new.basis is distinct from 'native-music:'||plan.revision
    or new.state is distinct from (case when plan.ready then 'done' else 'working' end))
    then raise exception 'music_plan_required'; end if;
  return new;
end $$;
revoke all on function app_private.guard_worship_music_task() from public,anon,authenticated,service_role;
create trigger guard_worship_music_task before insert or update on app_private.worship_tasks
for each row when (new.step='music') execute function app_private.guard_worship_music_task();


-- Pastoral access is explicitly assigned by an owner; it is never inherited by a role.
alter table public.individual_permissions drop constraint individual_permissions_capability_check;
alter table public.individual_permissions add constraint individual_permissions_capability_check
  check (capability in ('bulletin','publish','sheetSync','sermons','calendar','attendanceCheck','attendanceManage','newFamily','linkManage','ministryLead','pastoral'));

create or replace function public.manage_individual_permission(
  p_operation text,p_member_id uuid,p_capability text,p_expected_role public.member_role,
  p_id uuid default null,p_reason text default null,p_expires_on date default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  actor public.members%rowtype;
  target public.members%rowtype;
  ticket public.individual_permissions%rowtype;
  today date := (now() at time zone 'America/Los_Angeles')::date;
  note text := nullif(btrim(p_reason),'');
  outcome text;
begin
  if p_capability is null or p_capability not in ('bulletin','publish','sheetSync','sermons','calendar','attendanceCheck','attendanceManage','newFamily','linkManage','ministryLead','pastoral')
    or p_operation is null or p_operation not in ('request','cancel','approve','reject','grant','revoke')
    or (p_operation='request' and note is null) or length(note)>400
    or (p_expires_on is not null and (p_operation not in ('grant','approve') or not isfinite(p_expires_on) or p_expires_on<today))
    then raise exception 'invalid_transition'; end if;

  perform pg_advisory_xact_lock(hashtextextended('newavely:permissions',0));
  select * into actor from public.members where auth_user_id=auth.uid() and status in ('active','care') for update;
  if not found or exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
    then raise exception 'access_denied'; end if;
  if p_operation in ('request','cancel') then
    if actor.id is distinct from p_member_id then raise exception 'access_denied'; end if;
  elsif actor.id=p_member_id or actor.role not in ('admin','owner')
    or (p_capability='pastoral' and actor.role<>'owner') then
    raise exception 'access_denied';
  end if;
  select * into target from public.members where id=p_member_id and status in ('active','care') for update;
  if not found or target.role is distinct from p_expected_role or target.auth_user_id is null
    or exists(select from public.deleted_auth_users where auth_user_id=target.auth_user_id)
    then raise exception 'stale_request'; end if;
  if (target.role in ('owner','admin') and p_capability<>'pastoral') or (target.role='leader' and p_capability='attendanceCheck')
    or (target.role='welcome' and p_capability='newFamily') then raise exception 'access_denied'; end if;
  update public.individual_permissions set status='expired',updated_at=now()
    where member_id=target.id and capability=p_capability and status='granted' and expires_on<today;

  if p_operation in ('request','grant') then
    if p_id is not null then raise exception 'invalid_transition'; end if;
    insert into public.individual_permissions(member_id,account_id,capability,status,reason,decision,expires_on)
    values(target.id,target.auth_user_id,p_capability,case when p_operation='request' then 'pending' else 'granted' end,
      case when p_operation='request' then note end,case when p_operation='grant' then note end,p_expires_on)
    returning * into ticket;
  else
    outcome := case p_operation when 'cancel' then 'cancelled' when 'approve' then 'granted'
      when 'reject' then 'rejected' when 'revoke' then 'revoked' end;
    update public.individual_permissions set status=outcome,updated_at=now(),decision=note,
      expires_on=case when p_operation='approve' then p_expires_on else expires_on end
    where id=p_id and member_id=target.id and account_id=target.auth_user_id and capability=p_capability
      and status=case when p_operation='revoke' then 'granted' else 'pending' end
    returning * into ticket;
    if not found then raise exception 'stale_request'; end if;
  end if;
  perform public.record_audit_log('permission.individual.'||p_operation,'individual_permissions',ticket.id,null,
    jsonb_build_object('member_id',target.id,'capability',ticket.capability,'status',ticket.status,'expires_on',ticket.expires_on),
    jsonb_build_object('actor_id',actor.id));
end $$;

-- Preserve explicitly assigned pastoral access across a role change.
create or replace function app_private.close_individual_permissions()
returns trigger language plpgsql security definer set search_path='' as $$
declare item record;
begin
  for item in
    update public.individual_permissions set updated_at=now(),
      status=case status when 'pending' then 'cancelled' else 'revoked' end
    where member_id=new.id and (status='pending' or (status='granted' and (
      new.auth_user_id is distinct from old.auth_user_id or new.status not in ('active','care')
      or (new.role in ('owner','admin') and capability<>'pastoral')
      or (new.role='leader' and capability='attendanceCheck') or (new.role='welcome' and capability='newFamily')
    ))) returning id,capability,status
  loop
    perform public.record_audit_log('permission.individual.close','individual_permissions',item.id,null,
      jsonb_build_object('member_id',new.id,'capability',item.capability,'status',item.status),'{}'::jsonb);
  end loop;
  return new;
end $$;

create table app_private.announcement_weeks (
  sunday date primary key check (sunday between date '2000-01-01' and date '2099-12-31' and extract(isodow from sunday)=7),
  revision integer not null check (revision>0),
  source text not null check (source in ('sheet','app')),
  rows jsonb not null,
  digest text,
  updated_at timestamptz not null default now()
);
create table app_private.announcement_approvals (
  sunday date not null references app_private.announcement_weeks(sunday),
  revision integer not null,
  source text not null,
  rows jsonb not null,
  digest text not null,
  approved_by uuid references public.members(id) on delete set null,
  approved_at timestamptz not null default now(),
  primary key(sunday,revision)
);
create table app_private.announcement_templates (
  id uuid primary key default gen_random_uuid(),
  revision integer not null default 1,
  row_data jsonb not null,
  content_key text not null unique,
  archive_row integer check (archive_row between 2 and 500),
  updated_at timestamptz not null default now()
);
alter table app_private.announcement_weeks enable row level security;
alter table app_private.announcement_approvals enable row level security;
alter table app_private.announcement_templates enable row level security;
revoke all on app_private.announcement_weeks,app_private.announcement_approvals,app_private.announcement_templates from public,anon,authenticated,service_role;

create function app_private.announcement_permissions(actor public.members)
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

create function app_private.valid_announcement_row(r jsonb)
returns boolean language sql immutable set search_path='' as $$
  select case when jsonb_typeof(r)='object' then
    (r - array['title','body','phase','url','category'])='{}'::jsonb
    and jsonb_typeof(r->'title')='string' and char_length(btrim(r->>'title')) between 1 and 120
    and jsonb_typeof(r->'body')='string' and char_length(btrim(r->>'body')) between 1 and 10000
    and r->>'phase' in ('start','end','other')
    and jsonb_typeof(r->'category')='string' and char_length(r->>'category')<=60
    and jsonb_typeof(r->'url')='string' and char_length(r->>'url')<=2000
    and (r->>'url'='' or r->>'url' ~ '^https://[^/[:space:]@?#]+([/?#][^[:space:]]*)?$')
    else false end;
$$;
revoke all on function app_private.valid_announcement_row(jsonb) from public,anon,authenticated,service_role;

create function public.read_weekly_announcements(p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  access text[] := app_private.announcement_permissions(app_private.worship_assignment_actor());
  edition app_private.announcement_weeks;
  approved app_private.announcement_approvals;
  current_sunday date := (now() at time zone 'America/Los_Angeles')::date;
begin
  if not ('read'=any(access)) then raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31' or extract(isodow from p_day)<>7
    then raise exception 'invalid' using errcode='22023'; end if;
  current_sunday:=current_sunday+(7-extract(isodow from current_sunday)::integer);
  select * into edition from app_private.announcement_weeks where app_private.announcement_weeks.sunday=p_day;
  select * into approved from app_private.announcement_approvals where app_private.announcement_approvals.sunday=p_day order by revision desc limit 1;
  return jsonb_build_object('day',p_day,'revision',coalesce(edition.revision,0),'source',edition.source,
    'rows',coalesce(edition.rows,'[]'::jsonb),'approvedAt',approved.approved_at,
    'approved',edition.digest is not null,'editor','edit'=any(access) and (p_day=current_sunday or
      (p_day=current_sunday+7 and exists(select from app_private.worship_early_openings where app_private.worship_early_openings.sunday=p_day))),
    'approver','approve'=any(access) and p_day=current_sunday);
end $$;
revoke all on function public.read_weekly_announcements(date) from public,anon,authenticated,service_role;
grant execute on function public.read_weekly_announcements(date) to authenticated;

-- Legacy music/slide checks can still run, but they cannot replace the ads
-- for a managed week. Only metadata enters the shared worship snapshot.
create function app_private.apply_managed_announcements()
returns trigger language plpgsql security definer set search_path='' as $$
declare edition app_private.announcement_weeks;
begin
  select * into edition from app_private.announcement_weeks where sunday=new.sunday;
  if found then
    new.snapshot:=(new.snapshot - array['digest','count','sheetId','sheetError','sheetIssue','sheetPending'])
      || jsonb_build_object('managedAds',true)
      || case when edition.digest is null then '{"sheetError":true}'::jsonb
        else jsonb_build_object('digest',edition.digest,'count',jsonb_array_length(edition.rows)) end;
  end if;
  return new;
end $$;
revoke all on function app_private.apply_managed_announcements() from public,anon,authenticated,service_role;
create trigger apply_managed_announcements before insert or update of snapshot on app_private.worship_materials
for each row execute function app_private.apply_managed_announcements();

create function public.manage_weekly_announcements(p_day date,p_operation text,p_expected integer,
  p_source text default null,p_rows jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.members := app_private.worship_assignment_actor();
  access text[] := app_private.announcement_permissions(actor);
  edition app_private.announcement_weeks;
  current_sunday date := (now() at time zone 'America/Los_Angeles')::date;
  fingerprint text;
begin
  if not ('edit'=any(access)) then raise exception 'forbidden' using errcode='42501'; end if;
  current_sunday:=current_sunday+(7-extract(isodow from current_sunday)::integer);
  if p_day is null or (p_day<>current_sunday and not (p_day=current_sunday+7 and exists(
    select from app_private.worship_early_openings where app_private.worship_early_openings.sunday=p_day)))
    then raise exception 'closed' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  if p_day<>current_sunday and not exists(select from app_private.worship_early_openings where app_private.worship_early_openings.sunday=p_day)
    then raise exception 'closed' using errcode='22023'; end if;
  select * into edition from app_private.announcement_weeks where app_private.announcement_weeks.sunday=p_day;
  if p_expected is distinct from coalesce(edition.revision,0) then raise exception 'changed' using errcode='40001'; end if;

  if p_operation='save' then
    if p_source is null or p_source not in ('sheet','app') or jsonb_typeof(p_rows) is distinct from 'array'
      or octet_length(p_rows::text)>131072 then raise exception 'invalid' using errcode='22023'; end if;
    if jsonb_array_length(p_rows)>50 or exists(select from jsonb_array_elements(p_rows) row
      where app_private.valid_announcement_row(row) is not true) then raise exception 'invalid' using errcode='22023'; end if;
    if edition.source=p_source and edition.rows=p_rows then return public.read_weekly_announcements(p_day); end if;
    insert into app_private.announcement_weeks(sunday,revision,source,rows)
      values(p_day,1,p_source,p_rows) on conflict(sunday) do update set
      revision=edition.revision+1,source=excluded.source,rows=excluded.rows,digest=null,updated_at=now()
      returning * into edition;
  elsif p_operation='approve' then
    if not ('approve'=any(access)) or p_day<>current_sunday then raise exception 'forbidden' using errcode='42501'; end if;
    if p_source is not null or p_rows is not null or edition.sunday is null or not exists(
      select from jsonb_array_elements(edition.rows) r where r->>'phase'='start')
      then raise exception 'invalid' using errcode='22023'; end if;
    if edition.digest is not null then return public.read_weekly_announcements(p_day); end if;
    fingerprint:=encode(sha256(convert_to(jsonb_build_array(p_day,edition.revision+1,edition.source,edition.rows)::text,'UTF8')),'hex');
    update app_private.announcement_weeks set revision=edition.revision+1,digest=fingerprint,updated_at=now()
      where app_private.announcement_weeks.sunday=p_day returning * into edition;
    insert into app_private.announcement_approvals(sunday,revision,source,rows,digest,approved_by)
      values(p_day,edition.revision,edition.source,edition.rows,fingerprint,actor.id);
    insert into app_private.worship_tasks as t(sunday,step,state,assignee,note,basis,updated_by)
      values(p_day,'ads','done','','',fingerprint,actor.id) on conflict(sunday,step) do update set
      state='done',basis=excluded.basis,revision=t.revision+1,updated_by=excluded.updated_by,updated_at=now();
  else
    raise exception 'invalid' using errcode='22023';
  end if;
  insert into app_private.worship_materials as m(sunday,revision,snapshot) values(p_day,1,'{}')
    on conflict(sunday) do update set snapshot=m.snapshot,revision=m.revision+1;
  perform public.record_audit_log('worship.announcements.'||p_operation,'worship_tasks',null,null,null,
    jsonb_build_object('sunday',p_day,'source',edition.source,'revision',edition.revision));
  return public.read_weekly_announcements(p_day);
end $$;
revoke all on function public.manage_weekly_announcements(date,text,integer,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.manage_weekly_announcements(date,text,integer,text,jsonb) to authenticated;

-- All approved consumers read the exact immutable revision. Null means a
-- legacy week. A managed draft returns an object without approved content.
create function public.read_managed_announcement_snapshot(p_day date)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('source',w.source,'digest',a.digest,'rows',a.rows)
  from app_private.announcement_weeks w left join app_private.announcement_approvals a
    on a.sunday=w.sunday and a.revision=w.revision and a.digest=w.digest
  where w.sunday=p_day;
$$;
revoke all on function public.read_managed_announcement_snapshot(date) from public,anon,authenticated,service_role;
grant execute on function public.read_managed_announcement_snapshot(date) to service_role;

-- Keep the existing RPC signature and old behavior for weeks still using the
-- legacy process. A managed week has one approval surface.
create or replace function public.worship_week(p_day date,p_step text default null,
  p_revision integer default null,p_state text default null,p_assignee text default '',p_note text default '',
  p_script text default null,p_materials jsonb default null,p_basis text default null,p_host jsonb default null,
  p_review uuid default null,p_history boolean default false,p_before integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if p_step='ads' and p_day between date '2000-01-01' and date '2099-12-31' then
    perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
    if exists(select from app_private.announcement_weeks where sunday=p_day) then
      if not ('edit'=any(app_private.announcement_permissions(app_private.worship_assignment_actor()))) then
        raise exception 'forbidden' using errcode='42501';
      end if;
      raise exception 'check_ads' using errcode='42501';
    end if;
  end if;
  return app_private.worship_week_for_viewer(p_day,p_step,p_revision,p_state,p_assignee,p_note,p_script,
    p_materials,p_basis,p_host,p_review,p_history,p_before,null);
end $$;

create function public.read_announcement_templates(p_query text default '')
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare access text[] := app_private.announcement_permissions(app_private.worship_assignment_actor());
begin
  if not ('read'=any(access)) then raise exception 'forbidden' using errcode='42501'; end if;
  if p_query is null or length(p_query)>120 then raise exception 'invalid' using errcode='22023'; end if;
  return jsonb_build_object('editor','edit'=any(access),'templates',coalesce((
    select jsonb_agg(to_jsonb(t) - 'content_key' order by t.updated_at desc,t.id)
    from (select * from app_private.announcement_templates where p_query=''
      or strpos(lower(row_data->>'title'),lower(p_query))>0 or strpos(lower(row_data->>'category'),lower(p_query))>0
      order by updated_at desc,id limit 150) t
  ),'[]'::jsonb));
end $$;
revoke all on function public.read_announcement_templates(text) from public,anon,authenticated,service_role;
grant execute on function public.read_announcement_templates(text) to authenticated;

create function public.save_announcement_template(p_row jsonb,p_id uuid default null,p_expected integer default 0,
  p_archive_row integer default null,p_reviewed boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
declare access text[] := app_private.announcement_permissions(app_private.worship_assignment_actor());
  saved uuid;
  fingerprint text;
begin
  if not ('edit'=any(access)) then raise exception 'forbidden' using errcode='42501'; end if;
  if app_private.valid_announcement_row(p_row) is not true or
    (p_archive_row is not null and (p_archive_row not between 2 and 500 or p_reviewed is distinct from true or p_id is not null))
    then raise exception 'invalid' using errcode='22023'; end if;
  fingerprint:=encode(sha256(convert_to(jsonb_build_array(lower(btrim(p_row->>'title')),btrim(p_row->>'body'),p_row->>'phase',
    btrim(p_row->>'category'),p_row->>'url')::text,'UTF8')),'hex');
  if p_id is null and p_expected=0 then
    insert into app_private.announcement_templates(row_data,content_key,archive_row) values(p_row,fingerprint,p_archive_row)
      on conflict(content_key) do nothing returning id into saved;
    if saved is null then
      select id into saved from app_private.announcement_templates where content_key=fingerprint;
      return saved;
    end if;
  else
    update app_private.announcement_templates set row_data=p_row,content_key=fingerprint,
      revision=revision+1,updated_at=now() where id=p_id and revision=p_expected returning id into saved;
    if saved is null then raise exception 'changed' using errcode='40001'; end if;
  end if;
  perform public.record_audit_log('worship.announcements.template','announcement_templates',saved,null,null,
    jsonb_build_object('archive_row',p_archive_row));
  return saved;
end $$;
revoke all on function public.save_announcement_template(jsonb,uuid,integer,integer,boolean) from public,anon,authenticated,service_role;
grant execute on function public.save_announcement_template(jsonb,uuid,integer,integer,boolean) to authenticated;

create function public.pastoral_followups()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor public.members := app_private.worship_assignment_actor();
begin
  if actor.id is null or not ('pastoral'=any(public.my_individual_permissions()))
    then raise exception 'forbidden' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id) from (
    select f.id,m.name,m.phone,f.status,f.created_at from public.care_followups f
    join public.members m on m.id=f.member_id
    where f.assigned_to_member_id=actor.id and f.status<>'resolved' and m.status in ('active','care')
    order by f.created_at desc,f.id limit 50
  ) x),'[]'::jsonb);
end $$;
revoke all on function public.pastoral_followups() from public,anon,authenticated,service_role;
grant execute on function public.pastoral_followups() to authenticated;

-- Optional text entered by the worship team for the exact song group label.
-- Preserve the setlist RPC's access, revision checks and metadata-only audit.
create or replace function public.save_worship_music_plan(p_day date,p_version integer,p_ready boolean,p_songs jsonb,p_memo text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid;
  current_plan jsonb;
  song jsonb;
  field text;
  song_link text;
  lyric jsonb;
  lyric_label text;
  lyric_labels text[];
  next_version integer;
begin
  actor:=(app_private.worship_music_actor()).id;
  if actor is null then raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 or p_version is null or p_version<0 or p_ready is null or p_memo is null
    or length(p_memo)>1000 or jsonb_typeof(p_songs) is distinct from 'array'
    or octet_length(p_songs::text)>512000 then raise exception 'invalid_input'; end if;
  if jsonb_array_length(p_songs)>20 or (p_ready and jsonb_array_length(p_songs)=0)
    then raise exception 'invalid_input'; end if;
  for song in select value from jsonb_array_elements(p_songs) loop
    if jsonb_typeof(song) is distinct from 'object' then raise exception 'invalid_input'; end if;
    if exists(select from jsonb_object_keys(song) k where k not in ('title','key','flow','scoreUrl','referenceUrl','partLyrics'))
      then raise exception 'invalid_input'; end if;
    foreach field in array array['title','key','flow','scoreUrl','referenceUrl'] loop
      if jsonb_typeof(song->field) is distinct from 'string' then raise exception 'invalid_input'; end if;
    end loop;
    if length(btrim(song->>'title')) not between 1 and 120 or length(song->>'key')>12
      or length(song->>'flow')>300 then raise exception 'invalid_input'; end if;
    foreach song_link in array array[song->>'scoreUrl',song->>'referenceUrl'] loop
      if song_link<>'' and (length(song_link)>2000 or song_link ~ '[[:space:][:cntrl:]]' or strpos(song_link,chr(92))>0
        or song_link !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*([/?#].*)?$')
        then raise exception 'invalid_input'; end if;
    end loop;
    if song ? 'partLyrics' then
      if jsonb_typeof(song->'partLyrics') is distinct from 'array' then raise exception 'invalid_input'; end if;
      if jsonb_array_length(song->'partLyrics')>48 then raise exception 'invalid_input'; end if;
      lyric_labels:='{}'::text[];
      for lyric in select value from jsonb_array_elements(song->'partLyrics') loop
        if jsonb_typeof(lyric->'label') is distinct from 'string' or jsonb_typeof(lyric->'text') is distinct from 'string'
          or lyric is distinct from jsonb_build_object('label',lyric->'label','text',lyric->'text')
          then raise exception 'invalid_input'; end if;
        lyric_label:=lyric->>'label';
        if length(lyric_label) not between 1 and 300 or lyric_label<>btrim(lyric_label)
          or strpos(lyric_label,'→')>0 or strpos(lyric_label,'->')>0
          or strpos(lyric_label,chr(10))>0 or strpos(lyric_label,chr(13))>0
          or lyric_label=any(lyric_labels) or length(lyric->>'text')>2000
          then raise exception 'invalid_input'; end if;
        lyric_labels:=array_append(lyric_labels,lyric_label);
      end loop;
    end if;
  end loop;

  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  -- Assignment changes lock the same member row. Recheck after acquiring it.
  perform 1 from public.members where id=actor for share;
  if (app_private.worship_music_actor()).id is distinct from actor then raise exception 'forbidden' using errcode='42501'; end if;
  current_plan:=app_private.worship_music_view(p_day);
  if current_plan->>'editable' <> 'true' then raise exception 'week_read_only'; end if;
  if p_version<>(current_plan->>'version')::integer then raise exception 'changed' using errcode='40001'; end if;
  if p_version>0 and (current_plan->>'ready')::boolean=p_ready and current_plan->'songs'=p_songs
    and current_plan->>'memo'=btrim(p_memo) then return current_plan; end if;
  next_version:=p_version+1;

  insert into app_private.worship_music_plans(sunday,revision,ready,songs,memo)
  values(p_day,next_version,p_ready,p_songs,btrim(p_memo))
  on conflict(sunday) do update set revision=excluded.revision,ready=excluded.ready,songs=excluded.songs,memo=excluded.memo;

  insert into app_private.worship_tasks(sunday,step,state,assignee,note,basis,updated_by)
  values(p_day,'music',case when p_ready then 'done' else 'working' end,'','','native-music:'||next_version,actor)
  on conflict(sunday,step) do update set state=excluded.state,basis=excluded.basis,updated_by=excluded.updated_by,
    revision=app_private.worship_tasks.revision+1,updated_at=now();

  perform public.record_audit_log('worship.music.save','worship_music_plans',null,null,null,
    jsonb_build_object('sunday',p_day,'revision',next_version,'ready',p_ready,'songCount',jsonb_array_length(p_songs)));
  return app_private.worship_music_view(p_day);
end $$;

-- Prayer team access is explicitly assigned by an owner and is independent of role.
alter table public.individual_permissions drop constraint individual_permissions_capability_check;
alter table public.individual_permissions add constraint individual_permissions_capability_check
  check (capability in ('bulletin','publish','sheetSync','sermons','calendar','attendanceCheck','attendanceManage','newFamily','linkManage','ministryLead','pastoral','prayerTeam'));

create or replace function public.manage_individual_permission(
  p_operation text,p_member_id uuid,p_capability text,p_expected_role public.member_role,
  p_id uuid default null,p_reason text default null,p_expires_on date default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  actor public.members%rowtype;
  target public.members%rowtype;
  ticket public.individual_permissions%rowtype;
  today date := (now() at time zone 'America/Los_Angeles')::date;
  note text := nullif(btrim(p_reason),'');
  outcome text;
begin
  if p_capability is null or p_capability not in ('bulletin','publish','sheetSync','sermons','calendar','attendanceCheck','attendanceManage','newFamily','linkManage','ministryLead','pastoral','prayerTeam')
    or p_operation is null or p_operation not in ('request','cancel','approve','reject','grant','revoke')
    or (p_operation='request' and note is null) or length(note)>400
    or (p_expires_on is not null and (p_operation not in ('grant','approve') or not isfinite(p_expires_on) or p_expires_on<today))
    then raise exception 'invalid_transition'; end if;

  perform pg_advisory_xact_lock(hashtextextended('newavely:permissions',0));
  select * into actor from public.members where auth_user_id=auth.uid() and status in ('active','care') for update;
  if not found or exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
    then raise exception 'access_denied'; end if;
  if p_operation in ('request','cancel') then
    if actor.id is distinct from p_member_id then raise exception 'access_denied'; end if;
  elsif actor.id=p_member_id or actor.role not in ('admin','owner')
    or (p_capability in ('pastoral','prayerTeam') and actor.role<>'owner') then
    raise exception 'access_denied';
  end if;
  select * into target from public.members where id=p_member_id and status in ('active','care') for update;
  if not found or target.role is distinct from p_expected_role or target.auth_user_id is null
    or exists(select from public.deleted_auth_users where auth_user_id=target.auth_user_id)
    then raise exception 'stale_request'; end if;
  if (target.role in ('owner','admin') and p_capability not in ('pastoral','prayerTeam')) or (target.role='leader' and p_capability='attendanceCheck')
    or (target.role='welcome' and p_capability='newFamily') then raise exception 'access_denied'; end if;
  update public.individual_permissions set status='expired',updated_at=now()
    where member_id=target.id and capability=p_capability and status='granted' and expires_on<today;

  if p_operation in ('request','grant') then
    if p_id is not null then raise exception 'invalid_transition'; end if;
    insert into public.individual_permissions(member_id,account_id,capability,status,reason,decision,expires_on)
    values(target.id,target.auth_user_id,p_capability,case when p_operation='request' then 'pending' else 'granted' end,
      case when p_operation='request' then note end,case when p_operation='grant' then note end,p_expires_on)
    returning * into ticket;
  else
    outcome := case p_operation when 'cancel' then 'cancelled' when 'approve' then 'granted'
      when 'reject' then 'rejected' when 'revoke' then 'revoked' end;
    update public.individual_permissions set status=outcome,updated_at=now(),decision=note,
      expires_on=case when p_operation='approve' then p_expires_on else expires_on end
    where id=p_id and member_id=target.id and account_id=target.auth_user_id and capability=p_capability
      and status=case when p_operation='revoke' then 'granted' else 'pending' end
    returning * into ticket;
    if not found then raise exception 'stale_request'; end if;
  end if;
  perform public.record_audit_log('permission.individual.'||p_operation,'individual_permissions',ticket.id,null,
    jsonb_build_object('member_id',target.id,'capability',ticket.capability,'status',ticket.status,'expires_on',ticket.expires_on),
    jsonb_build_object('actor_id',actor.id));
end $$;

-- Preserve explicitly assigned pastoral and prayer team access across role changes.
create or replace function app_private.close_individual_permissions()
returns trigger language plpgsql security definer set search_path='' as $$
declare item record;
begin
  for item in
    update public.individual_permissions set updated_at=now(),
      status=case status when 'pending' then 'cancelled' else 'revoked' end
    where member_id=new.id and (status='pending' or (status='granted' and (
      new.auth_user_id is distinct from old.auth_user_id or new.status not in ('active','care')
      or (new.role in ('owner','admin') and capability not in ('pastoral','prayerTeam'))
      or (new.role='leader' and capability='attendanceCheck') or (new.role='welcome' and capability='newFamily')
    ))) returning id,capability,status
  loop
    perform public.record_audit_log('permission.individual.close','individual_permissions',item.id,null,
      jsonb_build_object('member_id',new.id,'capability',item.capability,'status',item.status),'{}'::jsonb);
  end loop;
  return new;
end $$;

-- Keep the request body separate from member records and audit events.
create table app_private.prayer_team_requests (
  id uuid primary key,
  received_at timestamptz not null default now(),
  requester_name text check (requester_name is null or char_length(requester_name) between 1 and 80),
  message text not null check (char_length(message) between 1 and 1200 and message ~ '[^[:space:]]')
);
create index prayer_team_requests_latest on app_private.prayer_team_requests(received_at desc, id desc);
alter table app_private.prayer_team_requests enable row level security;
revoke all on table app_private.prayer_team_requests from public, anon, authenticated, service_role;

-- The site handles anonymous intake through a write-only server call. The public
-- intake is bounded without retaining IP addresses or linking requests to accounts.
create function public.submit_prayer_team_request(
  p_id uuid, p_named boolean, p_name text, p_message text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  submitted_name text := case when p_named then nullif(btrim(p_name, E' \t\n\r'), '') end;
  submitted_message text := btrim(p_message, E' \t\n\r');
  existing app_private.prayer_team_requests%rowtype;
begin
  if p_id is null or p_named is null or submitted_message is null
    or char_length(submitted_message) not between 1 and 1200 or submitted_message !~ '[^[:space:]]'
    or (p_named and (submitted_name is null or char_length(submitted_name) > 80 or submitted_name !~ '[^[:space:]]'))
    then raise exception 'invalid_request' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('newavely:prayer-team-intake', 0));
  select * into existing from app_private.prayer_team_requests where id = p_id;
  if found then
    if existing.requester_name is distinct from submitted_name or existing.message is distinct from submitted_message
      then raise exception 'invalid_request' using errcode = '22023';
    end if;
    return;
  end if;

  if (select count(*) from (
    select 1 from app_private.prayer_team_requests
    where received_at >= now() - interval '1 hour' limit 120
  ) recent) >= 120 then raise exception 'intake_limit'; end if;

  insert into app_private.prayer_team_requests (id, requester_name, message)
  values (p_id, submitted_name, submitted_message);
end $$;
revoke all on function public.submit_prayer_team_request(uuid, boolean, text, text) from public, anon, authenticated, service_role;
grant execute on function public.submit_prayer_team_request(uuid, boolean, text, text) to service_role;

create function public.read_prayer_team_requests(p_before uuid default null)
returns table (id uuid, received_at timestamptz, requester_name text, message text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce('prayerTeam' = any(public.my_individual_permissions()), false)
    then raise exception 'access_denied' using errcode = '42501';
  end if;

  return query
    select r.id, r.received_at, r.requester_name, r.message
    from app_private.prayer_team_requests r
    where p_before is null or (r.received_at, r.id) < (
      select cursor.received_at, cursor.id from app_private.prayer_team_requests cursor where cursor.id = p_before
    )
    order by r.received_at desc, r.id desc
    limit 21;
end $$;
revoke all on function public.read_prayer_team_requests(uuid) from public, anon, authenticated, service_role;
grant execute on function public.read_prayer_team_requests(uuid) to authenticated;

-- Include registered site owners in the existing inbox RPC while retaining its execute privileges.
create or replace function public.read_prayer_team_requests(p_before uuid default null)
returns table (id uuid, received_at timestamptz, requester_name text, message text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null
    or exists (select 1 from public.deleted_auth_users where auth_user_id = auth.uid())
    or not (
      coalesce(public.current_member_role() = 'owner', false)
      or coalesce('prayerTeam' = any(public.my_individual_permissions()), false)
    ) then
    raise exception 'access_denied' using errcode = '42501';
  end if;

  return query
    select r.id, r.received_at, r.requester_name, r.message
    from app_private.prayer_team_requests r
    where p_before is null or (r.received_at, r.id) < (
      select cursor.received_at, cursor.id from app_private.prayer_team_requests cursor where cursor.id = p_before
    )
    order by r.received_at desc, r.id desc
    limit 21;
end $$;

-- Send ordered titles to the private bulletin reconciler. Lyrics and notes
-- never enter its source snapshot, draft history or public bulletin.
create or replace function app_private.bulletin_worship_source(p_day date)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object(
    'sermon', (
      select jsonb_build_object('id',s.id,'version',s.version,'title',s.data->>'title',
        'passage',s.data->>'passage','url',s.data->>'bibleUrl')
      from public.sermon_materials s
      where s.state='ready' and s.data->>'date'=to_char(p_day,'YYYY-MM-DD')
      order by s.updated_at desc,s.id limit 1
    ),
    'adsDigest', (
      select m.snapshot->>'digest' from app_private.worship_materials m
      join app_private.worship_tasks t on t.sunday=m.sunday and t.step='ads' and
        t.state='done' and t.basis=m.snapshot->>'digest'
      where m.sunday=p_day and not (m.snapshot ?| array['sheetError','sheetPending'])
    ),
    'musicTitles', (
      select coalesce((select jsonb_agg(song->>'title' order by pos)
        from jsonb_array_elements(p.songs) with ordinality as songs(song,pos)), '[]'::jsonb)
      from app_private.worship_music_plans p where p.sunday=p_day
    )
  )
$$;
revoke all on function app_private.bulletin_worship_source(date) from public,anon,authenticated,service_role;

-- A list request only receives titles and availability. A download request
-- receives one song from the exact revision visible to the service team.
create function public.read_worship_song_exports(p_day date,p_index integer default null,p_version integer default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor public.members := app_private.worship_assignment_actor();
  today date := (now() at time zone 'America/Los_Angeles')::date;
  plan app_private.worship_music_plans;
  song jsonb;
begin
  if actor.id is null or not (
    actor.role in ('owner','admin') or coalesce('ministryLead'=any(public.my_individual_permissions()),false)
    or exists(select from app_private.worship_team_assignments a where a.member_id=actor.id and a.team='service')
  ) then raise exception 'forbidden' using errcode='42501'; end if;

  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 or (p_index is null)<>(p_version is null)
    or p_index<0 or p_index>=20 or p_version<1 then raise exception 'invalid_input'; end if;
  if p_day>today+(7-extract(isodow from today)::int) and not app_private.bulletin_worship_sync_open(p_day)
    then raise exception 'week_locked'; end if;

  select * into plan from app_private.worship_music_plans p where p.sunday=p_day;
  if p_index is not null then
    if plan.revision is distinct from p_version then raise exception 'changed' using errcode='40001'; end if;
    song:=plan.songs->p_index;
    if song is null then return null; end if;
    return jsonb_build_object('title',song->>'title','flow',song->>'flow','partLyrics',song->'partLyrics');
  end if;

  return jsonb_build_object('version',coalesce(plan.revision,0),'ready',coalesce(plan.ready,false),'songs',coalesce((
    select jsonb_agg(jsonb_build_object('title',entry->>'title','downloadable',exists(
      select from jsonb_array_elements(entry->'partLyrics') lyric
      where lyric->>'text' ~ '[^[:space:]]' and exists (
        select from regexp_split_to_table(entry->>'flow',E'→|->|[\r\n]') as part(label)
        where regexp_replace(part.label,'^[[:space:]]+|[[:space:]]+$','','g')=lyric->>'label'
      )
    )) order by pos)
    from jsonb_array_elements(plan.songs) with ordinality as songs(entry,pos)
  ),'[]'::jsonb));
end $$;
revoke all on function public.read_worship_song_exports(date,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.read_worship_song_exports(date,integer,integer) to authenticated;

-- Individual permission RPCs require an authenticated user, not a server key.
-- Normalize explicit grants left by different public schema defaults.
revoke execute on function
  public.my_individual_permissions(),
  public.individual_permission_overview(),
  public.manage_individual_permission(text, uuid, text, public.member_role, uuid, text, date)
from public, anon, service_role;

-- Fresh install baseline for direct application reads and writes (not a lab upgrade).
grant select on public.audit_logs to authenticated;
grant select,insert,delete on public.attendance_events,public.deleted_auth_users to authenticated;
grant select,insert,update on public.admin_feedback_messages,public.attendance_records,
  public.care_followups,public.member_custom_field_definitions,public.member_link_requests to authenticated;
grant select,insert,update,delete on public.members,public.groups,public.member_status_messages to authenticated;
grant select on public.calendar_events to authenticated;
grant select on public.members,public.groups,public.attendance_events,public.attendance_extra_counts to service_role;
grant select,insert,update on public.attendance_records,public.new_family_applicants to service_role;
grant insert on public.audit_logs to service_role;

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

-- Only the application schema and its migration owner. Do not alter managed schemas.
-- PUBLIC's global PostgreSQL function default must still be revoked per new signature.
alter default privileges for role postgres in schema public
  revoke all on tables from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on sequences from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke execute on functions from public, anon, authenticated, service_role;

-- 124: summary returns counts only; the detail view pages by person, not follow-up.
-- Leave pastoral_followups() intact for clients still running the previous release.
create or replace function public.pastoral_contacts(p_page integer default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor_id uuid := (app_private.worship_assignment_actor()).id;
  result jsonb;
begin
  if actor_id is null or ('pastoral'=any(public.my_individual_permissions())) is not true then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_page < 1 then raise exception 'invalid page' using errcode='22023'; end if;

  with assigned as (
    select f.id, f.member_id, f.status, f.created_at
    from public.care_followups f join public.members m on m.id=f.member_id
    where f.assigned_to_member_id=actor_id and f.status<>'resolved' and m.status in ('active','care')
  )
  select case when p_page is null then (
    select jsonb_build_object('total', count(distinct member_id),
      'needed', count(distinct member_id) filter (where status='needed'))
    from assigned
  ) else (
    -- A pending contact takes precedence, even if a different task is newer.
    with people as (
      select distinct on (member_id) * from assigned
      order by member_id, (status='needed') desc, created_at desc, id
    ), page as (
      select * from people order by (status='needed') desc, created_at desc, id
      limit 51 offset (p_page::bigint-1)*50
    )
    select jsonb_build_object('hasNext', (select count(*)>50 from page),
      'items', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', m.name, 'phone', m.phone, 'status', p.status)
        order by (p.status='needed') desc, p.created_at desc, p.id)
        from (select * from page order by (status='needed') desc, created_at desc, id limit 50) p
        join public.members m on m.id=p.member_id), '[]'::jsonb))
  ) end into result;
  return result;
end $$;
revoke all on function public.pastoral_contacts(integer) from public,anon,authenticated,service_role;
grant execute on function public.pastoral_contacts(integer) to authenticated;

-- 125: group-wide consent is separate from attendance-limited session consent.
-- Keep only the current membership boundary; never retain a roster per prayer.
create table app_private.group_prayer_membership (
  member uuid primary key references public.members on delete cascade,
  scope uuid not null default gen_random_uuid(),
  since timestamptz not null default clock_timestamp()
);
create table app_private.group_prayers (
  id uuid primary key default gen_random_uuid(),
  account uuid not null references auth.users on delete cascade,
  member uuid not null references public.members on delete cascade,
  group_id uuid references public.groups on delete set null,
  group_name text not null,
  scope uuid not null,
  shared_at timestamptz not null,
  shared_day date not null,
  body text not null check (length(body) between 1 and 1500 and body ~ '[^[:space:]]'),
  revision uuid not null default gen_random_uuid()
);
create index group_prayers_board on app_private.group_prayers(group_id, shared_at);
create index group_prayers_archive on app_private.group_prayers(account, member, shared_day desc);
alter table app_private.group_prayer_membership enable row level security;
alter table app_private.group_prayers enable row level security;
revoke all on app_private.group_prayer_membership, app_private.group_prayers from public,anon,authenticated,service_role;

create function app_private.reset_group_prayer_membership()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' or new.group_id is distinct from old.group_id
    or new.auth_user_id is distinct from old.auth_user_id
    or (new.status in ('active','care')) is distinct from (old.status in ('active','care'))
    or (new.custom_fields @> '{"test_account":true}') is distinct from (old.custom_fields @> '{"test_account":true}')
    or (coalesce(trim(new.email),'') ilike '%@merged.local') <> (coalesce(trim(old.email),'') ilike '%@merged.local') then
    insert into app_private.group_prayer_membership(member) values(new.id)
    on conflict(member) do update set scope=excluded.scope, since=excluded.since;
  end if;
  return new;
end; $$;
revoke all on function app_private.reset_group_prayer_membership() from public,anon,authenticated,service_role;
create trigger reset_group_prayer_membership after insert or update of group_id,auth_user_id,status,custom_fields,email
  on public.members for each row execute function app_private.reset_group_prayer_membership();
insert into app_private.group_prayer_membership(member) select id from public.members on conflict do nothing;

create function public.my_group_prayers(expected_account uuid, expected_member uuid, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members;
  membership app_private.group_prayer_membership;
  group_name text;
  stamp timestamptz;
  post_id uuid;
  action_name text;
begin
  if op='group_prayer_share' then
    -- Serialize a submission with changes to the writer's group or linked account.
    perform 1 from public.members where id=expected_member and auth_user_id=auth.uid() for share;
  end if;
  me := app_private.space_actor(expected_account,expected_member);
  stamp := clock_timestamp();
  if op='group_prayer_delete' then
    delete from app_private.group_prayers p
      where p.id=(args->>'id')::uuid and p.revision=(args->>'revision')::uuid
        and p.account=auth.uid() and p.member=me.id returning p.id into post_id;
    action_name := 'prayer.share.withdraw';
  else
    select g.name into group_name from public.groups g where g.id=me.group_id
      and g.name not like '%공동체 리더%' and not (me.custom_fields @> '{"test_account":true}');
    if group_name is null then
      if op='group_prayers' then return '{"items":[]}'::jsonb; end if;
      return null;
    end if;
    select * into strict membership from app_private.group_prayer_membership where member=me.id;
    if op='group_prayers' then
      return jsonb_build_object('groupName',group_name,'scope',membership.scope,'now',stamp,'items',coalesce((
        select jsonb_agg(jsonb_build_object('id',p.id,'body',p.body,'name',m.name,
          'avatar',jsonb_build_object('kind','preset','preset',case
            when m.custom_fields->'profile_avatar'->>'kind'='preset'
              and app_private.is_member_avatar_preset(m.custom_fields->'profile_avatar'->>'preset')
            then m.custom_fields->'profile_avatar'->>'preset' else 'default' end),
          'until',p.shared_at+interval '168 hours',
          'revision',case when p.member=me.id and p.account=auth.uid() then p.revision end)
          order by p.shared_at,p.id)
        from app_private.group_prayers p
        join app_private.group_prayer_membership a on a.member=p.member and a.scope=p.scope
        join public.members m on m.id=p.member and m.auth_user_id=p.account and m.group_id=p.group_id
        where p.group_id=me.group_id and p.shared_at>=membership.since and p.shared_at>stamp-interval '168 hours'
          and m.status in ('active','care') and not (m.custom_fields @> '{"test_account":true}')
          and coalesce(trim(m.email),'') not ilike '%@merged.local'
          and not exists(select from public.deleted_auth_users where auth_user_id=p.account)
      ),'[]'::jsonb));
    end if;
    if op is distinct from 'group_prayer_share' or args->>'scope' is distinct from membership.scope::text
      or args->'consent' is distinct from 'true'::jsonb or jsonb_typeof(args->'body') is distinct from 'string'
      or length(args->>'body')>1500 or args->>'body' !~ '[^[:space:]]' then return null; end if;
    if not (args ? 'id' or args ? 'revision') then
      insert into app_private.group_prayers(account,member,group_id,group_name,scope,shared_at,shared_day,body)
        values(auth.uid(),me.id,me.group_id,group_name,membership.scope,stamp,
          (stamp at time zone 'America/Los_Angeles')::date,trim(args->>'body')) returning id into post_id;
      action_name := 'prayer.share.create';
    else
      update app_private.group_prayers p set body=trim(args->>'body'),revision=gen_random_uuid()
        where p.id=(args->>'id')::uuid and p.revision=(args->>'revision')::uuid
          and p.member=me.id and p.account=auth.uid() and p.group_id=me.group_id and p.scope=membership.scope
          and p.shared_at>stamp-interval '168 hours' returning p.id into post_id;
      action_name := 'prayer.share.update';
    end if;
  end if;
  if post_id is null then return '{"error":"changed"}'::jsonb; end if;
  perform public.record_audit_log(action_name,'group_prayers',post_id,null,null,'{}'::jsonb);
  return '{"ok":true}'::jsonb;
end; $$;
revoke all on function public.my_group_prayers(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.my_group_prayers(uuid,uuid,text,jsonb) to authenticated;

create or replace function public.my_shared_prayer_history(
  expected_account uuid, expected_member uuid, p_kind text, p_offset integer, p_month text default null
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account, expected_member);
  month_start date := app_private.space_history_month(p_month);
  result jsonb;
begin
  if p_kind is null or p_kind not in ('prayer','group')
    or p_offset is null or p_offset < 0 then
    raise exception 'invalid prayer history filter' using errcode='22023';
  end if;

  -- The board still uses attended(), including its sharing deadline. Only this
  -- identity-bound read can retrieve the author's own retained past posts.
  with mine as materialized (
    select p.session_id, g.event_date, t.name as group_name, false as group_post,
      case when g.prayer_id is not null then 'prayer' else 'group' end as kind
    from app_private.shared_prayers p
    join app_private.gatherings g on g.id=p.session_id
    join app_private.self_checkins c on (c.session_id,c.account,c.member)=(p.session_id,p.account,p.member)
    left join public.groups t on t.id=g.group_id
    where p.account=auth.uid() and p.member=me.id and not p.hidden and not p.managed
      and (month_start is null or (g.event_date >= month_start and g.event_date < month_start + interval '1 month'))
      and not g.cancelled and not g.prayer_sharing_closed
      and c.confirmed_at is not null and c.revoked_at is null and not c.self_reported
      and (
        exists (select from public.prayer_meetings m where m.id=g.prayer_id and m.event_date=g.event_date)
        or (g.group_id is not null and exists (
          select from public.attendance_events e join public.attendance_records a on a.event_id=e.id
          where e.id=g.event_id and e.event_date=g.event_date and e.title='순모임'
            and a.member_id=me.id and a.status='present'
        ))
      )
    union all
    select p.id,p.shared_day,p.group_name,true,'group'
    from app_private.group_prayers p
    where p.account=auth.uid() and p.member=me.id
      and (month_start is null or (p.shared_day>=month_start and p.shared_day<month_start+interval '1 month'))
  ), counts as (
    select count(*) filter (where kind='prayer') as prayer,
      count(*) filter (where kind='group') as groups,
      count(*) filter (where kind=p_kind) as selected
    from mine
  ), page as (
    select * from mine where kind=p_kind
    order by event_date desc, session_id desc limit 8 offset p_offset
  )
  select jsonb_build_object(
    'counts', jsonb_build_object('prayer', counts.prayer, 'group', counts.groups),
    'more', counts.selected > p_offset::bigint + 8,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('session', page.session_id, 'date', page.event_date,
        'groupName', page.group_name, 'body', coalesce(gp.body,p.body)) ||
        case when page.group_post then jsonb_build_object('groupRevision',gp.revision) else '{}'::jsonb end
        order by page.event_date desc, page.session_id desc)
      from page left join app_private.group_prayers gp
        on page.group_post and gp.id=page.session_id and gp.account=auth.uid() and gp.member=me.id
      left join app_private.shared_prayers p
        on not page.group_post and p.session_id=page.session_id and p.account=auth.uid() and p.member=me.id
    ), '[]'::jsonb)
  ) into result from counts;
  return result;
end; $$;
revoke all on function public.my_shared_prayer_history(uuid,uuid,text,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.my_shared_prayer_history(uuid,uuid,text,integer,text) to authenticated;

-- One person per task per Sunday. A transfer never changes team membership or the task revision.
create table app_private.worship_duties (
  sunday date not null check (sunday between date '2000-01-01' and date '2099-12-31' and extract(isodow from sunday)=7),
  step text not null check (step in ('sermon','music','ads','sermonSlides','adSlides','bulletin','script')),
  member_id uuid not null references public.members(id) on delete cascade,
  account uuid not null references auth.users(id) on delete cascade,
  token uuid not null default gen_random_uuid(),
  primary key (sunday,step)
);
create index worship_person_week on app_private.worship_duties(member_id,sunday);
alter table app_private.worship_duties enable row level security;
revoke all on app_private.worship_duties from public,anon,authenticated,service_role;

create function app_private.duty_sunday() returns date language sql stable set search_path='' as $$
  select d + (7-extract(isodow from d)::int) from (select (now() at time zone 'America/Los_Angeles')::date d) x
$$;
revoke all on function app_private.duty_sunday() from public,anon,authenticated,service_role;

create function app_private.duty_account(m public.members) returns boolean language sql stable set search_path='' as $$
  select m.auth_user_id is not null and m.status in ('active','care')
    and coalesce(m.email,'') not ilike '%@merged.local' and m.custom_fields->>'test_account' is distinct from 'true'
    and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
$$;
revoke all on function app_private.duty_account(public.members) from public,anon,authenticated,service_role;

-- Use the same local week and optional early opening for discovery and for every read.
create function app_private.active_worship_duties(m public.members) returns table(day date,task text)
language sql stable set search_path='' as $$
  select d.sunday,d.step from app_private.worship_duties d
  where d.member_id=m.id and d.account=m.auth_user_id and app_private.duty_account(m)
    and (d.sunday=app_private.duty_sunday() or (d.sunday=app_private.duty_sunday()+7
      and exists(select from app_private.worship_early_openings o where o.sunday=d.sunday)))
$$;
revoke all on function app_private.active_worship_duties(public.members) from public,anon,authenticated,service_role;

create function public.my_worship_access() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor public.members:=app_private.worship_assignment_actor();
begin
  if actor.id is null then raise exception 'forbidden' using errcode='42501'; end if;
  return jsonb_build_object('teams',public.worship_team_assignments(),
    'duties',coalesce((select jsonb_agg(to_jsonb(a) order by day,task) from app_private.active_worship_duties(actor) a),'[]'));
end $$;

-- No member directory in the layout. Only managers can search for eligible linked accounts.
create function public.worship_duty_roster(p_search text default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor public.members:=app_private.worship_assignment_actor();
  first_day date:=app_private.duty_sunday();
begin
  if actor.id is null or actor.role not in ('owner','admin') then raise exception 'forbidden' using errcode='42501'; end if;
  if p_search is not null then
    if length(btrim(p_search)) not between 1 and 60 then raise exception 'invalid'; end if;
    return coalesce((select jsonb_agg(to_jsonb(c)) from (
      select m.id,m.name,g.name as community from public.members m left join public.groups g on g.id=m.group_id
      where app_private.duty_account(m) and (actor.role='owner' or m.role<>'owner')
        and strpos(lower(m.name),lower(btrim(p_search)))>0
      order by m.name,g.name,m.id limit 20) c),'[]');
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('day',d.sunday,'task',d.step,'token',d.token,
    'name',m.name,'community',g.name,'eligible',app_private.duty_account(m) and d.account=m.auth_user_id)
    order by d.sunday,d.step) from app_private.worship_duties d
    join public.members m on m.id=d.member_id left join public.groups g on g.id=m.group_id
    where d.sunday between first_day and first_day+357),'[]');
end $$;

create function public.set_worship_duty(p_step text,p_first date,p_weeks integer,p_member uuid,p_expected uuid[])
returns void language plpgsql security definer set search_path='' as $$
declare actor public.members:=app_private.worship_assignment_actor();
  target public.members;
  first_day date:=app_private.duty_sunday();
  last_day date;
  previous uuid[];
  replaced jsonb;
begin
  if actor.id is null or actor.role not in ('owner','admin') then raise exception 'forbidden' using errcode='42501'; end if;
  if p_step is null or p_step not in ('sermon','music','ads','sermonSlides','adSlides','bulletin','script')
    or p_first is null or p_first not between first_day and first_day+357 or extract(isodow from p_first)<>7
    or p_weeks is null or p_weeks not between 1 and 52 or p_expected is null then raise exception 'invalid'; end if;
  last_day:=p_first+7*(p_weeks-1);
  if last_day>first_day+357 then raise exception 'invalid'; end if;
  perform pg_advisory_xact_lock(84002,1);
  if p_member is not null then
    select * into target from public.members where id=p_member for update;
    if not found or not app_private.duty_account(target) or (target.role='owner' and actor.role<>'owner')
      then raise exception 'forbidden' using errcode='42501'; end if;
  end if;
  if actor.role<>'owner' and exists(select from app_private.worship_duties d join public.members m on m.id=d.member_id
    where d.step=p_step and d.sunday between p_first and last_day and m.role='owner')
    then raise exception 'forbidden' using errcode='42501'; end if;
  select coalesce(array_agg(token order by sunday),'{}'),
    jsonb_agg(jsonb_build_object('day',sunday,'member',member_id) order by sunday)
    into previous,replaced from app_private.worship_duties where step=p_step and sunday between p_first and last_day;
  if previous is distinct from p_expected or (p_member is null and cardinality(previous)=0)
    then raise exception 'changed' using errcode='40001'; end if;
  delete from app_private.worship_duties where step=p_step and sunday between p_first and last_day;
  if p_member is not null then
    insert into app_private.worship_duties(sunday,step,member_id,account)
      select p_first+7*i,p_step,target.id,target.auth_user_id from generate_series(0,p_weeks-1) i;
  end if;
  perform public.record_audit_log('worship.duty','worship_duties',null,null,null,
    jsonb_build_object('task',p_step,'first',p_first,'last',last_day,'member',p_member,'previous',replaced));
end $$;

-- Match the publication gate in worship_week_for_viewer. Neither drafts nor past edits are an archive.
create function app_private.duty_script(p_day date) returns text language sql stable set search_path='' as $$
  select t.published from app_private.worship_tasks t
  join app_private.worship_materials m on m.sunday=t.sunday
  join app_private.worship_tasks a on a.sunday=t.sunday and a.step='ads'
  where t.sunday=p_day and t.step='script' and a.state='done' and a.basis=m.snapshot->>'digest'
    and not (m.snapshot ? 'sheetError') and t.published_basis=md5(jsonb_build_array(p_day,
      (select s.id::text||':'||s.version from public.sermon_materials s where s.data->>'date'=to_char(p_day,'YYYY-MM-DD')
        order by (s.state='ready') desc,s.updated_at desc,s.id limit 1),m.snapshot->>'digest')::text)
$$;
revoke all on function app_private.duty_script(date) from public,anon,authenticated,service_role;

create function public.read_worship_duty(p_day date,p_step text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor public.members:=app_private.worship_assignment_actor();
  first_day date:=app_private.duty_sunday();
  assigned date[];
  item app_private.worship_tasks;
  final_text text;
  history date[];
  approved jsonb;
  music jsonb;
begin
  if actor.id is null or p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 then raise exception 'forbidden' using errcode='42501'; end if;
  assigned:=array(select day from app_private.active_worship_duties(actor) where task=p_step order by day);
  if cardinality(assigned)=0 or (not (p_day=any(assigned)) and not (p_step='script' and p_day<first_day))
    then raise exception 'forbidden' using errcode='42501'; end if;
  if p_step='script' then
    final_text:=app_private.duty_script(p_day);
    history:=array(select t.sunday from app_private.worship_tasks t where t.step='script' and t.sunday<first_day
      and t.published is not null and app_private.duty_script(t.sunday) is not null order by t.sunday desc);
    return jsonb_build_object('day',p_day,'task',p_step,'assigned',assigned,'published',final_text,'history',history);
  end if;
  select * into item from app_private.worship_tasks where sunday=p_day and step=p_step;
  if p_step='music' then
    select jsonb_build_object('songs',songs,'version',revision,'day',p_day,'ready',true,'editable',false,'memo','','task',null)
      into music from app_private.worship_music_plans where sunday=p_day and ready;
  elsif p_step='ads' then
    select a.rows into approved from app_private.announcement_approvals a join app_private.announcement_weeks w
      on w.sunday=a.sunday and w.revision=a.revision where a.sunday=p_day and item.state='done' and a.digest=item.basis;
  end if;
  return jsonb_build_object('day',p_day,'task',p_step,'assigned',assigned,'state',coalesce(item.state,'todo'),
    'note',item.note,'music',music,'approved',approved);
end $$;

revoke all on function public.my_worship_access(),public.worship_duty_roster(text),
  public.set_worship_duty(text,date,integer,uuid,uuid[]),public.read_worship_duty(date,text) from public,anon,authenticated,service_role;
grant execute on function public.my_worship_access(),public.worship_duty_roster(text),
  public.set_worship_duty(text,date,integer,uuid,uuid[]),public.read_worship_duty(date,text) to authenticated;

-- Keep original IDs for gatherings and private prayers. No in-place recycling of groups.
alter table public.groups add column archived_year integer;
create policy active_groups_only on public.groups as restrictive for all to authenticated
  using (archived_year is null) with check (archived_year is null);

create or replace function public.get_public_dashboard_groups()
returns table(id uuid,name text,leader_member_id uuid,leader_name text)
language sql stable security definer set search_path='' as $$
  select g.id,g.name,g.leader_member_id,coalesce(l.name,'미배정')
  from public.groups g left join public.members l on l.id=g.leader_member_id
  where public.is_registered_member() and g.archived_year is null order by g.name
$$;
revoke all on function public.get_public_dashboard_groups() from public,anon,authenticated,service_role;
grant execute on function public.get_public_dashboard_groups() to authenticated;

-- A stale form or privileged assignment RPC must not reconnect an archived group.
create function app_private.check_group_year() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.group_id is not null then
    perform 1 from public.groups where id=new.group_id and archived_year is null for share;
    if not found then raise exception 'obsolete group' using errcode='23503'; end if;
  end if;
  return new;
end $$;
revoke all on function app_private.check_group_year() from public,anon,authenticated,service_role;
create trigger check_group_year before insert or update of group_id on public.members
  for each row execute function app_private.check_group_year();

create table app_private.group_year_plan (
  singleton boolean primary key default true check(singleton),
  active_year int not null default 2026,
  revision uuid not null default gen_random_uuid(),
  basis text,
  draft jsonb,
  names text[],
  saved_at timestamptz
);
insert into app_private.group_year_plan default values;
create table app_private.group_year_history (
  id uuid primary key default gen_random_uuid(),
  season int not null,
  captured_at timestamptz not null default now(),
  final boolean not null,
  roster jsonb not null,
  unique(season,final)
);
alter table app_private.group_year_history enable row level security;
alter table app_private.group_year_plan enable row level security;
revoke all on app_private.group_year_history,app_private.group_year_plan from public,anon,authenticated,service_role;

-- Only the roster needed for planning. Unassigned newcomers stay in the welcome workflow.
create function app_private.year_roster() returns jsonb language sql stable set search_path='' as $$
  with live as (
    select g.id,g.name,g.leader_member_id as "leaderId",l.name as "leaderName",g.target_size as capacity
    from public.groups g left join public.members l on l.id=g.leader_member_id
    where g.archived_year is null and g.name not like '%공동체 리더%'
  ), people as (
    select m.id,m.name,m.group_id as "groupId",m.role,m.status
    from public.members m left join live g on g.id=m.group_id
    where ((g.id is not null and m.status<>'inactive') or (m.group_id is null and m.status in ('active','care')))
      and coalesce(m.email,'') not ilike '%@merged.local'
      and m.custom_fields->>'test_account' is distinct from 'true'
      and m.custom_fields->>'role_lab' is distinct from 'true'
      and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
  )
  select jsonb_build_object(
    'groups',coalesce((select jsonb_agg(g order by g.name,g.id) from live g),'[]'),
    'members',coalesce((select jsonb_agg(p order by p.name,p.id) from people p),'[]'),
    'excluded', (select count(*) from public.members m join live g on m.group_id=g.id
      where not exists(select from people p where p.id=m.id)))
$$;
revoke all on function app_private.year_roster() from public,anon,authenticated,service_role;

-- Year-end roster, not a reconstruction of membership on each meeting day.
create function app_private.capture_group_year(y int, live jsonb, closing boolean)
returns void language sql set search_path='' as $$
  with people as (
    select * from jsonb_to_recordset(live->'members') as p(id uuid,name text,"groupId" uuid,role text)
    where "groupId" is not null
  ), events as (
    select id,event_date from public.attendance_events where title='순모임'
      and event_date between make_date(y,1,1) and least(make_date(y,12,31),(now() at time zone 'America/Los_Angeles')::date)
  ), rates as (
    select p."groupId",round(100.0 * count(distinct (p.id,e.event_date)) filter(where r.status='present')
      / nullif(count(distinct p.id)*(select count(distinct event_date) from events),0)) as rate
    from people p left join public.attendance_records r on r.member_id=p.id and r.event_id in (select id from events)
    left join events e on e.id=r.event_id group by p."groupId"
  )
  insert into app_private.group_year_history(season,final,roster)
    select y,closing,jsonb_build_object(
      'groups',coalesce((select jsonb_agg(g || jsonb_build_object('rate',r.rate) order by g->>'name',g->>'id')
        from jsonb_array_elements(live->'groups') g left join rates r on r."groupId"=(g->>'id')::uuid),'[]'),
      'members',coalesce((select jsonb_agg(p order by p.name,p.id) from people p),'[]'))
    where jsonb_array_length(live->'groups')>0
$$;
revoke all on function app_private.capture_group_year(int,jsonb,boolean) from public,anon,authenticated,service_role;
-- Preserve the 2026 roster at installation. No changes to current membership.
select app_private.capture_group_year(2026,app_private.year_roster(),false);

create function app_private.year_manager() returns public.member_role
language plpgsql stable set search_path='' as $$
declare manager public.member_role;
begin
  select role into manager from public.members m where m.auth_user_id=auth.uid()
    and app_private.duty_account(m) and role in ('owner','admin')
    and m.custom_fields->>'role_lab' is distinct from 'true';
  if manager is null then raise exception 'forbidden' using errcode='42501'; end if;
  return manager;
end $$;
revoke all on function app_private.year_manager() from public,anon,authenticated,service_role;

create function public.read_group_year(p_archive uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare manager public.member_role:=app_private.year_manager();
  plan app_private.group_year_plan; live jsonb; fingerprint text;
begin
  if p_archive is not null then
    return (select roster from app_private.group_year_history where id=p_archive);
  end if;
  select * into strict plan from app_private.group_year_plan;
  live:=app_private.year_roster();
  fingerprint:=md5(live::text);
  return live || jsonb_build_object('year',plan.active_year,'revision',plan.revision,'basis',fingerprint,
    'draft',plan.draft,'names',plan.names,'savedAt',plan.saved_at,'stale',coalesce(plan.basis<>fingerprint,false),
    'owner',manager='owner','archives',coalesce((select jsonb_agg(jsonb_build_object('id',id,'year',season,
       'date',captured_at,'final',final) order by season desc,final desc) from app_private.group_year_history),'[]'));
end $$;
revoke all on function public.read_group_year(uuid) from public,anon,authenticated,service_role;
grant execute on function public.read_group_year(uuid) to authenticated;

-- Draft rows may still lack a group or leader. Applying requires complete, explicit decisions.
create function public.manage_group_year(p_year int,p_revision uuid,p_basis text,p_operation text,
  p_rows jsonb default null,p_confirm text default null,p_names text[] default null) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='5s' as $$
declare manager public.member_role:=app_private.year_manager();
  plan app_private.group_year_plan; live jsonb; new_groups jsonb;
begin
  select * into strict plan from app_private.group_year_plan for update;
  if p_year is distinct from plan.active_year+1 or p_revision is distinct from plan.revision then
    raise exception 'stale' using errcode='40001';
  end if;
  if p_operation='activate' then
    -- Block concurrent inserts, movements, renames and role changes until commit.
    lock table public.groups,public.members in share row exclusive mode;
    manager:=app_private.year_manager();
  end if;
  live:=app_private.year_roster();
  if p_basis is distinct from md5(live::text) then raise exception 'stale' using errcode='40001'; end if;
  if p_operation='save' then
    if p_names is null or cardinality(p_names)>100 or coalesce(array_ndims(p_names),1)<>1
      or exists(select from unnest(p_names) n where n is null or length(n) not between 1 and 60 or n<>btrim(n)
        or n ~ '[[:cntrl:]]' or lower(regexp_replace(n,'[[:space:]]','','g')) in ('','미배정','보류','#hold')
        or regexp_replace(n,'[[:space:]]','','g') like '%공동체리더%')
      or (select count(distinct lower(regexp_replace(n,'[[:space:]]','','g'))) from unnest(p_names) n)<>cardinality(p_names)
      or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)>1500
      or octet_length(p_rows::text)>400000 or exists (
        select from jsonb_array_elements(p_rows) item
        where jsonb_typeof(item->'id') is distinct from 'string' or jsonb_typeof(item->'group') is distinct from 'string'
          or item->>'duty' is null or item->>'duty' not in ('member','staff','assistant','hold')
          or item - 'id' - 'group' - 'duty' <> '{}'::jsonb
          or (item->>'group'<>'' and not (item->>'group'=any(p_names)))
          or not exists(select from jsonb_array_elements(live->'members') m where m->>'id'=item->>'id'))
      or (select count(distinct item->>'id') from jsonb_array_elements(p_rows) item)<>jsonb_array_length(p_rows)
    then raise exception 'invalid' using errcode='22023'; end if;
    update app_private.group_year_plan set draft=p_rows,names=p_names,basis=p_basis,revision=gen_random_uuid(),saved_at=now();
  elsif p_operation='activate' and p_rows is null and p_confirm=p_year::text then
    if plan.basis is distinct from p_basis or plan.draft is null then raise exception 'stale' using errcode='40001'; end if;
    if manager<>'owner' and exists(select from public.members m join public.groups g on m.group_id=g.id
      where g.archived_year is null and g.name not like '%공동체 리더%' and m.role='owner') then
      raise exception 'owner required' using errcode='42501';
    end if;
    if exists(select from public.members where custom_fields->>'role_lab'='true') then
      raise exception 'lab protected' using errcode='42501';
    end if;
    if jsonb_array_length(plan.draft)<>jsonb_array_length(live->'members')
      or cardinality(plan.names)=0 or exists(select from unnest(plan.names) n where
         (select count(*) from jsonb_array_elements(plan.draft) item where item->>'group'=n and item->>'duty'='staff')<>1)
      or exists (
        select from jsonb_to_recordset(plan.draft) a(id uuid,"group" text,duty text)
        join public.members m on m.id=a.id
        where (a."group"='')<>(a.duty='hold') or (a."group"<>'' and btrim(a."group")='')
          or (a.duty in ('staff','assistant') and (m.status='new' or m.role='welcome'))
          or (a.duty='assistant' and m.role in ('owner','admin','leader'))
          or (manager<>'owner' and m.role='owner' and a.duty<>'hold'))
    then raise exception 'invalid' using errcode='22023'; end if;

    perform app_private.capture_group_year(plan.active_year,live,true);
    update public.groups set archived_year=plan.active_year,leader_member_id=null,updated_at=now()
      where archived_year is null and name not like '%공동체 리더%';
    with added as (
      insert into public.groups(name,leader_member_id,target_size)
        select a."group",a.id,coalesce((select (g->>'capacity')::int from jsonb_array_elements(live->'groups') g
          where g->>'name'=a."group" limit 1),12)
        from jsonb_to_recordset(plan.draft) a(id uuid,"group" text,duty text) where a.duty='staff'
        returning id,name
    ) select jsonb_object_agg(name,id) into new_groups from added;

    -- Detach excluded records without changing their role/status. Run existing privacy triggers.
    update public.members m set group_id=null,updated_at=now()
      from public.groups g where m.group_id=g.id and g.archived_year=plan.active_year
      and not exists(select from jsonb_array_elements(plan.draft) a where a->>'id'=m.id::text);
    update public.members m set group_id=(new_groups->>a."group")::uuid,
      role=case when m.role in ('owner','admin','leader','welcome') then m.role
        when a.duty='hold' then 'member'::public.member_role else a.duty::public.member_role end,
      updated_at=now()
      from jsonb_to_recordset(plan.draft) a(id uuid,"group" text,duty text)
      where m.id=a.id and (a.duty<>'hold' or m.group_id is not null or m.role in ('staff','assistant'));
    -- A whole-year reassignment is not a new arrival.
    delete from app_private.inbox_arrivals where group_id in
      (select value::uuid from jsonb_each_text(new_groups));
    update app_private.group_year_plan set active_year=p_year,draft=null,names=null,basis=null,revision=gen_random_uuid(),saved_at=null;
  else raise exception 'invalid' using errcode='22023';
  end if;
  perform public.record_audit_log('groups.year.'||p_operation,'groups',null,null,null,
    jsonb_build_object('year',p_year,'revision',plan.revision,'count',jsonb_array_length(coalesce(p_rows,plan.draft))));
  return public.read_group_year();
end $$;
revoke all on function public.manage_group_year(int,uuid,text,text,jsonb,text,text[]) from public,anon,authenticated,service_role;
grant execute on function public.manage_group_year(int,uuid,text,text,jsonb,text,text[]) to authenticated;

-- A read-only running order, never a second copy of the bulletin or a duty grant.
create function public.read_worship_cue(p_day date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.members := app_private.worship_assignment_actor();
  grants text[] := coalesce(public.my_individual_permissions(),'{}');
  teams text[];
  scope text;
  w jsonb;
  issue jsonb;
  draft boolean;
  lineup jsonb;
  announcements jsonb;
  can_ads boolean;
  can_music boolean;
  digest text;
  song_titles jsonb;
  pastor jsonb;
  host_name text;
  prayer text;
begin
  if auth.uid() is null or actor.id is null then raise exception 'forbidden' using errcode='42501'; end if;
  select array(select a.team from app_private.worship_team_assignments a where a.member_id=actor.id) into teams;
  if actor.role not in ('owner','admin','leader') and not (grants && array['sermons','bulletin','publish','sheetSync','ministryLead']) then
    if 'service'=any(teams) then scope:='service';
    elsif 'music'=any(teams) then scope:='music';
    else raise exception 'forbidden' using errcode='42501'; end if;
  end if;
  -- Reuse the board's account, assignment and Seattle week gates. Do not return the board payload.
  w:=app_private.worship_week_for_viewer(p_day,p_team=>scope);
  can_ads:='read'=any(app_private.announcement_permissions(actor));
  can_music:=actor.role in ('owner','admin') or 'ministryLead'=any(grants) or teams && array['service','music'];
  select case when (w->>'canBulletin')::boolean then coalesce(b.draft_content,b.content)
      when b.published then b.content end,
    (w->>'canBulletin')::boolean and b.draft_content is not null and b.draft_content is distinct from b.content
    into issue,draft from public.bulletin b where b.event_date=p_day;
  if issue#>>'{sections,0,visible}'='true' then
    select jsonb_agg(jsonb_build_object('title',r->>'title','person',r->>'person','body',r->>'body') order by i)
      into lineup from jsonb_array_elements(issue#>'{sections,0,rows}') with ordinality a(r,i)
      where regexp_replace(r->>'title','[[:space:]]','','g') in
        ('환영및광고','예배시작광고','인도','사회','경배와찬양','찬양과경배','찬양','기도','대표기도',
         '성경봉독','말씀','설교','결단찬양','축도','파송찬양','예배후광고');
  end if;
  if actor.role in ('owner','admin') or 'bulletin'=any(grants) then
    select r.names[1+((p_day-r.start_date)/7)%cardinality(r.names)] into prayer
      from public.bulletin_prayer_roster r where r.start_date<=p_day and cardinality(r.names)>0;
  end if;
  if actor.role in ('owner','admin') then
    select m.name into host_name from app_private.worship_duties d join public.members m on m.id=d.member_id
      where d.step='script' and d.sunday=p_day and d.account=m.auth_user_id and app_private.duty_account(m);
  end if;
  if (w->>'canSermon')::boolean or (w->>'canBulletin')::boolean then
    select jsonb_build_object('title',s.data->>'title','passage',s.data->>'passage','preacher',s.data->>'preacher')
      into pastor from public.sermon_materials s where s.state='ready' and s.data->>'date'=to_char(p_day,'YYYY-MM-DD')
      order by s.updated_at desc,s.id limit 1;
  end if;
  if can_music then
    select case when p.ready then (select jsonb_agg(song->>'title' order by pos)
      from jsonb_array_elements(p.songs) with ordinality a(song,pos)) else '[]'::jsonb end
      into song_titles from app_private.worship_music_plans p where p.sunday=p_day;
  end if;
  if can_ads and (w#>>'{tasks,ads,state}')='done'
    and w#>>'{tasks,ads,basis}'=w#>>'{materials,digest}'
    and not ((w->'materials') ?| array['sheetError','sheetPending']) then
    digest:=w#>>'{materials,digest}';
    select jsonb_agg(jsonb_build_object('phase',r->>'phase','title',r->>'title','body',r->>'body','url',r->>'url') order by i)
      into announcements from app_private.announcement_weeks a,
        lateral jsonb_array_elements(a.rows) with ordinality e(r,i)
      where a.sunday=p_day and a.digest=w#>>'{materials,digest}';
  end if;
  return jsonb_strip_nulls(jsonb_build_object('day',p_day,'current',app_private.duty_sunday(),
    'early',w->'nextOpen','team',scope,'time',issue->>'time','draft',draft,'order',lineup,
    'publishedOnly',not ((w->>'canSermon')::boolean or (w->>'canBulletin')::boolean),
    'prayer',prayer,'host',coalesce(host_name,nullif(w#>>'{tasks,script,assignee}','')),
    'sermon',pastor,'songs',song_titles,'canAds',can_ads,'ads',announcements,
    'legacyDigest',case when (w->>'canImport')::boolean and not coalesce((w#>>'{materials,managedAds}')::boolean,false)
      and not exists(select from app_private.announcement_weeks a where a.sunday=p_day) then digest end,
    'script',case when scope is null then (w#>>'{tasks,script,published}') is not null end,
    'slides',case when scope is distinct from 'music' then
      (select jsonb_object_agg(k,coalesce(w#>>array['tasks',k,'state']='done'
        and (w#>>array['tasks',k,'basis'])=(w#>>array['basis',k])
        and not coalesce((w#>>'{materials,driveError}')::boolean,false),false))
       from unnest(array['sermonSlides','adSlides']) k) end));
end $$;
revoke all on function public.read_worship_cue(date) from public,anon,authenticated,service_role;
grant execute on function public.read_worship_cue(date) to authenticated;

-- One recovery point per active plan. Old snapshots have no complete assignment backup.
alter table app_private.group_year_plan add column recovery jsonb;
alter table app_private.group_year_history
  drop constraint group_year_history_season_final_key,
  add column reversed_at timestamptz,
  add column before_restore boolean not null default false;
-- Keep every attempt. Only the latest unreversed closing can be a restore target.
create unique index group_year_current_closing on app_private.group_year_history(season,final)
  where reversed_at is null and not before_restore;

-- Detect a changed account, role or group even for excluded and formerly unassigned people.
-- Only the digest, not account identifiers, is kept on the recovery point.
create function app_private.group_restore_basis(prior jsonb, live jsonb) returns text
language sql stable set search_path='' as $$
  select md5(jsonb_build_array(live,
    (select jsonb_agg(jsonb_build_array(m.id,m.group_id,m.role,m.status,m.auth_user_id,
       m.custom_fields->>'test_account',m.custom_fields->>'role_lab',coalesce(m.email,'') ilike '%@merged.local',
       exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)) order by m.id)
      from public.members m where m.id in (select (a->>'id')::uuid from jsonb_array_elements(prior) a)
        or m.group_id in (select (g->>'id')::uuid from jsonb_array_elements(live->'groups') g)))::text)
$$;
revoke all on function app_private.group_restore_basis(jsonb,jsonb) from public,anon,authenticated,service_role;

-- Recovery data stays private. Only owners see the target, conflict state and access changes.
create or replace function public.read_group_year(p_archive uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare manager public.member_role:=app_private.year_manager();
  plan app_private.group_year_plan; live jsonb; fingerprint text; info jsonb; prior jsonb;
begin
  if p_archive is not null then
    return (select roster from app_private.group_year_history where id=p_archive);
  end if;
  select * into strict plan from app_private.group_year_plan;
  live:=app_private.year_roster();
  fingerprint:=md5(live::text);
  if manager='owner' and plan.recovery is not null then
    prior:=plan.recovery->'people';
    info:=jsonb_build_object('archive',plan.recovery->'archive','excluded',plan.recovery->'excluded',
      'blocked',case when plan.draft is not null then 'draft'
        when plan.recovery->>'after' is distinct from app_private.group_restore_basis(prior,live) then 'changed' end,
      'unassigned',(select count(*) from jsonb_array_elements(prior) a where a->>'group_id' is null),
      'changes',coalesce((select jsonb_agg(jsonb_build_object('name',m.name,'from',m.role,'to',a.role) order by m.name,m.id)
        from jsonb_to_recordset(prior) a(id uuid,role public.member_role)
        join public.members m on a.id=m.id where m.role<>a.role and m.role in ('staff','assistant','member')
          and a.role in ('staff','assistant','member')),'[]'));
  end if;
  return live || jsonb_build_object('year',plan.active_year,'revision',plan.revision,'basis',fingerprint,
    'draft',plan.draft,'names',plan.names,'savedAt',plan.saved_at,'stale',coalesce(plan.basis<>fingerprint,false),
    'restore',info,'owner',manager='owner','archives',coalesce((select jsonb_agg(jsonb_build_object(
      'id',id,'year',season,'date',captured_at,'final',final,'beforeRestore',before_restore,'reversed',reversed_at is not null)
      order by captured_at desc,id) from app_private.group_year_history),'[]'));
end $$;
revoke all on function public.read_group_year(uuid) from public,anon,authenticated,service_role;
grant execute on function public.read_group_year(uuid) to authenticated;

-- Wrap 127 without copying the activation rules. The old implementation cannot be called directly.
alter function public.manage_group_year(int,uuid,text,text,jsonb,text,text[]) set schema app_private;
revoke all on function app_private.manage_group_year(int,uuid,text,text,jsonb,text,text[]) from public,anon,authenticated,service_role;

create function public.manage_group_year(p_year int,p_revision uuid,p_basis text,p_operation text,
  p_rows jsonb default null,p_confirm text default null,p_names text[] default null) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='5s' as $$
declare plan app_private.group_year_plan; prior jsonb; closing uuid; live jsonb;
begin
  perform app_private.year_manager();
  if p_operation is distinct from 'activate' then
    return app_private.manage_group_year(p_year,p_revision,p_basis,p_operation,p_rows,p_confirm,p_names);
  end if;
  select * into strict plan from app_private.group_year_plan for update;
  lock table public.groups,public.members in share row exclusive mode;
  live:=app_private.year_roster();
  select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'group_id',m.group_id,'role',m.role) order by m.id),'[]')
    into prior from public.members m
    where m.group_id in (select (g->>'id')::uuid from jsonb_array_elements(live->'groups') g)
       or m.id in (select (r->>'id')::uuid from jsonb_array_elements(plan.draft) r);
  perform app_private.manage_group_year(p_year,p_revision,p_basis,p_operation,p_rows,p_confirm,p_names);
  select id into closing from app_private.group_year_history
    where season=plan.active_year and final and reversed_at is null and not before_restore;
  update app_private.group_year_plan set recovery=case when closing is not null then jsonb_build_object(
    'archive',closing,'people',prior,'draft',plan.draft,'names',plan.names,'before',plan.basis,
    'excluded',live->'excluded','after',app_private.group_restore_basis(prior,app_private.year_roster())) end;
  return public.read_group_year();
end $$;
revoke all on function public.manage_group_year(int,uuid,text,text,jsonb,text,text[]) from public,anon,authenticated,service_role;
grant execute on function public.manage_group_year(int,uuid,text,text,jsonb,text,text[]) to authenticated;

-- No client-supplied assignments. Consume the exact recovery point once, in one transaction.
create function public.restore_group_year(p_archive uuid,p_revision uuid,p_confirm text) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='5s' as $$
declare plan app_private.group_year_plan; snapshot app_private.group_year_history;
  live jsonb; prior jsonb; target int; restored int;
begin
  if app_private.year_manager()<>'owner' then raise exception 'owner required' using errcode='42501'; end if;
  select * into strict plan from app_private.group_year_plan for update;
  target:=plan.active_year-1;
  if plan.recovery is null or plan.draft is not null or p_revision is distinct from plan.revision
    or p_archive is distinct from (plan.recovery->>'archive')::uuid then
    raise exception 'stale' using errcode='40001';
  end if;
  if p_confirm is distinct from target::text then raise exception 'invalid' using errcode='22023'; end if;
  lock table public.groups,public.members in share row exclusive mode;
  if app_private.year_manager()<>'owner' or exists(select from public.members where custom_fields->>'role_lab'='true')
    then raise exception 'forbidden' using errcode='42501'; end if;
  live:=app_private.year_roster();
  prior:=plan.recovery->'people';
  select * into snapshot from app_private.group_year_history
    where id=p_archive and season=target and final and not before_restore and reversed_at is null for update;
  if not found or plan.recovery->>'after' is distinct from app_private.group_restore_basis(prior,live)
    then raise exception 'stale' using errcode='40001'; end if;

  perform app_private.capture_group_year(plan.active_year,live,true);
  update app_private.group_year_history set before_restore=true
    where season=plan.active_year and final and reversed_at is null and not before_restore;
  update public.groups set archived_year=plan.active_year,leader_member_id=null,updated_at=now()
    where id in (select (g->>'id')::uuid from jsonb_array_elements(live->'groups') g);
  update public.groups g set archived_year=null,leader_member_id=s."leaderId",updated_at=now()
    from jsonb_to_recordset(snapshot.roster->'groups') s(id uuid,"leaderId" uuid)
    where g.id=s.id and g.archived_year=target;
  get diagnostics restored=row_count;
  if restored<>jsonb_array_length(snapshot.roster->'groups') then raise exception 'stale' using errcode='40001'; end if;

  -- Run normal privacy and session triggers. Never re-open old consent or check-ins.
  update public.members m set group_id=a.group_id,updated_at=now(),
    role=case when m.role in ('staff','assistant','member') and a.role in ('staff','assistant','member')
      then a.role else m.role end
    from jsonb_to_recordset(prior) a(id uuid,group_id uuid,role public.member_role)
    where m.id=a.id and (m.group_id,m.role) is distinct from (a.group_id,a.role);
  delete from app_private.inbox_arrivals where group_id in
    (select (g->>'id')::uuid from jsonb_array_elements(snapshot.roster->'groups') g);
  if md5(app_private.year_roster()::text) is distinct from plan.recovery->>'before'
    then raise exception 'stale' using errcode='40001'; end if;

  update app_private.group_year_history set reversed_at=now() where id=p_archive;
  update app_private.group_year_plan set active_year=target,revision=gen_random_uuid(),saved_at=now(),
    draft=plan.recovery->'draft',names=array(select jsonb_array_elements_text(plan.recovery->'names')),
    basis=plan.recovery->>'before',recovery=null;
  perform public.record_audit_log('groups.year.restore','groups',null,null,null,
    jsonb_build_object('from',plan.active_year,'to',target,'archive',p_archive,'groups',restored));
  return public.read_group_year();
end $$;
revoke all on function public.restore_group_year(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.restore_group_year(uuid,uuid,text) to authenticated;

-- 129 moved the transition implementation to app_private. Keep its public recovery wrapper intact.
-- A welcome member can be a group's leader without changing their protected account role.
-- Draft rows may still lack a group or leader. Applying requires complete, explicit decisions.
create or replace function app_private.manage_group_year(p_year int,p_revision uuid,p_basis text,p_operation text,
  p_rows jsonb default null,p_confirm text default null,p_names text[] default null) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='5s' as $$
declare manager public.member_role:=app_private.year_manager();
  plan app_private.group_year_plan; live jsonb; new_groups jsonb;
begin
  select * into strict plan from app_private.group_year_plan for update;
  if p_year is distinct from plan.active_year+1 or p_revision is distinct from plan.revision then
    raise exception 'stale' using errcode='40001';
  end if;
  if p_operation='activate' then
    -- Block concurrent inserts, movements, renames and role changes until commit.
    lock table public.groups,public.members in share row exclusive mode;
    manager:=app_private.year_manager();
  end if;
  live:=app_private.year_roster();
  if p_basis is distinct from md5(live::text) then raise exception 'stale' using errcode='40001'; end if;
  if p_operation='save' then
    if p_names is null or cardinality(p_names)>100 or coalesce(array_ndims(p_names),1)<>1
      or exists(select from unnest(p_names) n where n is null or length(n) not between 1 and 60 or n<>btrim(n)
        or n ~ '[[:cntrl:]]' or lower(regexp_replace(n,'[[:space:]]','','g')) in ('','미배정','보류','#hold')
        or regexp_replace(n,'[[:space:]]','','g') like '%공동체리더%')
      or (select count(distinct lower(regexp_replace(n,'[[:space:]]','','g'))) from unnest(p_names) n)<>cardinality(p_names)
      or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)>1500
      or octet_length(p_rows::text)>400000 or exists (
        select from jsonb_array_elements(p_rows) item
        where jsonb_typeof(item->'id') is distinct from 'string' or jsonb_typeof(item->'group') is distinct from 'string'
          or item->>'duty' is null or item->>'duty' not in ('member','staff','assistant','hold')
          or item - 'id' - 'group' - 'duty' <> '{}'::jsonb
          or (item->>'group'<>'' and not (item->>'group'=any(p_names)))
          or not exists(select from jsonb_array_elements(live->'members') m where m->>'id'=item->>'id'))
      or (select count(distinct item->>'id') from jsonb_array_elements(p_rows) item)<>jsonb_array_length(p_rows)
    then raise exception 'invalid' using errcode='22023'; end if;
    update app_private.group_year_plan set draft=p_rows,names=p_names,basis=p_basis,revision=gen_random_uuid(),saved_at=now();
  elsif p_operation='activate' and p_rows is null and p_confirm=p_year::text then
    if plan.basis is distinct from p_basis or plan.draft is null then raise exception 'stale' using errcode='40001'; end if;
    if manager<>'owner' and exists(select from public.members m join public.groups g on m.group_id=g.id
      where g.archived_year is null and g.name not like '%공동체 리더%' and m.role='owner') then
      raise exception 'owner required' using errcode='42501';
    end if;
    if exists(select from public.members where custom_fields->>'role_lab'='true') then
      raise exception 'lab protected' using errcode='42501';
    end if;
    if jsonb_array_length(plan.draft)<>jsonb_array_length(live->'members')
      or cardinality(plan.names)=0 or exists(select from unnest(plan.names) n where
         (select count(*) from jsonb_array_elements(plan.draft) item where item->>'group'=n and item->>'duty'='staff')<>1)
      or exists (
        select from jsonb_to_recordset(plan.draft) a(id uuid,"group" text,duty text)
        join public.members m on m.id=a.id
        where (a."group"='')<>(a.duty='hold') or (a."group"<>'' and btrim(a."group")='')
          or (a.duty in ('staff','assistant') and m.status='new')
          or (a.duty='assistant' and m.role in ('owner','admin','leader','welcome'))
          or (manager<>'owner' and m.role='owner' and a.duty<>'hold'))
    then raise exception 'invalid' using errcode='22023'; end if;

    perform app_private.capture_group_year(plan.active_year,live,true);
    update public.groups set archived_year=plan.active_year,leader_member_id=null,updated_at=now()
      where archived_year is null and name not like '%공동체 리더%';
    with added as (
      insert into public.groups(name,leader_member_id,target_size)
        select a."group",a.id,coalesce((select (g->>'capacity')::int from jsonb_array_elements(live->'groups') g
          where g->>'name'=a."group" limit 1),12)
        from jsonb_to_recordset(plan.draft) a(id uuid,"group" text,duty text) where a.duty='staff'
        returning id,name
    ) select jsonb_object_agg(name,id) into new_groups from added;

    -- Detach excluded records without changing their role/status. Run existing privacy triggers.
    update public.members m set group_id=null,updated_at=now()
      from public.groups g where m.group_id=g.id and g.archived_year=plan.active_year
      and not exists(select from jsonb_array_elements(plan.draft) a where a->>'id'=m.id::text);
    update public.members m set group_id=(new_groups->>a."group")::uuid,
      role=case when m.role in ('owner','admin','leader','welcome') then m.role
        when a.duty='hold' then 'member'::public.member_role else a.duty::public.member_role end,
      updated_at=now()
      from jsonb_to_recordset(plan.draft) a(id uuid,"group" text,duty text)
      where m.id=a.id and (a.duty<>'hold' or m.group_id is not null or m.role in ('staff','assistant'));
    -- A whole-year reassignment is not a new arrival.
    delete from app_private.inbox_arrivals where group_id in
      (select value::uuid from jsonb_each_text(new_groups));
    update app_private.group_year_plan set active_year=p_year,draft=null,names=null,basis=null,revision=gen_random_uuid(),saved_at=null;
  else raise exception 'invalid' using errcode='22023';
  end if;
  perform public.record_audit_log('groups.year.'||p_operation,'groups',null,null,null,
    jsonb_build_object('year',p_year,'revision',plan.revision,'count',jsonb_array_length(coalesce(p_rows,plan.draft))));
  return public.read_group_year();
end $$;
revoke all on function app_private.manage_group_year(int,uuid,text,text,jsonb,text,text[]) from public,anon,authenticated,service_role;

-- Limit draft saves to the locked plan and the revision submitted by the editor.
-- Keep the public recovery wrapper and the existing transition rules unchanged.
create or replace function app_private.manage_group_year(p_year int,p_revision uuid,p_basis text,p_operation text,
  p_rows jsonb default null,p_confirm text default null,p_names text[] default null) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='5s' as $$
declare manager public.member_role:=app_private.year_manager();
  plan app_private.group_year_plan; live jsonb; new_groups jsonb;
begin
  select * into strict plan from app_private.group_year_plan for update;
  if p_year is distinct from plan.active_year+1 or p_revision is distinct from plan.revision then
    raise exception 'stale' using errcode='40001';
  end if;
  if p_operation='activate' then
    -- Block concurrent inserts, movements, renames and role changes until commit.
    lock table public.groups,public.members in share row exclusive mode;
    manager:=app_private.year_manager();
  end if;
  live:=app_private.year_roster();
  if p_basis is distinct from md5(live::text) then raise exception 'stale' using errcode='40001'; end if;
  if p_operation='save' then
    if p_names is null or cardinality(p_names)>100 or coalesce(array_ndims(p_names),1)<>1
      or exists(select from unnest(p_names) n where n is null or length(n) not between 1 and 60 or n<>btrim(n)
        or n ~ '[[:cntrl:]]' or lower(regexp_replace(n,'[[:space:]]','','g')) in ('','미배정','보류','#hold')
        or regexp_replace(n,'[[:space:]]','','g') like '%공동체리더%')
      or (select count(distinct lower(regexp_replace(n,'[[:space:]]','','g'))) from unnest(p_names) n)<>cardinality(p_names)
      or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)>1500
      or octet_length(p_rows::text)>400000 or exists (
        select from jsonb_array_elements(p_rows) item
        where jsonb_typeof(item->'id') is distinct from 'string' or jsonb_typeof(item->'group') is distinct from 'string'
          or item->>'duty' is null or item->>'duty' not in ('member','staff','assistant','hold')
          or item - 'id' - 'group' - 'duty' <> '{}'::jsonb
          or (item->>'group'<>'' and not (item->>'group'=any(p_names)))
          or not exists(select from jsonb_array_elements(live->'members') m where m->>'id'=item->>'id'))
      or (select count(distinct item->>'id') from jsonb_array_elements(p_rows) item)<>jsonb_array_length(p_rows)
    then raise exception 'invalid' using errcode='22023'; end if;
    update app_private.group_year_plan set draft=p_rows,names=p_names,basis=p_basis,revision=gen_random_uuid(),saved_at=now()
      where singleton = true and revision = p_revision;
  elsif p_operation='activate' and p_rows is null and p_confirm=p_year::text then
    if plan.basis is distinct from p_basis or plan.draft is null then raise exception 'stale' using errcode='40001'; end if;
    if manager<>'owner' and exists(select from public.members m join public.groups g on m.group_id=g.id
      where g.archived_year is null and g.name not like '%공동체 리더%' and m.role='owner') then
      raise exception 'owner required' using errcode='42501';
    end if;
    if exists(select from public.members where custom_fields->>'role_lab'='true') then
      raise exception 'lab protected' using errcode='42501';
    end if;
    if jsonb_array_length(plan.draft)<>jsonb_array_length(live->'members')
      or cardinality(plan.names)=0 or exists(select from unnest(plan.names) n where
         (select count(*) from jsonb_array_elements(plan.draft) item where item->>'group'=n and item->>'duty'='staff')<>1)
      or exists (
        select from jsonb_to_recordset(plan.draft) a(id uuid,"group" text,duty text)
        join public.members m on m.id=a.id
        where (a."group"='')<>(a.duty='hold') or (a."group"<>'' and btrim(a."group")='')
          or (a.duty in ('staff','assistant') and m.status='new')
          or (a.duty='assistant' and m.role in ('owner','admin','leader','welcome'))
          or (manager<>'owner' and m.role='owner' and a.duty<>'hold'))
    then raise exception 'invalid' using errcode='22023'; end if;

    perform app_private.capture_group_year(plan.active_year,live,true);
    update public.groups set archived_year=plan.active_year,leader_member_id=null,updated_at=now()
      where archived_year is null and name not like '%공동체 리더%';
    with added as (
      insert into public.groups(name,leader_member_id,target_size)
        select a."group",a.id,coalesce((select (g->>'capacity')::int from jsonb_array_elements(live->'groups') g
          where g->>'name'=a."group" limit 1),12)
        from jsonb_to_recordset(plan.draft) a(id uuid,"group" text,duty text) where a.duty='staff'
        returning id,name
    ) select jsonb_object_agg(name,id) into new_groups from added;

    -- Detach excluded records without changing their role/status. Run existing privacy triggers.
    update public.members m set group_id=null,updated_at=now()
      from public.groups g where m.group_id=g.id and g.archived_year=plan.active_year
      and not exists(select from jsonb_array_elements(plan.draft) a where a->>'id'=m.id::text);
    update public.members m set group_id=(new_groups->>a."group")::uuid,
      role=case when m.role in ('owner','admin','leader','welcome') then m.role
        when a.duty='hold' then 'member'::public.member_role else a.duty::public.member_role end,
      updated_at=now()
      from jsonb_to_recordset(plan.draft) a(id uuid,"group" text,duty text)
      where m.id=a.id and (a.duty<>'hold' or m.group_id is not null or m.role in ('staff','assistant'));
    -- A whole-year reassignment is not a new arrival.
    delete from app_private.inbox_arrivals where group_id in
      (select value::uuid from jsonb_each_text(new_groups));
    update app_private.group_year_plan set active_year=p_year,draft=null,names=null,basis=null,revision=gen_random_uuid(),saved_at=null;
  else raise exception 'invalid' using errcode='22023';
  end if;
  perform public.record_audit_log('groups.year.'||p_operation,'groups',null,null,null,
    jsonb_build_object('year',p_year,'revision',plan.revision,'count',jsonb_array_length(coalesce(p_rows,plan.draft))));
  return public.read_group_year();
end $$;
revoke all on function app_private.manage_group_year(int,uuid,text,text,jsonb,text,text[]) from public,anon,authenticated,service_role;

-- 132_approved_slides_v2.sql
-- Apply in one transaction after 131. No grants to an end user, no routes or seeds.
-- The v1 Preview namespace and all Storage objects deliberately remain untouched.
create schema nw_slides_v2;
revoke all on schema nw_slides_v2 from public,anon,authenticated,service_role;
create table nw_slides_v2.route (
 singleton boolean primary key default true check(singleton),
 lane text not null check(lane in ('preview','production')),
 project_ref text not null check(project_ref ~ '^[a-z]{20}$'),
 enabled boolean not null default false,
 check((lane='preview')=(project_ref='xghrctxjtjnnhnpqvzav'))
);
create table public.nw_slide_jobs_v2 (
 id uuid primary key default gen_random_uuid(),
 lane text not null check(lane in ('preview','production')),
 service_day date not null check(extract(isodow from service_day)=7),
 requested_by uuid not null,
 fingerprint text not null check(fingerprint ~ '^[0-9a-f]{64}$'),
 plan jsonb not null check(jsonb_typeof(plan->'rows')='array' and jsonb_array_length(plan->'rows') between 1 and 16),
 stage text not null default 'queued' check(stage in ('queued','sent','uncertain','claimed','rendering','saving','stored','failed')),
 msg text unique check(msg ~ '^[a-f0-9]{12,32}$'), copy_id uuid unique,
 detail text check(detail ~ '^[A-Z0-9_]{1,80}$'),
 pub text not null, priv text, dispatch uuid default gen_random_uuid(),
 created_at timestamptz not null default clock_timestamp(),claimed_at timestamptz,bound_at timestamptz,finished_at timestamptz,
 records jsonb not null default '[]', proofs jsonb not null default '[]',
 unique(lane,service_day,fingerprint)
);
create index nw_slide_week_v2 on public.nw_slide_jobs_v2 (lane,service_day,created_at desc);
create index nw_slide_recent_v2 on public.nw_slide_jobs_v2 (created_at desc);
create table nw_slides_v2.attempt (
 job uuid primary key references public.nw_slide_jobs_v2(id),
 started_at timestamptz not null default clock_timestamp(), http_status integer
);
create table nw_slides_v2.events (
 job uuid not null, at_time timestamptz not null default clock_timestamp(),
 stage text not null, detail text, actor uuid not null
);
alter table nw_slides_v2.route enable row level security;
alter table nw_slides_v2.attempt enable row level security;
alter table nw_slides_v2.events enable row level security;
alter table public.nw_slide_jobs_v2 enable row level security;
revoke all on nw_slides_v2.route,nw_slides_v2.attempt,nw_slides_v2.events,public.nw_slide_jobs_v2
 from public,anon,authenticated,service_role;
grant select,insert on public.nw_slide_jobs_v2 to service_role;
grant update(stage,detail,priv,dispatch,records,proofs,finished_at) on public.nw_slide_jobs_v2 to service_role;

-- Recheck the exact approval and current actor at each irreversible boundary.
create function nw_slides_v2.valid(j public.nw_slide_jobs_v2)
returns boolean language sql stable set search_path='' as $$
 select exists(select from nw_slides_v2.route where enabled and lane=j.lane)
 and exists(select from public.members m where m.auth_user_id=j.requested_by and m.status in ('active','care')
   and coalesce(m.custom_fields->>'role_lab','false')<>'true'
   and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
   and (m.role in ('owner','admin') or exists(select from app_private.worship_team_assignments t where t.member_id=m.id and t.team='service')))
 and exists(select from app_private.announcement_weeks w join app_private.announcement_approvals a using(sunday,revision,digest)
   where w.sunday=j.service_day and w.rows=a.rows and w.source=a.source and w.digest=j.plan->>'version'
    and w.revision::text=j.plan->>'revision' and w.revision>0
    and not exists(select from jsonb_array_elements(j.plan->'rows') with ordinality x(r,i)
      left join lateral (select w.rows->((r->>'sheetRow')::int-1) as original) s on true
      where (r->>'sheetRow')::int <= 0 or (r->>'sheetRow') is null
      or r->>'pageId' is null or r->>'pageId' is distinct from '{"1":"8b320f2f-ad04-4eb6-ba8f-1fb6a676bccc","2":"f3a61b72-a65e-46f1-b2cb-6f9f07437198","3":"102e6796-6353-4ddb-a4d8-23b89d1c4d33","5":"b2dbc6bb-06f8-43d9-a460-6ae8390d06f8","7":"1da749fd-7d61-4ec6-9c40-cd74a6fe68a9","8":"78bdb6d1-2be6-4767-a648-b69cbe9bb7a5","9":"84d7f61b-b05e-4965-81d4-901e1376f722","10":"3563200e-9b21-4b37-b885-de01749f65d7","11":"2e8cb6a7-e28d-4a12-9595-82d1de8b6ef1","14":"2c4c1c5d-4323-46e2-86fd-41a93760269c","16":"66f265db-b244-4b0d-914b-19a8b3b973bb","19":"08e3f31a-4485-4343-b5e3-8182498045d7","26":"973cb20e-0723-4430-ba2e-d95082dec223","27":"3903ca7a-7ff7-40e4-ad17-a1f7788e7460","33":"e987015a-5357-4535-9dae-56780acc6924","39":"3bb767b3-4ba1-4bdc-a492-369a1e849c67","40":"86dde452-d21e-4e39-969d-63dfebdec702","41":"ad217b00-ad44-43d0-ac75-bc614a5e6434","43":"bf32f738-5637-4f37-a805-0f8b5c1d7c80","45":"68466ded-b68f-48ac-ad5b-092c4eb8f536","47":"47e54f6d-5d04-4739-a1bf-874b50f69fd4","48":"25a261d7-3141-4502-a7a9-d10381dea44f","49":"97946e2e-0e28-4f90-81a6-bb435130937b","51":"91644914-e404-4594-8863-f6b2312094d6"}'::jsonb->>(r->>'templateNumber')
      or r->'number' is distinct from to_jsonb(i)
      or r->>'phase' is distinct from original->>'phase'
      or (r->>'phase' in ('start','end')) is not true
      or nullif(r->>'label','') is distinct from btrim(original->>'title')
      or nullif(r->>'text','') is distinct from btrim(original->>'body')
      or coalesce(r->>'label','')='' or coalesce(r->>'text','')=''
      or original->>'url' is distinct from ''))
$$;
revoke all on function nw_slides_v2.valid(public.nw_slide_jobs_v2) from public,anon,authenticated,service_role;

create function nw_slides_v2.guard() returns trigger language plpgsql security definer set search_path='' as $$
declare parent_id uuid; count_rows int; item jsonb; slot int; seen int[]:='{}'; src jsonb;
begin
 if tg_op='INSERT' then
   perform pg_advisory_xact_lock(671229131);
   if new.plan->>'kind' is distinct from 'ads' or new.plan->>'date' is distinct from to_char(new.service_day,'YYYY-MM-DD')
     or new.plan->>'sourceId' is distinct from '2ea038a7-f5eb-4e96-a266-f7e7c31e1383'
     or new.plan->>'sourceModified' is distinct from '2026-12-27T17:36:56Z'
     or (new.plan->>'version' ~ '^[a-f0-9]{64}$') is not true
     or jsonb_typeof(new.plan->'rows') is distinct from 'array'
     or jsonb_typeof(new.plan->'bundle'->'positions') is distinct from 'array'
     or jsonb_array_length(new.plan->'bundle'->'positions')<>jsonb_array_length(new.plan->'rows')
     or new.msg is not null or new.copy_id is not null or new.records<>'[]' or new.proofs<>'[]'
     or not nw_slides_v2.valid(new) then raise exception 'SOURCE'; end if;
   if (select count(distinct r->>'templateNumber') from jsonb_array_elements(new.plan->'rows') r) <> jsonb_array_length(new.plan->'rows')
      or (select count(distinct r->>'sheetRow') from jsonb_array_elements(new.plan->'rows') r) <> jsonb_array_length(new.plan->'rows')
      or jsonb_typeof(new.plan->'bundle'->'carry') is distinct from 'array'
      or jsonb_typeof(new.plan->'bundle'->'choices') is distinct from 'array' then raise exception 'INPUT'; end if;
   -- Carried files must point to an independently verified render, never a client URL.
   for item in select value from jsonb_array_elements(new.plan->'bundle'->'carry') loop
     if not exists (select from public.nw_slide_jobs_v2 v cross join lateral jsonb_array_elements(v.records) r
       where v.id=(item->>'job')::uuid and v.lane=new.lane and v.service_day=new.service_day
       and v.plan->'revision'=new.plan->'revision' and v.plan->'version'=new.plan->'version'
       and v.stage in ('stored','failed') and v.copy_id=(item->>'copy')::uuid and r->'verified'='true'
       and r->'n'=item->'slot' and r->'page'=item->'page' and r->'bytes'=item->'bytes'
       and r->'sha256'=item->'sha' and v.plan->'bundle'->'positions'->((item->>'slot')::int-1)=item->'n'
       and new.plan->'bundle'->'choices'->((item->>'n')::int-1)=item->'page')
       then raise exception 'CARRY'; end if;
   end loop;
   if new.stage='queued' then
     if coalesce(new.priv,'')='' or new.pub='' or new.dispatch is null or new.plan->'bundle' ? 'restoredFrom' then raise exception 'INPUT'; end if;
   elsif new.stage='stored' and new.plan->'bundle'->>'restoredFrom' is not null then
     if new.dispatch is not null or new.priv is not null or new.pub<>'' or new.finished_at is null
       or jsonb_array_length(new.plan->'bundle'->'carry')<>jsonb_array_length(new.plan->'bundle'->'choices')
       or not exists(select from jsonb_array_elements(new.plan->'bundle'->'carry') c
          where c->'job'=new.plan->'bundle'->'restoredFrom' and c->'n'=new.plan->'bundle'->'positions'->0)
       or jsonb_array_length(new.plan->'rows')<>1 then raise exception 'INPUT'; end if;
   else raise exception 'INPUT'; end if;
   if new.id::text !~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' then raise exception 'INPUT'; end if;
   new.created_at:=clock_timestamp();
   select id into parent_id from public.nw_slide_jobs_v2 a where a.lane=new.lane and a.service_day=new.service_day
     and a.plan->>'version'=new.plan->>'version' and a.plan->>'revision'=new.plan->>'revision'
     order by created_at desc limit 1;
   if parent_id is distinct from (new.plan->'bundle'->>'parent')::uuid then raise exception 'STALE'; end if;
   if exists(select from public.nw_slide_jobs_v2 a where a.lane=new.lane and a.service_day=new.service_day
      and a.stage not in ('stored','failed') and a.created_at>new.created_at-interval '6 hours') then raise exception 'BUSY'; end if;
   if (select count(*) from public.nw_slide_jobs_v2 where lane=new.lane and created_at>new.created_at-interval '24 hours')>=12 then raise exception 'LIMIT'; end if;
 else
   if old.stage in ('stored','failed') or not (
     (old.stage='queued' and new.stage in ('sent','uncertain')) or
     (old.stage in ('queued','sent','uncertain') and new.stage='claimed' and new.msg is not null) or
     (old.stage='claimed' and new.stage='rendering' and new.copy_id is not null) or
     (old.stage='rendering' and new.stage='saving') or
     (old.stage='saving' and new.stage in ('saving','stored')) or new.stage='failed')
     then raise exception 'STATE'; end if;
   if new.stage<>'failed' and (old.created_at<=clock_timestamp()-interval '6 hours' or not nw_slides_v2.valid(new))
     then raise exception 'SOURCE'; end if;
   if new.stage in ('saving','stored','failed') then new.priv:=null; new.dispatch:=null;
   elsif new.priv is distinct from old.priv or new.dispatch is distinct from old.dispatch then raise exception 'INPUT'; end if;
   if new.stage in ('failed','stored') then new.finished_at:=clock_timestamp(); end if;
   if (new.records is distinct from old.records or new.proofs is distinct from old.proofs) and old.stage<>'saving'
     then raise exception 'RECORD'; end if;
   if jsonb_typeof(new.records) is distinct from 'array' or not (new.records @> old.records) then raise exception 'RECORD'; end if;
   count_rows:=jsonb_array_length(new.plan->'rows');
   for item in select value from jsonb_array_elements(new.records) loop
     slot:=(item->>'n')::integer; src:=new.plan->'rows'->(slot-1);
     if slot is null or slot not between 1 and count_rows or slot=any(seen)
       or item->'n' is distinct from to_jsonb(slot)
       or item->'page' is distinct from src->'templateNumber' or item->'sheetRow' is distinct from src->'sheetRow'
       or item->>'path' is distinct from new.id::text||'/'||lpad(slot::text,2,'0')||'.png'
       or (item @> '{"verified":true,"width":1920,"height":1080}') is not true
       or (item->>'sha256' ~ '^[a-f0-9]{64}$') is not true
       or ((item->>'bytes')::int between 45 and 5242880) is not true then raise exception 'RECORD'; end if;
     seen:=array_append(seen,slot);
   end loop;
   if new.stage='stored' and cardinality(seen)<>count_rows then raise exception 'INCOMPLETE'; end if;
 end if;
 if tg_op='INSERT' or new.stage<>old.stage then
   insert into nw_slides_v2.events(job,stage,detail,actor) values(new.id,new.stage,new.detail,new.requested_by);
 end if;
 return new;
end $$;
revoke all on function nw_slides_v2.guard() from public,anon,authenticated,service_role;
create trigger validate_slide_job before insert or update on public.nw_slide_jobs_v2
 for each row execute function nw_slides_v2.guard();

-- Worker entry points are DB-operator only. The lane is fixed in each webhook.
create function nw_slides_v2.claim(l text,j uuid,m text)
returns table(task uuid,plan jsonb,spki text) language plpgsql set search_path='' as $$
begin
 if m is null or m !~ '^[a-f0-9]{12,32}$' then return; end if;
 return query update public.nw_slide_jobs_v2 a set msg=m,stage='claimed',claimed_at=clock_timestamp(),detail=null
 where a.lane=l and a.id=j and a.stage in ('sent','queued','uncertain') and a.msg is null
 and a.created_at>clock_timestamp()-interval '6 hours' and nw_slides_v2.valid(a)
 returning a.id,a.plan-'bundle',a.pub;
exception when unique_violation then return;
end $$;
revoke all on function nw_slides_v2.claim(text,uuid,text) from public,anon,authenticated,service_role;

create function nw_slides_v2.bind_copy(l text,j uuid,c uuid)
returns uuid language sql set search_path='' as $$
 update public.nw_slide_jobs_v2 a set copy_id=c,stage='rendering',bound_at=clock_timestamp()
 where a.lane=l and a.id=j and a.stage='claimed' and a.copy_id is null and a.created_at>clock_timestamp()-interval '6 hours'
 and nw_slides_v2.valid(a) and c::text<>a.plan->>'sourceId' and c::text ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'
 returning a.copy_id;
$$;
revoke all on function nw_slides_v2.bind_copy(text,uuid,uuid) from public,anon,authenticated,service_role;

-- Do not hold a job row lock across the HTTP callback. A unique attempt fences parallel delivery.
create function nw_slides_v2.deliver(l text,j uuid,c uuid,sealed text)
returns integer language plpgsql set search_path='' as $$
declare k uuid; ref text; code integer;
begin
 if sealed is null or length(sealed)>98000 or sealed !~ '^[A-Za-z0-9+/=]+[.][A-Za-z0-9+/=]+[.][A-Za-z0-9+/=]+$' then return 403; end if;
 select a.dispatch,r.project_ref into k,ref from public.nw_slide_jobs_v2 a join nw_slides_v2.route r using(lane)
 where a.lane=l and a.id=j and a.copy_id=c and a.stage='rendering' and nw_slides_v2.valid(a)
 and a.created_at>clock_timestamp()-interval '6 hours';
 if k is null then return 403; end if;
 insert into nw_slides_v2.attempt(job) values(j) on conflict do nothing;
 if not found then return 409; end if;
 begin
   select status into code from extensions.http_post(
     ('https://'||ref||'.supabase.co/functions/v1/nw-ads-v2/receive')::varchar,
     jsonb_build_object('lane',l,'id',j,'copy',c,'dispatch',k,'sealed',sealed)::text::varchar,'application/json'::varchar);
 exception when others then code:=0; end;
 update nw_slides_v2.attempt set http_status=coalesce(code,0) where job=j;
 return coalesce(code,0);
end $$;
revoke all on function nw_slides_v2.deliver(text,uuid,uuid,text) from public,anon,authenticated,service_role;

create function nw_slides_v2.stop_job(l text,j uuid,m text,reason text)
returns uuid language sql set search_path='' as $$
 update public.nw_slide_jobs_v2 a set stage='failed',detail=reason where a.id=j and a.lane=l and a.msg=m
 and a.stage in ('claimed','rendering') and not exists(select from nw_slides_v2.attempt where job=j)
 and reason in ('SOURCE','LOGIN','COPY','LAYOUT','EXPORT','APPROVAL','INPUT') returning id;
$$;
revoke all on function nw_slides_v2.stop_job(text,uuid,text,text) from public,anon,authenticated,service_role;

create function nw_slides_v2.expire_job(l text,j uuid)
returns uuid language sql set search_path='' as $$
 update public.nw_slide_jobs_v2 set stage='failed',detail='EXPIRED'
 where id=j and lane=l and stage not in ('stored','failed') and created_at<=clock_timestamp()-interval '6 hours' returning id;
$$;
revoke all on function nw_slides_v2.expire_job(text,uuid) from public,anon,authenticated,service_role;

-- Historical song arrangements are separate from editable weekly setlists.
create table app_private.worship_song_archive (
  day date not null check (isfinite(day) and extract(isodow from day) = 7),
  title text not null check (title = btrim(title) and char_length(title) between 1 and 120 and title !~ '[[:cntrl:]]'),
  song_key text generated always as (lower(regexp_replace(normalize(title, NFKC), '[[:space:]]+', '', 'g'))) stored,
  musical_key text not null check (musical_key ~ '^([A-G][#b]?m?( → [A-G][#b]?m?)*)?$' and char_length(musical_key) <= 24),
  flow text not null check (
    char_length(flow) <= 720 and (flow = '' or flow ~ '^(Half )?(Intro|Verse|Pre-Chorus|Chorus|Bridge|Interlude|Instrumental|Tag|Outro|Ending|Hold|KEY UP|Bis)( [1-9][0-9]?)?( [(][1-9][0-9]{0,2}[)])?( [×][1-9][0-9]?|)([|](Half )?(Intro|Verse|Pre-Chorus|Chorus|Bridge|Interlude|Instrumental|Tag|Outro|Ending|Hold|KEY UP|Bis)( [1-9][0-9]?)?( [(][1-9][0-9]{0,2}[)])?( [×][1-9][0-9]?|))*$')
  ),
  source_tab text not null check (source_tab ~ '^t[.][a-zA-Z0-9_-]{1,64}$'),
  unique (song_key, day, musical_key, flow)
);

alter table app_private.worship_song_archive enable row level security;
revoke all on app_private.worship_song_archive from public, anon, authenticated, service_role;

create function public.read_worship_song_archive()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare actor public.members := app_private.worship_music_actor();
begin
  if actor.id is null then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'canImport', actor.role in ('owner', 'admin'),
    'versions', coalesce((
      select jsonb_agg(jsonb_build_object('songKey', v.song_key, 'title', v.title, 'day', v.day,
        'musicalKey', v.musical_key, 'flow', v.flow, 'sourceTab', v.source_tab)
        order by v.day desc, v.song_key, v.musical_key, v.flow)
      from app_private.worship_song_archive v
    ), '[]'::jsonb)
  );
end;
$$;

create function public.import_worship_song_archive(p_versions jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare actor public.members := app_private.worship_music_actor();
declare added integer;
begin
  if actor.id is null or actor.role not in ('owner', 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(p_versions) is distinct from 'array' then
    raise exception 'invalid_archive' using errcode = '22023';
  end if;
  if jsonb_array_length(p_versions) not between 1 and 500 or pg_column_size(p_versions) > 500000 then
    raise exception 'invalid_archive' using errcode = '22023';
  end if;
  if exists (
    select from jsonb_array_elements(p_versions) row(value)
    where jsonb_typeof(value) is distinct from 'object'
       or jsonb_typeof(value->'title') is distinct from 'string'
       or jsonb_typeof(value->'day') is distinct from 'string'
       or value->>'day' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or jsonb_typeof(value->'musicalKey') is distinct from 'string'
       or jsonb_typeof(value->'flow') is distinct from 'string'
       or jsonb_typeof(value->'sourceTab') is distinct from 'string'
       or value - array['day', 'title', 'musicalKey', 'flow', 'sourceTab'] <> '{}'::jsonb
  ) then raise exception 'invalid_archive' using errcode = '22023'; end if;

  insert into app_private.worship_song_archive (day, title, musical_key, flow, source_tab)
  select row.day::date, row.title, row."musicalKey", row.flow, row."sourceTab"
  from jsonb_to_recordset(p_versions) row(day text, title text, "musicalKey" text, flow text, "sourceTab" text)
  on conflict (song_key, day, musical_key, flow) do nothing;
  get diagnostics added = row_count;
  if added > 0 then
    perform public.record_audit_log('worship.song_archive.import', 'worship_song_archive', null,
      null, null, jsonb_build_object('added', added));
  end if;
  return added;
end;
$$;

revoke all on function public.read_worship_song_archive(), public.import_worship_song_archive(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.read_worship_song_archive(), public.import_worship_song_archive(jsonb) to authenticated;

-- 135: immutable, explicit prayer song picks. Only new songs carry AI verification evidence.
create or replace function public.create_prayer_generation_request(p_id uuid, p_input jsonb, p_token_hash text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare v_member_id uuid; request public.prayer_generation_requests%rowtype; v_event_date date; song jsonb; replacement jsonb; pick record; titles jsonb;
begin
  v_member_id := public.require_prayer_generation_member();
  if p_id is null or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$'
    or jsonb_typeof(p_input) is distinct from 'object' then raise exception '생성 요청을 확인해주세요.'; end if;
  if (p_input - array['eventDate','beforeSongs','afterSongs','replacement','reuse']) <> '{}'::jsonb
    or jsonb_typeof(p_input->'eventDate') is distinct from 'string' or (p_input->>'eventDate') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or jsonb_typeof(p_input->'beforeSongs') is distinct from 'array'
    or jsonb_typeof(p_input->'afterSongs') is distinct from 'array' then raise exception '날짜와 찬양을 확인해주세요.'; end if;
  if jsonb_array_length(p_input->'beforeSongs') + jsonb_array_length(p_input->'afterSongs') not between 1 and 8 then
    raise exception '찬양은 총 1~8곡을 입력해주세요.';
  end if;
  begin v_event_date := (p_input->>'eventDate')::date;
  exception when invalid_datetime_format or datetime_field_overflow then raise exception '올바른 날짜를 선택해주세요.'; end;
  for song in select * from jsonb_array_elements((p_input->'beforeSongs') || (p_input->'afterSongs')) loop
    if jsonb_typeof(song) is distinct from 'string' or char_length(btrim(song #>> '{}')) not between 1 and 120
      or (song #>> '{}') <> btrim(song #>> '{}') or (song #>> '{}') ~ '[[:cntrl:]]' then
      raise exception '찬양 제목을 120자 이내로 입력해주세요.';
    end if;
  end loop;
  -- Serialize a member's admissions so simultaneous requests cannot evade limits.
  perform pg_advisory_xact_lock(hashtext('newavely.prayer_generation'), hashtext(v_member_id::text));
  perform public.expire_prayer_generation_requests(v_member_id);
  select * into request from public.prayer_generation_requests where id = p_id;
  if found then
    if request.member_id is distinct from v_member_id or request.requester_auth_user_id is distinct from auth.uid()
      or request.input is distinct from p_input or request.token_hash is distinct from p_token_hash then
      raise exception '같은 요청 번호의 입력이 다릅니다. 새로 요청해주세요.';
    end if;
    return public.prayer_generation_public(request);
  end if;
  -- Match the whole selected row, not just its title. Idempotent retries above
  -- keep the original snapshot even if a source meeting is edited later.
  if p_input ? 'reuse' then
    titles := (p_input->'beforeSongs') || (p_input->'afterSongs');
    if jsonb_typeof(p_input->'reuse') <> 'object' or p_input->'reuse' = '{}'::jsonb
      or octet_length((p_input->'reuse')::text) > 62000 then raise exception 'Invalid song selection.'; end if;
    for pick in select key, value from jsonb_each(p_input->'reuse') loop
      if pick.key !~ '^[0-7]$' or jsonb_typeof(pick.value) <> 'object'
        or (pick.value - 'date' - 'entry') <> '{}'
        or (pick.value->>'date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') is not true
        or pick.value#>>'{entry,title}' is distinct from '찬양'
        or pick.value#>>'{entry,detail}' is distinct from (titles->>(pick.key::int))
        or not exists (
          select from public.prayer_meetings m cross join lateral jsonb_array_elements(m.entries) e(row_data)
          where m.event_date=(pick.value->>'date')::date
            and m.event_date <= (now() at time zone 'America/Los_Angeles')::date
            and e.row_data - (case when e.row_data->'additionalSourceUrls'='[]' then 'additionalSourceUrls' else '' end)
              = pick.value->'entry'
        ) then raise exception '보관함 곡이 변경되었습니다. 다시 선택해주세요.'; end if;
    end loop;
  end if;
  if p_input ? 'replacement' then
    replacement := p_input->'replacement';
    if jsonb_typeof(replacement) is distinct from 'object' or (replacement - 'id' - 'version') <> '{}'
      or jsonb_typeof(replacement->'id') is distinct from 'string'
      or replacement->>'id' !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      or jsonb_typeof(replacement->'version') is distinct from 'number'
      or replacement->>'version' !~ '^[1-9][0-9]{0,9}$' then
      raise exception '다시 생성할 기도회와 버전을 확인해주세요.';
    end if;
    if not exists (select 1 from public.prayer_meetings as meeting
      where meeting.id=(replacement->>'id')::uuid and meeting.event_date=v_event_date
        and meeting.version::text=replacement->>'version') then
      raise exception '공개된 기도회가 변경됐습니다. 최신 순서에서 다시 생성해주세요.';
    end if;
  elsif exists (select 1 from public.prayer_meetings as meeting where meeting.event_date = v_event_date) then
    raise exception '해당 날짜의 기도회가 이미 있습니다. 기존 기도회를 확인해주세요.';
  end if;
  update public.prayer_generation_requests as expired
    set status = 'failed', message = '요청 시간이 만료되었습니다. 새로 생성해주세요.', updated_at = clock_timestamp()
    where expired.event_date = v_event_date and expired.status in ('queued','running')
      and expired.expires_at <= clock_timestamp();
  if (select count(*) from public.prayer_generation_requests as recent
    where recent.member_id = v_member_id and recent.created_at >= clock_timestamp() - interval '1 hour') >= 5 then
    raise exception '기도회 자동 생성은 한 시간에 다섯 번까지 요청할 수 있습니다.';
  end if;
  if (select count(*) from public.prayer_generation_requests as pending
    where pending.member_id = v_member_id and pending.status in ('queued','running')) >= 2 then
    raise exception '진행 중인 생성 요청을 마치거나 취소한 뒤 다시 요청해주세요.';
  end if;
  insert into public.prayer_generation_requests(id, member_id, requester_auth_user_id, event_date, input, token_hash)
    values(p_id, v_member_id, auth.uid(), v_event_date, p_input, p_token_hash) returning * into request;
  perform public.record_audit_log('prayer_generation.create', 'prayer_generation_requests', request.id, null,
    jsonb_build_object('event_date',request.event_date,'input',request.input - 'reuse','status',request.status), '{}'::jsonb);
  return public.prayer_generation_public(request);
exception when unique_violation then
  raise exception '해당 날짜의 생성 요청이 이미 진행 중입니다. 잠시 후 기도회를 확인해주세요.';
end;
$$;
revoke all on function public.create_prayer_generation_request(uuid, jsonb, text) from public, anon, service_role;
grant execute on function public.create_prayer_generation_request(uuid, jsonb, text) to authenticated;

create or replace function public.valid_prayer_generation_result(p_input jsonb, p_entries jsonb, p_result jsonb)
returns boolean language plpgsql immutable set search_path = pg_catalog, public
as $$
declare fresh_index integer := 0; song jsonb; entry jsonb; devotional jsonb; note jsonb; position integer; row_index integer;
  before_count integer; song_count integer; requested_title text; url_key text; bible_url text; verse_match text[]; end_chapter integer;
  score_pages jsonb; score_labels jsonb; score_page jsonb; page_index integer;
  book_names text[] := array['창세기','출애굽기','레위기','민수기','신명기','여호수아','사사기','룻기','사무엘상','사무엘하','열왕기상','열왕기하','역대상','역대하','에스라','느헤미야','에스더','욥기','시편','잠언','전도서','아가','이사야','예레미야','예레미야애가','에스겔','다니엘','호세아','요엘','아모스','오바댜','요나','미가','나훔','하박국','스바냐','학개','스가랴','말라기','마태복음','마가복음','누가복음','요한복음','사도행전','로마서','고린도전서','고린도후서','갈라디아서','에베소서','빌립보서','골로새서','데살로니가전서','데살로니가후서','디모데전서','디모데후서','디도서','빌레몬서','히브리서','야고보서','베드로전서','베드로후서','요한일서','요한이서','요한삼서','유다서','요한계시록'];
begin
  if jsonb_typeof(p_input->'beforeSongs') is distinct from 'array' or jsonb_typeof(p_input->'afterSongs') is distinct from 'array' then return false; end if;
  before_count := jsonb_array_length(p_input->'beforeSongs');
  song_count := before_count + jsonb_array_length(p_input->'afterSongs');
  if song_count not between 1 and 8 then return false; end if;
  if jsonb_typeof(p_entries) is distinct from 'array' or jsonb_typeof(p_result) is distinct from 'object' then return false; end if;
  if jsonb_array_length(p_entries) <> song_count + 4 or octet_length(p_entries::text) > 60000
    or octet_length(p_result::text) > 65000
    or (p_result - array['songs','devotional','notes']) <> '{}'::jsonb
    or jsonb_typeof(p_result->'songs') is distinct from 'array'
    or jsonb_typeof(p_result->'devotional') is distinct from 'object'
    or jsonb_typeof(p_result->'notes') is distinct from 'array' then return false; end if;
  if jsonb_array_length(p_result->'songs') + (select count(*) from jsonb_object_keys(p_input->'reuse')) <> song_count or jsonb_array_length(p_result->'notes') > 8 then return false; end if;
  if p_entries->0 <> jsonb_build_object('title','기도','detail','시작기도')
    or p_entries->(before_count + 1) <> jsonb_build_object('title','기도','detail',E'릴레이 기도\n마무리 기도')
    or p_entries->(song_count + 3) <> jsonb_build_object('title','기도','detail',E'통성기도\n마무리 기도') then return false; end if;
  for position in 0..(song_count - 1) loop
    row_index := case when position < before_count then position + 1 else position + 3 end;
    entry := p_entries->row_index;
    requested_title := case when position < before_count then p_input->'beforeSongs'->>position else p_input->'afterSongs'->>(position - before_count) end;
    if (p_input->'reuse') ? position::text then
      if entry is distinct from p_input->'reuse'->(position::text)->'entry' then return false; end if;
      continue;
    end if;
    song := p_result->'songs'->fresh_index;
    fresh_index := fresh_index + 1;
    if jsonb_typeof(song) is distinct from 'object' or jsonb_typeof(entry) is distinct from 'object' then return false; end if;
    if (song - array['requestedTitle','title','artist','lyricsUrl','scoreImageUrl','additionalScoreImageUrls','scoreSourceUrl','scoreKey','lyricsVerified','scoreImageVerified','verifiedAt']) <> '{}'::jsonb
      or song->>'requestedTitle' is distinct from requested_title
      or jsonb_typeof(song->'requestedTitle') is distinct from 'string'
      or jsonb_typeof(song->'title') is distinct from 'string'
      or char_length(btrim(song->>'title')) not between 1 and 120 or (song->>'title') ~ '[[:cntrl:]]'
      or jsonb_typeof(song->'artist') is distinct from 'string'
      or char_length(btrim(song->>'artist')) not between 1 and 120 or (song->>'artist') ~ '[[:cntrl:]]'
      or song->'lyricsVerified' is distinct from 'true'::jsonb
      or song->'scoreImageVerified' is distinct from 'true'::jsonb
      or jsonb_typeof(song->'verifiedAt') is distinct from 'string'
      or char_length(song->>'verifiedAt') > 64
      or (song->>'verifiedAt') !~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9]([.][0-9]+)?)?Z$'
      or (song ? 'scoreKey' and (jsonb_typeof(song->'scoreKey') is distinct from 'string' or char_length(btrim(song->>'scoreKey')) not between 1 and 40 or (song->>'scoreKey') ~ '[[:cntrl:]]'))
      then return false; end if;
    foreach url_key in array array['lyricsUrl','scoreImageUrl','scoreSourceUrl'] loop
      if jsonb_typeof(song->url_key) is distinct from 'string' or char_length(song->>url_key) > 2000
        or (song->>url_key) !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$' then return false; end if;
    end loop;
    if song ? 'additionalScoreImageUrls' then
      if jsonb_typeof(song->'additionalScoreImageUrls') is distinct from 'array' then return false; end if;
      if jsonb_array_length(song->'additionalScoreImageUrls') > 8 then return false; end if;
    end if;
    score_pages := jsonb_build_array(song->>'scoreImageUrl') || coalesce(song->'additionalScoreImageUrls','[]'::jsonb);
    if (select count(distinct value) from jsonb_array_elements(score_pages)) <> jsonb_array_length(score_pages) then return false; end if;
    score_labels := jsonb_build_object(song->>'lyricsUrl','가사');
    page_index := 0;
    for score_page in select value from jsonb_array_elements(score_pages) loop
      page_index := page_index + 1;
      if jsonb_typeof(score_page) is distinct from 'string'
        or char_length(score_page #>> '{}') > 2000
        or (score_page #>> '{}') !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$'
        or (score_page #>> '{}') in (song->>'lyricsUrl',song->>'scoreSourceUrl',p_result#>>'{devotional,sourceUrl}')
        or (score_page #>> '{}') ~* '^https://([A-Za-z0-9-]+[.])*(duranno[.]com|fondant[.]kr|cgntv[.]net)([:/?#]|$)'
        then return false; end if;
      score_labels := score_labels || jsonb_build_object(score_page #>> '{}',case when jsonb_array_length(score_pages)=1 then '악보' else '악보 '||page_index end);
    end loop;
    if ((song->>'lyricsUrl') !~ '^https://music[.]bugs[.]co[.]kr/track/[0-9]+/?$'
      and (song->>'lyricsUrl') !~ '^https://www[.]melon[.]com/song/detail[.]htm[?]songId=[0-9]{1,18}$'
      and (song->>'lyricsUrl') !~ '^https://www[.]genie[.]co[.]kr/detail/songInfo[?]xgnm=[0-9]{1,18}$')
      or entry->>'title' is distinct from '찬양' or entry->>'detail' is distinct from song->>'title'
      or song->>'scoreImageUrl' = song->>'lyricsUrl' or song->>'scoreImageUrl' = song->>'scoreSourceUrl'
      or (song->>'scoreImageUrl') ~* '^https://([A-Za-z0-9-]+[.])*(duranno[.]com|fondant[.]kr|cgntv[.]net)([:/?#]|$)'
      or song->>'scoreImageUrl' = p_result#>>'{devotional,sourceUrl}'
      or (entry - array['title','detail','sourceUrl','additionalSourceUrls','sourceLabels']) <> '{}'::jsonb
      or entry->>'sourceUrl' is distinct from song->>'lyricsUrl'
      or entry->'additionalSourceUrls' is distinct from score_pages
      or entry->'sourceLabels' is distinct from score_labels
      then return false; end if;
  end loop;
  devotional := p_result->'devotional';
  if (devotional - array['date','title','book','chapter','passage','sourceUrl','verifiedAt']) <> '{}'::jsonb
    or devotional->>'date' is distinct from p_input->>'eventDate'
    or jsonb_typeof(devotional->'date') is distinct from 'string'
    or jsonb_typeof(devotional->'title') is distinct from 'string'
    or char_length(btrim(devotional->>'title')) not between 1 and 120 or (devotional->>'title') ~ '[[:cntrl:]]'
    or jsonb_typeof(devotional->'passage') is distinct from 'string'
    or char_length(btrim(devotional->>'passage')) not between 1 and 120 or (devotional->>'passage') ~ '[[:cntrl:]]'
    or jsonb_typeof(devotional->'book') is distinct from 'number' or (devotional->>'book') !~ '^[1-9][0-9]?$'
    or jsonb_typeof(devotional->'chapter') is distinct from 'number' or (devotional->>'chapter') !~ '^[1-9][0-9]{0,2}$'
    or jsonb_typeof(devotional->'sourceUrl') is distinct from 'string' or char_length(devotional->>'sourceUrl') > 2000
    or (devotional->>'sourceUrl') !~ '^https://(www[.])?(duranno[.]com|fondant[.]kr)([/?#][^[:space:]]*)?$'
    or jsonb_typeof(devotional->'verifiedAt') is distinct from 'string' or char_length(devotional->>'verifiedAt') > 64
    or (devotional->>'verifiedAt') !~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9]([.][0-9]+)?)?Z$' then return false; end if;
  bible_url := 'http://www.holybible.or.kr/mobile/B_GAE/cgi-m/bibleftxt.php?VR=GAE&VL='
    || (devotional->>'book') || '&CN=' || (devotional->>'chapter') || '&CV=99';
  if not public.is_prayer_bible_link(bible_url) then return false; end if;
  verse_match := regexp_match(devotional->>'passage', '^' || book_names[(devotional->>'book')::integer]
    || ' ' || (devotional->>'chapter') || ':([1-9][0-9]{0,2})(?:[-–](?:([1-9][0-9]{0,2}):)?([1-9][0-9]{0,2}))?$');
  if verse_match is null then return false; end if;
  end_chapter := coalesce(verse_match[2]::integer,(devotional->>'chapter')::integer);
  if end_chapter < (devotional->>'chapter')::integer
    or not public.is_prayer_bible_link('http://www.holybible.or.kr/mobile/B_GAE/cgi-m/bibleftxt.php?VR=GAE&VL='
      ||(devotional->>'book')||'&CN='||end_chapter||'&CV=99')
    or (end_chapter = (devotional->>'chapter')::integer and coalesce(verse_match[3]::integer,verse_match[1]::integer) < verse_match[1]::integer)
    then return false; end if;
  entry := p_entries->(before_count + 2);
  if not public.is_prayer_bible_link(bible_url) or jsonb_typeof(entry) is distinct from 'object'
    or (entry - array['title','detail','sourceUrl','additionalSourceUrls','sourceLabels']) <> '{}'::jsonb
    or entry->>'title' is distinct from '묵상/나눔'
    or entry->>'detail' is distinct from (devotional->>'passage') || E'\n생명의삶 — ' || (devotional->>'title')
    or entry->>'sourceUrl' is distinct from bible_url
    or (entry ? 'additionalSourceUrls' and entry->'additionalSourceUrls' <> '[]'::jsonb) then return false; end if;
  for note in select * from jsonb_array_elements(p_result->'notes') loop
    if jsonb_typeof(note) is distinct from 'string' or char_length(btrim(note #>> '{}')) not between 1 and 300 then return false; end if;
  end loop;
  return true;
end;
$$;
revoke all on function public.valid_prayer_generation_result(jsonb, jsonb, jsonb) from public, anon, authenticated, service_role;

create or replace function public.save_prayer_generation_draft(p_id uuid, p_token text, p_draft jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public
as $$
declare request public.prayer_generation_requests%rowtype; entry jsonb; issue jsonb; url text;
begin
  request := public.lock_prayer_generation_callback(p_id, p_token);
  if request.status = 'needs_input' and request.draft is not null then return public.prayer_generation_public(request); end if;
  if request.status not in ('queued','running') then raise exception 'Request is no longer active.'; end if;
  if p_draft is null or jsonb_typeof(p_draft) <> 'object' or (p_draft - 'eventDate' - 'entries' - 'issues') <> '{}'
    or p_draft->>'eventDate' is distinct from request.event_date::text
    or jsonb_typeof(p_draft->'entries') is distinct from 'array'
    or jsonb_typeof(p_draft->'issues') is distinct from 'array'
    or length(p_draft::text) > 250000 or strpos(p_draft::text,p_token) > 0 then raise exception 'Invalid draft.'; end if;
  if jsonb_array_length(p_draft->'entries') <> jsonb_array_length(request.input->'beforeSongs') + jsonb_array_length(request.input->'afterSongs') + 4
    or jsonb_array_length(p_draft->'issues') > 24 then raise exception 'Invalid draft length.'; end if;
  if exists (
    select from jsonb_each(request.input->'reuse') r
    where p_draft->'entries'->(r.key::int + case when r.key::int < jsonb_array_length(request.input->'beforeSongs') then 1 else 3 end)
      is distinct from r.value->'entry'
  ) then raise exception 'Archive entry changed.'; end if;
  for entry in select value from jsonb_array_elements(p_draft->'entries') loop
    if jsonb_typeof(entry) <> 'object' or (entry - 'title' - 'detail' - 'sourceUrl' - 'additionalSourceUrls' - 'sourceLabels' - 'sourceModes') <> '{}'
      or (entry ? 'sourceModes' and not public.valid_prayer_additional_links(entry))
      or jsonb_typeof(entry->'title') is distinct from 'string' or length(entry->>'title') not between 1 and 120
      or jsonb_typeof(entry->'detail') is distinct from 'string' or length(entry->>'detail') > 500 then raise exception 'Invalid draft entry.'; end if;
    if entry ? 'sourceUrl' and jsonb_typeof(entry->'sourceUrl') <> 'string' then raise exception 'Invalid URL.'; end if;
    if entry ? 'additionalSourceUrls' and jsonb_typeof(entry->'additionalSourceUrls') <> 'array' then raise exception 'Invalid links.'; end if;
    if jsonb_array_length(coalesce(entry->'additionalSourceUrls','[]')) > 9 then raise exception 'Too many links.'; end if;
    for url in select value from jsonb_array_elements_text(coalesce(entry->'additionalSourceUrls','[]') || case when entry ? 'sourceUrl' then jsonb_build_array(entry->'sourceUrl') else '[]'::jsonb end) loop
      if url is null or length(url) > 2000 or (url !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[.][A-Za-z]{2,}([/?#][^[:space:]]*)?$'
        and url !~ '^http://www[.]holybible[.]or[.]kr/mobile/B_GAE/cgi-m/bibleftxt[.]php[?]VR=GAE&VL=[1-9][0-9]?&CN=[1-9][0-9]{0,2}&CV=99$') then raise exception 'Invalid draft link.'; end if;
    end loop;
    if entry ? 'sourceLabels' then
      if jsonb_typeof(entry->'sourceLabels') <> 'object' then raise exception 'Invalid labels.'; end if;
      if (select count(*) from jsonb_each(entry->'sourceLabels')) > 10
        or exists(select 1 from jsonb_each(entry->'sourceLabels') l where jsonb_typeof(l.value) <> 'string' or length(l.value #>> '{}') > 120
          or not (coalesce(entry->'additionalSourceUrls','[]') || jsonb_build_array(entry->'sourceUrl')) @> jsonb_build_array(l.key)) then raise exception 'Invalid labels.'; end if;
    end if;
  end loop;
  for issue in select value from jsonb_array_elements(p_draft->'issues') loop
    if jsonb_typeof(issue) <> 'object' or (issue - 'entryIndex' - 'message') <> '{}'
      or jsonb_typeof(issue->'entryIndex') is distinct from 'number' or (issue->>'entryIndex') !~ '^[0-9]+$'
      or (issue->>'entryIndex')::integer >= jsonb_array_length(p_draft->'entries')
      or jsonb_typeof(issue->'message') is distinct from 'string' or length(issue->>'message') > 200 then raise exception 'Invalid draft issue.'; end if;
  end loop;
  update public.prayer_generation_requests set draft=p_draft, status='needs_input',
    message='확인된 자료를 비공개 초안에 보관했습니다. 표시된 항목을 보완한 뒤 저장해주세요.', updated_at=clock_timestamp()
    where id=p_id returning * into request;
  return public.prayer_generation_public(request);
end;
$$;
revoke all on function public.save_prayer_generation_draft(uuid,text,jsonb) from public, service_role;
grant execute on function public.save_prayer_generation_draft(uuid,text,jsonb) to anon, authenticated;
-- Keep test-account status under the control of registered administrators.
-- Existing rows and unrelated profile updates are not changed by this migration.
create function app_private.guard_member_test_account() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  previous_flag jsonb;
  actor_id uuid;
  db_role text;
begin
  if tg_op='UPDATE' then previous_flag:=old.custom_fields->'test_account'; end if;
  if new.custom_fields->'test_account' is not distinct from previous_flag then
    return new;
  end if;

  actor_id:=auth.uid();
  if actor_id is not null then
    if exists(select from public.members m where m.auth_user_id=actor_id
      and m.status in ('active','care') and m.role in ('owner','admin')
      and not exists(select from public.deleted_auth_users d where d.auth_user_id=actor_id)) then
      return new;
    end if;
  else
    -- Server-only maintenance/fixtures retain their existing trusted access.
    -- SECURITY DEFINER changes current_user, not the caller's SET ROLE setting.
    db_role:=coalesce(nullif(current_setting('role',true),'none'),session_user::text);
    if db_role in ('postgres','supabase_admin','service_role') then return new; end if;
  end if;
  raise exception 'Only registered administrators may change test-account status' using errcode='42501';
end $$;
revoke all on function app_private.guard_member_test_account() from public,anon,authenticated,service_role;
create trigger guard_member_test_account before insert or update of custom_fields on public.members
for each row execute function app_private.guard_member_test_account();

-- 137_approved_slides_gateway_jwt.sql
-- Apply after 136, in one transaction, with the v2 route disabled.
-- Never use a service-role credential. The anonymous signed JWT is a gateway
-- token only; the job-specific dispatch and approval checks still authenticate
-- /receive. No route is enabled or seeded by this migration.
alter table nw_slides_v2.route add column if not exists callback_anon_jwt text
 constraint nw_slides_v2_gateway_config check (not enabled or callback_anon_jwt is not null);

-- This is a local claim/format guard, not signature verification.
-- The Supabase gateway verifies the actual signature (verify_jwt=true).
create or replace function nw_slides_v2.anon_jwt_valid(token text,ref text)
returns boolean language plpgsql stable set search_path='' as $$
declare h jsonb; p jsonb; part text;
begin
 if token is null or ref is null or length(token)>4096 or
    token !~ '^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$' then return false; end if;
 part:=translate(split_part(token,'.',1),'-_','+/');
 h:=convert_from(decode(rpad(part,((length(part)+3)/4)*4,'='),'base64'),'UTF8')::jsonb;
 part:=translate(split_part(token,'.',2),'-_','+/');
 p:=convert_from(decode(rpad(part,((length(part)+3)/4)*4,'='),'base64'),'UTF8')::jsonb;
 if h->>'alg' is distinct from 'HS256' or p->>'iss' is distinct from 'supabase'
    or p->>'role' is distinct from 'anon' or p->>'ref' is distinct from ref
    or jsonb_typeof(p->'exp') is distinct from 'number' then return false; end if;
 return (p->>'exp')::numeric>extract(epoch from statement_timestamp());
exception when others then return false;
end $$;
revoke all on function nw_slides_v2.anon_jwt_valid(text,text) from public,anon,authenticated,service_role;

-- CREATE OR REPLACE preserves the existing routine ACL and trigger binding.
create or replace function nw_slides_v2.valid(j public.nw_slide_jobs_v2)
returns boolean language sql stable set search_path='' as $$
 select exists(select from nw_slides_v2.route where enabled and lane=j.lane and nw_slides_v2.anon_jwt_valid(callback_anon_jwt,project_ref))
 and exists(select from public.members m where m.auth_user_id=j.requested_by and m.status in ('active','care')
   and coalesce(m.custom_fields->>'role_lab','false')<>'true'
   and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
   and (m.role in ('owner','admin') or exists(select from app_private.worship_team_assignments t where t.member_id=m.id and t.team='service')))
 and exists(select from app_private.announcement_weeks w join app_private.announcement_approvals a using(sunday,revision,digest)
   where w.sunday=j.service_day and w.rows=a.rows and w.source=a.source and w.digest=j.plan->>'version'
    and w.revision::text=j.plan->>'revision' and w.revision>0
    and not exists(select from jsonb_array_elements(j.plan->'rows') with ordinality x(r,i)
      left join lateral (select w.rows->((r->>'sheetRow')::int-1) as original) s on true
      where (r->>'sheetRow')::int <= 0 or (r->>'sheetRow') is null
      or r->>'pageId' is null or r->>'pageId' is distinct from '{"1":"8b320f2f-ad04-4eb6-ba8f-1fb6a676bccc","2":"f3a61b72-a65e-46f1-b2cb-6f9f07437198","3":"102e6796-6353-4ddb-a4d8-23b89d1c4d33","5":"b2dbc6bb-06f8-43d9-a460-6ae8390d06f8","7":"1da749fd-7d61-4ec6-9c40-cd74a6fe68a9","8":"78bdb6d1-2be6-4767-a648-b69cbe9bb7a5","9":"84d7f61b-b05e-4965-81d4-901e1376f722","10":"3563200e-9b21-4b37-b885-de01749f65d7","11":"2e8cb6a7-e28d-4a12-9595-82d1de8b6ef1","14":"2c4c1c5d-4323-46e2-86fd-41a93760269c","16":"66f265db-b244-4b0d-914b-19a8b3b973bb","19":"08e3f31a-4485-4343-b5e3-8182498045d7","26":"973cb20e-0723-4430-ba2e-d95082dec223","27":"3903ca7a-7ff7-40e4-ad17-a1f7788e7460","33":"e987015a-5357-4535-9dae-56780acc6924","39":"3bb767b3-4ba1-4bdc-a492-369a1e849c67","40":"86dde452-d21e-4e39-969d-63dfebdec702","41":"ad217b00-ad44-43d0-ac75-bc614a5e6434","43":"bf32f738-5637-4f37-a805-0f8b5c1d7c80","45":"68466ded-b68f-48ac-ad5b-092c4eb8f536","47":"47e54f6d-5d04-4739-a1bf-874b50f69fd4","48":"25a261d7-3141-4502-a7a9-d10381dea44f","49":"97946e2e-0e28-4f90-81a6-bb435130937b","51":"91644914-e404-4594-8863-f6b2312094d6"}'::jsonb->>(r->>'templateNumber')
      or r->'number' is distinct from to_jsonb(i)
      or r->>'phase' is distinct from original->>'phase'
      or (r->>'phase' in ('start','end')) is not true
      or nullif(r->>'label','') is distinct from btrim(original->>'title')
      or nullif(r->>'text','') is distinct from btrim(original->>'body')
      or coalesce(r->>'label','')='' or coalesce(r->>'text','')=''
      or original->>'url' is distinct from ''))
$$;

create or replace function nw_slides_v2.deliver(l text,j uuid,c uuid,sealed text)
returns integer language plpgsql set search_path='' as $$
declare k uuid; ref text; jwt text; code integer;
begin
 if sealed is null or length(sealed)>98000 or sealed !~ '^[A-Za-z0-9+/=]+[.][A-Za-z0-9+/=]+[.][A-Za-z0-9+/=]+$' then return 403; end if;
 select a.dispatch,r.project_ref,r.callback_anon_jwt into k,ref,jwt from public.nw_slide_jobs_v2 a join nw_slides_v2.route r using(lane)
 where a.lane=l and a.id=j and a.copy_id=c and a.stage='rendering' and nw_slides_v2.valid(a)
 and a.created_at>clock_timestamp()-interval '6 hours';
 if k is null or jwt is null then return 403; end if;
 insert into nw_slides_v2.attempt(job) values(j) on conflict do nothing;
 if not found then return 409; end if;
 begin
   select status into code from extensions.http(row(
     'POST'::extensions.http_method,
     ('https://'||ref||'.supabase.co/functions/v1/nw-ads-v2/receive')::varchar,
     array[extensions.http_header('Authorization','Bearer '||jwt),extensions.http_header('apikey',jwt)],
     'application/json'::varchar,
     jsonb_build_object('lane',l,'id',j,'copy',c,'dispatch',k,'sealed',sealed)::text::varchar
   )::extensions.http_request);
 exception when others then code:=0; end;
 update nw_slides_v2.attempt set http_status=coalesce(code,0) where job=j;
 return coalesce(code,0);
end $$;

-- Keep the imported document text and tab provenance. A null tab identifies a native setlist.
alter table app_private.worship_song_archive
  alter column source_tab drop not null,
  drop constraint worship_song_archive_title_check,
  drop constraint worship_song_archive_musical_key_check,
  drop constraint worship_song_archive_flow_check,
  add constraint worship_song_archive_title_check check (
    title = btrim(title) and char_length(title) between 1 and 120
    and (source_tab is null or title !~ '[[:cntrl:]]')
  ),
  add constraint worship_song_archive_musical_key_check check (
    case when source_tab is null then char_length(musical_key) <= 12
    else musical_key ~ '^([A-G][#b]?m?( → [A-G][#b]?m?)*)?$' and char_length(musical_key) <= 24 end
  ),
  add constraint worship_song_archive_flow_check check (
    case when source_tab is null then char_length(flow) <= 300
    else char_length(flow) <= 720 and (flow = '' or flow ~ '^(Half )?(Intro|Verse|Pre-Chorus|Chorus|Bridge|Interlude|Instrumental|Tag|Outro|Ending|Hold|KEY UP|Bis)( [1-9][0-9]?)?( [(][1-9][0-9]{0,2}[)])?( [×][1-9][0-9]?|)([|](Half )?(Intro|Verse|Pre-Chorus|Chorus|Bridge|Interlude|Instrumental|Tag|Outro|Ending|Hold|KEY UP|Bis)( [1-9][0-9]?)?( [(][1-9][0-9]{0,2}[)])?( [×][1-9][0-9]?|))*$') end
  );

-- A document repeat and the corresponding repeated editor labels are the same arrangement.
-- Keep long, non-reusable document forms bounded without truncating their stored form.
create function app_private.worship_archive_flow_identity(p_flow text, p_document boolean)
returns text language sql immutable strict set search_path = '' as $$
  with parts as (
    select position, regexp_replace(label, '^[[:space:]]+|[[:space:]]+$', '', 'g') as label
    from regexp_split_to_table(p_flow, case when p_document then '[|]' else E'→|->|[\r\n]' end)
      with ordinality as part(label, position)
  ), repeats as (
    select position, label, case when p_document then regexp_match(label, '^(.*?) ×([1-9][0-9]?)$') end as matched
    from parts where label <> ''
  ), arrangement as (
    select coalesce(string_agg(coalesce(matched[1], label), '→' order by position, ordinal), '') as flow
    from repeats cross join lateral generate_series(1, coalesce(matched[2]::integer, 1)) as item(ordinal)
  )
  select case when char_length(flow) <= 300 then 'parts:' || flow else 'document:' || p_flow end
  from arrangement
$$;
revoke all on function app_private.worship_archive_flow_identity(text, boolean) from public, anon, authenticated, service_role;

create unique index worship_song_archive_version_idx on app_private.worship_song_archive
  (song_key, day, musical_key, app_private.worship_archive_flow_identity(flow, source_tab is not null));
alter table app_private.worship_song_archive drop constraint worship_song_archive_song_key_day_musical_key_flow_key;

create or replace function public.import_worship_song_archive(p_versions jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare actor public.members := app_private.worship_music_actor();
declare added integer;
begin
  if actor.id is null or actor.role not in ('owner', 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(p_versions) is distinct from 'array' then
    raise exception 'invalid_archive' using errcode = '22023';
  end if;
  if jsonb_array_length(p_versions) not between 1 and 500 or pg_column_size(p_versions) > 500000 then
    raise exception 'invalid_archive' using errcode = '22023';
  end if;
  if exists (
    select from jsonb_array_elements(p_versions) row(value)
    where jsonb_typeof(value) is distinct from 'object'
       or jsonb_typeof(value->'title') is distinct from 'string'
       or jsonb_typeof(value->'day') is distinct from 'string'
       or value->>'day' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or jsonb_typeof(value->'musicalKey') is distinct from 'string'
       or jsonb_typeof(value->'flow') is distinct from 'string'
       or jsonb_typeof(value->'sourceTab') is distinct from 'string'
       or value - array['day', 'title', 'musicalKey', 'flow', 'sourceTab'] <> '{}'::jsonb
  ) then raise exception 'invalid_archive' using errcode = '22023'; end if;

  insert into app_private.worship_song_archive (day, title, musical_key, flow, source_tab)
  select row.day::date, row.title, row."musicalKey", row.flow, row."sourceTab"
  from jsonb_to_recordset(p_versions) row(day text, title text, "musicalKey" text, flow text, "sourceTab" text)
  on conflict do nothing;
  get diagnostics added = row_count;
  if added > 0 then
    perform public.record_audit_log('worship.song_archive.import', 'worship_song_archive', null,
      null, null, jsonb_build_object('added', added));
  end if;
  return added;
end;
$$;

-- Confirmations use the existing authenticated, revision-checked setlist transaction.
-- Existing confirmed plans are not backfilled, and reopening a plan retains its history.
create function app_private.archive_confirmed_worship_songs()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into app_private.worship_song_archive (day, title, musical_key, flow)
  select new.sunday,
    coalesce(nullif(btrim(regexp_replace(btrim(song->>'title'),
      '^설교[[:space:]]*후[[:space:]]*찬양[[:space:]]*[:：][[:space:]]*', '')), ''), btrim(song->>'title')),
    btrim(song->>'key'), song->>'flow'
  from jsonb_array_elements(new.songs) song
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function app_private.archive_confirmed_worship_songs() from public, anon, authenticated, service_role;

create trigger archive_confirmed_worship_songs
  after insert or update of ready, songs on app_private.worship_music_plans
  for each row when (new.ready) execute function app_private.archive_confirmed_worship_songs();

-- Revise the live roster without rotating the year, copying groups or consuming a future draft.
create function public.revise_group_year(p_year int,p_revision uuid,p_basis text,p_confirm text,
  p_groups jsonb,p_rows jsonb) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='5s' as $$
declare
  plan app_private.group_year_plan;
  manager public.member_role;
  live jsonb;
  targets jsonb;
  changed int;
begin
  perform app_private.year_manager();
  select * into strict plan from app_private.group_year_plan where singleton for update;
  lock table public.groups,public.members in share row exclusive mode;
  manager:=app_private.year_manager();
  if exists(select from public.members where custom_fields->>'role_lab'='true') then
    raise exception 'lab protected' using errcode='42501';
  end if;
  live:=app_private.year_roster();
  if p_year is distinct from plan.active_year or p_revision is distinct from plan.revision
    or p_basis is distinct from md5(live::text) then
    raise exception 'stale' using errcode='40001';
  end if;
  if p_confirm is distinct from plan.active_year::text
    or jsonb_typeof(p_groups) is distinct from 'array' or jsonb_typeof(p_rows) is distinct from 'array'
    or jsonb_array_length(p_groups) not between 1 and 100 or jsonb_array_length(p_rows)>1500
    or octet_length(p_rows::text)>400000 or octet_length(p_groups::text)>50000
    or jsonb_array_length(p_rows)<>jsonb_array_length(live->'members') then
    raise exception 'invalid' using errcode='22023';
  end if;

  -- Existing IDs must be active and unique. Only the server allocates new IDs.
  if exists (select from jsonb_array_elements(p_groups) g
    where jsonb_typeof(g->'name') is distinct from 'string' or not (g ? 'id')
      or jsonb_typeof(g->'id') not in ('null','string') or g-'name'-'id'<>'{}'::jsonb
      or length(g->>'name') not between 1 and 60 or g->>'name'<>btrim(g->>'name')
      or g->>'name' ~ '[[:cntrl:]]'
      or lower(regexp_replace(g->>'name','[[:space:]]','','g')) in ('','미배정','보류','#hold')
      or regexp_replace(g->>'name','[[:space:]]','','g') like '%공동체리더%'
      or (g->>'id' is not null and not exists(select from jsonb_array_elements(live->'groups') x where x->>'id'=g->>'id')))
    or exists(select from jsonb_array_elements(p_groups) g where g->>'id' is not null group by g->>'id' having count(*)>1)
    or (select count(distinct lower(regexp_replace(g->>'name','[[:space:]]','','g')))
      from jsonb_array_elements(p_groups) g)<>jsonb_array_length(p_groups)
    or exists(select from jsonb_array_elements(p_rows) a
      where jsonb_typeof(a->'id') is distinct from 'string' or jsonb_typeof(a->'group') is distinct from 'string'
        or a-'id'-'group'-'duty'<>'{}'::jsonb or a->>'duty' is null or a->>'duty' not in ('staff','assistant','member','hold')
        or (a->>'group'='')<>(a->>'duty'='hold')
        or (a->>'group'<>'' and not exists(select from jsonb_array_elements(p_groups) g where g->>'name'=a->>'group')))
    or (select count(distinct a.id) from jsonb_to_recordset(p_rows) a(id uuid)
      join jsonb_to_recordset(live->'members') m(id uuid) using(id))<>jsonb_array_length(p_rows)
    or exists(select from jsonb_to_recordset(p_rows) a(id uuid,duty text) join public.members m on m.id=a.id
      where (a.duty in ('staff','assistant') and m.status='new')
        or (a.duty='assistant' and m.role in ('owner','admin','leader','welcome'))) then
    raise exception 'invalid' using errcode='22023';
  end if;
  select jsonb_object_agg(g.name,coalesce(g.id,gen_random_uuid())) into targets
    from jsonb_to_recordset(p_groups) g(id uuid,name text);
  if exists(select from jsonb_object_keys(targets) n where
    (select count(*) from jsonb_array_elements(p_rows) a where a->>'group'=n and a->>'duty'='staff')<>1) then
    raise exception 'invalid leader' using errcode='22023';
  end if;
  if manager<>'owner' and exists(
    select from jsonb_to_recordset(p_rows) a(id uuid,"group" text,duty text)
      join public.members m on m.id=a.id left join public.groups g on g.id=m.group_id
    where m.role='owner' and (m.group_id is distinct from (targets->>a."group")::uuid
      or coalesce(g.leader_member_id=m.id,false)<>(a.duty='staff'))) then
    raise exception 'owner required' using errcode='42501';
  end if;

  -- Never silently detach excluded accounts or replace an excluded leader.
  if exists(select from jsonb_to_recordset(live->'groups') g(id uuid,"leaderId" uuid)
    join public.members m on m.id=g."leaderId" or (m.group_id=g.id and not exists(
      select from jsonb_each_text(targets) t where t.value=m.group_id::text))
    where not exists(select from jsonb_to_recordset(p_rows) a(id uuid) where a.id=m.id)) then
    raise exception 'excluded members' using errcode='22023';
  end if;

  update public.groups g set archived_year=p_year,leader_member_id=null,updated_at=now()
    where g.id in (select id from jsonb_to_recordset(live->'groups') x(id uuid))
      and not exists(select from jsonb_each_text(targets) t where t.value=g.id::text);
  insert into public.groups as g(id,name,leader_member_id,target_size)
    select (targets->>a."group")::uuid,a."group",a.id,12
    from jsonb_to_recordset(p_rows) a(id uuid,"group" text,duty text) where duty='staff'
    on conflict(id) do update set name=excluded.name,leader_member_id=excluded.leader_member_id,updated_at=now()
    where (g.name,g.leader_member_id) is distinct from (excluded.name,excluded.leader_member_id);

  with assignments as (
    select m.id,(targets->>a."group")::uuid gid,
      case when m.role in ('owner','admin','leader','welcome') then m.role
           when a.duty='hold' then 'member'::public.member_role else a.duty::public.member_role end as next_role
    from jsonb_to_recordset(p_rows) a(id uuid,"group" text,duty text) join public.members m on m.id=a.id
  )
  update public.members m set group_id=a.gid,role=a.next_role,updated_at=now()
    from assignments a where m.id=a.id and (m.group_id,m.role) is distinct from (a.gid,a.next_role);
  get diagnostics changed=row_count;
  update app_private.group_year_plan set revision=gen_random_uuid() where singleton and revision=p_revision;
  perform public.record_audit_log('groups.year.revise','groups',null,null,null,
    jsonb_build_object('year',p_year,'revision',p_revision,'changed',changed,'groups',jsonb_array_length(p_groups)));
  return public.read_group_year();
end $$;
revoke all on function public.revise_group_year(int,uuid,text,text,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.revise_group_year(int,uuid,text,text,jsonb,jsonb) to authenticated;
-- 140_approved_slides_delivery_queue.sql
-- Opt-in transport. No route, job, key, permission of an existing role, or
-- delivery attempt is migrated. Existing HTTP lanes continue unchanged.
alter table nw_slides_v2.route add column transport text not null default 'http'
  check (transport in ('http','queue'));

create table nw_slides_v2.packet (
  job uuid primary key references public.nw_slide_jobs_v2(id),
  copy_id uuid not null,
  sealed text not null check (length(sealed) between 1 and 98000),
  queued_at timestamptz not null default clock_timestamp()
);
create table nw_slides_v2.mail_attempt (
  job uuid primary key references public.nw_slide_jobs_v2(id),
  started_at timestamptz not null default clock_timestamp()
);
alter table nw_slides_v2.packet enable row level security;
alter table nw_slides_v2.mail_attempt enable row level security;
revoke all on nw_slides_v2.packet,nw_slides_v2.mail_attempt from public,anon,authenticated,service_role;

create function nw_slides_v2.guard_transport() returns trigger
language plpgsql set search_path='' as $$
begin
 if old.transport is distinct from new.transport and
    (old.enabled or new.enabled or exists(select from public.nw_slide_jobs_v2 j
      where j.lane=old.lane and j.stage not in ('stored','failed'))) then
   raise exception 'NW_SLIDES_TRANSPORT_BUSY';
 end if;
 return new;
end $$;
revoke all on function nw_slides_v2.guard_transport() from public,anon,authenticated,service_role;
create trigger guard_slide_transport before update of transport on nw_slides_v2.route
 for each row execute function nw_slides_v2.guard_transport();

-- Only the private encrypted packet for this exact terminal job is removed.
create function nw_slides_v2.clear_packet() returns trigger language plpgsql
security definer set search_path='' as $$
begin
 if new.stage in ('stored','failed') then
   delete from nw_slides_v2.packet where job=new.id;
 end if;
 return new;
end $$;
revoke all on function nw_slides_v2.clear_packet() from public,anon,authenticated,service_role;
create trigger clear_slide_packet after update of stage on public.nw_slide_jobs_v2
 for each row when (new.stage in ('stored','failed')) execute function nw_slides_v2.clear_packet();

-- A narrow server-only check prevents a mismatched Edge deployment from sending
-- a request that the configured DB transport cannot process.
create function public.nw_slides_v2_transport_ready(p_lane text,p_transport text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from nw_slides_v2.route r where r.lane=p_lane and r.transport=p_transport
  and r.enabled and nw_slides_v2.anon_jwt_valid(r.callback_anon_jwt,r.project_ref))
$$;
revoke all on function public.nw_slides_v2_transport_ready(text,text) from public,anon,authenticated,service_role;
grant execute on function public.nw_slides_v2_transport_ready(text,text) to service_role;

-- The Gmail worker uses the same operator-only API and encrypted envelope.
-- Queue path has no network call. Fences for both paths share the original
-- attempt primary key. A 202 means accepted, not stored.
create or replace function nw_slides_v2.deliver(l text,j uuid,c uuid,sealed text)
returns integer language plpgsql set search_path='' as $$
declare k uuid; ref text; jwt text; mode text; code integer;
begin
 if sealed is null or length(sealed)>98000 or sealed !~ '^[A-Za-z0-9+/=]+[.][A-Za-z0-9+/=]+[.][A-Za-z0-9+/=]+$' then return 403; end if;
 select r.transport into mode from nw_slides_v2.route r where r.lane=l and r.enabled;
 if mode='queue' then
   -- Pin the route during this short transaction, never across network calls.
   perform 1 from nw_slides_v2.route r where r.lane=l and r.enabled and r.transport='queue' for share;
   if not found then return 403; end if;
   select a.dispatch into k from public.nw_slide_jobs_v2 a
     where a.lane=l and a.id=j and a.copy_id=c and a.stage='rendering' and nw_slides_v2.valid(a)
     and a.created_at>clock_timestamp()-interval '6 hours'
     and exists(select from nw_slides_v2.mail_attempt m where m.job=a.id) for update;
   if k is null then return 403; end if;
   insert into nw_slides_v2.attempt(job,http_status) values(j,202) on conflict do nothing;
   if not found then return 409; end if;
   insert into nw_slides_v2.packet(job,copy_id,sealed) values(j,c,sealed);
   return 202;
 end if;
 -- Historical HTTP transport is unchanged for an explicitly configured HTTP lane.
 select a.dispatch,r.project_ref,r.callback_anon_jwt into k,ref,jwt
 from public.nw_slide_jobs_v2 a join nw_slides_v2.route r using(lane)
 where a.lane=l and a.id=j and a.copy_id=c and a.stage='rendering' and r.transport='http'
 and nw_slides_v2.valid(a) and a.created_at>clock_timestamp()-interval '6 hours';
 if k is null or jwt is null then return 403; end if;
 insert into nw_slides_v2.attempt(job) values(j) on conflict do nothing;
 if not found then return 409; end if;
 begin
   select status into code from extensions.http(row(
     'POST'::extensions.http_method,
     ('https://'||ref||'.supabase.co/functions/v1/nw-ads-v2/receive')::varchar,
     array[extensions.http_header('Authorization','Bearer '||jwt),extensions.http_header('apikey',jwt)],
     'application/json'::varchar,
     jsonb_build_object('lane',l,'id',j,'copy',c,'dispatch',k,'sealed',sealed)::text::varchar
   )::extensions.http_request);
 exception when others then code:=0; end;
 update nw_slides_v2.attempt set http_status=coalesce(code,0) where job=j;
 return coalesce(code,0);
end $$;
revoke all on function nw_slides_v2.deliver(text,uuid,uuid,text) from public,anon,authenticated,service_role;

-- Edge only: consume exactly one specified job. Never list jobs, never expose
-- a private key to the Vercel workflow. Reserving mail and consuming a packet
-- are one-shot transactions; uncertain responses must NOT be retried as writes.
create function public.nw_slides_v2_queue_step(p_lane text,p_job uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.nw_slide_jobs_v2%rowtype; p nw_slides_v2.packet%rowtype;
begin
 perform 1 from nw_slides_v2.route r where r.lane=p_lane and r.transport='queue' and r.enabled
 and nw_slides_v2.anon_jwt_valid(r.callback_anon_jwt,r.project_ref) for share;
 if not found then return '{"status":"stop"}'::jsonb; end if;
 select * into a from public.nw_slide_jobs_v2 j where j.id=p_job and j.lane=p_lane for update;
 if not found then return '{"status":"stop"}'::jsonb; end if;
 if a.stage in ('stored','failed') then return jsonb_build_object('status',a.stage); end if;
 if a.created_at<=clock_timestamp()-interval '6 hours' or not nw_slides_v2.valid(a)
   then return '{"status":"stop"}'::jsonb; end if;
 if a.stage='queued' then
   insert into nw_slides_v2.mail_attempt(job) values(a.id) on conflict do nothing;
   if found then return '{"status":"send"}'::jsonb; end if;
 end if;
 if a.stage='rendering' then
   select * into p from nw_slides_v2.packet q where q.job=a.id and q.copy_id=a.copy_id;
   if found then
     if a.priv is null or a.dispatch is null then return '{"status":"stop"}'::jsonb; end if;
     -- Existing trigger rechecks approval, actor, freshness and clears both keys.
     update public.nw_slide_jobs_v2 set stage='saving',priv=null,dispatch=null where id=a.id;
     delete from nw_slides_v2.packet where job=a.id;
     return jsonb_build_object('status','save','sealed',p.sealed,
       'job',jsonb_build_object('id',a.id,'priv',a.priv,'plan',a.plan));
   end if;
 end if;
 return '{"status":"wait"}'::jsonb;
end $$;
revoke all on function public.nw_slides_v2_queue_step(text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.nw_slides_v2_queue_step(text,uuid) to service_role;

-- 141_worship_cue_edits.sql
-- Weekly running-order adjustments, separate from the bulletin and team sources.
create table app_private.worship_cue_edits (
  sunday date primary key check (isfinite(sunday) and extract(isodow from sunday)=7),
  revision integer not null check (revision>0),
  edits jsonb not null check (jsonb_typeof(edits)='object')
);
alter table app_private.worship_cue_edits enable row level security;
revoke all on app_private.worship_cue_edits from public,anon,authenticated,service_role;

create function app_private.worship_cue_editor()
returns uuid language sql stable set search_path='' as $$
  select m.id from app_private.worship_assignment_actor() m
  where m.role in ('owner','admin') or 'ministryLead'=any(public.my_individual_permissions())
$$;
revoke all on function app_private.worship_cue_editor() from public,anon,authenticated,service_role;

alter function public.read_worship_cue(date) set schema app_private;
alter function app_private.read_worship_cue(date) rename to read_worship_cue_materials;
revoke all on function app_private.read_worship_cue_materials(date) from public,anon,authenticated,service_role;

create function public.read_worship_cue(p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  cue jsonb;
  saved app_private.worship_cue_edits;
begin
  -- The existing function enforces the account, publication, team and date boundaries.
  cue:=app_private.read_worship_cue_materials(p_day);
  select * into saved from app_private.worship_cue_edits where sunday=p_day;
  return cue || jsonb_build_object('cueSettings',jsonb_build_object(
    'version',coalesce(saved.revision,0), 'edits',coalesce(saved.edits,'{}'::jsonb),
    'editable',app_private.bulletin_worship_sync_open(p_day) and app_private.worship_cue_editor() is not null));
end $$;
revoke all on function public.read_worship_cue(date) from public,anon,authenticated,service_role;
grant execute on function public.read_worship_cue(date) to authenticated;

create function public.save_worship_cue_edits(p_day date,p_version integer,p_edits jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=app_private.worship_cue_editor();
  saved app_private.worship_cue_edits;
  cue record;
  field record;
  guide record;
  next_version integer;
begin
  if actor is null then raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 or p_version is null or p_version<0
    or jsonb_typeof(p_edits) is distinct from 'object' or octet_length(p_edits::text)>48000
    then raise exception 'invalid_cue' using errcode='22023'; end if;
  if p_edits - array['time','rows','guides'] <> '{}'::jsonb
    or (p_edits ? 'time' and (jsonb_typeof(p_edits->'time')<>'string' or p_edits->>'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
    or coalesce(jsonb_typeof(p_edits->'rows'),'object')<>'object'
    or coalesce(jsonb_typeof(p_edits->'guides'),'object')<>'object'
    then raise exception 'invalid_cue' using errcode='22023'; end if;
  for cue in select key,value from jsonb_each(coalesce(p_edits->'rows','{}'::jsonb)) loop
    if cue.key not in ('cuePrepare','cueVideo','cueWelcome','cueAnnouncements','cuePraise','cuePrayer','cueReading',
         'cueSermon','cueResponse','cueBlessing','cueSending','cueEnd','cueCommunity','cueClosing')
      or jsonb_typeof(cue.value)<>'object'
      then raise exception 'invalid_cue' using errcode='22023'; end if;
    for field in select key,value from jsonb_each(cue.value) loop
      if not (case field.key
        when 'seconds' then case
          when jsonb_typeof(field.value)='number' and field.value::text ~ '^[0-9]{1,4}$'
          then field.value::text::integer<=3600 and cue.key not in ('cueEnd','cueCommunity','cueClosing')
          else false end
        when 'mic' then jsonb_typeof(field.value)='string' and char_length(field.value#>>'{}') between 1 and 80
        when 'screen' then jsonb_typeof(field.value)='string' and char_length(field.value#>>'{}') between 1 and 120
        when 'note' then jsonb_typeof(field.value)='string' and char_length(field.value#>>'{}') between 1 and 500
        else false end) then raise exception 'invalid_cue' using errcode='22023'; end if;
    end loop;
  end loop;
  for guide in select key,value from jsonb_each(coalesce(p_edits->'guides','{}'::jsonb)) loop
    if guide.key not in ('cueGuideHost','cueGuideMusic','cueGuidePrayer','cueGuideReader','cueGuideSpeaker','cueGuideBlessing','cueGuideService')
      or jsonb_typeof(guide.value)<>'string' or char_length(guide.value#>>'{}') not between 1 and 500
      then raise exception 'invalid_cue' using errcode='22023'; end if;
  end loop;

  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  perform 1 from public.members where id=actor for share;
  if app_private.worship_cue_editor() is distinct from actor then raise exception 'forbidden' using errcode='42501'; end if;
  if not app_private.bulletin_worship_sync_open(p_day) then raise exception 'week_read_only'; end if;
  select * into saved from app_private.worship_cue_edits where sunday=p_day;
  if p_version<>coalesce(saved.revision,0) then raise exception 'changed' using errcode='40001'; end if;
  if p_edits=coalesce(saved.edits,'{}'::jsonb) then
    return jsonb_build_object('version',p_version,'edits',p_edits,'editable',true);
  end if;

  next_version:=p_version+1;
  insert into app_private.worship_cue_edits(sunday,revision,edits) values(p_day,next_version,p_edits)
  on conflict(sunday) do update set revision=excluded.revision,edits=excluded.edits;
  perform public.record_audit_log('worship.cue.save','worship_cue_edits',null,null,null,
    jsonb_build_object('sunday',p_day,'revision',next_version));
  return jsonb_build_object('version',next_version,'edits',p_edits,'editable',true);
end $$;
revoke all on function public.save_worship_cue_edits(date,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.save_worship_cue_edits(date,integer,jsonb) to authenticated;
-- Web Push devices and delivery

-- Only the server may access browser subscription secrets.
create table app_private.push_devices (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users on delete cascade,
  member_id uuid not null references public.members on delete cascade,
  session_id uuid not null,
  endpoint text unique not null check(length(endpoint) between 15 and 2048),
  keys jsonb not null,
  locale text not null check(locale in ('ko','en')),
  groups boolean not null default true,
  music boolean not null default true,
  created_at timestamptz not null default now()
);
create index push_account on app_private.push_devices(account_id, member_id);
create table app_private.push_deliveries (
  device_id uuid references app_private.push_devices on delete cascade,
  event_key text,
  claim uuid unique not null default gen_random_uuid(),
  attempts smallint not null default 1,
  leased_until timestamptz not null default now()+interval '3 minutes',
  finished boolean not null default false,
  created_at timestamptz not null default now(),
  primary key(device_id,event_key)
);
alter table app_private.push_devices enable row level security;
alter table app_private.push_deliveries enable row level security;
revoke all on app_private.push_devices,app_private.push_deliveries from public,anon,authenticated,service_role;

-- Never backfill older plans. Saving the same confirmed set list is not a new event.
alter table app_private.worship_music_plans add column push_confirmed_at timestamptz;
create function app_private.push_music_confirmation() returns trigger
language plpgsql set search_path='' as $$
begin
  if not new.ready then new.push_confirmed_at:=null;
  elsif tg_op='INSERT' or not old.ready or old.songs is distinct from new.songs then
    new.push_confirmed_at:=clock_timestamp();
  end if;
  return new;
end $$;
revoke all on function app_private.push_music_confirmation() from public,anon,authenticated,service_role;
create trigger music_confirmation before insert or update of ready,songs on app_private.worship_music_plans
for each row execute function app_private.push_music_confirmation();

create function public.web_push_device(p_account uuid,p_session uuid,p_action text,p_endpoint text,
  p_keys jsonb,p_locale text,p_groups boolean,p_music boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  actor uuid;
  device app_private.push_devices;
begin
  select m.id into actor from public.members m
    join auth.sessions s on s.id=p_session and s.user_id=m.auth_user_id
    where m.auth_user_id=p_account and m.status in ('active','care')
      and (s.not_after is null or s.not_after>now())
      and not exists(select from public.deleted_auth_users where auth_user_id=p_account);
  if actor is null then raise exception 'forbidden'; end if;
  if p_action='enable' then
    perform pg_advisory_xact_lock(hashtextextended(p_account::text, 142));
    if (select count(*) from app_private.push_devices where account_id=p_account and endpoint<>p_endpoint)>=10 then
      raise exception 'device limit';
    end if;
    insert into app_private.push_devices as d(account_id,member_id,session_id,endpoint,keys,locale)
    values(p_account,actor,p_session,p_endpoint,p_keys,p_locale)
    on conflict(endpoint) do update set session_id=p_session,locale=p_locale,
      created_at=case when d.session_id=p_session then d.created_at else now() end
    where d.account_id=p_account and d.member_id=actor and d.keys=p_keys;
    if not found then raise exception 'device in use'; end if;
  elsif p_action='disable' then
    delete from app_private.push_devices where endpoint=p_endpoint and keys=p_keys and account_id=p_account and member_id=actor;
  elsif p_action='settings' then
    update app_private.push_devices set groups=p_groups,music=p_music,locale=p_locale
      where endpoint=p_endpoint and keys=p_keys and account_id=p_account and member_id=actor and session_id=p_session;
    if not found then raise exception 'not registered'; end if;
  elsif p_action<>'status' then raise exception 'unknown action';
  end if;
  select * into device from app_private.push_devices
    where endpoint=p_endpoint and keys=p_keys and account_id=p_account and member_id=actor and session_id=p_session;
  return jsonb_build_object('enabled',found,'groups',coalesce(device.groups,true),'music',coalesce(device.music,true));
end $$;
revoke all on function public.web_push_device(uuid,uuid,text,text,jsonb,text,boolean,boolean) from public,anon,authenticated,service_role;
grant execute on function public.web_push_device(uuid,uuid,text,text,jsonb,text,boolean,boolean) to service_role;

create function public.web_push_claim() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  batch jsonb;
begin
  if not exists(select from app_private.push_devices) then return '[]'; end if;
  delete from app_private.push_devices d where not exists (
    select from auth.sessions s join public.members m on m.auth_user_id=s.user_id
    where s.id=d.session_id and s.user_id=d.account_id and (s.not_after is null or s.not_after>now())
      and m.id=d.member_id and m.status in ('active','care')
      and not exists(select from public.deleted_auth_users where auth_user_id=d.account_id)
  );
  delete from app_private.push_deliveries where created_at<now()-interval '1 day';
  with devices as materialized (
    select d.*,m.role,m.group_id,m.custom_fields,coalesce(p.muted,'{}') muted
    from app_private.push_devices d
    join public.members m on m.id=d.member_id and m.auth_user_id=d.account_id and m.status in ('active','care')
    left join app_private.inbox_preferences p using(account_id,member_id)
  ), candidates as materialized (
    select d.id device_id,e.* from devices d cross join lateral (
      select i.id::text event_key,i.kind,i.occurred_at at_time,
        case when i.member_id is null then i.kind else 'duty' end topic
      from app_private.inbox_events i
      where (i.account_id is null or (i.member_id=d.member_id and i.account_id=d.account_id))
        and ((i.kind in ('bulletin','worshipDuty') and exists (
          select from public.bulletin b where b.edition_id=i.source_id and b.published
            and b.event_date=(select max(event_date) from public.bulletin where published)))
          or (i.kind in ('prayer','prayerDuty') and exists (select from public.prayer_meetings p where p.id=i.source_id)))
      union all
      select 'group:'||g.id,'group',g.opened_at,'group'
      from app_private.gatherings g join public.groups t on t.id=g.group_id
      join public.attendance_events a on a.id=g.event_id and a.title='순모임'
      where d.groups and g.group_id=d.group_id and t.name not like '%공동체 리더%'
        and not (d.custom_fields @> '{"test_account":true}')
        and not g.cancelled and least(g.closes_at,g.expires_at)>now()
        and not exists(select from app_private.self_checkins c where c.session_id=g.id
          and c.account=d.account_id and c.member=d.member_id and (c.confirmed_at is not null or c.revoked_at is not null))
      union all
      select 'music:'||w.sunday||':'||extract(epoch from w.push_confirmed_at),'music',w.push_confirmed_at,'music'
      from app_private.worship_music_plans w where d.music and w.ready and exists (
        select from app_private.worship_team_assignments where member_id=d.member_id and team='music')
      union all
      select 'request:'||r.id,'request',r.created_at,'admin' from public.permission_requests r
        where d.role in ('admin','owner') and r.member_id<>d.member_id and r.status='pending'
          and (d.role='owner' or (r.previous_role<>'owner' and r.requested_role<>'owner'))
      union all
      select 'grant:'||i.id,'request',i.created_at,'admin' from public.individual_permissions i
        join public.members m on m.id=i.member_id and m.auth_user_id=i.account_id
        where d.role in ('admin','owner') and i.member_id<>d.member_id and i.status='pending'
          and (d.role='owner' or m.role<>'owner')
      union all
      select 'link:'||l.id,'link',l.created_at,'admin' from public.member_link_requests l
        join public.members m on m.id=l.requester_member_id
        where d.role in ('admin','owner') and l.status='pending' and m.status='new' and m.name<>'알 수 없음'
    ) e
    left join app_private.push_deliveries prev on prev.device_id=d.id and prev.event_key=e.event_key
    where e.at_time>d.created_at and e.at_time between now()-interval '2 hours' and now()
      and not (e.topic=any(d.muted))
      and not exists(select from app_private.inbox_reads r where r.member_id=d.member_id
        and r.account_id=d.account_id and r.event_key=e.event_key)
      and (prev.claim is null or (not prev.finished and prev.leased_until<=now() and prev.attempts<3))
    order by e.at_time,d.id,e.event_key limit 100
  ), claimed as (
    insert into app_private.push_deliveries as q(device_id,event_key)
    select device_id,event_key from candidates
    on conflict(device_id,event_key) do update set claim=excluded.claim,
      leased_until=excluded.leased_until,attempts=q.attempts+1
    where not q.finished and q.leased_until<=now() and q.attempts<3
    returning device_id,event_key,claim
  )
  select coalesce(jsonb_agg(jsonb_build_object('claim',c.claim,'locale',d.locale,'kind',e.kind,
    'tag',md5(c.device_id::text||c.event_key),'endpoint',d.endpoint,'keys',d.keys)),'[]')
    into batch from claimed c join candidates e using(device_id,event_key) join devices d on d.id=c.device_id;
  return batch;
end $$;
revoke all on function public.web_push_claim() from public,anon,authenticated,service_role;
grant execute on function public.web_push_claim() to service_role;

create function public.web_push_finish(p_results jsonb) returns void
language plpgsql security definer set search_path='' as $$
begin
  delete from app_private.push_devices d using app_private.push_deliveries q,
    jsonb_to_recordset(p_results) r(claim uuid, result text)
    where d.id=q.device_id and q.claim=r.claim and r.result='expired';
  update app_private.push_deliveries q set finished=true
    from jsonb_to_recordset(p_results) r(claim uuid, result text)
    where r.claim=q.claim and r.result in ('accepted','invalid');
end $$;
revoke all on function public.web_push_finish(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.web_push_finish(jsonb) to service_role;

-- 143_attendance_reason_delete.sql
-- Mutations use caller identity, never a client-supplied actor or role.
create function public.save_attendance_reason(
  p_member_id uuid, p_event_ids uuid[], p_note text, p_start date, p_end date
) returns void language plpgsql security definer set search_path='' as $$
declare
  actor public.members%rowtype;
  target public.members%rowtype;
  eid uuid;
  prior public.attendance_records%rowtype;
  saved public.attendance_records%rowtype;
  n int := cardinality(p_event_ids);
  lab boolean := to_regclass('role_lab_sync.applied') is not null;
begin
  select * into actor from public.members where auth_user_id=auth.uid() for share;
  if actor.id is null or actor.status not in ('active','care')
    or actor.role not in ('owner','admin','leader','staff','assistant')
    or exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
  then raise exception 'attendance_denied' using errcode='42501'; end if;

  select * into target from public.members where id=p_member_id for share;
  if target.id is null or not app_private.checklist_member(target.id)
    or (actor.role in ('staff','assistant') and actor.id<>target.id and not (
      coalesce(target.group_id=actor.group_id,false) or
      (actor.role='staff' and exists(select from public.groups where id=target.group_id and leader_member_id=actor.id))
    ))
    or (lab and (actor.custom_fields->>'role_lab' is distinct from 'true'
      or target.custom_fields->>'role_lab' is distinct from 'true'
      or actor.group_id is distinct from target.group_id and actor.role in ('staff','assistant')))
  then raise exception 'attendance_denied' using errcode='42501'; end if;

  if n is null or n=0 or (p_start is null)<>(p_end is null)
    or p_start>p_end or not isfinite(p_start) or not isfinite(p_end)
    or (p_start is null and n<>1) then raise exception 'invalid_attendance'; end if;
  perform 1 from public.attendance_events where id=any(p_event_ids) order by id for share;
  if not (select count(*)=n and count(distinct title)=1
      and bool_and(title in ('주일 예배','순모임') and (p_start is null or event_date between p_start and p_end))
    from public.attendance_events where id=any(p_event_ids))
  then raise exception 'invalid_attendance'; end if;

  -- Same lock key and ordering as set_member_attendance, including first check-in.
  for eid in select id from unnest(p_event_ids) id order by id loop
    perform pg_advisory_xact_lock(hashtextextended(p_member_id::text || ':' || eid::text,0));
    select * into prior from public.attendance_records where event_id=eid and member_id=p_member_id for update;
    insert into public.attendance_records(event_id,member_id,status,note,excuse_start_date,excuse_end_date,checked_by_member_id,checked_at)
      values(eid,p_member_id,'excused',p_note,p_start,p_end,actor.id,clock_timestamp())
    on conflict(event_id,member_id) do update set status=excluded.status,note=excluded.note,
      excuse_start_date=excluded.excuse_start_date,excuse_end_date=excluded.excuse_end_date,
      checked_by_member_id=actor.id,checked_at=excluded.checked_at returning * into saved;
    perform public.record_audit_log('attendance.reason.update','attendance_records',saved.id,
      case when prior.id is not null then to_jsonb(prior) end,to_jsonb(saved),
      jsonb_build_object('memberId',p_member_id,'eventId',eid));
  end loop;
end $$;

create function public.delete_attendance_session(p_event_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor public.members%rowtype;
  chosen public.attendance_events%rowtype;
  pair uuid[];
  titles text[];
  lab boolean := to_regclass('role_lab_sync.applied') is not null;
begin
  select * into actor from public.members where auth_user_id=auth.uid() for share;
  if actor.id is null or actor.status not in ('active','care')
    or actor.role not in ('owner','admin','leader','staff')
    or exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
    or (lab and actor.custom_fields->>'role_lab' is distinct from 'true')
  then raise exception 'attendance_denied' using errcode='42501'; end if;

  perform pg_advisory_xact_lock(hashtextextended('newavely:attendance-event-provisioning',0));
  select * into chosen from public.attendance_events
    where id=p_event_id and title in ('주일 예배','순모임') for update;
  if not found then raise exception 'invalid_attendance'; end if;
  select array_agg(id order by id),array_agg(title order by id) into pair,titles from (
    select id,title from public.attendance_events
    where event_date=chosen.event_date and title in ('주일 예배','순모임') order by id for update
  ) locked;

  -- Do not cascade into private check-ins or shared prayer content.
  if exists(select from app_private.gatherings where event_id=any(pair))
  then raise exception 'attendance_linked_gathering'; end if;
  if (actor.role='staff' or lab) and exists(
    select from public.attendance_events e left join public.members m on m.id=e.created_by_member_id
    where e.id=any(pair) and ((actor.role='staff' and e.created_by_member_id is distinct from actor.id)
      or (lab and m.custom_fields->>'role_lab' is distinct from 'true'))
  ) then raise exception 'attendance_denied' using errcode='42501'; end if;
  if (actor.role='staff' or lab) and exists(
    select from public.attendance_records r join public.members m on m.id=r.member_id
    where r.event_id=any(pair) and (
      (lab and m.custom_fields->>'role_lab' is distinct from 'true') or
      (actor.role='staff' and not (coalesce(m.group_id=actor.group_id,false)
        or exists(select from public.groups where id=m.group_id and leader_member_id=actor.id)))
    )
  ) then raise exception 'attendance_denied' using errcode='42501'; end if;
  delete from public.attendance_events where id=any(pair);
  perform public.record_audit_log('attendance_event.delete','attendance_events',p_event_id,to_jsonb(chosen),null,
    jsonb_build_object('eventDate',chosen.event_date,'deletedEventIds',pair,'deletedEventTitles',titles));
end $$;

revoke all on function public.save_attendance_reason(uuid,uuid[],text,date,date),
  public.delete_attendance_session(uuid) from public,anon,authenticated,service_role;
grant execute on function public.save_attendance_reason(uuid,uuid[],text,date,date),
  public.delete_attendance_session(uuid) to authenticated;

-- 144_worship_cue_order.sql
-- Validate the optional running order without giving clients direct table access.
create function app_private.valid_worship_cue_layout(p_layout jsonb)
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
      if item - array['id','title','seconds','mic','screen','note'] <> '{}'::jsonb
        or jsonb_typeof(item->'id') is distinct from 'string'
        or item_id !~ '^custom-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        or jsonb_typeof(item->'title') is distinct from 'string'
        or char_length(btrim(item->>'title'))=0 or char_length(item->>'title')>100 then return false; end if;
      for field in select key,value from jsonb_each(item-array['id','title']) loop
        if not (case field.key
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

create or replace function public.save_worship_cue_edits(p_day date,p_version integer,p_edits jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=app_private.worship_cue_editor();
  saved app_private.worship_cue_edits;
  cue record;
  field record;
  guide record;
  next_version integer;
begin
  if actor is null then raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 or p_version is null or p_version<0
    or jsonb_typeof(p_edits) is distinct from 'object' or octet_length(p_edits::text)>48000
    then raise exception 'invalid_cue' using errcode='22023'; end if;
  if p_edits - array['time','rows','guides','layout'] <> '{}'::jsonb
    or (p_edits ? 'time' and (jsonb_typeof(p_edits->'time')<>'string' or p_edits->>'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
    or coalesce(jsonb_typeof(p_edits->'rows'),'object')<>'object'
    or coalesce(jsonb_typeof(p_edits->'guides'),'object')<>'object'
    or (p_edits ? 'layout' and p_edits->'layout' <> 'null'::jsonb
        and not app_private.valid_worship_cue_layout(p_edits->'layout'))
    then raise exception 'invalid_cue' using errcode='22023'; end if;
  for cue in select key,value from jsonb_each(coalesce(p_edits->'rows','{}'::jsonb)) loop
    if cue.key not in ('cuePrepare','cueVideo','cueWelcome','cueAnnouncements','cuePraise','cuePrayer','cueReading',
         'cueSermon','cueResponse','cueBlessing','cueSending','cueEnd','cueCommunity','cueClosing')
      or jsonb_typeof(cue.value)<>'object'
      then raise exception 'invalid_cue' using errcode='22023'; end if;
    for field in select key,value from jsonb_each(cue.value) loop
      if not (case field.key
        when 'seconds' then case
          when jsonb_typeof(field.value)='number' and field.value::text ~ '^[0-9]{1,4}$'
          then field.value::text::integer<=3600 and cue.key not in ('cueEnd','cueCommunity','cueClosing')
          else false end
        when 'mic' then jsonb_typeof(field.value)='string' and char_length(field.value#>>'{}') between 1 and 80
        when 'screen' then jsonb_typeof(field.value)='string' and char_length(field.value#>>'{}') between 1 and 120
        when 'note' then jsonb_typeof(field.value)='string' and char_length(field.value#>>'{}') between 1 and 500
        else false end) then raise exception 'invalid_cue' using errcode='22023'; end if;
    end loop;
  end loop;
  for guide in select key,value from jsonb_each(coalesce(p_edits->'guides','{}'::jsonb)) loop
    if guide.key not in ('cueGuideHost','cueGuideMusic','cueGuidePrayer','cueGuideReader','cueGuideSpeaker','cueGuideBlessing','cueGuideService')
      or jsonb_typeof(guide.value)<>'string' or char_length(guide.value#>>'{}') not between 1 and 500
      then raise exception 'invalid_cue' using errcode='22023'; end if;
  end loop;

  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  perform 1 from public.members where id=actor for share;
  if app_private.worship_cue_editor() is distinct from actor then raise exception 'forbidden' using errcode='42501'; end if;
  if not app_private.bulletin_worship_sync_open(p_day) then raise exception 'week_read_only'; end if;
  select * into saved from app_private.worship_cue_edits where sunday=p_day;
  if p_version<>coalesce(saved.revision,0) then raise exception 'changed' using errcode='40001'; end if;
  -- Clients with the original editor keep the saved order when they omit layout.
  if p_edits->'layout' = 'null'::jsonb then
    p_edits:=p_edits-'layout';
  elsif not (p_edits ? 'layout') and saved.edits ? 'layout' then
    p_edits:=p_edits || jsonb_build_object('layout',saved.edits->'layout');
  end if;
  if octet_length(p_edits::text)>48000 then raise exception 'invalid_cue' using errcode='22023'; end if;
  if p_edits=coalesce(saved.edits,'{}'::jsonb) then
    return jsonb_build_object('version',p_version,'edits',p_edits,'editable',true);
  end if;

  next_version:=p_version+1;
  insert into app_private.worship_cue_edits(sunday,revision,edits) values(p_day,next_version,p_edits)
  on conflict(sunday) do update set revision=excluded.revision,edits=excluded.edits;
  perform public.record_audit_log('worship.cue.save','worship_cue_edits',null,null,null,
    jsonb_build_object('sunday',p_day,'revision',next_version));
  return jsonb_build_object('version',next_version,'edits',p_edits,'editable',true);
end $$;
revoke all on function public.save_worship_cue_edits(date,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.save_worship_cue_edits(date,integer,jsonb) to authenticated;

-- 145_worship_cue_restore.sql
create or replace function public.save_worship_cue_edits(p_day date,p_version integer,p_edits jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=app_private.worship_cue_editor();
  saved app_private.worship_cue_edits;
  cue record;
  field record;
  guide record;
  next_version integer;
  positions integer[]:=array[]::integer[];
  position_count integer;
begin
  if actor is null then raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 or p_version is null or p_version<0
    or jsonb_typeof(p_edits) is distinct from 'object' or octet_length(p_edits::text)>48000
    then raise exception 'invalid_cue' using errcode='22023'; end if;
  if p_edits - array['time','rows','guides','layout','removed'] <> '{}'::jsonb
    or (p_edits ? 'time' and (jsonb_typeof(p_edits->'time')<>'string' or p_edits->>'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
    or coalesce(jsonb_typeof(p_edits->'rows'),'object')<>'object'
    or coalesce(jsonb_typeof(p_edits->'guides'),'object')<>'object'
    or (p_edits ? 'layout' and p_edits->'layout' <> 'null'::jsonb
        and not app_private.valid_worship_cue_layout(p_edits->'layout'))
    then raise exception 'invalid_cue' using errcode='22023'; end if;
  -- Zero-based positions in the full list, including hidden standard cues.
  if p_edits ? 'removed' then
    if jsonb_typeof(p_edits->'removed') is distinct from 'object'
      or jsonb_typeof(p_edits->'layout') is distinct from 'array'
      then raise exception 'invalid_cue' using errcode='22023'; end if;
    position_count:=jsonb_array_length(p_edits->'layout')+(select count(*) from jsonb_object_keys(p_edits->'removed'));
    for field in select key,value from jsonb_each(p_edits->'removed') loop
      if field.key not in ('cuePrepare','cueVideo','cueWelcome','cueAnnouncements','cuePraise','cuePrayer',
          'cueReading','cueSermon','cueResponse','cueBlessing','cueSending','cueEnd','cueAfter')
        or (p_edits->'layout') ? field.key or jsonb_typeof(field.value)<>'number'
        or field.value::text !~ '^[0-9]{1,2}$'
        then raise exception 'invalid_cue' using errcode='22023'; end if;
      if field.value::integer>=position_count or field.value::integer=any(positions)
        then raise exception 'invalid_cue' using errcode='22023'; end if;
      positions:=array_append(positions,field.value::integer);
    end loop;
  end if;
  for cue in select key,value from jsonb_each(coalesce(p_edits->'rows','{}'::jsonb)) loop
    if cue.key not in ('cuePrepare','cueVideo','cueWelcome','cueAnnouncements','cuePraise','cuePrayer','cueReading',
         'cueSermon','cueResponse','cueBlessing','cueSending','cueEnd','cueCommunity','cueClosing')
      or jsonb_typeof(cue.value)<>'object'
      then raise exception 'invalid_cue' using errcode='22023'; end if;
    for field in select key,value from jsonb_each(cue.value) loop
      if not (case field.key
        when 'seconds' then case
          when jsonb_typeof(field.value)='number' and field.value::text ~ '^[0-9]{1,4}$'
          then field.value::text::integer<=3600 and cue.key not in ('cueEnd','cueCommunity','cueClosing')
          else false end
        when 'mic' then jsonb_typeof(field.value)='string' and char_length(field.value#>>'{}') between 1 and 80
        when 'screen' then jsonb_typeof(field.value)='string' and char_length(field.value#>>'{}') between 1 and 120
        when 'note' then jsonb_typeof(field.value)='string' and char_length(field.value#>>'{}') between 1 and 500
        else false end) then raise exception 'invalid_cue' using errcode='22023'; end if;
    end loop;
  end loop;
  for guide in select key,value from jsonb_each(coalesce(p_edits->'guides','{}'::jsonb)) loop
    if guide.key not in ('cueGuideHost','cueGuideMusic','cueGuidePrayer','cueGuideReader','cueGuideSpeaker','cueGuideBlessing','cueGuideService')
      or jsonb_typeof(guide.value)<>'string' or char_length(guide.value#>>'{}') not between 1 and 500
      then raise exception 'invalid_cue' using errcode='22023'; end if;
  end loop;

  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  perform 1 from public.members where id=actor for share;
  if app_private.worship_cue_editor() is distinct from actor then raise exception 'forbidden' using errcode='42501'; end if;
  if not app_private.bulletin_worship_sync_open(p_day) then raise exception 'week_read_only'; end if;
  select * into saved from app_private.worship_cue_edits where sunday=p_day;
  if p_version<>coalesce(saved.revision,0) then raise exception 'changed' using errcode='40001'; end if;
  -- Clients with the original editor keep the saved order when they omit layout.
  if p_edits->'layout' = 'null'::jsonb then
    p_edits:=p_edits-'layout';
  elsif not (p_edits ? 'layout') and saved.edits ? 'layout' then
    p_edits:=p_edits || jsonb_build_object('layout',saved.edits->'layout');
  end if;
  -- Retain positions for older editors when the running order is unchanged.
  if not (p_edits ? 'removed') and saved.edits ? 'removed' and p_edits->'layout'=saved.edits->'layout' then
    p_edits:=p_edits || jsonb_build_object('removed',saved.edits->'removed');
  end if;
  if octet_length(p_edits::text)>48000 then raise exception 'invalid_cue' using errcode='22023'; end if;
  if p_edits=coalesce(saved.edits,'{}'::jsonb) then
    return jsonb_build_object('version',p_version,'edits',p_edits,'editable',true);
  end if;

  next_version:=p_version+1;
  insert into app_private.worship_cue_edits(sunday,revision,edits) values(p_day,next_version,p_edits)
  on conflict(sunday) do update set revision=excluded.revision,edits=excluded.edits;
  perform public.record_audit_log('worship.cue.save','worship_cue_edits',null,null,null,
    jsonb_build_object('sunday',p_day,'revision',next_version));
  return jsonb_build_object('version',next_version,'edits',p_edits,'editable',true);
end $$;
revoke all on function public.save_worship_cue_edits(date,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.save_worship_cue_edits(date,integer,jsonb) to authenticated;

-- 146_staff_attendance_delete_visibility.sql
-- Only return the staff member's own eligibility, never other groups' data.
-- delete_attendance_session (143) rechecks under lock, even after a positive result.
create function public.staff_can_delete_attendance_session(p_event_id uuid)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare
  actor public.members%rowtype;
  pair uuid[];
  lab boolean := to_regclass('role_lab_sync.applied') is not null;
begin
  select * into actor from public.members where auth_user_id=auth.uid()
    and role='staff' and status in ('active','care');
  if actor.id is null or exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
    or (lab and actor.custom_fields->>'role_lab' is distinct from 'true')
  then return false; end if;

  select array_agg(e.id) into pair
  from public.attendance_events chosen
  join public.attendance_events e on e.event_date=chosen.event_date
  where chosen.id=p_event_id and chosen.title in ('주일 예배','순모임')
    and e.title in ('주일 예배','순모임')
  having bool_and(e.created_by_member_id is not distinct from actor.id);

  return pair is not null
    and not exists(select from app_private.gatherings where event_id=any(pair))
    and not exists(
      select from public.attendance_records r join public.members m on m.id=r.member_id
      where r.event_id=any(pair) and (
        (lab and m.custom_fields->>'role_lab' is distinct from 'true') or
        not (coalesce(m.group_id=actor.group_id,false)
          or exists(select from public.groups where id=m.group_id and leader_member_id=actor.id))
      )
    );
end $$;
revoke all on function public.staff_can_delete_attendance_session(uuid) from public,anon,authenticated,service_role;
grant execute on function public.staff_can_delete_attendance_session(uuid) to authenticated;

-- 147_worship_cue_assignee.sql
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

-- 148_assistant_attendance_delete.sql
-- A group assistant can remove only their own session within their own group.
create or replace function public.staff_can_delete_attendance_session(p_event_id uuid)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare
  actor public.members%rowtype;
  pair uuid[];
  lab boolean := to_regclass('role_lab_sync.applied') is not null;
begin
  select * into actor from public.members where auth_user_id=auth.uid()
    and role in ('staff','assistant') and status in ('active','care');
  if actor.id is null or exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
    or (lab and actor.custom_fields->>'role_lab' is distinct from 'true')
  then return false; end if;

  select array_agg(e.id) into pair
  from public.attendance_events chosen
  join public.attendance_events e on e.event_date=chosen.event_date
  where chosen.id=p_event_id and chosen.title in ('주일 예배','순모임')
    and e.title in ('주일 예배','순모임')
  having bool_and(e.created_by_member_id is not distinct from actor.id);

  return pair is not null
    and not exists(select from app_private.gatherings where event_id=any(pair))
    and not exists(
      select from public.attendance_records r join public.members m on m.id=r.member_id
      where r.event_id=any(pair) and (
        (lab and m.custom_fields->>'role_lab' is distinct from 'true') or
        not (coalesce(m.group_id=actor.group_id,false)
          or (actor.role='staff' and exists(select from public.groups where id=m.group_id and leader_member_id=actor.id)))
      )
    );
end $$;

create or replace function public.delete_attendance_session(p_event_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor public.members%rowtype;
  chosen public.attendance_events%rowtype;
  pair uuid[];
  titles text[];
  lab boolean := to_regclass('role_lab_sync.applied') is not null;
begin
  select * into actor from public.members where auth_user_id=auth.uid() for share;
  if actor.id is null or actor.status not in ('active','care')
    or actor.role not in ('owner','admin','leader','staff','assistant')
    or exists(select from public.deleted_auth_users where auth_user_id=auth.uid())
    or (lab and actor.custom_fields->>'role_lab' is distinct from 'true')
  then raise exception 'attendance_denied' using errcode='42501'; end if;

  perform pg_advisory_xact_lock(hashtextextended('newavely:attendance-event-provisioning',0));
  select * into chosen from public.attendance_events
    where id=p_event_id and title in ('주일 예배','순모임') for update;
  if not found then raise exception 'invalid_attendance'; end if;
  select array_agg(id order by id),array_agg(title order by id) into pair,titles from (
    select id,title from public.attendance_events
    where event_date=chosen.event_date and title in ('주일 예배','순모임') order by id for update
  ) locked;

  -- Do not cascade into private check-ins or shared prayer content.
  if exists(select from app_private.gatherings where event_id=any(pair))
  then raise exception 'attendance_linked_gathering'; end if;
  -- Recheck the same eligibility as the UI after locking both events.
  if actor.role in ('staff','assistant') then
    if public.staff_can_delete_attendance_session(p_event_id) is not true
    then raise exception 'attendance_denied' using errcode='42501'; end if;
  elsif lab and (
    exists(select from public.attendance_events e left join public.members m on m.id=e.created_by_member_id
      where e.id=any(pair) and m.custom_fields->>'role_lab' is distinct from 'true')
    or exists(select from public.attendance_records r join public.members m on m.id=r.member_id
      where r.event_id=any(pair) and m.custom_fields->>'role_lab' is distinct from 'true')
  ) then raise exception 'attendance_denied' using errcode='42501'; end if;
  delete from public.attendance_events where id=any(pair);
  perform public.record_audit_log('attendance_event.delete','attendance_events',p_event_id,to_jsonb(chosen),null,
    jsonb_build_object('eventDate',chosen.event_date,'deletedEventIds',pair,'deletedEventTitles',titles));
end $$;

revoke all on function public.staff_can_delete_attendance_session(uuid),
  public.delete_attendance_session(uuid) from public,anon,authenticated,service_role;
grant execute on function public.staff_can_delete_attendance_session(uuid),
  public.delete_attendance_session(uuid) to authenticated;

-- 149_staff_group_year_drafts.sql
-- Only registered staff may read and save the shared future-year draft.
-- Final activation, live revision and restore retain the existing manager/owner checks.
-- No roster data is modified by this migration; historical and attendance access is unchanged.
create function app_private.year_editor() returns public.member_role
language plpgsql stable set search_path='' as $$
declare manager public.member_role;
begin
  select role into manager from public.members m where m.auth_user_id=auth.uid()
    and app_private.duty_account(m) and role in ('owner','admin','staff')
    and m.custom_fields->>'role_lab' is distinct from 'true';
  if manager is null then raise exception 'forbidden' using errcode='42501'; end if;
  return manager;
end $$;
revoke all on function app_private.year_editor() from public,anon,authenticated,service_role;

create or replace function public.read_group_year(p_archive uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare manager public.member_role:=app_private.year_editor();
  plan app_private.group_year_plan; live jsonb; fingerprint text; info jsonb; prior jsonb;
begin
  if p_archive is not null then
    perform app_private.year_manager();
    return (select roster from app_private.group_year_history where id=p_archive);
  end if;
  select * into strict plan from app_private.group_year_plan;
  live:=app_private.year_roster();
  fingerprint:=md5(live::text);
  if manager='staff' then
    -- Only the current planning projection and shared draft; no archive or recovery metadata.
    return live || jsonb_build_object('year',plan.active_year,'revision',plan.revision,'basis',fingerprint,
      'draft',plan.draft,'names',plan.names,'savedAt',plan.saved_at,'stale',coalesce(plan.basis<>fingerprint,false),
      'restore',null,'owner',false,'draftOnly',true,'archives','[]'::jsonb);
  end if;
  if manager='owner' and plan.recovery is not null then
    prior:=plan.recovery->'people';
    info:=jsonb_build_object('archive',plan.recovery->'archive','excluded',plan.recovery->'excluded',
      'blocked',case when plan.draft is not null then 'draft'
        when plan.recovery->>'after' is distinct from app_private.group_restore_basis(prior,live) then 'changed' end,
      'unassigned',(select count(*) from jsonb_array_elements(prior) a where a->>'group_id' is null),
      'changes',coalesce((select jsonb_agg(jsonb_build_object('name',m.name,'from',m.role,'to',a.role) order by m.name,m.id)
        from jsonb_to_recordset(prior) a(id uuid,role public.member_role)
        join public.members m on a.id=m.id where m.role<>a.role and m.role in ('staff','assistant','member')
          and a.role in ('staff','assistant','member')),'[]'));
  end if;
  return live || jsonb_build_object('year',plan.active_year,'revision',plan.revision,'basis',fingerprint,
    'draft',plan.draft,'names',plan.names,'savedAt',plan.saved_at,'stale',coalesce(plan.basis<>fingerprint,false),
    'restore',info,'owner',manager='owner','archives',coalesce((select jsonb_agg(jsonb_build_object(
      'id',id,'year',season,'date',captured_at,'final',final,'beforeRestore',before_restore,'reversed',reversed_at is not null)
      order by captured_at desc,id) from app_private.group_year_history),'[]'));
end $$;
revoke all on function public.read_group_year(uuid) from public,anon,authenticated,service_role;
grant execute on function public.read_group_year(uuid) to authenticated;

create or replace function app_private.manage_group_year(p_year int,p_revision uuid,p_basis text,p_operation text,
  p_rows jsonb default null,p_confirm text default null,p_names text[] default null) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='5s' as $$
declare manager public.member_role:=case when p_operation='save' then app_private.year_editor() else app_private.year_manager() end;
  plan app_private.group_year_plan; live jsonb; new_groups jsonb;
begin
  select * into strict plan from app_private.group_year_plan for update;
  if p_year is distinct from plan.active_year+1 or p_revision is distinct from plan.revision then
    raise exception 'stale' using errcode='40001';
  end if;
  if p_operation='activate' then
    -- Block concurrent inserts, movements, renames and role changes until commit.
    lock table public.groups,public.members in share row exclusive mode;
    manager:=case when p_operation='save' then app_private.year_editor() else app_private.year_manager() end;
  end if;
  live:=app_private.year_roster();
  if p_basis is distinct from md5(live::text) then raise exception 'stale' using errcode='40001'; end if;
  if p_operation='save' then
    manager:=app_private.year_editor();
    if p_names is null or cardinality(p_names)>100 or coalesce(array_ndims(p_names),1)<>1
      or exists(select from unnest(p_names) n where n is null or length(n) not between 1 and 60 or n<>btrim(n)
        or n ~ '[[:cntrl:]]' or lower(regexp_replace(n,'[[:space:]]','','g')) in ('','미배정','보류','#hold')
        or regexp_replace(n,'[[:space:]]','','g') like '%공동체리더%')
      or (select count(distinct lower(regexp_replace(n,'[[:space:]]','','g'))) from unnest(p_names) n)<>cardinality(p_names)
      or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)>1500
      or octet_length(p_rows::text)>400000 or exists (
        select from jsonb_array_elements(p_rows) item
        where jsonb_typeof(item->'id') is distinct from 'string' or jsonb_typeof(item->'group') is distinct from 'string'
          or item->>'duty' is null or item->>'duty' not in ('member','staff','assistant','hold')
          or item - 'id' - 'group' - 'duty' <> '{}'::jsonb
          or (item->>'group'<>'' and not (item->>'group'=any(p_names)))
          or not exists(select from jsonb_array_elements(live->'members') m where m->>'id'=item->>'id'))
      or (select count(distinct item->>'id') from jsonb_array_elements(p_rows) item)<>jsonb_array_length(p_rows)
    then raise exception 'invalid' using errcode='22023'; end if;
    update app_private.group_year_plan set draft=p_rows,names=p_names,basis=p_basis,revision=gen_random_uuid(),saved_at=now()
      where singleton = true and revision = p_revision;
  elsif p_operation='activate' and p_rows is null and p_confirm=p_year::text then
    if plan.basis is distinct from p_basis or plan.draft is null then raise exception 'stale' using errcode='40001'; end if;
    if manager<>'owner' and exists(select from public.members m join public.groups g on m.group_id=g.id
      where g.archived_year is null and g.name not like '%공동체 리더%' and m.role='owner') then
      raise exception 'owner required' using errcode='42501';
    end if;
    if exists(select from public.members where custom_fields->>'role_lab'='true') then
      raise exception 'lab protected' using errcode='42501';
    end if;
    if jsonb_array_length(plan.draft)<>jsonb_array_length(live->'members')
      or cardinality(plan.names)=0 or exists(select from unnest(plan.names) n where
         (select count(*) from jsonb_array_elements(plan.draft) item where item->>'group'=n and item->>'duty'='staff')<>1)
      or exists (
        select from jsonb_to_recordset(plan.draft) a(id uuid,"group" text,duty text)
        join public.members m on m.id=a.id
        where (a."group"='')<>(a.duty='hold') or (a."group"<>'' and btrim(a."group")='')
          or (a.duty in ('staff','assistant') and m.status='new')
          or (a.duty='assistant' and m.role in ('owner','admin','leader','welcome'))
          or (manager<>'owner' and m.role='owner' and a.duty<>'hold'))
    then raise exception 'invalid' using errcode='22023'; end if;

    perform app_private.capture_group_year(plan.active_year,live,true);
    update public.groups set archived_year=plan.active_year,leader_member_id=null,updated_at=now()
      where archived_year is null and name not like '%공동체 리더%';
    with added as (
      insert into public.groups(name,leader_member_id,target_size)
        select a."group",a.id,coalesce((select (g->>'capacity')::int from jsonb_array_elements(live->'groups') g
          where g->>'name'=a."group" limit 1),12)
        from jsonb_to_recordset(plan.draft) a(id uuid,"group" text,duty text) where a.duty='staff'
        returning id,name
    ) select jsonb_object_agg(name,id) into new_groups from added;

    -- Detach excluded records without changing their role/status. Run existing privacy triggers.
    update public.members m set group_id=null,updated_at=now()
      from public.groups g where m.group_id=g.id and g.archived_year=plan.active_year
      and not exists(select from jsonb_array_elements(plan.draft) a where a->>'id'=m.id::text);
    update public.members m set group_id=(new_groups->>a."group")::uuid,
      role=case when m.role in ('owner','admin','leader','welcome') then m.role
        when a.duty='hold' then 'member'::public.member_role else a.duty::public.member_role end,
      updated_at=now()
      from jsonb_to_recordset(plan.draft) a(id uuid,"group" text,duty text)
      where m.id=a.id and (a.duty<>'hold' or m.group_id is not null or m.role in ('staff','assistant'));
    -- A whole-year reassignment is not a new arrival.
    delete from app_private.inbox_arrivals where group_id in
      (select value::uuid from jsonb_each_text(new_groups));
    update app_private.group_year_plan set active_year=p_year,draft=null,names=null,basis=null,revision=gen_random_uuid(),saved_at=null;
  else raise exception 'invalid' using errcode='22023';
  end if;
  perform public.record_audit_log('groups.year.'||p_operation,'groups',null,null,null,
    jsonb_build_object('year',p_year,'revision',plan.revision,'count',jsonb_array_length(coalesce(p_rows,plan.draft))));
  return public.read_group_year();
end $$;
revoke all on function app_private.manage_group_year(int,uuid,text,text,jsonb,text,text[]) from public,anon,authenticated,service_role;

create or replace function public.manage_group_year(p_year int,p_revision uuid,p_basis text,p_operation text,
  p_rows jsonb default null,p_confirm text default null,p_names text[] default null) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='5s' as $$
declare plan app_private.group_year_plan; prior jsonb; closing uuid; live jsonb;
begin
  if p_operation='save' then
    perform app_private.year_editor();
  else
    perform app_private.year_manager();
  end if;
  if p_operation is distinct from 'activate' then
    return app_private.manage_group_year(p_year,p_revision,p_basis,p_operation,p_rows,p_confirm,p_names);
  end if;
  select * into strict plan from app_private.group_year_plan for update;
  lock table public.groups,public.members in share row exclusive mode;
  live:=app_private.year_roster();
  select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'group_id',m.group_id,'role',m.role) order by m.id),'[]')
    into prior from public.members m
    where m.group_id in (select (g->>'id')::uuid from jsonb_array_elements(live->'groups') g)
       or m.id in (select (r->>'id')::uuid from jsonb_array_elements(plan.draft) r);
  perform app_private.manage_group_year(p_year,p_revision,p_basis,p_operation,p_rows,p_confirm,p_names);
  select id into closing from app_private.group_year_history
    where season=plan.active_year and final and reversed_at is null and not before_restore;
  update app_private.group_year_plan set recovery=case when closing is not null then jsonb_build_object(
    'archive',closing,'people',prior,'draft',plan.draft,'names',plan.names,'before',plan.basis,
    'excluded',live->'excluded','after',app_private.group_restore_basis(prior,app_private.year_roster())) end;
  return public.read_group_year();
end $$;
revoke all on function public.manage_group_year(int,uuid,text,text,jsonb,text,text[]) from public,anon,authenticated,service_role;
grant execute on function public.manage_group_year(int,uuid,text,text,jsonb,text,text[]) to authenticated;

-- 150_group_year_transition_guard.sql
-- Guard each year-plan write without changing the permissions introduced in 149.
do $require_editor$
begin
  if pg_catalog.to_regprocedure('app_private.year_editor()') is null then
    raise exception 'Apply 149_staff_group_year_drafts before 150';
  end if;
end $require_editor$;

create or replace function app_private.manage_group_year(p_year int,p_revision uuid,p_basis text,p_operation text,
  p_rows jsonb default null,p_confirm text default null,p_names text[] default null) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='5s' as $$
declare manager public.member_role:=case when p_operation='save' then app_private.year_editor() else app_private.year_manager() end;
  plan app_private.group_year_plan; live jsonb; new_groups jsonb;
begin
  select * into strict plan from app_private.group_year_plan for update;
  if p_year is distinct from plan.active_year+1 or p_revision is distinct from plan.revision then
    raise exception 'stale' using errcode='40001';
  end if;
  if p_operation='activate' then
    -- Block concurrent inserts, movements, renames and role changes until commit.
    lock table public.groups,public.members in share row exclusive mode;
    manager:=case when p_operation='save' then app_private.year_editor() else app_private.year_manager() end;
  end if;
  live:=app_private.year_roster();
  if p_basis is distinct from md5(live::text) then raise exception 'stale' using errcode='40001'; end if;
  if p_operation='save' then
    manager:=app_private.year_editor();
    if p_names is null or cardinality(p_names)>100 or coalesce(array_ndims(p_names),1)<>1
      or exists(select from unnest(p_names) n where n is null or length(n) not between 1 and 60 or n<>btrim(n)
        or n ~ '[[:cntrl:]]' or lower(regexp_replace(n,'[[:space:]]','','g')) in ('','미배정','보류','#hold')
        or regexp_replace(n,'[[:space:]]','','g') like '%공동체리더%')
      or (select count(distinct lower(regexp_replace(n,'[[:space:]]','','g'))) from unnest(p_names) n)<>cardinality(p_names)
      or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)>1500
      or octet_length(p_rows::text)>400000 or exists (
        select from jsonb_array_elements(p_rows) item
        where jsonb_typeof(item->'id') is distinct from 'string' or jsonb_typeof(item->'group') is distinct from 'string'
          or item->>'duty' is null or item->>'duty' not in ('member','staff','assistant','hold')
          or item - 'id' - 'group' - 'duty' <> '{}'::jsonb
          or (item->>'group'<>'' and not (item->>'group'=any(p_names)))
          or not exists(select from jsonb_array_elements(live->'members') m where m->>'id'=item->>'id'))
      or (select count(distinct item->>'id') from jsonb_array_elements(p_rows) item)<>jsonb_array_length(p_rows)
    then raise exception 'invalid' using errcode='22023'; end if;
    update app_private.group_year_plan set draft=p_rows,names=p_names,basis=p_basis,revision=gen_random_uuid(),saved_at=now()
      where singleton = true and revision = p_revision;
  elsif p_operation='activate' and p_rows is null and p_confirm=p_year::text then
    if plan.basis is distinct from p_basis or plan.draft is null then raise exception 'stale' using errcode='40001'; end if;
    if manager<>'owner' and exists(select from public.members m join public.groups g on m.group_id=g.id
      where g.archived_year is null and g.name not like '%공동체 리더%' and m.role='owner') then
      raise exception 'owner required' using errcode='42501';
    end if;
    if exists(select from public.members where custom_fields->>'role_lab'='true') then
      raise exception 'lab protected' using errcode='42501';
    end if;
    if jsonb_array_length(plan.draft)<>jsonb_array_length(live->'members')
      or cardinality(plan.names)=0 or exists(select from unnest(plan.names) n where
         (select count(*) from jsonb_array_elements(plan.draft) item where item->>'group'=n and item->>'duty'='staff')<>1)
      or exists (
        select from jsonb_to_recordset(plan.draft) a(id uuid,"group" text,duty text)
        join public.members m on m.id=a.id
        where (a."group"='')<>(a.duty='hold') or (a."group"<>'' and btrim(a."group")='')
          or (a.duty in ('staff','assistant') and m.status='new')
          or (a.duty='assistant' and m.role in ('owner','admin','leader','welcome'))
          or (manager<>'owner' and m.role='owner' and a.duty<>'hold'))
    then raise exception 'invalid' using errcode='22023'; end if;

    perform app_private.capture_group_year(plan.active_year,live,true);
    update public.groups set archived_year=plan.active_year,leader_member_id=null,updated_at=now()
      where archived_year is null and name not like '%공동체 리더%';
    with added as (
      insert into public.groups(name,leader_member_id,target_size)
        select a."group",a.id,coalesce((select (g->>'capacity')::int from jsonb_array_elements(live->'groups') g
          where g->>'name'=a."group" limit 1),12)
        from jsonb_to_recordset(plan.draft) a(id uuid,"group" text,duty text) where a.duty='staff'
        returning id,name
    ) select jsonb_object_agg(name,id) into new_groups from added;

    -- Detach excluded records without changing their role/status. Run existing privacy triggers.
    update public.members m set group_id=null,updated_at=now()
      from public.groups g where m.group_id=g.id and g.archived_year=plan.active_year
      and not exists(select from jsonb_array_elements(plan.draft) a where a->>'id'=m.id::text);
    update public.members m set group_id=(new_groups->>a."group")::uuid,
      role=case when m.role in ('owner','admin','leader','welcome') then m.role
        when a.duty='hold' then 'member'::public.member_role else a.duty::public.member_role end,
      updated_at=now()
      from jsonb_to_recordset(plan.draft) a(id uuid,"group" text,duty text)
      where m.id=a.id and (a.duty<>'hold' or m.group_id is not null or m.role in ('staff','assistant'));
    -- A whole-year reassignment is not a new arrival.
    delete from app_private.inbox_arrivals where group_id in
      (select value::uuid from jsonb_each_text(new_groups));
    update app_private.group_year_plan set active_year=p_year,draft=null,names=null,basis=null,revision=gen_random_uuid(),saved_at=null
      where singleton = true and active_year=plan.active_year and revision=p_revision;
    if not found then raise exception 'stale' using errcode='40001'; end if;
  else raise exception 'invalid' using errcode='22023';
  end if;
  perform public.record_audit_log('groups.year.'||p_operation,'groups',null,null,null,
    jsonb_build_object('year',p_year,'revision',plan.revision,'count',jsonb_array_length(coalesce(p_rows,plan.draft))));
  return public.read_group_year();
end $$;
revoke all on function app_private.manage_group_year(int,uuid,text,text,jsonb,text,text[]) from public,anon,authenticated,service_role;

create or replace function public.manage_group_year(p_year int,p_revision uuid,p_basis text,p_operation text,
  p_rows jsonb default null,p_confirm text default null,p_names text[] default null) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='5s' as $$
declare plan app_private.group_year_plan; prior jsonb; closing uuid; live jsonb; activated_revision uuid;
begin
  if p_operation='save' then
    perform app_private.year_editor();
  else
    perform app_private.year_manager();
  end if;
  if p_operation is distinct from 'activate' then
    return app_private.manage_group_year(p_year,p_revision,p_basis,p_operation,p_rows,p_confirm,p_names);
  end if;
  select * into strict plan from app_private.group_year_plan for update;
  lock table public.groups,public.members in share row exclusive mode;
  live:=app_private.year_roster();
  select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'group_id',m.group_id,'role',m.role) order by m.id),'[]')
    into prior from public.members m
    where m.group_id in (select (g->>'id')::uuid from jsonb_array_elements(live->'groups') g)
       or m.id in (select (r->>'id')::uuid from jsonb_array_elements(plan.draft) r);
  -- Activation rotates the revision; only attach recovery to that exact result.
  activated_revision:=(app_private.manage_group_year(p_year,p_revision,p_basis,p_operation,p_rows,p_confirm,p_names)->>'revision')::uuid;
  select id into closing from app_private.group_year_history
    where season=plan.active_year and final and reversed_at is null and not before_restore;
  update app_private.group_year_plan set recovery=case when closing is not null then jsonb_build_object(
    'archive',closing,'people',prior,'draft',plan.draft,'names',plan.names,'before',plan.basis,
    'excluded',live->'excluded','after',app_private.group_restore_basis(prior,app_private.year_roster())) end
    where singleton = true and active_year=p_year and revision=activated_revision;
  if not found then raise exception 'stale' using errcode='40001'; end if;
  return public.read_group_year();
end $$;
revoke all on function public.manage_group_year(int,uuid,text,text,jsonb,text,text[]) from public,anon,authenticated,service_role;
grant execute on function public.manage_group_year(int,uuid,text,text,jsonb,text,text[]) to authenticated;

create or replace function public.restore_group_year(p_archive uuid,p_revision uuid,p_confirm text) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='5s' as $$
declare plan app_private.group_year_plan; snapshot app_private.group_year_history;
  live jsonb; prior jsonb; target int; restored int;
begin
  if app_private.year_manager()<>'owner' then raise exception 'owner required' using errcode='42501'; end if;
  select * into strict plan from app_private.group_year_plan for update;
  target:=plan.active_year-1;
  if plan.recovery is null or plan.draft is not null or p_revision is distinct from plan.revision
    or p_archive is distinct from (plan.recovery->>'archive')::uuid then
    raise exception 'stale' using errcode='40001';
  end if;
  if p_confirm is distinct from target::text then raise exception 'invalid' using errcode='22023'; end if;
  lock table public.groups,public.members in share row exclusive mode;
  if app_private.year_manager()<>'owner' or exists(select from public.members where custom_fields->>'role_lab'='true')
    then raise exception 'forbidden' using errcode='42501'; end if;
  live:=app_private.year_roster();
  prior:=plan.recovery->'people';
  select * into snapshot from app_private.group_year_history
    where id=p_archive and season=target and final and not before_restore and reversed_at is null for update;
  if not found or plan.recovery->>'after' is distinct from app_private.group_restore_basis(prior,live)
    then raise exception 'stale' using errcode='40001'; end if;

  perform app_private.capture_group_year(plan.active_year,live,true);
  update app_private.group_year_history set before_restore=true
    where season=plan.active_year and final and reversed_at is null and not before_restore;
  update public.groups set archived_year=plan.active_year,leader_member_id=null,updated_at=now()
    where id in (select (g->>'id')::uuid from jsonb_array_elements(live->'groups') g);
  update public.groups g set archived_year=null,leader_member_id=s."leaderId",updated_at=now()
    from jsonb_to_recordset(snapshot.roster->'groups') s(id uuid,"leaderId" uuid)
    where g.id=s.id and g.archived_year=target;
  get diagnostics restored=row_count;
  if restored<>jsonb_array_length(snapshot.roster->'groups') then raise exception 'stale' using errcode='40001'; end if;

  -- Run normal privacy and session triggers. Never re-open old consent or check-ins.
  update public.members m set group_id=a.group_id,updated_at=now(),
    role=case when m.role in ('staff','assistant','member') and a.role in ('staff','assistant','member')
      then a.role else m.role end
    from jsonb_to_recordset(prior) a(id uuid,group_id uuid,role public.member_role)
    where m.id=a.id and (m.group_id,m.role) is distinct from (a.group_id,a.role);
  delete from app_private.inbox_arrivals where group_id in
    (select (g->>'id')::uuid from jsonb_array_elements(snapshot.roster->'groups') g);
  if md5(app_private.year_roster()::text) is distinct from plan.recovery->>'before'
    then raise exception 'stale' using errcode='40001'; end if;

  update app_private.group_year_history set reversed_at=now() where id=p_archive;
  update app_private.group_year_plan set active_year=target,revision=gen_random_uuid(),saved_at=now(),
    draft=plan.recovery->'draft',names=array(select jsonb_array_elements_text(plan.recovery->'names')),
    basis=plan.recovery->>'before',recovery=null
    where singleton = true and active_year=plan.active_year and revision=p_revision;
  if not found then raise exception 'stale' using errcode='40001'; end if;
  perform public.record_audit_log('groups.year.restore','groups',null,null,null,
    jsonb_build_object('from',plan.active_year,'to',target,'archive',p_archive,'groups',restored));
  return public.read_group_year();
end $$;
revoke all on function public.restore_group_year(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.restore_group_year(uuid,uuid,text) to authenticated;

-- Participation is independent of membership status/group and never rewrites attendance.
create table public.member_participation_history (
  revision bigint generated always as identity primary key,
  member_id uuid not null references public.members(id) on delete cascade,
  effective_from date not null,
  kind text not null check (kind in ('regular','occasional','seasonal','away')),
  season_start date,
  season_end date,
  check (isfinite(effective_from)),
  check ((kind='seasonal' and season_start is not null and season_end is not null
    and isfinite(season_start) and isfinite(season_end) and season_start>=effective_from and season_end>=season_start)
    or (kind<>'seasonal' and season_start is null and season_end is null))
);
create index member_participation_history_member_idx on public.member_participation_history(member_id, effective_from desc, revision desc);
alter table public.member_participation_history enable row level security;
revoke all on public.member_participation_history from public,anon,authenticated,service_role;
grant select on public.member_participation_history to authenticated,service_role;

-- Explicit actor scope (including role-lab isolation); a directory entry is not permission.
create function app_private.can_read_member_participation(p_member_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select from public.members a join public.members t on t.id=p_member_id
    where a.auth_user_id=auth.uid() and a.status in ('active','care')
      and not exists(select from public.deleted_auth_users d where d.auth_user_id=auth.uid())
      and (a.id=t.id or a.role in ('owner','admin','leader')
        or (a.role in ('staff','assistant') and (
          coalesce(a.group_id=t.group_id,false)
          or (a.role='staff' and exists(select from public.groups g where g.id=t.group_id and g.leader_member_id=a.id)))))
      and (to_regclass('role_lab_sync.applied') is null or
        (a.custom_fields->>'role_lab'='true' and t.custom_fields->>'role_lab'='true'
          and (a.role not in ('staff','assistant') or a.group_id is not distinct from t.group_id)))
  );
$$;
revoke all on function app_private.can_read_member_participation(uuid) from public,anon,authenticated,service_role;
grant execute on function app_private.can_read_member_participation(uuid) to authenticated;
create policy "scoped participation history" on public.member_participation_history
for select to authenticated using (app_private.can_read_member_participation(member_id));

create function public.save_member_participation(p_member_id uuid, p_kind text, p_start date, p_end date, p_expected_revision bigint)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor public.members%rowtype;
  target public.members%rowtype;
  prior public.member_participation_history%rowtype;
  saved public.member_participation_history%rowtype;
  today date := (statement_timestamp() at time zone 'America/Los_Angeles')::date;
begin
  select * into actor from public.members where auth_user_id=auth.uid() for share;
  if actor.id is null or actor.role not in ('owner','admin','leader','staff')
    or not app_private.can_read_member_participation(p_member_id)
  then raise exception 'participation_denied' using errcode='42501'; end if;
  select * into target from public.members where id=p_member_id for update;
  if target.id is null or target.status='inactive' or (target.role='owner' and actor.role<>'owner')
    or not app_private.can_read_member_participation(p_member_id)
  then raise exception 'participation_denied' using errcode='42501'; end if;
  if p_kind is null or p_kind not in ('regular','occasional','seasonal','away')
    or (p_kind='seasonal' and (p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end) or p_start<today or p_end<p_start))
    or (p_kind<>'seasonal' and (p_start is not null or p_end is not null))
  then raise exception 'invalid_participation'; end if;
  select * into prior from public.member_participation_history where member_id=target.id order by revision desc limit 1;
  if prior.revision is distinct from p_expected_revision then raise exception 'participation_conflict' using errcode='40001'; end if;
  insert into public.member_participation_history(member_id,effective_from,kind,season_start,season_end)
    values(target.id,today,p_kind,p_start,p_end) returning * into saved;
  insert into public.audit_logs(actor_member_id,actor_auth_user_id,action,target_table,target_id,before_data,after_data)
    values(actor.id,auth.uid(),'member.participation.update','members',target.id,
      case when prior.revision is null then null else to_jsonb(prior) end,to_jsonb(saved));
end $$;
revoke all on function public.save_member_participation(uuid,text,date,date,bigint) from public,anon,authenticated,service_role;
grant execute on function public.save_member_participation(uuid,text,date,date,bigint) to authenticated;

-- 152_announcement_audio.sql
-- Weekly flags are opt-in. Removing both restores the original row shape.
-- Keep the shared template validator, approval workflow and version checks intact.
create or replace function public.manage_weekly_announcements(p_day date,p_operation text,p_expected integer,
  p_source text default null,p_rows jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.members := app_private.worship_assignment_actor();
  access text[] := app_private.announcement_permissions(actor);
  edition app_private.announcement_weeks;
  current_sunday date := (now() at time zone 'America/Los_Angeles')::date;
  fingerprint text;
begin
  if not ('edit'=any(access)) then raise exception 'forbidden' using errcode='42501'; end if;
  current_sunday:=current_sunday+(7-extract(isodow from current_sunday)::integer);
  if p_day is null or (p_day<>current_sunday and not (p_day=current_sunday+7 and exists(
    select from app_private.worship_early_openings where app_private.worship_early_openings.sunday=p_day)))
    then raise exception 'closed' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  if p_day<>current_sunday and not exists(select from app_private.worship_early_openings where app_private.worship_early_openings.sunday=p_day)
    then raise exception 'closed' using errcode='22023'; end if;
  select * into edition from app_private.announcement_weeks where app_private.announcement_weeks.sunday=p_day;
  if p_expected is distinct from coalesce(edition.revision,0) then raise exception 'changed' using errcode='40001'; end if;

  if p_operation='save' then
    if p_source is null or p_source not in ('sheet','app') or jsonb_typeof(p_rows) is distinct from 'array'
      or octet_length(p_rows::text)>131072 then raise exception 'invalid' using errcode='22023'; end if;
    if jsonb_array_length(p_rows)>50 or exists(select from jsonb_array_elements(p_rows) row
      where case when jsonb_typeof(row)='object' then
        app_private.valid_announcement_row(row - array['piano','playback']) is not true
        or (row ? 'piano' and row->'piano' <> 'true'::jsonb)
        or (row ? 'playback' and row->'playback' <> 'true'::jsonb)
      else true end) then raise exception 'invalid' using errcode='22023'; end if;
    if edition.source=p_source and edition.rows=p_rows then return public.read_weekly_announcements(p_day); end if;
    insert into app_private.announcement_weeks(sunday,revision,source,rows)
      values(p_day,1,p_source,p_rows) on conflict(sunday) do update set
      revision=edition.revision+1,source=excluded.source,rows=excluded.rows,digest=null,updated_at=now()
      returning * into edition;
  elsif p_operation='approve' then
    if not ('approve'=any(access)) or p_day<>current_sunday then raise exception 'forbidden' using errcode='42501'; end if;
    if p_source is not null or p_rows is not null or edition.sunday is null or not exists(
      select from jsonb_array_elements(edition.rows) r where r->>'phase'='start')
      then raise exception 'invalid' using errcode='22023'; end if;
    if edition.digest is not null then return public.read_weekly_announcements(p_day); end if;
    fingerprint:=encode(sha256(convert_to(jsonb_build_array(p_day,edition.revision+1,edition.source,edition.rows)::text,'UTF8')),'hex');
    update app_private.announcement_weeks set revision=edition.revision+1,digest=fingerprint,updated_at=now()
      where app_private.announcement_weeks.sunday=p_day returning * into edition;
    insert into app_private.announcement_approvals(sunday,revision,source,rows,digest,approved_by)
      values(p_day,edition.revision,edition.source,edition.rows,fingerprint,actor.id);
    insert into app_private.worship_tasks as t(sunday,step,state,assignee,note,basis,updated_by)
      values(p_day,'ads','done','','',fingerprint,actor.id) on conflict(sunday,step) do update set
      state='done',basis=excluded.basis,revision=t.revision+1,updated_by=excluded.updated_by,updated_at=now();
  else
    raise exception 'invalid' using errcode='22023';
  end if;
  insert into app_private.worship_materials as m(sunday,revision,snapshot) values(p_day,1,'{}')
    on conflict(sunday) do update set snapshot=m.snapshot,revision=m.revision+1;
  perform public.record_audit_log('worship.announcements.'||p_operation,'worship_tasks',null,null,null,
    jsonb_build_object('sunday',p_day,'source',edition.source,'revision',edition.revision));
  return public.read_weekly_announcements(p_day);
end $$;
revoke all on function public.manage_weekly_announcements(date,text,integer,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.manage_weekly_announcements(date,text,integer,text,jsonb) to authenticated;

-- 141 moved the authorized data projection behind the public cue settings wrapper.
create or replace function app_private.read_worship_cue_materials(p_day date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.members := app_private.worship_assignment_actor();
  grants text[] := coalesce(public.my_individual_permissions(),'{}');
  teams text[];
  scope text;
  w jsonb;
  issue jsonb;
  draft boolean;
  lineup jsonb;
  announcements jsonb;
  piano_slots jsonb;
  can_ads boolean;
  can_music boolean;
  digest text;
  song_titles jsonb;
  pastor jsonb;
  host_name text;
  prayer text;
begin
  if auth.uid() is null or actor.id is null then raise exception 'forbidden' using errcode='42501'; end if;
  select array(select a.team from app_private.worship_team_assignments a where a.member_id=actor.id) into teams;
  if actor.role not in ('owner','admin','leader') and not (grants && array['sermons','bulletin','publish','sheetSync','ministryLead']) then
    if 'service'=any(teams) then scope:='service';
    elsif 'music'=any(teams) then scope:='music';
    else raise exception 'forbidden' using errcode='42501'; end if;
  end if;
  -- Reuse the board's account, assignment and Seattle week gates. Do not return the board payload.
  w:=app_private.worship_week_for_viewer(p_day,p_team=>scope);
  can_ads:='read'=any(app_private.announcement_permissions(actor));
  can_music:=actor.role in ('owner','admin') or 'ministryLead'=any(grants) or teams && array['service','music'];
  select case when (w->>'canBulletin')::boolean then coalesce(b.draft_content,b.content)
      when b.published then b.content end,
    (w->>'canBulletin')::boolean and b.draft_content is not null and b.draft_content is distinct from b.content
    into issue,draft from public.bulletin b where b.event_date=p_day;
  if issue#>>'{sections,0,visible}'='true' then
    select jsonb_agg(jsonb_build_object('title',r->>'title','person',r->>'person','body',r->>'body') order by i)
      into lineup from jsonb_array_elements(issue#>'{sections,0,rows}') with ordinality a(r,i)
      where regexp_replace(r->>'title','[[:space:]]','','g') in
        ('환영및광고','예배시작광고','인도','사회','경배와찬양','찬양과경배','찬양','기도','대표기도',
         '성경봉독','말씀','설교','결단찬양','축도','파송찬양','예배후광고');
  end if;
  if actor.role in ('owner','admin') or 'bulletin'=any(grants) then
    select r.names[1+((p_day-r.start_date)/7)%cardinality(r.names)] into prayer
      from public.bulletin_prayer_roster r where r.start_date<=p_day and cardinality(r.names)>0;
  end if;
  if actor.role in ('owner','admin') then
    select m.name into host_name from app_private.worship_duties d join public.members m on m.id=d.member_id
      where d.step='script' and d.sunday=p_day and d.account=m.auth_user_id and app_private.duty_account(m);
  end if;
  if (w->>'canSermon')::boolean or (w->>'canBulletin')::boolean then
    select jsonb_build_object('title',s.data->>'title','passage',s.data->>'passage','preacher',s.data->>'preacher')
      into pastor from public.sermon_materials s where s.state='ready' and s.data->>'date'=to_char(p_day,'YYYY-MM-DD')
      order by s.updated_at desc,s.id limit 1;
  end if;
  if can_music then
    select case when p.ready then (select jsonb_agg(song->>'title' order by pos)
      from jsonb_array_elements(p.songs) with ordinality a(song,pos)) else '[]'::jsonb end
      into song_titles from app_private.worship_music_plans p where p.sunday=p_day;
  end if;
  if can_ads and (w#>>'{tasks,ads,state}')='done'
    and w#>>'{tasks,ads,basis}'=w#>>'{materials,digest}'
    and not ((w->'materials') ?| array['sheetError','sheetPending']) then
    digest:=w#>>'{materials,digest}';
    select jsonb_agg(jsonb_build_object('phase',r->>'phase','title',r->>'title','body',r->>'body','url',r->>'url',
        'piano',r->'piano','playback',r->'playback') order by i)
      into announcements from app_private.announcement_weeks a,
        lateral jsonb_array_elements(a.rows) with ordinality e(r,i)
      where a.sunday=p_day and a.digest=w#>>'{materials,digest}';
  elsif not can_ads and 'music'=any(teams) then
    -- Music-only readers never receive ad content, links, counts or playback cues.
    -- Number the entire confirmed phase before selecting just the piano slots.
    select jsonb_agg(jsonb_build_object('phase',phase,'number',position_in_phase) order by i)
    into piano_slots from (
      select r->>'phase' as phase, row_number() over(partition by r->>'phase' order by i) as position_in_phase,
        i, r->'piano' as piano
      from app_private.announcement_weeks a
      join app_private.worship_tasks t on t.sunday=a.sunday and t.step='ads' and t.state='done' and t.basis=a.digest
      join app_private.worship_materials m on m.sunday=a.sunday and m.snapshot->>'digest'=a.digest
      cross join lateral jsonb_array_elements(a.rows) with ordinality e(r,i)
      where a.sunday=p_day and a.digest is not null and not (m.snapshot ?| array['sheetError','sheetPending'])
    ) slots where piano='true'::jsonb;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('day',p_day,'current',app_private.duty_sunday(),
    'early',w->'nextOpen','team',scope,'time',issue->>'time','draft',draft,'order',lineup,
    'publishedOnly',not ((w->>'canSermon')::boolean or (w->>'canBulletin')::boolean),
    'prayer',prayer,'host',coalesce(host_name,nullif(w#>>'{tasks,script,assignee}','')),
    'sermon',pastor,'songs',song_titles,'canAds',can_ads,'ads',announcements,'pianoSlots',piano_slots,
    'legacyDigest',case when (w->>'canImport')::boolean and not coalesce((w#>>'{materials,managedAds}')::boolean,false)
      and not exists(select from app_private.announcement_weeks a where a.sunday=p_day) then digest end,
    'script',case when scope is null then (w#>>'{tasks,script,published}') is not null end,
    'slides',case when scope is distinct from 'music' then
      (select jsonb_object_agg(k,coalesce(w#>>array['tasks',k,'state']='done'
        and (w#>>array['tasks',k,'basis'])=(w#>>array['basis',k])
        and not coalesce((w#>>'{materials,driveError}')::boolean,false),false))
       from unnest(array['sermonSlides','adSlides']) k) end));
end $$;
revoke all on function app_private.read_worship_cue_materials(date) from public,anon,authenticated,service_role;

-- 153_monthly_new_family_graduates.sql
-- The announcement list is independent of the applicant's course/conversion status.
create table app_private.new_family_graduation_months (
  month date primary key check (month between date '2000-01-01' and date '2099-12-01' and extract(day from month)=1),
  revision integer not null check (revision>0)
);
create table app_private.new_family_graduates (
  applicant_id uuid primary key references public.new_family_applicants(id) on delete cascade,
  month date not null references app_private.new_family_graduation_months(month) on delete cascade
);
create index new_family_graduates_month_idx on app_private.new_family_graduates(month);
alter table app_private.new_family_graduation_months enable row level security;
alter table app_private.new_family_graduates enable row level security;
revoke all on app_private.new_family_graduation_months,app_private.new_family_graduates from public,anon,authenticated,service_role;

create function app_private.can_manage_new_family_graduates()
returns boolean language plpgsql stable security definer set search_path='' as $$
declare actor public.members := app_private.worship_assignment_actor();
begin
  return coalesce(actor.id is not null and
    (actor.role in ('owner','admin','welcome') or 'newFamily'=any(public.my_individual_permissions())), false);
end $$;
revoke all on function app_private.can_manage_new_family_graduates() from public,anon,authenticated,service_role;

create function public.read_new_family_graduation_month(p_month date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not app_private.can_manage_new_family_graduates() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_month is null or p_month not between date '2000-01-01' and date '2099-12-01' or extract(day from p_month)<>1
    then raise exception 'invalid' using errcode='22023'; end if;
  return jsonb_build_object('month',to_char(p_month,'YYYY-MM'),
    'revision',coalesce((select revision from app_private.new_family_graduation_months where month=p_month),0),
    'ids',coalesce((select jsonb_agg(applicant_id order by applicant_id) from app_private.new_family_graduates where month=p_month),'[]'::jsonb),
    'elsewhere',coalesce((select jsonb_object_agg(applicant_id,to_char(month,'YYYY-MM')) from app_private.new_family_graduates where month<>p_month),'{}'::jsonb));
end $$;
revoke all on function public.read_new_family_graduation_month(date) from public,anon,authenticated,service_role;
grant execute on function public.read_new_family_graduation_month(date) to authenticated;

create function public.save_new_family_graduation_month(p_month date,p_expected integer,p_ids uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  current_revision integer;
  previous_ids uuid[];
  selected_ids uuid[];
begin
  if not app_private.can_manage_new_family_graduates() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_month is null or p_month not between date '2000-01-01' and date '2099-12-01' or extract(day from p_month)<>1
    or p_expected is null or p_expected<0 or p_ids is null or cardinality(p_ids)>100
    or exists(select from unnest(p_ids) id where id is null)
    or cardinality(p_ids)<>(select count(distinct id) from unnest(p_ids) id)
    then raise exception 'invalid' using errcode='22023'; end if;
  -- Serialize saves across months as each applicant can graduate only once.
  perform pg_advisory_xact_lock(84002,153);
  select revision into current_revision from app_private.new_family_graduation_months where month=p_month;
  if p_expected is distinct from coalesce(current_revision,0) then raise exception 'changed' using errcode='40001'; end if;
  if exists(select from unnest(p_ids) input(applicant_id) where not exists(select from public.new_family_applicants a where a.id=input.applicant_id))
    then raise exception 'invalid' using errcode='22023'; end if;
  if exists(select from app_private.new_family_graduates where applicant_id=any(p_ids) and month<>p_month)
    then raise exception 'already assigned' using errcode='23505'; end if;
  select coalesce(array_agg(applicant_id order by applicant_id),'{}') into previous_ids
    from app_private.new_family_graduates where month=p_month;
  select coalesce(array_agg(id order by id),'{}') into selected_ids from unnest(p_ids) id;
  if previous_ids=selected_ids then return public.read_new_family_graduation_month(p_month); end if;
  insert into app_private.new_family_graduation_months(month,revision) values(p_month,1)
    on conflict(month) do update set revision=coalesce(current_revision,0)+1;
  delete from app_private.new_family_graduates where month=p_month and not (applicant_id=any(selected_ids));
  insert into app_private.new_family_graduates(applicant_id,month)
    select id,p_month from unnest(selected_ids) id on conflict(applicant_id) do nothing;
  perform public.record_audit_log('new_family.graduation_month.save','new_family_graduates',null,
    jsonb_build_object('count',cardinality(previous_ids)),jsonb_build_object('count',cardinality(selected_ids)),
    jsonb_build_object('month',p_month,'revision',coalesce(current_revision,0)+1));
  return public.read_new_family_graduation_month(p_month);
end $$;
revoke all on function public.save_new_family_graduation_month(date,integer,uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.save_new_family_graduation_month(date,integer,uuid[]) to authenticated;

-- Only an editor of the selected, open announcement week may import. The result
-- contains names only, never applicant IDs, contact details, or unselected applicants.
create function public.read_announcement_graduates(p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  week jsonb := public.read_weekly_announcements(p_day);
  month_start date := date_trunc('month',p_day)::date;
begin
  if coalesce((week->>'editor')::boolean,false) is not true then raise exception 'forbidden' using errcode='42501'; end if;
  return jsonb_build_object('month',to_char(month_start,'YYYY-MM'),'names',
    coalesce((select jsonb_agg(btrim(regexp_replace(a.name,'[[:space:]]+',' ','g')) order by a.name,a.id)
      from app_private.new_family_graduates g join public.new_family_applicants a on a.id=g.applicant_id
      where g.month=month_start),'[]'::jsonb));
end $$;
revoke all on function public.read_announcement_graduates(date) from public,anon,authenticated,service_role;
grant execute on function public.read_announcement_graduates(date) to authenticated;

-- 154_worship_cue_views.sql
create or replace function public.save_worship_cue_edits(p_day date,p_version integer,p_edits jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=app_private.worship_cue_editor();
  saved app_private.worship_cue_edits;
  cue record;
  field record;
  guide record;
  next_version integer;
  target record;
  mark record;
  slot_pattern constant text := '^(cue(Prepare|Video|Welcome|Announcements|Praise|Prayer|Reading|Sermon|Response|Blessing|Sending|End|After)|custom-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$';
  positions integer[]:=array[]::integer[];
  position_count integer;
begin
  if actor is null then raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 or p_version is null or p_version<0
    or jsonb_typeof(p_edits) is distinct from 'object' or octet_length(p_edits::text)>48000
    then raise exception 'invalid_cue' using errcode='22023'; end if;
  if p_edits - array['time','rows','guides','layout','removed','views'] <> '{}'::jsonb
    or (p_edits ? 'time' and (jsonb_typeof(p_edits->'time')<>'string' or p_edits->>'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
    or coalesce(jsonb_typeof(p_edits->'rows'),'object')<>'object'
    or coalesce(jsonb_typeof(p_edits->'guides'),'object')<>'object'
    or (p_edits ? 'layout' and p_edits->'layout' <> 'null'::jsonb
        and not app_private.valid_worship_cue_layout(p_edits->'layout'))
    then raise exception 'invalid_cue' using errcode='22023'; end if;
  -- Only role codes and duty slot IDs. Never persist a directory identifier or
  -- a person's label as the key to an assignment view. Role guides stay in guides.
  if p_edits ? 'views' then
    if jsonb_typeof(p_edits->'views') is distinct from 'object'
      then raise exception 'invalid_cue' using errcode='22023'; end if;
    for target in select key,value from jsonb_each(p_edits->'views') loop
      if not (target.key in ('role:host','role:music','role:prayer','role:reader','role:speaker','role:blessing','role:service')
        or (left(target.key,5)='lead:' and substr(target.key,6) ~ slot_pattern))
        or jsonb_typeof(target.value) is distinct from 'object'
        then raise exception 'invalid_cue' using errcode='22023'; end if;
      if target.value - array['marks','guide'] <> '{}'::jsonb
        or (target.value ? 'guide' and (left(target.key,5)<>'lead:'
          or jsonb_typeof(target.value->'guide') is distinct from 'string'
          or char_length(btrim(target.value->>'guide'))=0 or char_length(target.value->>'guide')>500))
        or (target.value ? 'marks' and jsonb_typeof(target.value->'marks') is distinct from 'object')
        then raise exception 'invalid_cue' using errcode='22023'; end if;
      for mark in select key,value from jsonb_each(target.value->'marks') loop
        if mark.key !~ slot_pattern or mark.value not in ('"primary"'::jsonb,'"preparation"'::jsonb,'"none"'::jsonb)
          then raise exception 'invalid_cue' using errcode='22023'; end if;
      end loop;
    end loop;
  end if;
  -- Zero-based positions in the full list, including hidden standard cues.
  if p_edits ? 'removed' then
    if jsonb_typeof(p_edits->'removed') is distinct from 'object'
      or jsonb_typeof(p_edits->'layout') is distinct from 'array'
      then raise exception 'invalid_cue' using errcode='22023'; end if;
    position_count:=jsonb_array_length(p_edits->'layout')+(select count(*) from jsonb_object_keys(p_edits->'removed'));
    for field in select key,value from jsonb_each(p_edits->'removed') loop
      if field.key not in ('cuePrepare','cueVideo','cueWelcome','cueAnnouncements','cuePraise','cuePrayer',
          'cueReading','cueSermon','cueResponse','cueBlessing','cueSending','cueEnd','cueAfter')
        or (p_edits->'layout') ? field.key or jsonb_typeof(field.value)<>'number'
        or field.value::text !~ '^[0-9]{1,2}$'
        then raise exception 'invalid_cue' using errcode='22023'; end if;
      if field.value::integer>=position_count or field.value::integer=any(positions)
        then raise exception 'invalid_cue' using errcode='22023'; end if;
      positions:=array_append(positions,field.value::integer);
    end loop;
  end if;
  for cue in select key,value from jsonb_each(coalesce(p_edits->'rows','{}'::jsonb)) loop
    if cue.key not in ('cuePrepare','cueVideo','cueWelcome','cueAnnouncements','cuePraise','cuePrayer','cueReading',
         'cueSermon','cueResponse','cueBlessing','cueSending','cueEnd','cueCommunity','cueClosing')
      or jsonb_typeof(cue.value)<>'object'
      then raise exception 'invalid_cue' using errcode='22023'; end if;
    for field in select key,value from jsonb_each(cue.value) loop
      if not (case field.key
        when 'seconds' then case
          when jsonb_typeof(field.value)='number' and field.value::text ~ '^[0-9]{1,4}$'
          then field.value::text::integer<=3600 and cue.key not in ('cueEnd','cueCommunity','cueClosing')
          else false end
        when 'mic' then jsonb_typeof(field.value)='string' and char_length(field.value#>>'{}') between 1 and 80
        when 'screen' then jsonb_typeof(field.value)='string' and char_length(field.value#>>'{}') between 1 and 120
        when 'note' then jsonb_typeof(field.value)='string' and char_length(field.value#>>'{}') between 1 and 500
        else false end) then raise exception 'invalid_cue' using errcode='22023'; end if;
    end loop;
  end loop;
  for guide in select key,value from jsonb_each(coalesce(p_edits->'guides','{}'::jsonb)) loop
    if guide.key not in ('cueGuideHost','cueGuideMusic','cueGuidePrayer','cueGuideReader','cueGuideSpeaker','cueGuideBlessing','cueGuideService')
      or jsonb_typeof(guide.value)<>'string' or char_length(guide.value#>>'{}') not between 1 and 500
      then raise exception 'invalid_cue' using errcode='22023'; end if;
  end loop;

  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  perform 1 from public.members where id=actor for share;
  if app_private.worship_cue_editor() is distinct from actor then raise exception 'forbidden' using errcode='42501'; end if;
  if not app_private.bulletin_worship_sync_open(p_day) then raise exception 'week_read_only'; end if;
  select * into saved from app_private.worship_cue_edits where sunday=p_day;
  if p_version<>coalesce(saved.revision,0) then raise exception 'changed' using errcode='40001'; end if;
  -- Older clients never send views. An explicit empty object resets all views.
  if not (p_edits ? 'views') and saved.edits ? 'views' then
    p_edits:=p_edits || jsonb_build_object('views',saved.edits->'views');
  elsif p_edits->'views'='{}'::jsonb then
    p_edits:=p_edits-'views';
  end if;
  -- Clients with the original editor keep the saved order when they omit layout.
  if p_edits->'layout' = 'null'::jsonb then
    p_edits:=p_edits-'layout';
  elsif not (p_edits ? 'layout') and saved.edits ? 'layout' then
    p_edits:=p_edits || jsonb_build_object('layout',saved.edits->'layout');
  end if;
  -- Retain positions for older editors when the running order is unchanged.
  if not (p_edits ? 'removed') and saved.edits ? 'removed' and p_edits->'layout'=saved.edits->'layout' then
    p_edits:=p_edits || jsonb_build_object('removed',saved.edits->'removed');
  end if;
  if octet_length(p_edits::text)>48000 then raise exception 'invalid_cue' using errcode='22023'; end if;
  if p_edits=coalesce(saved.edits,'{}'::jsonb) then
    return jsonb_build_object('version',p_version,'edits',p_edits,'editable',true);
  end if;

  next_version:=p_version+1;
  insert into app_private.worship_cue_edits(sunday,revision,edits) values(p_day,next_version,p_edits)
  on conflict(sunday) do update set revision=excluded.revision,edits=excluded.edits;
  perform public.record_audit_log('worship.cue.save','worship_cue_edits',null,null,null,
    jsonb_build_object('sunday',p_day,'revision',next_version));
  return jsonb_build_object('version',next_version,'edits',p_edits,'editable',true);
end $$;
revoke all on function public.save_worship_cue_edits(date,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.save_worship_cue_edits(date,integer,jsonb) to authenticated;

-- 155_leader_attendance.sql
-- Write one leader's worship attendance without granting roster or record access.
create function public.set_leader_attendance(p_member_id uuid, p_event_id uuid, p_present boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor record;
  prior public.attendance_records%rowtype;
  saved public.attendance_records%rowtype;
  lab boolean := to_regclass('role_lab_sync.applied') is not null;
begin
  select id, custom_fields->>'role_lab_run' as lab_run into actor
    from public.members m where m.auth_user_id=auth.uid() and m.status in ('active','care')
      and m.role in ('welcome','owner','admin')
      and not exists (select from public.deleted_auth_users d where d.auth_user_id=auth.uid())
      and (not lab or m.custom_fields->>'role_lab'='true')
    for share;
  if not found or p_present is null then raise exception 'attendance_denied' using errcode='42501'; end if;

  perform 1 from public.members m where m.id=p_member_id and m.status in ('active','care')
    and m.custom_fields->>'community_leader_role' in ('clergy','team_leader','elder','deaconess')
    and (not lab or (m.custom_fields->>'role_lab'='true' and m.custom_fields->>'role_lab_run'=actor.lab_run))
    for share;
  if not found then raise exception 'attendance_denied' using errcode='42501'; end if;
  perform 1 from public.attendance_events where id=p_event_id and title='주일 예배' for share;
  if not found then raise exception 'attendance_denied' using errcode='42501'; end if;

  -- Serialize with the normal checklist and preserve private reasons without returning them.
  perform pg_advisory_xact_lock(hashtextextended(p_member_id::text || ':' || p_event_id::text,0));
  select * into prior from public.attendance_records where event_id=p_event_id and member_id=p_member_id for update;
  insert into public.attendance_records(event_id,member_id,status,checked_by_member_id,checked_at)
    values(p_event_id,p_member_id,case when p_present then 'present' else 'absent' end::public.attendance_status,
      actor.id,clock_timestamp())
    on conflict(event_id,member_id) do update set status=excluded.status,
      checked_by_member_id=actor.id,checked_at=excluded.checked_at returning * into saved;
  perform public.record_audit_log('attendance.extra_leader.toggle','attendance_records',saved.id,
    case when prior.id is not null then jsonb_build_object('status',prior.status) end,
    jsonb_build_object('status',saved.status),
    jsonb_build_object('memberId',p_member_id,'eventId',p_event_id,'nextPresent',p_present));
end $$;
revoke all on function public.set_leader_attendance(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.set_leader_attendance(uuid,uuid,boolean) to authenticated;

-- Each selected record must still match the values reviewed by the administrator.
create function public.bulk_edit_members(p_members jsonb, p_patch jsonb)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  actor record;
  item record;
  dest uuid;
  next_status public.member_status;
  saved_status public.member_status;
  next_group uuid;
  next_baptism text;
  before_fields jsonb;
  after_fields jsonb;
  batch uuid := gen_random_uuid();
  matched integer := 0;
  changed integer := 0;
  lab boolean := to_regnamespace('role_lab_sync') is not null;
begin
  -- Lock the production actor before reading privileges. Lab admins are read-only fixtures:
  -- a row lock would require UPDATE visibility, even though only targets are editable.
  if not lab then
    perform 1 from public.members where auth_user_id=auth.uid() and role in ('owner','admin') for share;
    if not found then raise exception 'bulk_denied' using errcode='42501'; end if;
  end if;
  select m.id, m.custom_fields->>'role_lab_run' as run into actor
    from public.members m where m.auth_user_id = auth.uid()
      and m.role in ('owner','admin') and m.status in ('active','care')
      and not exists (select from public.deleted_auth_users where auth_user_id = auth.uid())
      and (not lab or m.custom_fields->>'role_lab' = 'true');
  if not found then raise exception 'bulk_denied' using errcode='42501'; end if;

  if jsonb_typeof(p_members) is distinct from 'array' or jsonb_array_length(p_members) not between 1 and 200
     or jsonb_typeof(p_patch) is distinct from 'object' or p_patch = '{}'
     or p_patch - array['status','groupId','baptismStatus'] <> '{}'
     or (p_patch ? 'status' and not coalesce(p_patch->>'status' in ('active','care','new','inactive'),false))
     or (p_patch ? 'baptismStatus' and not coalesce(p_patch->>'baptismStatus' in ('세례/입교','유아세례','교회 처음'),false))
     or jsonb_array_length(p_members) <> (select count(distinct (v->>'id')::uuid) from jsonb_array_elements(p_members) v)
  then raise exception 'bulk_invalid'; end if;

  dest := (p_patch->>'groupId')::uuid;
  if dest is not null then
    -- check_group_year locks the destination at write time; callers only need SELECT here.
    perform 1 from public.groups where id=dest;
    if not found then raise exception 'bulk_changed'; end if;
  end if;

  for item in
    select m.id, m.name, m.auth_user_id, m.role, m.status, m.group_id, m.baptism_status, v as expected
    from jsonb_array_elements(p_members) v join public.members m on m.id=(v->>'id')::uuid
    where m.id <> actor.id and m.role not in ('owner','admin')
      and not (m.status='new' and m.auth_user_id is not null)
      and lower(btrim(coalesce(m.email,''))) not like '%@merged.local'
      and (not lab or (m.custom_fields->>'role_lab'='true' and m.custom_fields->>'role_lab_run'=actor.run))
    order by m.id for update of m
  loop
    if item.expected <> jsonb_build_object('id',item.id,'name',item.name,'role',item.role,
      'authUserId',item.auth_user_id,'status',item.status,'groupId',item.group_id,
      'baptismStatus',coalesce(item.baptism_status,'미입력'))
    then raise exception 'bulk_changed'; end if;
    matched := matched + 1;
    next_status := coalesce((p_patch->>'status')::public.member_status,item.status);
    next_group := case when p_patch ? 'groupId' then dest else item.group_id end;
    next_baptism := coalesce(p_patch->>'baptismStatus',item.baptism_status);
    if (next_group is distinct from item.group_id or (next_status <> item.status and next_status in ('new','inactive')))
      and exists(select from public.groups where leader_member_id=item.id)
    then raise exception 'bulk_leader'; end if;

    before_fields := jsonb_build_object('status',item.status,'group_id',item.group_id,'baptism_status',item.baptism_status);
    after_fields := jsonb_build_object('status',next_status,'group_id',next_group,'baptism_status',next_baptism);
    if before_fields = after_fields then continue; end if;
    -- UPDATE OF status can revoke individual grants. Do not fire it for profile-only edits.
    if next_status <> item.status then
      update public.members set status=next_status, group_id=next_group, baptism_status=next_baptism,
        updated_at=clock_timestamp() where id=item.id returning status into saved_status;
    elsif next_group is distinct from item.group_id then
      update public.members set group_id=next_group, baptism_status=next_baptism,
        updated_at=clock_timestamp() where id=item.id returning status into saved_status;
    else
      update public.members set baptism_status=next_baptism, updated_at=clock_timestamp()
        where id=item.id returning status into saved_status;
    end if;
    if not found then raise exception 'bulk_changed'; end if;
    -- A completed newcomer may be activated by the existing group assignment trigger.
    if saved_status is distinct from next_status then raise exception 'bulk_activation'; end if;
    perform public.record_audit_log('member.update','members',item.id,before_fields,after_fields,
      jsonb_build_object('batchId',batch,'bulk',true));
    changed := changed + 1;
  end loop;
  if matched <> jsonb_array_length(p_members) then raise exception 'bulk_changed'; end if;
  return changed;
end $$;
revoke all on function public.bulk_edit_members(jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.bulk_edit_members(jsonb,jsonb) to authenticated;

-- 157_member_rotations.sql
-- Member rotations. A list is independent of public bulletin names and preparation roles.
create table app_private.rotations (
  kind text primary key check (kind in ('prayer','qt')),
  starts date not null,
  revision integer not null,
  size integer not null check (size between 2 and 100)
);
create table app_private.rotation_seats (
  kind text references app_private.rotations, pos integer not null,
  member uuid not null, account uuid not null,
  primary key(kind,pos), unique(kind,member), unique(kind,account)
);
create table app_private.rotation_exceptions (
  kind text, day date, pos integer not null,
  primary key(kind,day), foreign key(kind,pos) references app_private.rotation_seats on delete cascade
);
-- Only pending requests are actionable. A decision consumes the request under the roster lock.
create table app_private.rotation_requests (
  id uuid primary key default gen_random_uuid(),
  kind text not null, requester integer not null, partner integer not null,
  original date not null, proposed date not null, created_at timestamptz not null default now(),
  foreign key(kind,requester) references app_private.rotation_seats on delete cascade,
  foreign key(kind,partner) references app_private.rotation_seats on delete cascade,
  check (requester<>partner and original<>proposed)
);
create index rotation_pending on app_private.rotation_requests(kind,requester);
alter table app_private.rotation_requests enable row level security;
revoke all on app_private.rotation_requests from public,anon,authenticated,service_role;

create table app_private.rotation_updates (
  declined boolean not null default false,
  event_id uuid primary key default gen_random_uuid(), kind text not null,
  member uuid not null, account uuid not null, day date, occurred_at timestamptz not null default now(),
  foreign key(kind,member) references app_private.rotation_seats(kind,member) on delete cascade
);
create index rotation_update_recipient on app_private.rotation_updates(member,account,occurred_at);
alter table app_private.rotations enable row level security;
alter table app_private.rotation_seats enable row level security;
alter table app_private.rotation_exceptions enable row level security;
alter table app_private.rotation_updates enable row level security;
revoke all on app_private.rotations,app_private.rotation_seats,app_private.rotation_exceptions,
  app_private.rotation_updates from public,anon,authenticated,service_role;

-- A relink or a withdrawn account cannot inherit a seat.
create function app_private.rotation_people()
returns table(member uuid,account uuid,label text,manager boolean,scope text)
language sql stable set search_path='' as $$
  select m.id,m.auth_user_id,m.name::text,m.role in ('owner','admin'),
    case when to_regclass('role_lab_sync.applied') is null then 'app'
      else m.custom_fields->>'role_lab_run' end
  from public.members m where m.status in ('active','care') and m.auth_user_id is not null
    and exists(select from app_private.space_policy where enabled)
    and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
    and (to_regclass('role_lab_sync.applied') is null or
      (m.custom_fields->>'role_lab'='true' and nullif(m.custom_fields->>'role_lab_run','') is not null))
$$;
revoke all on function app_private.rotation_people() from public,anon,authenticated,service_role;

-- After setup, even admins must have an active seat to manage or review this list.
create function app_private.rotation_editor(p_kind text)
returns boolean language sql stable set search_path='' as $$
  select exists(select from app_private.rotation_people() p where p.account=auth.uid() and p.manager and (
    not exists(select from app_private.rotations where kind=p_kind) or
    exists(select from app_private.rotation_seats s where s.kind=p_kind and s.member=p.member and s.account=p.account)))
$$;
revoke all on function app_private.rotation_editor(text) from public,anon,authenticated,service_role;

create function public.rotation_candidates(p_kind text,p_query text) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if p_kind is null or p_kind not in ('prayer','qt') or app_private.rotation_editor(p_kind) is not true
    or coalesce(length(btrim(p_query)),0) not between 2 and 60 then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return (select coalesce(jsonb_agg(row_to_json(t)),'[]') from (
    select p.member as id,p.label as name,p.manager,g.name as "group"
    from app_private.rotation_people() p join public.members m on m.id=p.member
    left join public.groups g on g.id=m.group_id
    where p.scope=(select scope from app_private.rotation_people() where account=auth.uid())
      and strpos(lower(p.label),lower(btrim(p_query)))>0
    order by p.label,p.member limit 15
  ) t);
end $$;
revoke all on function public.rotation_candidates(text,text) from public,anon,authenticated,service_role;
grant execute on function public.rotation_candidates(text,text) to authenticated;

create function app_private.rotation_position(r app_private.rotations,d date)
returns integer language sql stable set search_path='' as $$
  select case when d>=r.starts and (d-r.starts)%7=0 then
    coalesce((select e.pos from app_private.rotation_exceptions e where e.kind=r.kind and e.day=d),
      1+((d-r.starts)/7)%r.size) end
$$;
revoke all on function app_private.rotation_position(app_private.rotations,date) from public,anon,authenticated,service_role;

create function public.member_rotations(p_summary boolean default false) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  today date := (now() at time zone 'America/Los_Angeles')::date;
  actor uuid;
  viewer_manager boolean;
  r app_private.rotations;
  start_day date;
  focus_day date;
  summary jsonb;
  mine integer;
  turns jsonb;
  next_day date;
  result jsonb := '[]';
  setup jsonb := '[]';
begin
  select p.member,p.manager into actor,viewer_manager from app_private.rotation_people() p where p.account=auth.uid();
  if actor is null then raise exception 'forbidden' using errcode='42501'; end if;
  if viewer_manager and not p_summary then
    select coalesce(jsonb_agg(k),'[]') into setup from unnest(array['prayer','qt']) k
      where not exists(select from app_private.rotations a where a.kind=k);
  end if;
  for r in select a.* from app_private.rotations a join app_private.rotation_seats s using(kind)
    where s.member=actor and s.account=auth.uid() order by a.kind
  loop
    select pos into mine from app_private.rotation_seats where kind=r.kind and member=actor;
    start_day := r.starts+7*greatest(0,(today-r.starts+6)/7);
    -- Exchanges are bounded to a year. One additional cycle guarantees a next turn.
    select min(d) into next_day from (
      select start_day+7*i d from generate_series(0,52+r.size) i
      where app_private.rotation_position(r,start_day+7*i)=mine order by i limit 1
    ) days;
    -- Prayer changes after Sunday. A QT turn runs through the day before the next handoff.
    focus_day := case when r.kind='qt' and start_day>today and start_day>r.starts
      then start_day-7 else start_day end;
    select jsonb_build_object('kind',r.kind,'next',next_day,
      'upcoming',focus_day>today+(case when r.kind='prayer' then 6 else 0 end),
      'pair',jsonb_agg(jsonb_build_object('day',focus_day+7*i,'name',p.label) order by i))
      into summary
    from generate_series(0,1) i
    join app_private.rotation_seats s on s.kind=r.kind and s.pos=app_private.rotation_position(r,focus_day+7*i)
    left join app_private.rotation_people() p using(member,account);
    if p_summary then
      result := result || summary;
    else
      select jsonb_agg(jsonb_build_object('day',start_day+7*i,'pos',
        app_private.rotation_position(r,start_day+7*i)) order by i) into turns
      from generate_series(case when r.kind='qt' then -least(52,(start_day-r.starts)/7) else 0 end,
        greatest(52,r.size,(next_day-start_day)/7)) i;
      result := result || (summary || jsonb_build_object('mine',mine,
        'revision',r.revision,'turns',turns,'editor',app_private.rotation_editor(r.kind),
        'canRequest',exists(select from app_private.rotation_seats s join app_private.rotation_people() p using(member,account)
          where s.kind=r.kind and s.pos<>mine and p.manager),
        'requests',(select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'requester',q.requester,
          'partner',q.partner,'original',q.original,'proposed',q.proposed) order by q.created_at),'[]')
          from app_private.rotation_requests q where q.kind=r.kind and least(q.original,q.proposed)>=today
          and (viewer_manager or q.requester=mine)),
        'people',(select jsonb_agg(jsonb_build_object('id',s.member,'name',p.label,
          'manager',viewer_manager and p.manager) order by s.pos)
          from app_private.rotation_seats s left join app_private.rotation_people() p using(member,account)
          where s.kind=r.kind)));
    end if;
  end loop;
  return jsonb_build_object('today',today,'lists',result,'setup',setup);
end $$;
revoke all on function public.member_rotations(boolean) from public,anon,authenticated,service_role;
grant execute on function public.member_rotations(boolean) to authenticated;

create function public.save_rotation(p_kind text,p_revision integer,p_start date,p_members uuid[],p_consent boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
  today date := (now() at time zone 'America/Los_Angeles')::date;
  r app_private.rotations;
  n integer := cardinality(p_members);
  actor_scope text;
begin
  if p_kind is null or p_kind not in ('prayer','qt') or n is null or n not between 2 and 100
    or n<>(select count(distinct id) from unnest(p_members) id)
    or p_start is null or p_start not between today and today+365
    or (p_kind='prayer' and extract(isodow from p_start)<>7) then raise exception 'invalid list'; end if;
  if app_private.rotation_editor(p_kind) is not true then raise exception 'forbidden' using errcode='42501'; end if;
  select * into r from app_private.rotations where kind=p_kind for update;
  if app_private.rotation_editor(p_kind) is not true then raise exception 'forbidden' using errcode='42501'; end if;
  if coalesce(r.revision,0) is distinct from p_revision then raise exception 'stale'; end if;
  select scope into actor_scope from app_private.rotation_people() where account=auth.uid();
  if p_revision=0 then
    insert into app_private.rotations values(p_kind,p_start,1,n);
  else
    if p_consent is not true then raise exception 'consent required'; end if;
    if exists(select from app_private.rotation_requests where kind=p_kind and least(original,proposed)>=today)
      then raise exception 'pending'; end if;
    update app_private.rotations set starts=p_start,size=n,revision=revision+1 where kind=p_kind;
    delete from app_private.rotation_seats where kind=p_kind;
  end if;
  insert into app_private.rotation_seats(kind,pos,member,account)
    select p_kind,x.i,p.member,p.account from unnest(p_members) with ordinality x(id,i)
    join app_private.rotation_people() p on p.member=x.id and p.scope=actor_scope;
  if (select count(*) from app_private.rotation_seats where kind=p_kind)<>n then raise exception 'invalid participant'; end if;
  if not exists(select from app_private.rotation_seats s join app_private.rotation_people() p using(member,account)
    where s.kind=p_kind and p.manager) then raise exception 'manager required'; end if;
  insert into app_private.rotation_updates(kind,member,account,day)
    select kind,member,account,p_start+7*(pos-1) from app_private.rotation_seats where kind=p_kind;
  perform public.record_audit_log('rotation.save','rotations',null,null,null,'{}');
end $$;
revoke all on function public.save_rotation(text,integer,date,uuid[],boolean) from public,anon,authenticated,service_role;
grant execute on function public.save_rotation(text,integer,date,uuid[],boolean) to authenticated;

create function public.request_rotation_exchange(p_kind text,p_revision integer,p_mine date,p_other date,p_consent boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
  today date := (now() at time zone 'America/Los_Angeles')::date;
  r app_private.rotations;
  mine integer;
  other_pos integer;
begin
  if not exists(select from app_private.rotation_seats where kind=p_kind and account=auth.uid())
    then raise exception 'forbidden' using errcode='42501'; end if;
  select * into r from app_private.rotations where kind=p_kind for update;
  select s.pos into mine from app_private.rotation_seats s join app_private.rotation_people() p using(member,account)
    where s.kind=p_kind and s.account=auth.uid();
  if mine is null then raise exception 'forbidden' using errcode='42501'; end if;
  if r.revision is distinct from p_revision then raise exception 'stale'; end if;
  if p_consent is not true then raise exception 'consent required'; end if;
  other_pos := app_private.rotation_position(r,p_other);
  if app_private.rotation_position(r,p_mine) is distinct from mine or other_pos is null or mine=other_pos
    or p_mine not between today and today+364 or p_other not between today and today+364
    or not exists(select from app_private.rotation_seats s join app_private.rotation_people() p using(member,account)
      where s.kind=p_kind and s.pos=other_pos) then raise exception 'invalid turn'; end if;
  if not exists(select from app_private.rotation_seats s join app_private.rotation_people() p using(member,account)
    where s.kind=p_kind and s.pos<>mine and p.manager) then raise exception 'reviewer required'; end if;
  delete from app_private.rotation_requests where kind=p_kind and least(original,proposed)<today;
  if exists(select from app_private.rotation_requests where kind=p_kind and
      (requester=mine or original in (p_mine,p_other) or proposed in (p_mine,p_other))) then raise exception 'pending'; end if;
  insert into app_private.rotation_requests(kind,requester,partner,original,proposed)
    values(p_kind,mine,other_pos,p_mine,p_other);
  perform public.record_audit_log('rotation.request','rotation_requests',null,null,null,'{}');
end $$;
revoke all on function public.request_rotation_exchange(text,integer,date,date,boolean) from public,anon,authenticated,service_role;
grant execute on function public.request_rotation_exchange(text,integer,date,date,boolean) to authenticated;

create function public.review_rotation_exchange(p_kind text,p_revision integer,p_request uuid,p_decision text)
returns void language plpgsql security definer set search_path='' as $$
declare
  today date := (now() at time zone 'America/Los_Angeles')::date;
  r app_private.rotations;
  q app_private.rotation_requests;
  mine integer;
begin
  if p_decision is null or p_decision not in ('approve','decline','cancel') then raise exception 'invalid decision'; end if;
  if not exists(select from app_private.rotation_seats where kind=p_kind and account=auth.uid())
    then raise exception 'forbidden' using errcode='42501'; end if;
  select * into r from app_private.rotations where kind=p_kind for update;
  select s.pos into mine from app_private.rotation_seats s join app_private.rotation_people() p using(member,account)
    where s.kind=p_kind and s.account=auth.uid();
  select * into q from app_private.rotation_requests where kind=p_kind and id=p_request;
  if mine is null or (p_decision='cancel' and q.requester is distinct from mine)
    or (p_decision<>'cancel' and (q.requester=mine or not app_private.rotation_editor(p_kind)))
    then raise exception 'forbidden' using errcode='42501'; end if;
  if q.id is null or r.revision is distinct from p_revision or least(q.original,q.proposed)<today
    then raise exception 'stale'; end if;
  if p_decision='approve' then
    if app_private.rotation_position(r,q.original) is distinct from q.requester
      or app_private.rotation_position(r,q.proposed) is distinct from q.partner
      or (select count(*) from app_private.rotation_seats s join app_private.rotation_people() p using(member,account)
          where s.kind=p_kind and s.pos in (q.requester,q.partner))<>2 then raise exception 'stale'; end if;
    -- Keep the previous 52 QT handoffs accurate even after another approval.
    delete from app_private.rotation_exceptions where kind=p_kind and day<today-(case when p_kind='qt' then 364 else 0 end);
    insert into app_private.rotation_exceptions(kind,day,pos)
      values(p_kind,q.original,q.partner),(p_kind,q.proposed,q.requester)
      on conflict(kind,day) do update set pos=excluded.pos;
    update app_private.rotations set revision=revision+1 where kind=p_kind;
    insert into app_private.rotation_updates(kind,member,account,day)
      select kind,member,account,case when pos=q.requester then q.proposed else q.original end
      from app_private.rotation_seats where kind=p_kind and pos in (q.requester,q.partner);
  elsif p_decision='decline' then
    insert into app_private.rotation_updates(kind,member,account,day,declined)
      select kind,member,account,q.original,true from app_private.rotation_seats where kind=p_kind and pos=q.requester;
  end if;
  delete from app_private.rotation_requests where id=q.id;
  delete from app_private.rotation_updates where occurred_at<now()-interval '30 days';
  perform public.record_audit_log('rotation.'||p_decision,'rotation_requests',null,null,null,'{}');
end $$;
revoke all on function public.review_rotation_exchange(text,integer,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.review_rotation_exchange(text,integer,uuid,text) to authenticated;

create function app_private.rotation_notices(p_member uuid,p_account uuid,p_now timestamptz)
returns table(event_key text,kind text,at_time timestamptz,event_date date)
language sql stable set search_path='' as $$
  with local as (select (p_now at time zone 'America/Los_Angeles')::date as today),
  mine as materialized (
    select s.kind,s.pos,p.manager from app_private.rotation_seats s join app_private.rotation_people() p using(member,account)
      where s.member=p_member and s.account=p_account
  )
  select 'turnRequest:'||q.id,case when q.kind='prayer' then 'prayerTurnRequest' else 'qtTurnRequest' end,
    q.created_at,q.original from app_private.rotation_requests q join mine s using(kind) cross join local
    where s.manager and s.pos<>q.requester and least(q.original,q.proposed)>=today
  union all
  select 'turn:'||u.event_id,case
    when u.declined then case when u.kind='prayer' then 'prayerTurnDeclined' else 'qtTurnDeclined' end
    when u.kind='prayer' then 'prayerTurnChanged' else 'qtTurnChanged' end,
    u.occurred_at,u.day from app_private.rotation_updates u join mine using(kind)
    where u.member=p_member and u.account=p_account and u.occurred_at between p_now-interval '30 days' and p_now
  union all
  select 'tomorrow:'||r.kind||':'||(today+1),case when r.kind='prayer' then 'prayerTurn' else 'qtTurn' end,
    (today+time '09:00') at time zone 'America/Los_Angeles',today+1
  from local cross join app_private.rotations r join mine s using(kind)
  where p_now >= ((today+time '09:00') at time zone 'America/Los_Angeles')
    and app_private.rotation_position(r,today+1)=s.pos
$$;
revoke all on function app_private.rotation_notices(uuid,uuid,timestamptz) from public,anon,authenticated,service_role;

create or replace function public.member_inbox_v2(p_read text[] default '{}', p_muted text[] default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  account uuid := auth.uid();
  actor uuid;
  actor_role public.member_role;
  actor_group uuid;
  full_name text;
  teams jsonb;
  capabilities text[];
  manager boolean;
  can_edit boolean;
  can_prepare boolean;
  can_import boolean;
  operations boolean;
  group_lead boolean;
  welcome boolean;
  seattle date := (now() at time zone 'America/Los_Angeles')::date;
  week_day date := seattle + (7-extract(isodow from seattle)::int);
  extra_topics text[] := array['group','family','worship','system'];
  available text[];
  muted_extra text[];
  base jsonb;
  items jsonb;
begin
  if p_muted is not null and (cardinality(p_muted)>9 or
     not (p_muted <@ (array['bulletin','prayer','duty','access','admin'] || extra_topics))) then
    raise exception 'invalid topics';
  end if;
  -- 106 validates registration, including deleted accounts, before any reads or writes.
  base := public.member_inbox(p_read,case when p_muted is not null then
    array(select k from unnest(p_muted) k where not k=any(extra_topics)) end);
  select m.id,m.role,m.group_id,btrim(m.name),
    coalesce(m.custom_fields->'ministries','[]'::jsonb) ||
    jsonb_build_array(m.custom_fields->>'ministry_1',m.custom_fields->>'ministry_2')
    into strict actor,actor_role,actor_group,full_name,teams
    from public.members m where m.auth_user_id=account and m.status in ('active','care');

  capabilities := public.my_individual_permissions();
  manager := actor_role in ('owner','admin');
  can_edit := manager or 'ministryLead'=any(capabilities);
  can_prepare := can_edit or actor_role='leader' or capabilities && array['sermons','bulletin','publish','sheetSync'];
  can_import := can_edit and (manager or 'sheetSync'=any(capabilities));
  operations := manager or capabilities && array['bulletin','publish','sheetSync']
    or teams ?| array['예배운영팀','예배 진행팀'];
  welcome := manager or actor_role='welcome' or 'newFamily'=any(capabilities);
  group_lead := (actor_role='assistant' and actor_group is not null) or
    (actor_role in ('owner','admin','leader','staff') and exists(select from public.groups where leader_member_id=actor));
  available := array_remove(array[case when group_lead then 'group' end, case when welcome then 'family' end,
    case when can_prepare then 'worship' end,case when actor_role='owner' then 'system' end],null);
  if p_muted is not null then
    update app_private.inbox_preferences set ministry_muted=array(select k from unnest(p_muted) k where k=any(extra_topics))
      where account_id=account and member_id=actor;
  end if;
  select ministry_muted into muted_extra from app_private.inbox_preferences where account_id=account and member_id=actor;
  muted_extra := coalesce(muted_extra,'{}');

  with assignments as materialized (
    select step,state,updated_at,basis,
      case when btrim(assignee)='' then null else
        regexp_replace(btrim(assignee),'[[:space:]]+(형제|자매|목사|장로|집사|간사|순장|팀장)님?$','')=full_name
        and full_name not in ('','미정','다 함께','다같이','사회자')
        and not exists(select from public.members where status in ('active','care') and id<>actor and btrim(name)=full_name)
      end as mine
    from app_private.worship_tasks where can_prepare and sunday=week_day
  ), materials as materialized (
    select snapshot,checked_at from app_private.worship_materials
    where can_prepare and sunday=week_day
  ), confirmed as (
    select a.updated_at from assignments a cross join materials m where a.step='ads'
      and a.state='done' and a.basis=m.snapshot->>'digest' and not (m.snapshot ?| array['sheetError','sheetPending'])
  ), events(topic,kind,event_key,at_time,event_date) as (
    select 'duty',n.kind,n.event_key,n.at_time,n.event_date
    from app_private.rotation_notices(actor,account,now()) n
    where not ((base->'muted') ? 'duty')
    union all
    select 'group','groupArrival','group:'||a.id,a.occurred_at,null::date
    from app_private.inbox_arrivals a join public.groups g on g.id=a.group_id
    join public.members m on m.id=a.member_id and m.group_id=a.group_id
    where group_lead and m.id<>actor and m.status in ('active','care','new')
      and m.custom_fields->>'test_account' is distinct from 'true' and m.name<>'알 수 없음'
      and coalesce(btrim(m.email),'') not ilike '%@merged.local' and g.name not like '%공동체 리더%'
      and ((actor_role='assistant' and actor_group=a.group_id) or (actor_role<>'assistant' and g.leader_member_id=actor))
    union all
    select 'family','familyArrival','family:'||a.id,a.occurred_at,null
    from app_private.inbox_arrivals a join public.new_family_applicants f on f.id=a.applicant_id
    where welcome and f.status='new' and f.converted_member_id is null
    union all
    select 'worship','sermonReady','sermon:'||week_day,max(s.updated_at),week_day
    from public.sermon_materials s where can_prepare and s.state='ready' and s.data->>'date'=week_day::text
      and (operations or exists(select from assignments where mine and step in ('sermonSlides','bulletin')))
    having count(*)>0
    union all
    select 'worship','musicNeeded','music:'||week_day,m.checked_at,week_day from materials m
    left join assignments t on t.step='music'
    where not (m.snapshot ?| array['docsError','tab']) and t.state is distinct from 'done'
      and coalesce(t.mine,teams ? '찬양팀')
    union all
    select 'worship','adsReady','ads:'||week_day,c.updated_at,week_day from confirmed c
    where (operations or exists(select from assignments where mine and step in ('adSlides','bulletin','script')))
      and not exists(select from assignments where step='script' and mine and state<>'done' and can_import)
    union all
    select 'worship','scriptReady','script:'||week_day,greatest(c.updated_at,t.updated_at),week_day
    from confirmed c join assignments t on t.step='script' and t.mine
    where can_import and t.state<>'done'
    union all
    select 'system','sourceError','source:'||week_day,m.checked_at,week_day from materials m
    where actor_role='owner' and m.snapshot ?| array['docsError','driveError','sheetError']
    union all
    select 'system','prayerFailed','prayerFail:'||seattle,max(updated_at),null
    from public.prayer_generation_requests where actor_role='owner' and status='failed'
      and updated_at >= (seattle::timestamp at time zone 'America/Los_Angeles') having count(*)>0
    union all
    select 'system','bulletinFailed','bulletinFail:'||seattle,max(updated_at),null
    from public.bulletin_generation_runs where actor_role='owner' and state='failed'
      and updated_at >= (seattle::timestamp at time zone 'America/Los_Angeles') having count(*)>0
    union all
    select 'system','prayerUsage','usage:'||to_char(seattle,'YYYY-MM'),max(u.created_at),null
    from public.prayer_api_usage u join public.prayer_generation_requests r on r.id=u.request_id
    where actor_role='owner' and r.created_at>=now()-interval '30 days' having sum(u.estimated_usd)>=5
  ), visible as materialized (
    select * from events where at_time>now()-interval '30 days' and (topic='duty' or topic=any(available)) and not topic=any(muted_extra)
  ), marked as (
    insert into app_private.inbox_reads(account_id,member_id,event_key,occurred_at)
      select account,actor,event_key,at_time from visible where event_key=any(p_read)
      on conflict do nothing returning event_key
  ), combined as (
    select item from jsonb_array_elements(base->'items') item
    union all
    select jsonb_build_object('id',v.event_key,'kind',v.kind,'at',v.at_time,'date',v.event_date,
      'important',false,'prayerId',null,'read',r.event_key is not null or k.event_key is not null)
    from visible v left join app_private.inbox_reads r
      on r.account_id=account and r.member_id=actor and r.event_key=v.event_key
    left join marked k on k.event_key=v.event_key
  )
  select coalesce(jsonb_agg(item order by (item->>'at')::timestamptz desc,item->>'id'),'[]'::jsonb)
    into items from combined;
  return base || jsonb_build_object('items',items,'available',available,'muted',(base->'muted')||to_jsonb(muted_extra));
end $$;
revoke all on function public.member_inbox_v2(text[],text[]) from public,anon,authenticated,service_role;
grant execute on function public.member_inbox_v2(text[],text[]) to authenticated;

create or replace function public.web_push_claim() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  batch jsonb;
begin
  if not exists(select from app_private.push_devices) then return '[]'; end if;
  delete from app_private.push_devices d where not exists (
    select from auth.sessions s join public.members m on m.auth_user_id=s.user_id
    where s.id=d.session_id and s.user_id=d.account_id and (s.not_after is null or s.not_after>now())
      and m.id=d.member_id and m.status in ('active','care')
      and not exists(select from public.deleted_auth_users where auth_user_id=d.account_id)
  );
  delete from app_private.push_deliveries where created_at<now()-interval '1 day';
  with devices as materialized (
    select d.*,m.role,m.group_id,m.custom_fields,coalesce(p.muted,'{}') muted
    from app_private.push_devices d
    join public.members m on m.id=d.member_id and m.auth_user_id=d.account_id and m.status in ('active','care')
    left join app_private.inbox_preferences p using(account_id,member_id)
  ), candidates as materialized (
    select d.id device_id,e.* from devices d cross join lateral (
      select i.id::text event_key,i.kind,i.occurred_at at_time,
        case when i.member_id is null then i.kind else 'duty' end topic
      from app_private.inbox_events i
      where (i.account_id is null or (i.member_id=d.member_id and i.account_id=d.account_id))
        and ((i.kind in ('bulletin','worshipDuty') and exists (
          select from public.bulletin b where b.edition_id=i.source_id and b.published
            and b.event_date=(select max(event_date) from public.bulletin where published)))
          or (i.kind in ('prayer','prayerDuty') and exists (select from public.prayer_meetings p where p.id=i.source_id)))
      union all
      select n.event_key,n.kind,n.at_time,'duty' from app_private.rotation_notices(d.member_id,d.account_id,now()) n
      union all
      select 'group:'||g.id,'group',g.opened_at,'group'
      from app_private.gatherings g join public.groups t on t.id=g.group_id
      join public.attendance_events a on a.id=g.event_id and a.title='순모임'
      where d.groups and g.group_id=d.group_id and t.name not like '%공동체 리더%'
        and not (d.custom_fields @> '{"test_account":true}')
        and not g.cancelled and least(g.closes_at,g.expires_at)>now()
        and not exists(select from app_private.self_checkins c where c.session_id=g.id
          and c.account=d.account_id and c.member=d.member_id and (c.confirmed_at is not null or c.revoked_at is not null))
      union all
      select 'music:'||w.sunday||':'||extract(epoch from w.push_confirmed_at),'music',w.push_confirmed_at,'music'
      from app_private.worship_music_plans w where d.music and w.ready and exists (
        select from app_private.worship_team_assignments where member_id=d.member_id and team='music')
      union all
      select 'request:'||r.id,'request',r.created_at,'admin' from public.permission_requests r
        where d.role in ('admin','owner') and r.member_id<>d.member_id and r.status='pending'
          and (d.role='owner' or (r.previous_role<>'owner' and r.requested_role<>'owner'))
      union all
      select 'grant:'||i.id,'request',i.created_at,'admin' from public.individual_permissions i
        join public.members m on m.id=i.member_id and m.auth_user_id=i.account_id
        where d.role in ('admin','owner') and i.member_id<>d.member_id and i.status='pending'
          and (d.role='owner' or m.role<>'owner')
      union all
      select 'link:'||l.id,'link',l.created_at,'admin' from public.member_link_requests l
        join public.members m on m.id=l.requester_member_id
        where d.role in ('admin','owner') and l.status='pending' and m.status='new' and m.name<>'알 수 없음'
    ) e
    left join app_private.push_deliveries prev on prev.device_id=d.id and prev.event_key=e.event_key
    where e.at_time>d.created_at and e.at_time between now()-interval '2 hours' and now()
      and not (e.topic=any(d.muted))
      and not exists(select from app_private.inbox_reads r where r.member_id=d.member_id
        and r.account_id=d.account_id and r.event_key=e.event_key)
      and (prev.claim is null or (not prev.finished and prev.leased_until<=now() and prev.attempts<3))
    order by e.at_time,d.id,e.event_key limit 100
  ), claimed as (
    insert into app_private.push_deliveries as q(device_id,event_key)
    select device_id,event_key from candidates
    on conflict(device_id,event_key) do update set claim=excluded.claim,
      leased_until=excluded.leased_until,attempts=q.attempts+1
    where not q.finished and q.leased_until<=now() and q.attempts<3
    returning device_id,event_key,claim
  )
  select coalesce(jsonb_agg(jsonb_build_object('claim',c.claim,'locale',d.locale,'kind',e.kind,
    'tag',md5(c.device_id::text||c.event_key),'endpoint',d.endpoint,'keys',d.keys)),'[]')
    into batch from claimed c join candidates e using(device_id,event_key) join devices d on d.id=c.device_id;
  return batch;
end $$;
revoke all on function public.web_push_claim() from public,anon,authenticated,service_role;
grant execute on function public.web_push_claim() to service_role;

-- 158_rotation_roster_only.sql
-- A name-only turn belongs to a member, never to a login. Access, swaps and
-- notifications continue to use rotation_people and the saved account match.
alter table app_private.rotation_seats alter column account drop not null;

create function app_private.rotation_roster_people()
returns table(member uuid,account uuid,label text,manager boolean,scope text)
language sql stable set search_path='' as $$
  select * from app_private.rotation_people()
  union all
  select m.id,null::uuid,m.name::text,false,
    case when to_regclass('role_lab_sync.applied') is null then 'app'
      else m.custom_fields->>'role_lab_run' end
  from public.members m
  where m.auth_user_id is null and m.status in ('active','care')
    and exists(select from app_private.space_policy where enabled)
    and (to_regclass('role_lab_sync.applied') is null or
      (m.custom_fields->>'role_lab'='true' and nullif(m.custom_fields->>'role_lab_run','') is not null))
$$;
revoke all on function app_private.rotation_roster_people() from public,anon,authenticated,service_role;

create or replace function public.rotation_candidates(p_kind text,p_query text) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if p_kind is null or p_kind not in ('prayer','qt') or app_private.rotation_editor(p_kind) is not true
    or coalesce(length(btrim(p_query)),0) not between 2 and 60 then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return (select coalesce(jsonb_agg(row_to_json(t)),'[]') from (
    select p.member as id,p.label as name,p.manager,p.account is null as "rosterOnly",g.name as "group"
    from app_private.rotation_roster_people() p join public.members m on m.id=p.member
    left join public.groups g on g.id=m.group_id
    where p.scope=(select scope from app_private.rotation_people() where account=auth.uid())
      and strpos(lower(p.label),lower(btrim(p_query)))>0
    order by p.label,p.member limit 15
  ) t);
end $$;
revoke all on function public.rotation_candidates(text,text) from public,anon,authenticated,service_role;
grant execute on function public.rotation_candidates(text,text) to authenticated;

create or replace function public.member_rotations(p_summary boolean default false) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  today date := (now() at time zone 'America/Los_Angeles')::date;
  actor uuid;
  viewer_manager boolean;
  r app_private.rotations;
  start_day date;
  focus_day date;
  summary jsonb;
  mine integer;
  turns jsonb;
  next_day date;
  result jsonb := '[]';
  setup jsonb := '[]';
begin
  select p.member,p.manager into actor,viewer_manager from app_private.rotation_people() p where p.account=auth.uid();
  if actor is null then raise exception 'forbidden' using errcode='42501'; end if;
  if viewer_manager and not p_summary then
    select coalesce(jsonb_agg(k),'[]') into setup from unnest(array['prayer','qt']) k
      where not exists(select from app_private.rotations a where a.kind=k);
  end if;
  for r in select a.* from app_private.rotations a join app_private.rotation_seats s using(kind)
    where s.member=actor and s.account=auth.uid() order by a.kind
  loop
    select pos into mine from app_private.rotation_seats where kind=r.kind and member=actor;
    start_day := r.starts+7*greatest(0,(today-r.starts+6)/7);
    -- Exchanges are bounded to a year. One additional cycle guarantees a next turn.
    select min(d) into next_day from (
      select start_day+7*i d from generate_series(0,52+r.size) i
      where app_private.rotation_position(r,start_day+7*i)=mine order by i limit 1
    ) days;
    -- Prayer changes after Sunday. A QT turn runs through the day before the next handoff.
    focus_day := case when r.kind='qt' and start_day>today and start_day>r.starts
      then start_day-7 else start_day end;
    select jsonb_build_object('kind',r.kind,'next',next_day,
      'upcoming',focus_day>today+(case when r.kind='prayer' then 6 else 0 end),
      'pair',jsonb_agg(jsonb_build_object('day',focus_day+7*i,'name',p.label) order by i))
      into summary
    from generate_series(0,1) i
    join app_private.rotation_seats s on s.kind=r.kind and s.pos=app_private.rotation_position(r,focus_day+7*i)
    left join app_private.rotation_roster_people() p on p.member=s.member and (s.account is null or p.account=s.account);
    if p_summary then
      result := result || summary;
    else
      select jsonb_agg(jsonb_build_object('day',start_day+7*i,'pos',
        app_private.rotation_position(r,start_day+7*i)) order by i) into turns
      from generate_series(case when r.kind='qt' then -least(52,(start_day-r.starts)/7) else 0 end,
        greatest(52,r.size,(next_day-start_day)/7)) i;
      result := result || (summary || jsonb_build_object('mine',mine,
        'revision',r.revision,'turns',turns,'editor',app_private.rotation_editor(r.kind),
        'canRequest',exists(select from app_private.rotation_seats s join app_private.rotation_people() p using(member,account)
          where s.kind=r.kind and s.pos<>mine and p.manager),
        'requests',(select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'requester',q.requester,
          'partner',q.partner,'original',q.original,'proposed',q.proposed) order by q.created_at),'[]')
          from app_private.rotation_requests q where q.kind=r.kind and least(q.original,q.proposed)>=today
          and (viewer_manager or q.requester=mine)),
        'people',(select jsonb_agg(jsonb_build_object('id',s.member,'name',p.label,
          'rosterOnly',s.account is null,'manager',s.account is not null and viewer_manager and p.manager) order by s.pos)
          from app_private.rotation_seats s left join app_private.rotation_roster_people() p on p.member=s.member and (s.account is null or p.account=s.account)
          where s.kind=r.kind)));
    end if;
  end loop;
  return jsonb_build_object('today',today,'lists',result,'setup',setup);
end $$;
revoke all on function public.member_rotations(boolean) from public,anon,authenticated,service_role;
grant execute on function public.member_rotations(boolean) to authenticated;

create or replace function public.save_rotation(p_kind text,p_revision integer,p_start date,p_members uuid[],p_consent boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
  today date := (now() at time zone 'America/Los_Angeles')::date;
  r app_private.rotations;
  n integer := cardinality(p_members);
  actor_scope text;
begin
  if p_kind is null or p_kind not in ('prayer','qt') or n is null or n not between 2 and 100
    or n<>(select count(distinct id) from unnest(p_members) id)
    or p_start is null or p_start not between today-(case when p_kind='qt' and p_revision=0 then 6 else 0 end) and today+365
    or (p_kind='prayer' and extract(isodow from p_start)<>7) then raise exception 'invalid list'; end if;
  if app_private.rotation_editor(p_kind) is not true then raise exception 'forbidden' using errcode='42501'; end if;
  select * into r from app_private.rotations where kind=p_kind for update;
  if app_private.rotation_editor(p_kind) is not true then raise exception 'forbidden' using errcode='42501'; end if;
  if coalesce(r.revision,0) is distinct from p_revision then raise exception 'stale'; end if;
  select scope into actor_scope from app_private.rotation_people() where account=auth.uid();
  if p_revision=0 then
    insert into app_private.rotations values(p_kind,p_start,1,n);
  else
    if p_consent is not true then raise exception 'consent required'; end if;
    if exists(select from app_private.rotation_requests where kind=p_kind and least(original,proposed)>=today)
      then raise exception 'pending'; end if;
    update app_private.rotations set starts=p_start,size=n,revision=revision+1 where kind=p_kind;
    delete from app_private.rotation_seats where kind=p_kind;
  end if;
  insert into app_private.rotation_seats(kind,pos,member,account)
    select p_kind,x.i,p.member,p.account from unnest(p_members) with ordinality x(id,i)
    join app_private.rotation_roster_people() p on p.member=x.id and p.scope=actor_scope;
  if (select count(*) from app_private.rotation_seats where kind=p_kind)<>n then raise exception 'invalid participant'; end if;
  if not exists(select from app_private.rotation_seats s join app_private.rotation_people() p using(member,account)
    where s.kind=p_kind and p.manager) then raise exception 'manager required'; end if;
  insert into app_private.rotation_updates(kind,member,account,day)
    select kind,member,account,p_start+7*(pos-1) from app_private.rotation_seats where kind=p_kind and account is not null;
  perform public.record_audit_log('rotation.save','rotations',null,null,null,'{}');
end $$;
revoke all on function public.save_rotation(text,integer,date,uuid[],boolean) from public,anon,authenticated,service_role;
grant execute on function public.save_rotation(text,integer,date,uuid[],boolean) to authenticated;

-- 159_worship_draft_ai.sql
-- Allow only an explicit, quota-limited AI request for the current saved draft.
-- Existing confirmed-only claim and all publication/roster permissions stay unchanged.
create function public.claim_worship_draft_edit(p_day date,p_source text,p_revision integer)
returns void language plpgsql security definer set search_path='' as $$
declare
  board jsonb;
  today date := (now() at time zone 'America/Los_Angeles')::date;
  edition app_private.announcement_weeks;
begin
  if auth.uid() is null or p_day is null or p_day not between today and today+6
    or extract(isodow from p_day)<>7 or p_source is null
    or p_revision is null or p_revision<0 then
    raise exception 'forbidden' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('worship-edit:'||auth.uid()::text,0));
  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  board:=public.worship_week(p_day);
  if board->>'editor' is distinct from 'true' or board->>'canImport' is distinct from 'true'
    or board#>>'{basis,script}' is null or board#>>'{materials,sheetPending}'='true'
    or p_source is distinct from ('draft:'||coalesce(board->>'sourceRevision','0')||':'||(board#>>'{basis,script}'))
    or coalesce(board#>>'{tasks,script,revision}','0') is distinct from p_revision::text
    or board->>'advertisementsConfirmed'='true' then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if board#>>'{materials,managedAds}'='true' then
    -- A pending managed edition has no approved digest; a revision must exist.
    select * into edition from app_private.announcement_weeks where sunday=p_day;
    if not found or edition.digest is not null or edition.revision<1
      or coalesce(board->>'sourceRevision','0')='0'
      or ('read'=any(app_private.announcement_permissions(app_private.worship_assignment_actor()))) is not true then
      raise exception 'forbidden' using errcode='42501';
    end if;
  elsif board#>>'{materials,digest}' is null or board#>>'{materials,sheetError}'='true'
      or (board#>>'{tasks,ads,state}'='done' and board#>>'{tasks,ads,basis}'=board#>>'{materials,digest}') then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if (select count(*) from public.audit_logs where action='worship.ai.request'
    and actor_auth_user_id=auth.uid() and created_at>now()-interval '1 hour')>=12 then
    raise exception 'rate_limit';
  end if;
  perform public.record_audit_log('worship.ai.request','worship_tasks',null,null,null,
    jsonb_build_object('sunday',p_day,'stage','draft'));
end $$;
revoke all on function public.claim_worship_draft_edit(date,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.claim_worship_draft_edit(date,text,integer) to authenticated;

-- 160_bible_story_avatars.sql
create or replace function app_private.is_member_avatar_preset(p_preset text)
returns boolean language sql immutable set search_path = '' as $$
  select base_preset in (
    'default', 'cross', 'church', 'bible', 'fish', 'wheat', 'grapes',
    'heart', 'prayer', 'flame', 'sunrise', 'rainbow', 'anchor', 'crown',
    'star', 'gift', 'praise', 'shield', 'footsteps', 'lamp', 'sprout',
    'bible-noah', 'bible-moses', 'bible-david', 'bible-daniel', 'bible-esther',
    'bible-ruth', 'bible-jonah', 'bible-peter', 'bible-mary', 'bible-joseph',
    'bible-lamb', 'bible-dove', 'bible-lion', 'bible-fish', 'bible-ark',
    'bible-bible', 'bible-lamp', 'bible-crown', 'bible-cross', 'bible-anchor',
    'bible-shepherd', 'bible-abraham', 'bible-miriam', 'bible-samuel', 'bible-joshua',
    'bible-deborah', 'bible-hannah', 'bible-elijah', 'bible-lydia', 'bible-paul',
    'bible-nativity', 'bible-redsea', 'bible-burningbush', 'bible-ladder', 'bible-loaves',
    'bible-zacchaeus', 'bible-water', 'bible-homecoming', 'bible-tomb', 'bible-covenant',
    'newave-vocal', 'newave-guitar', 'newave-keys', 'newave-drums', 'newave-violin',
    'newave-prayer', 'newave-scripture', 'newave-message', 'newave-worship', 'newave-sound',
    'newave-welcome', 'newave-camera', 'newave-journal', 'newave-coffee', 'newave-bread',
    'newave-seedling', 'newave-heart', 'newave-cross', 'newave-flowers', 'newave-lantern',
    'creation-corgi', 'creation-cat', 'creation-rabbit', 'creation-fox', 'creation-bear',
    'creation-penguin', 'creation-otter', 'creation-owl', 'creation-deer', 'creation-turtle',
    'creation-sunflower', 'creation-maple', 'creation-cactus', 'creation-mushroom', 'creation-mountain',
    'creation-wave', 'creation-moon', 'creation-cloud', 'creation-snowflake', 'creation-blossom',
    'everyday-paint', 'everyday-headphones', 'everyday-soccer', 'everyday-basketball', 'everyday-bicycle',
    'everyday-backpack', 'everyday-telescope', 'everyday-film', 'everyday-chess', 'everyday-origami',
    'everyday-teapot', 'everyday-strawberry', 'everyday-bento', 'everyday-donut', 'everyday-icecream',
    'everyday-clock', 'everyday-umbrella', 'everyday-puzzle', 'everyday-letter', 'everyday-popcorn'
  ) and p_preset in (base_preset, base_preset || ':thin', base_preset || ':bold', base_preset || ':double')
  from (select split_part(p_preset, ':', 1) as base_preset) as avatar;
$$;
revoke all on function app_private.is_member_avatar_preset(text) from public, anon, authenticated, service_role;

-- 161_member_profile_card.sql
-- Return one small public-to-members projection, never a list or arbitrary custom fields.
create function public.member_profile_card(p_id uuid default null, p_name text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  if auth.uid() is null or public.is_registered_member() is not true
    or exists (select 1 from public.deleted_auth_users where auth_user_id = auth.uid()) then
    raise exception 'profile_card_forbidden' using errcode = '42501';
  end if;
  if (p_id is null) = (p_name is null) or length(btrim(p_name)) not between 1 and 100 then
    return null;
  end if;

  -- Some existing screens have names only. Never use the first of two namesakes.
  with candidates as (
    select m.id, m.name, m.group_id, m.custom_fields as fields, m.auth_user_id
    from public.members m
    where m.status in ('active', 'care') and coalesce(m.email, '') not ilike '%@merged.local'
      and (m.id = p_id or (p_id is null and m.name = btrim(p_name)))
    limit 2
  )
  select jsonb_build_object(
    'name', c.name, 'group', g.name,
    'avatar', jsonb_build_object('kind', 'preset', 'preset',
      case when c.fields->'profile_avatar'->>'kind' = 'preset'
        and app_private.is_member_avatar_preset(c.fields->'profile_avatar'->>'preset')
      then c.fields->'profile_avatar'->>'preset' else 'default' end),
    'ministries', coalesce((
      select jsonb_agg(value order by ordinal)
      from jsonb_array_elements(
        (case when jsonb_typeof(c.fields->'ministries') = 'array' then c.fields->'ministries'
          else jsonb_build_array(c.fields->'ministries') end)
        || jsonb_build_array(c.fields->'ministry_1', c.fields->'ministry_2')
      ) with ordinality as ministry(value, ordinal)
      where jsonb_typeof(value) = 'string' and length(value #>> '{}') between 1 and 80
    ), '[]'::jsonb),
    'message', n.message
  ) into result
  from candidates c
    left join public.groups g on g.id = c.group_id
    left join public.member_status_messages n on n.member_id = c.id
  where (select count(*) from candidates) = 1
    and not (coalesce(c.fields, '{}'::jsonb) @> '{"test_account":true}')
    and not exists (select 1 from public.deleted_auth_users d where d.auth_user_id = c.auth_user_id);
  return result;
end;
$$;
revoke all on function public.member_profile_card(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.member_profile_card(uuid,text) to authenticated;

-- 162_worship_music_editors.sql
-- A short lease, never a lock. Only the signed-in editor can announce themselves.
create table app_private.worship_music_editors (
  sunday date not null,
  member_id uuid not null references public.members(id) on delete cascade,
  session_id uuid not null,
  expires_at timestamptz not null,
  primary key (sunday,member_id)
);
alter table app_private.worship_music_editors enable row level security;
revoke all on app_private.worship_music_editors from public,anon,authenticated,service_role;

create function public.worship_music_editors(p_day date,p_session uuid,p_active boolean)
returns text[] language plpgsql security definer set search_path='' as $$
declare actor uuid := (app_private.worship_music_actor()).id;
begin
  if actor is null then raise exception 'forbidden' using errcode='42501'; end if;
  if p_session is null or p_active is null or app_private.bulletin_worship_sync_open(p_day) is not true
    then raise exception 'week_read_only'; end if;

  delete from app_private.worship_music_editors where expires_at<=now();
  if not p_active then
    delete from app_private.worship_music_editors
      where sunday=p_day and member_id=actor and session_id=p_session;
    return '{}'::text[];
  end if;
  insert into app_private.worship_music_editors(sunday,member_id,session_id,expires_at)
    values(p_day,actor,p_session,now()+interval '60 seconds')
    on conflict(sunday,member_id) do update
      set session_id=excluded.session_id,expires_at=excluded.expires_at;
  return array(
    select m.name from app_private.worship_music_editors e
    join public.members m on m.id=e.member_id
    where e.sunday=p_day and e.member_id<>actor and e.expires_at>now()
      and m.status in ('active','care') and m.auth_user_id is not null
      and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
      and (m.role in ('owner','admin')
        or exists(select from app_private.worship_team_assignments a where a.member_id=m.id and a.team='music')
        or exists(select from public.individual_permissions p
          where p.member_id=m.id and p.account_id=m.auth_user_id and p.capability='ministryLead'
            and p.status='granted' and (p.expires_on is null or p.expires_on>=(now() at time zone 'America/Los_Angeles')::date)))
    order by m.name,m.id
  );
end $$;
revoke all on function public.worship_music_editors(date,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.worship_music_editors(date,uuid,boolean) to authenticated;

-- 163_worship_song_segue.sql
-- A segue belongs to the boundary after a song, never to the last song.
create or replace function public.save_worship_music_plan(p_day date,p_version integer,p_ready boolean,p_songs jsonb,p_memo text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid;
  current_plan jsonb;
  song jsonb;
  field text;
  song_link text;
  lyric jsonb;
  lyric_label text;
  lyric_labels text[];
  next_version integer;
begin
  actor:=(app_private.worship_music_actor()).id;
  if actor is null then raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 or p_version is null or p_version<0 or p_ready is null or p_memo is null
    or length(p_memo)>1000 or jsonb_typeof(p_songs) is distinct from 'array'
    or octet_length(p_songs::text)>512000 then raise exception 'invalid_input'; end if;
  if jsonb_array_length(p_songs)>20 or (p_ready and jsonb_array_length(p_songs)=0)
    then raise exception 'invalid_input'; end if;
  if (p_songs -> -1) ? 'segue' then raise exception 'invalid_input'; end if;
  for song in select value from jsonb_array_elements(p_songs) loop
    if jsonb_typeof(song) is distinct from 'object' then raise exception 'invalid_input'; end if;
    if exists(select from jsonb_object_keys(song) k where k not in ('title','key','flow','scoreUrl','referenceUrl','partLyrics','segue'))
      then raise exception 'invalid_input'; end if;
    foreach field in array array['title','key','flow','scoreUrl','referenceUrl'] loop
      if jsonb_typeof(song->field) is distinct from 'string' then raise exception 'invalid_input'; end if;
    end loop;
    if length(btrim(song->>'title')) not between 1 and 120 or length(song->>'key')>12
      or length(song->>'flow')>300 then raise exception 'invalid_input'; end if;
    foreach song_link in array array[song->>'scoreUrl',song->>'referenceUrl'] loop
      if song_link<>'' and (length(song_link)>2000 or song_link ~ '[[:space:][:cntrl:]]' or strpos(song_link,chr(92))>0
        or song_link !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*([/?#].*)?$')
        then raise exception 'invalid_input'; end if;
    end loop;
    if song ? 'segue' and song->'segue' <> 'true'::jsonb then raise exception 'invalid_input'; end if;
    if song ? 'partLyrics' then
      if jsonb_typeof(song->'partLyrics') is distinct from 'array' then raise exception 'invalid_input'; end if;
      if jsonb_array_length(song->'partLyrics')>48 then raise exception 'invalid_input'; end if;
      lyric_labels:='{}'::text[];
      for lyric in select value from jsonb_array_elements(song->'partLyrics') loop
        if jsonb_typeof(lyric->'label') is distinct from 'string' or jsonb_typeof(lyric->'text') is distinct from 'string'
          or lyric is distinct from jsonb_build_object('label',lyric->'label','text',lyric->'text')
          then raise exception 'invalid_input'; end if;
        lyric_label:=lyric->>'label';
        if length(lyric_label) not between 1 and 300 or lyric_label<>btrim(lyric_label)
          or strpos(lyric_label,'→')>0 or strpos(lyric_label,'->')>0
          or strpos(lyric_label,chr(10))>0 or strpos(lyric_label,chr(13))>0
          or lyric_label=any(lyric_labels) or length(lyric->>'text')>2000
          then raise exception 'invalid_input'; end if;
        lyric_labels:=array_append(lyric_labels,lyric_label);
      end loop;
    end if;
  end loop;

  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  -- Assignment changes lock the same member row. Recheck after acquiring it.
  perform 1 from public.members where id=actor for share;
  if (app_private.worship_music_actor()).id is distinct from actor then raise exception 'forbidden' using errcode='42501'; end if;
  current_plan:=app_private.worship_music_view(p_day);
  if current_plan->>'editable' <> 'true' then raise exception 'week_read_only'; end if;
  if p_version<>(current_plan->>'version')::integer then raise exception 'changed' using errcode='40001'; end if;
  if p_version>0 and (current_plan->>'ready')::boolean=p_ready and current_plan->'songs'=p_songs
    and current_plan->>'memo'=btrim(p_memo) then return current_plan; end if;
  next_version:=p_version+1;

  insert into app_private.worship_music_plans(sunday,revision,ready,songs,memo)
  values(p_day,next_version,p_ready,p_songs,btrim(p_memo))
  on conflict(sunday) do update set revision=excluded.revision,ready=excluded.ready,songs=excluded.songs,memo=excluded.memo;

  insert into app_private.worship_tasks(sunday,step,state,assignee,note,basis,updated_by)
  values(p_day,'music',case when p_ready then 'done' else 'working' end,'','','native-music:'||next_version,actor)
  on conflict(sunday,step) do update set state=excluded.state,basis=excluded.basis,updated_by=excluded.updated_by,
    revision=app_private.worship_tasks.revision+1,updated_at=now();

  perform public.record_audit_log('worship.music.save','worship_music_plans',null,null,null,
    jsonb_build_object('sunday',p_day,'revision',next_version,'ready',p_ready,'songCount',jsonb_array_length(p_songs)));
  return app_private.worship_music_view(p_day);
end $$;
revoke all on function public.save_worship_music_plan(date,integer,boolean,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.save_worship_music_plan(date,integer,boolean,jsonb,text) to authenticated;

-- 164_worship_task_access.sql
create or replace function app_private.worship_week_for_viewer(p_day date, p_step text default null,
  p_revision integer default null, p_state text default null,
  p_assignee text default '', p_note text default '', p_script text default null,
  p_materials jsonb default null, p_basis text default null, p_host jsonb default null,
  p_review uuid default null, p_history boolean default false, p_before integer default null,p_team text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.members;
  permissions text[] := coalesce(public.my_individual_permissions(),'{}');
  editor boolean;
  limited boolean := false;
  teams text[] := '{}';
  duties text[] := '{}';
  writable text[] := '{}';
  detail_steps text[] := '{}';
  saved app_private.worship_tasks;
  src app_private.worship_materials;
  snapshot jsonb;
  local_day date := (now() at time zone 'America/Los_Angeles')::date;
  current_sunday date := local_day + (7-extract(isodow from local_day)::integer);
  next_open boolean;
  sermon text;
  sermon_ref text;
  sermon_info jsonb;
  import_allowed boolean;
  issue text;
  issue_ref text;
  refs jsonb;
  k text;
  team_steps text[];
  material_keys text[];
begin
  select * into actor from public.members where auth_user_id=auth.uid() and status in ('active','care')
    and not exists(select from public.deleted_auth_users where auth_user_id=auth.uid());
  if not found then raise exception 'forbidden' using errcode='42501'; end if;
  editor := actor.role in ('owner','admin') or 'ministryLead'=any(permissions);
  import_allowed := editor and (actor.role in ('owner','admin') or 'sheetSync'=any(permissions));
  -- Serialize a scoped save with duty replacement and team removal. Re-read
  -- eligibility after the locks, not from the client or a free-text assignee.
  if not editor and p_step is not null then
    perform pg_advisory_xact_lock_shared(84002,1);
    perform 1 from public.members where id=actor.id for share;
    actor:=app_private.worship_assignment_actor();
    if actor.id is null then raise exception 'forbidden' using errcode='42501'; end if;
    permissions:=coalesce(public.my_individual_permissions(),'{}');
  end if;
  if p_team is null and not editor then
    teams:=array(select a.team from app_private.worship_team_assignments a where a.member_id=actor.id);
    duties:=array(select d.task from app_private.active_worship_duties(actor) d where d.day=p_day);
    limited:=actor.role<>'leader' and not (permissions && array['sermons','bulletin','publish','sheetSync']);
    if limited and not (teams && array['service','music'] or cardinality(duties)>0 or 'pastoral'=any(permissions))
      then raise exception 'forbidden' using errcode='42501'; end if;
    detail_steps:=duties;
    if 'service'=any(teams) then detail_steps:=detail_steps || array['sermonSlides','adSlides','ads','bulletin']; end if;
    if 'music'=any(teams) then detail_steps:=array_append(detail_steps,'music'); end if;
    if 'sermons'=any(permissions) then detail_steps:=array_append(detail_steps,'sermon'); end if;
    if p_day>=current_sunday then
      writable:=array(select step from unnest(array['music','sermon','sermonSlides','adSlides','script']) step
        where step=any(detail_steps) and (step<>'script' or p_day=current_sunday));
    end if;
  end if;
  if p_team is not null then
    if not exists (select from app_private.worship_team_assignments a where a.member_id=actor.id and a.team=p_team)
      or p_step is not null or p_materials is not null or p_history then
      raise exception 'forbidden' using errcode='42501';
    end if;
    editor:=false;
    import_allowed:=false;
    team_steps:=case p_team when 'music' then array['music'] when 'service' then array['ads','sermonSlides','adSlides','bulletin']
      else '{}'::text[] end;
    material_keys:=case p_team when 'music' then array['tab','docsError']
      when 'service' then array['folder','sermonZip','adsZip','driveError','digest','count','sheetError','sheetIssue','sheetPending']
      else '{}'::text[] end;

  end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 then raise exception 'invalid_day'; end if;

  -- Music has a separate versioned save RPC. Only a manager can attach a
  -- material snapshot, review history, publish a script or change approval.
  if not editor and (p_materials is not null or p_history or (p_step is not null and (
      not (p_step=any(writable)) or p_step='music' or p_review is not null
      or (p_step='script' and (p_state is distinct from 'review' or p_script is null))
      or (p_step<>'script' and (p_script is not null or p_host is not null))
    ))) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_step is not null or p_materials is not null then
    perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  end if;
  -- Serialize the access decision with a simultaneous close or re-open.
  next_open := exists(select from app_private.worship_early_openings where sunday=current_sunday+7);
  if p_day>current_sunday and (p_day<>current_sunday+7 or not next_open) then
    raise exception 'week_locked';
  end if;
  if p_day<current_sunday and (p_step is not null or p_materials is not null) then
    raise exception 'week_read_only';
  end if;
  select * into src from app_private.worship_materials where sunday=p_day;
  if p_materials is not null then
    if p_step is not null or
       jsonb_typeof(p_materials)<>'object' or octet_length(p_materials::text)>1024 then raise exception 'invalid'; end if;
    if p_revision is distinct from coalesce(src.revision,0) then raise exception 'changed'; end if;
    for k in select jsonb_object_keys(p_materials) loop
      if not (case
        when k in ('docsError','driveError','sheetError') then p_materials->k='true'::jsonb
        when k='sheetId' then jsonb_typeof(p_materials->k)='number' and p_materials->>k ~ '^(0|[1-9][0-9]{0,9})$'
        when k='sheetIssue' then p_materials ? 'sheetError' and p_materials->>k in ('wrong_week','ambiguous_link','no_opening','layout')
        when k in ('tab','folder') then jsonb_typeof(p_materials->k)='string' and p_materials->>k ~ '^[a-zA-Z0-9_.-]{1,160}$'
        when k in ('sermonZip','adsZip','digest') then jsonb_typeof(p_materials->k)='string' and p_materials->>k ~ '^[a-f0-9]{64}$'
        when k='count' then jsonb_typeof(p_materials->k)='number' and p_materials->>k ~ '^([1-9]|[1-4][0-9]|50)$'
        else false end) then raise exception 'invalid'; end if;
    end loop;
    if p_day>current_sunday then
      -- The live announcement sheet cannot be attributed to another week.
      if p_materials ?| array['sheetError','sheetId','sheetIssue','digest','count'] then raise exception 'invalid'; end if;
      snapshot:=p_materials || '{"sheetPending":true}'::jsonb;
    else
      if not (p_materials ? 'sheetError' or p_materials ?& array['digest','count']) then raise exception 'invalid'; end if;
      snapshot:=p_materials;
    end if;
    -- Failed checks retain prior evidence, visibly flagged as unverified.
    if snapshot ? 'sheetError' then
      snapshot:=snapshot || jsonb_build_object('digest',src.snapshot->'digest','count',src.snapshot->'count',
        'sheetId',coalesce(snapshot->'sheetId',src.snapshot->'sheetId'));
    end if;
    if snapshot ? 'docsError' then snapshot:=snapshot || jsonb_build_object('tab',src.snapshot->'tab'); end if;
    if snapshot ? 'driveError' then
      snapshot:=snapshot || jsonb_build_object('folder',src.snapshot->'folder',
        'sermonZip',src.snapshot->'sermonZip','adsZip',src.snapshot->'adsZip');
    end if;
    insert into app_private.worship_materials(sunday,revision,snapshot)
      values(p_day,p_revision+1,jsonb_strip_nulls(snapshot))
      on conflict(sunday) do update set revision=excluded.revision,snapshot=excluded.snapshot,checked_at=now()
      returning * into src;
    perform public.record_audit_log('worship.sync','worship_materials',null,null,null,
      jsonb_build_object('sunday',p_day,'revision',src.revision));
  end if;
  snapshot:=src.snapshot;
  if p_team is null or p_team='service' then
    select state,id::text||':'||version,
      case when editor and (actor.role in ('owner','admin') or 'sermons'=any(permissions))
        then jsonb_build_object('title',data->>'title','passage',data->>'passage') end
      into sermon,sermon_ref,sermon_info
      from public.sermon_materials where data->>'date'=to_char(p_day,'YYYY-MM-DD')
      order by (state='ready') desc,updated_at desc,id limit 1;
    select case when published and (draft_content is null or
      (draft_content=content and draft_title is not distinct from title)) then 'published' else 'draft' end,
      version::text into issue,issue_ref from public.bulletin where event_date=p_day;
  end if;
  refs:=jsonb_strip_nulls(jsonb_build_object(
    'sermon',md5(sermon_ref),'music',snapshot->>'tab','ads',snapshot->>'digest',
    'script',md5(jsonb_build_array(p_day,sermon_ref,snapshot->>'digest')::text),
    'sermonSlides',md5(jsonb_build_array(sermon_ref,snapshot->>'sermonZip')::text),
    'adSlides',md5(jsonb_build_array(snapshot->>'digest',snapshot->>'adsZip')::text),
    'bulletin',md5(jsonb_build_array(sermon_ref,issue_ref,snapshot->>'tab',snapshot->>'digest')::text)));
  if p_step is not null then
    if not editor and p_step in ('sermonSlides','adSlides') and p_state='done'
      and (snapshot is null or snapshot ? 'driveError' or
        nullif(snapshot->>(case p_step when 'sermonSlides' then 'sermonZip' else 'adsZip' end),'') is null)
      then raise exception 'file_required'; end if;
    if p_state='done' and p_basis is distinct from refs->>p_step then raise exception 'changed'; end if;
    if p_state='done' and ((p_step='ads' and snapshot->>'digest' is null)
      or (p_day>current_sunday and p_step in ('ads','adSlides','script','bulletin'))) then
      raise exception 'check_ads';
    end if;
    if p_host is not null and (p_step<>'script' or jsonb_typeof(p_host)<>'object'
      or octet_length(p_host::text)>20000) then raise exception 'invalid'; end if;
    if p_state='done' and p_step in ('ads','adSlides','script','bulletin') and snapshot is not null and
      (snapshot ? 'sheetError' or (p_step<>'ads' and not exists (
        select from app_private.worship_tasks where sunday=p_day and step='ads' and state='done' and basis=snapshot->>'digest'
      ))) then raise exception 'check_ads'; end if;
    if p_step='script' and p_state='done' then
      if not import_allowed or p_day not between local_day and local_day+6 or snapshot->>'digest' is null
        or not exists (select from app_private.worship_tasks t where t.sunday=p_day and t.step='script'
          and t.revision=p_revision and t.state='review' and t.review_id=p_review and t.reviewer=auth.uid()
          and t.reviewed_at>now()-interval '60 seconds' and t.host=p_host and t.script=p_script
          and t.host->>'source'=refs->>'script' and t.script like '할렐루야!%')
        then raise exception 'review_required'; end if;
    end if;
    if p_revision=0 then
      insert into app_private.worship_tasks(sunday,step,state,assignee,note,updated_by,script,basis)
      values(p_day,p_step,p_state,trim(p_assignee),trim(p_note),actor.id,p_script,refs->>p_step)
      on conflict do nothing returning * into saved;
    else
      update app_private.worship_tasks set state=p_state,assignee=trim(p_assignee),note=trim(p_note),
        revision=revision+1,updated_at=now(),updated_by=actor.id,script=p_script,basis=refs->>p_step
      where sunday=p_day and step=p_step and revision=p_revision returning * into saved;
    end if;
    if not found then raise exception 'changed'; end if;
    if p_step='script' then
      update app_private.worship_tasks set host=p_host,review_id=null,reviewer=null,reviewed_at=null,
        published=case when p_state='done' then p_script else published end,
        published_basis=case when p_state='done' then refs->>'script' else published_basis end
        where sunday=p_day and step='script';
      insert into app_private.worship_script_versions(sunday,revision,state,script,host,edited_by,edited_at)
        values(p_day,saved.revision,p_state,p_script,p_host,actor.id,saved.updated_at);
    end if;
    perform public.record_audit_log('worship.update','worship_tasks',null,null,null,
      jsonb_build_object('sunday',p_day,'step',p_step,'state',saved.state,'revision',saved.revision));
  end if;
  -- Share readiness, not sheet IDs, Drive folders, unrelated notes or drafts.
  if limited and snapshot is not null then
    material_keys:=array['digest','managedAds','sheetError','sheetPending','driveError','sermonZip','adsZip'];
    if 'music'=any(teams) then material_keys:=array_append(material_keys,'tab'); end if;
    if 'service'=any(teams) then material_keys:=array_append(material_keys,'folder'); end if;
    snapshot:=(select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) from jsonb_each(snapshot) where key=any(material_keys));
    if not ('music'=any(teams)) then refs:=refs-'music'; end if;
  end if;
  return jsonb_build_object('day',p_day,'editableSteps',writable,
    'overviewTeams',case when limited then teams end,'dutySteps',duties,
    'editor',editor and p_day>=current_sunday,
    'canManageOpening',p_team is null and actor.role in ('owner','admin'),'nextOpen',next_open,
    'canSermon',p_team is null and (actor.role in ('owner','admin') or 'sermons'=any(permissions)),
    'canBulletin',p_team is null and (actor.role in ('owner','admin') or permissions && array['bulletin','publish']),
    'canImport',import_allowed and p_day=current_sunday,'sermonInfo',sermon_info,
    'versions',case when p_history and editor then (select coalesce(jsonb_agg(jsonb_build_object(
      'revision',v.revision,'script',coalesce(v.script,''),'host',v.host,'state',v.state,
      'who',m.name,'at',v.edited_at) order by v.revision desc),'[]'::jsonb)
      from (select * from app_private.worship_script_versions where sunday=p_day
        and (p_before is null or revision<p_before) order by revision desc limit 10) v
      left join public.members m on m.id=v.edited_by) else '[]'::jsonb end,
    'sermon',case when p_team is null then sermon end,
    'bulletin',case when p_team is null or p_team='service' then issue end,
    'basis',case when p_team is null then refs else
      (select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) from jsonb_each(refs) where key=any(team_steps)) end,
    'materials',case when p_team is null or snapshot is null then snapshot else
      (select jsonb_object_agg(key,value) from jsonb_each(snapshot) where key=any(material_keys)) end,
    'advertisementsConfirmed',case when p_team='service' then
      coalesce(not (snapshot ? 'sheetError') and exists(select from app_private.worship_tasks a
        where a.sunday=p_day and a.step='ads' and a.state='done' and a.basis=snapshot->>'digest'),false) end,
    'checked',src.checked_at,'sourceRevision',case when p_team is null then coalesce(src.revision,0) end,'tasks',coalesce((
    select jsonb_object_agg(t.step,jsonb_strip_nulls(jsonb_build_object('state',t.state,'assignee',t.assignee,
      'note',case when not limited or t.step=any(detail_steps) then t.note else '' end,
      'revision',t.revision,'at',t.updated_at,'who',case when not limited or t.step=any(detail_steps) then m.name end,
      'basis',case when not limited or t.step<>'music' or t.basis like 'native-music:%' then t.basis end,
      'script',case when editor or (t.step='script' and t.step=any(writable)) then t.script end,
      'host',case when editor or (t.step='script' and t.step=any(writable)) then t.host end,
      'published',case when (not limited or 'script'=any(duties)) and t.published_basis=refs->>'script' and not (snapshot ? 'sheetError')
        and exists(select from app_private.worship_tasks a where a.sunday=p_day and a.step='ads'
          and a.state='done' and a.basis=snapshot->>'digest') then t.published end)))
    from app_private.worship_tasks t left join public.members m on m.id=t.updated_by where t.sunday=p_day and (p_team is null or t.step=any(team_steps))
  ),'{}'::jsonb));
end $$;
revoke all on function app_private.worship_week_for_viewer(date,text,integer,text,text,text,text,jsonb,text,jsonb,uuid,boolean,integer,text) from public,anon,authenticated,service_role;

create or replace function app_private.worship_cue_editor()
returns uuid language sql stable set search_path='' as $$
  select m.id from app_private.worship_assignment_actor() m
  where m.role in ('owner','admin') or 'ministryLead'=any(public.my_individual_permissions())
    or exists(select from app_private.worship_team_assignments a where a.member_id=m.id and a.team='service')
$$;
revoke all on function app_private.worship_cue_editor() from public,anon,authenticated,service_role;

-- The date-free actor still exclusively controls the song archive.
create function app_private.worship_music_editor_id(p_day date)
returns uuid language sql stable set search_path='' as $$
  select coalesce((app_private.worship_music_actor()).id,(
    select m.id from app_private.worship_assignment_actor() m
    where exists(select from app_private.active_worship_duties(m) d where d.task='music' and d.day=p_day)))
$$;
revoke all on function app_private.worship_music_editor_id(date) from public,anon,authenticated,service_role;

create or replace function public.read_worship_music_plan(p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date := (now() at time zone 'America/Los_Angeles')::date;
begin
  if app_private.worship_music_editor_id(p_day) is null then raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 then raise exception 'invalid_day'; end if;
  if p_day>today+(7-extract(isodow from today)::int) and not app_private.bulletin_worship_sync_open(p_day)
    then raise exception 'week_locked'; end if;
  return app_private.worship_music_view(p_day);
end $$;
revoke all on function public.read_worship_music_plan(date) from public,anon,authenticated,service_role;
grant execute on function public.read_worship_music_plan(date) to authenticated;

create or replace function public.save_worship_music_plan(p_day date,p_version integer,p_ready boolean,p_songs jsonb,p_memo text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid;
  current_plan jsonb;
  song jsonb;
  field text;
  song_link text;
  lyric jsonb;
  lyric_label text;
  lyric_labels text[];
  next_version integer;
begin
  actor:=app_private.worship_music_editor_id(p_day);
  if actor is null then raise exception 'forbidden' using errcode='42501'; end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 or p_version is null or p_version<0 or p_ready is null or p_memo is null
    or length(p_memo)>1000 or jsonb_typeof(p_songs) is distinct from 'array'
    or octet_length(p_songs::text)>512000 then raise exception 'invalid_input'; end if;
  if jsonb_array_length(p_songs)>20 or (p_ready and jsonb_array_length(p_songs)=0)
    then raise exception 'invalid_input'; end if;
  if (p_songs -> -1) ? 'segue' then raise exception 'invalid_input'; end if;
  for song in select value from jsonb_array_elements(p_songs) loop
    if jsonb_typeof(song) is distinct from 'object' then raise exception 'invalid_input'; end if;
    if exists(select from jsonb_object_keys(song) k where k not in ('title','key','flow','scoreUrl','referenceUrl','partLyrics','segue'))
      then raise exception 'invalid_input'; end if;
    foreach field in array array['title','key','flow','scoreUrl','referenceUrl'] loop
      if jsonb_typeof(song->field) is distinct from 'string' then raise exception 'invalid_input'; end if;
    end loop;
    if length(btrim(song->>'title')) not between 1 and 120 or length(song->>'key')>12
      or length(song->>'flow')>300 then raise exception 'invalid_input'; end if;
    foreach song_link in array array[song->>'scoreUrl',song->>'referenceUrl'] loop
      if song_link<>'' and (length(song_link)>2000 or song_link ~ '[[:space:][:cntrl:]]' or strpos(song_link,chr(92))>0
        or song_link !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*([/?#].*)?$')
        then raise exception 'invalid_input'; end if;
    end loop;
    if song ? 'segue' and song->'segue' <> 'true'::jsonb then raise exception 'invalid_input'; end if;
    if song ? 'partLyrics' then
      if jsonb_typeof(song->'partLyrics') is distinct from 'array' then raise exception 'invalid_input'; end if;
      if jsonb_array_length(song->'partLyrics')>48 then raise exception 'invalid_input'; end if;
      lyric_labels:='{}'::text[];
      for lyric in select value from jsonb_array_elements(song->'partLyrics') loop
        if jsonb_typeof(lyric->'label') is distinct from 'string' or jsonb_typeof(lyric->'text') is distinct from 'string'
          or lyric is distinct from jsonb_build_object('label',lyric->'label','text',lyric->'text')
          then raise exception 'invalid_input'; end if;
        lyric_label:=lyric->>'label';
        if length(lyric_label) not between 1 and 300 or lyric_label<>btrim(lyric_label)
          or strpos(lyric_label,'→')>0 or strpos(lyric_label,'->')>0
          or strpos(lyric_label,chr(10))>0 or strpos(lyric_label,chr(13))>0
          or lyric_label=any(lyric_labels) or length(lyric->>'text')>2000
          then raise exception 'invalid_input'; end if;
        lyric_labels:=array_append(lyric_labels,lyric_label);
      end loop;
    end if;
  end loop;

  perform pg_advisory_xact_lock_shared(84002,1);
  perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  -- Assignment changes lock the same member row. Recheck after acquiring it.
  perform 1 from public.members where id=actor for share;
  if app_private.worship_music_editor_id(p_day) is distinct from actor then raise exception 'forbidden' using errcode='42501'; end if;
  current_plan:=app_private.worship_music_view(p_day);
  if current_plan->>'editable' <> 'true' then raise exception 'week_read_only'; end if;
  if p_version<>(current_plan->>'version')::integer then raise exception 'changed' using errcode='40001'; end if;
  if p_version>0 and (current_plan->>'ready')::boolean=p_ready and current_plan->'songs'=p_songs
    and current_plan->>'memo'=btrim(p_memo) then return current_plan; end if;
  next_version:=p_version+1;

  insert into app_private.worship_music_plans(sunday,revision,ready,songs,memo)
  values(p_day,next_version,p_ready,p_songs,btrim(p_memo))
  on conflict(sunday) do update set revision=excluded.revision,ready=excluded.ready,songs=excluded.songs,memo=excluded.memo;

  insert into app_private.worship_tasks(sunday,step,state,assignee,note,basis,updated_by)
  values(p_day,'music',case when p_ready then 'done' else 'working' end,'','','native-music:'||next_version,actor)
  on conflict(sunday,step) do update set state=excluded.state,basis=excluded.basis,updated_by=excluded.updated_by,
    revision=app_private.worship_tasks.revision+1,updated_at=now();

  perform public.record_audit_log('worship.music.save','worship_music_plans',null,null,null,
    jsonb_build_object('sunday',p_day,'revision',next_version,'ready',p_ready,'songCount',jsonb_array_length(p_songs)));
  return app_private.worship_music_view(p_day);
end $$;
revoke all on function public.save_worship_music_plan(date,integer,boolean,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.save_worship_music_plan(date,integer,boolean,jsonb,text) to authenticated;

create or replace function public.worship_music_editors(p_day date,p_session uuid,p_active boolean)
returns text[] language plpgsql security definer set search_path='' as $$
declare actor uuid := app_private.worship_music_editor_id(p_day);
begin
  if actor is null then raise exception 'forbidden' using errcode='42501'; end if;
  if p_session is null or p_active is null or app_private.bulletin_worship_sync_open(p_day) is not true
    then raise exception 'week_read_only'; end if;

  delete from app_private.worship_music_editors where expires_at<=now();
  if not p_active then
    delete from app_private.worship_music_editors
      where sunday=p_day and member_id=actor and session_id=p_session;
    return '{}'::text[];
  end if;
  insert into app_private.worship_music_editors(sunday,member_id,session_id,expires_at)
    values(p_day,actor,p_session,now()+interval '60 seconds')
    on conflict(sunday,member_id) do update
      set session_id=excluded.session_id,expires_at=excluded.expires_at;
  return array(
    select m.name from app_private.worship_music_editors e
    join public.members m on m.id=e.member_id
    where e.sunday=p_day and e.member_id<>actor and e.expires_at>now()
      and m.status in ('active','care') and m.auth_user_id is not null
      and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
      and (m.role in ('owner','admin')
        or exists(select from app_private.worship_team_assignments a where a.member_id=m.id and a.team='music')
        or exists(select from app_private.active_worship_duties(m) d where d.day=p_day and d.task='music')
        or exists(select from public.individual_permissions p
          where p.member_id=m.id and p.account_id=m.auth_user_id and p.capability='ministryLead'
            and p.status='granted' and (p.expires_on is null or p.expires_on>=(now() at time zone 'America/Los_Angeles')::date)))
    order by m.name,m.id
  );
end $$;
revoke all on function public.worship_music_editors(date,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.worship_music_editors(date,uuid,boolean) to authenticated;

-- 165_announcement_birthdays.sql
-- Reuse the weekly editor gate (including early openings). Never return dates or IDs.
create function public.read_announcement_birthdays(p_day date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  week jsonb := public.read_weekly_announcements(p_day);
  names jsonb;
begin
  if coalesce((week->>'editor')::boolean,false) is not true then
    raise exception 'forbidden' using errcode='42501';
  end if;

  select jsonb_agg(btrim(regexp_replace(m.name,'[[:space:]]+',' ','g'))
    order by split_part(b.birthdate,'-',3)::integer,m.name,m.id) into names
  from public.members m
  cross join lateral (values (btrim(m.custom_fields->>'birthdate'))) b(birthdate)
  where m.status='active' and m.name ~ '[^[:space:]]'
    and coalesce(m.email,'') not ilike '%@merged.local'
    and not (coalesce(m.custom_fields,'{}'::jsonb) @> '{"test_account":true}')
    and not exists (select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
    and b.birthdate ~ '^[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}$'
    and pg_input_is_valid(b.birthdate,'date')
    and lpad(split_part(b.birthdate,'-',2),2,'0')=to_char(p_day,'MM');

  return jsonb_build_object('month',to_char(p_day,'YYYY-MM'),'names',coalesce(names,'[]'::jsonb));
end $$;
revoke all on function public.read_announcement_birthdays(date) from public,anon,authenticated,service_role;
grant execute on function public.read_announcement_birthdays(date) to authenticated;

-- 166_shared_worship_readers.sql
-- Legacy roster confirmation grants ONLY the two shared read views.
-- Never convert historical profile labels into team-workspace/edit permissions.
create table app_private.worship_shared_roster (
  member_id uuid primary key references public.members(id) on delete cascade
);
alter table app_private.worship_shared_roster enable row level security;
revoke all on app_private.worship_shared_roster from public,anon,authenticated,service_role;

create function app_private.has_supported_ministry(fields jsonb)
returns boolean language sql immutable set search_path='' as $$
  select exists(select from unnest(
    case when jsonb_typeof(fields->'ministries')='array'
      then array(select jsonb_array_elements_text(fields->'ministries'))
      else array[fields->>'ministries'] end
    || array[fields->>'ministry_1',fields->>'ministry_2']) label
    where btrim(label) in ('찬양팀','예배운영팀','예배 진행팀','웰컴팀','순팀','행정팀'))
$$;
revoke all on function app_private.has_supported_ministry(jsonb) from public,anon,authenticated,service_role;

create function app_private.has_shared_worship_access(actor public.members)
returns boolean language sql stable set search_path='' as $$
  select actor.id is not null and (
    exists(select from app_private.worship_team_assignments a where a.member_id=actor.id)
    or (actor.custom_fields->>'test_account' is distinct from 'true'
      and coalesce(btrim(actor.email),'') not ilike '%@merged.local'
      and app_private.has_supported_ministry(actor.custom_fields)
      and exists(select from app_private.worship_shared_roster r where r.member_id=actor.id)))
$$;
revoke all on function app_private.has_shared_worship_access(public.members) from public,anon,authenticated,service_role;

-- Initial roster is explicitly confirmed by the operator reviewing this migration.
-- Eligibility and existing team/workspace grants are not changed.
insert into app_private.worship_shared_roster(member_id)
select m.id from public.members m
where m.status in ('active','care')
  and m.custom_fields->>'test_account' is distinct from 'true'
  and coalesce(btrim(m.email),'') not ilike '%@merged.local'
  and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
  and app_private.has_supported_ministry(m.custom_fields)
on conflict do nothing;
insert into public.audit_logs(action,target_table,after_data,metadata)
select 'worship.shared_roster.backfill','worship_shared_roster',
  jsonb_build_object('count',count(*)),jsonb_build_object('migration','166')
from app_private.worship_shared_roster
having count(*)>0;

-- The existing guard blocks untrusted profile edits. Grant only on real admin
-- membership-field changes; remove stale grants even when a server import clears them.
create function app_private.sync_shared_worship_roster()
returns trigger language plpgsql security definer set search_path='' as $$
declare previous jsonb;
begin
  previous:=case when tg_op='UPDATE' then old.custom_fields else '{}'::jsonb end;
  if not app_private.has_supported_ministry(new.custom_fields) then
    delete from app_private.worship_shared_roster where member_id=new.id;
    if found and auth.uid() is not null
      and coalesce((app_private.worship_assignment_actor()).role in ('owner','admin'),false) then
      perform public.record_audit_log('worship.shared_roster.revoke','members',new.id,
        '{"shared":true}'::jsonb,'{"shared":false}'::jsonb,'{}'::jsonb);
    end if;
  elsif (new.custom_fields->'ministries' is distinct from previous->'ministries'
    or new.custom_fields->'ministry_1' is distinct from previous->'ministry_1'
    or new.custom_fields->'ministry_2' is distinct from previous->'ministry_2')
    and auth.uid() is not null
    and coalesce((app_private.worship_assignment_actor()).role in ('owner','admin'),false)
    and new.custom_fields->>'test_account' is distinct from 'true'
    and coalesce(btrim(new.email),'') not ilike '%@merged.local' then
    insert into app_private.worship_shared_roster(member_id) values(new.id) on conflict do nothing;
    if found then
      perform public.record_audit_log('worship.shared_roster.grant','members',new.id,
        '{"shared":false}'::jsonb,'{"shared":true}'::jsonb,'{}'::jsonb);
    end if;
  end if;
  return new;
end $$;
revoke all on function app_private.sync_shared_worship_roster() from public,anon,authenticated,service_role;
create trigger sync_shared_worship_roster
after insert or update of custom_fields on public.members
for each row execute function app_private.sync_shared_worship_roster();

create or replace function public.my_worship_access() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor public.members:=app_private.worship_assignment_actor();
begin
  if actor.id is null then raise exception 'forbidden' using errcode='42501'; end if;
  return jsonb_build_object('teams',public.worship_team_assignments(),
    'shared',app_private.has_shared_worship_access(actor),
    'duties',coalesce((select jsonb_agg(to_jsonb(a) order by day,task) from app_private.active_worship_duties(actor) a),'[]'));
end $$;
revoke all on function public.my_worship_access() from public,anon,authenticated,service_role;
grant execute on function public.my_worship_access() to authenticated;

create or replace function app_private.worship_week_for_viewer(p_day date, p_step text default null,
  p_revision integer default null, p_state text default null,
  p_assignee text default '', p_note text default '', p_script text default null,
  p_materials jsonb default null, p_basis text default null, p_host jsonb default null,
  p_review uuid default null, p_history boolean default false, p_before integer default null,p_team text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.members;
  permissions text[] := coalesce(public.my_individual_permissions(),'{}');
  editor boolean;
  limited boolean := false;
  teams text[] := '{}';
  duties text[] := '{}';
  writable text[] := '{}';
  detail_steps text[] := '{}';
  saved app_private.worship_tasks;
  src app_private.worship_materials;
  snapshot jsonb;
  local_day date := (now() at time zone 'America/Los_Angeles')::date;
  current_sunday date := local_day + (7-extract(isodow from local_day)::integer);
  next_open boolean;
  sermon text;
  sermon_ref text;
  sermon_info jsonb;
  import_allowed boolean;
  issue text;
  issue_ref text;
  refs jsonb;
  k text;
  team_steps text[];
  material_keys text[];
begin
  select * into actor from public.members where auth_user_id=auth.uid() and status in ('active','care')
    and not exists(select from public.deleted_auth_users where auth_user_id=auth.uid());
  if not found then raise exception 'forbidden' using errcode='42501'; end if;
  editor := actor.role in ('owner','admin') or 'ministryLead'=any(permissions);
  import_allowed := editor and (actor.role in ('owner','admin') or 'sheetSync'=any(permissions));
  -- Serialize a scoped save with duty replacement and team removal. Re-read
  -- eligibility after the locks, not from the client or a free-text assignee.
  if not editor and p_step is not null then
    perform pg_advisory_xact_lock_shared(84002,1);
    perform 1 from public.members where id=actor.id for share;
    actor:=app_private.worship_assignment_actor();
    if actor.id is null then raise exception 'forbidden' using errcode='42501'; end if;
    permissions:=coalesce(public.my_individual_permissions(),'{}');
  end if;
  -- Only the narrow, private shared-read calls may use this scope.
  -- Existing public team and editor paths remain unchanged.
  if p_team='shared' then
    if not app_private.has_shared_worship_access(actor) or p_step is not null
      or p_materials is not null or p_history then
      raise exception 'forbidden' using errcode='42501';
    end if;
    if p_day is distinct from current_sunday then raise exception 'week_locked'; end if;
    p_team:=null;
    editor:=false;
    import_allowed:=false;
  elsif p_team is null and not editor then
    teams:=array(select a.team from app_private.worship_team_assignments a where a.member_id=actor.id);
    duties:=array(select d.task from app_private.active_worship_duties(actor) d where d.day=p_day);
    limited:=actor.role<>'leader' and not (permissions && array['sermons','bulletin','publish','sheetSync']);
    if limited and not (teams && array['service','music'] or cardinality(duties)>0 or 'pastoral'=any(permissions))
      then raise exception 'forbidden' using errcode='42501'; end if;
    detail_steps:=duties;
    if 'service'=any(teams) then detail_steps:=detail_steps || array['sermonSlides','adSlides','ads','bulletin']; end if;
    if 'music'=any(teams) then detail_steps:=array_append(detail_steps,'music'); end if;
    if 'sermons'=any(permissions) then detail_steps:=array_append(detail_steps,'sermon'); end if;
    if p_day>=current_sunday then
      writable:=array(select step from unnest(array['music','sermon','sermonSlides','adSlides','script']) step
        where step=any(detail_steps) and (step<>'script' or p_day=current_sunday));
    end if;
  end if;
  if p_team is not null then
    if not exists (select from app_private.worship_team_assignments a where a.member_id=actor.id and a.team=p_team)
      or p_step is not null or p_materials is not null or p_history then
      raise exception 'forbidden' using errcode='42501';
    end if;
    editor:=false;
    import_allowed:=false;
    team_steps:=case p_team when 'music' then array['music'] when 'service' then array['ads','sermonSlides','adSlides','bulletin']
      else '{}'::text[] end;
    material_keys:=case p_team when 'music' then array['tab','docsError']
      when 'service' then array['folder','sermonZip','adsZip','driveError','digest','count','sheetError','sheetIssue','sheetPending']
      else '{}'::text[] end;

  end if;
  if p_day is null or p_day not between date '2000-01-01' and date '2099-12-31'
    or extract(isodow from p_day)<>7 then raise exception 'invalid_day'; end if;

  -- Music has a separate versioned save RPC. Only a manager can attach a
  -- material snapshot, review history, publish a script or change approval.
  if not editor and (p_materials is not null or p_history or (p_step is not null and (
      not (p_step=any(writable)) or p_step='music' or p_review is not null
      or (p_step='script' and (p_state is distinct from 'review' or p_script is null))
      or (p_step<>'script' and (p_script is not null or p_host is not null))
    ))) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_step is not null or p_materials is not null then
    perform pg_advisory_xact_lock(84001,p_day-date '2000-01-01');
  end if;
  -- Serialize the access decision with a simultaneous close or re-open.
  next_open := exists(select from app_private.worship_early_openings where sunday=current_sunday+7);
  if p_day>current_sunday and (p_day<>current_sunday+7 or not next_open) then
    raise exception 'week_locked';
  end if;
  if p_day<current_sunday and (p_step is not null or p_materials is not null) then
    raise exception 'week_read_only';
  end if;
  select * into src from app_private.worship_materials where sunday=p_day;
  if p_materials is not null then
    if p_step is not null or
       jsonb_typeof(p_materials)<>'object' or octet_length(p_materials::text)>1024 then raise exception 'invalid'; end if;
    if p_revision is distinct from coalesce(src.revision,0) then raise exception 'changed'; end if;
    for k in select jsonb_object_keys(p_materials) loop
      if not (case
        when k in ('docsError','driveError','sheetError') then p_materials->k='true'::jsonb
        when k='sheetId' then jsonb_typeof(p_materials->k)='number' and p_materials->>k ~ '^(0|[1-9][0-9]{0,9})$'
        when k='sheetIssue' then p_materials ? 'sheetError' and p_materials->>k in ('wrong_week','ambiguous_link','no_opening','layout')
        when k in ('tab','folder') then jsonb_typeof(p_materials->k)='string' and p_materials->>k ~ '^[a-zA-Z0-9_.-]{1,160}$'
        when k in ('sermonZip','adsZip','digest') then jsonb_typeof(p_materials->k)='string' and p_materials->>k ~ '^[a-f0-9]{64}$'
        when k='count' then jsonb_typeof(p_materials->k)='number' and p_materials->>k ~ '^([1-9]|[1-4][0-9]|50)$'
        else false end) then raise exception 'invalid'; end if;
    end loop;
    if p_day>current_sunday then
      -- The live announcement sheet cannot be attributed to another week.
      if p_materials ?| array['sheetError','sheetId','sheetIssue','digest','count'] then raise exception 'invalid'; end if;
      snapshot:=p_materials || '{"sheetPending":true}'::jsonb;
    else
      if not (p_materials ? 'sheetError' or p_materials ?& array['digest','count']) then raise exception 'invalid'; end if;
      snapshot:=p_materials;
    end if;
    -- Failed checks retain prior evidence, visibly flagged as unverified.
    if snapshot ? 'sheetError' then
      snapshot:=snapshot || jsonb_build_object('digest',src.snapshot->'digest','count',src.snapshot->'count',
        'sheetId',coalesce(snapshot->'sheetId',src.snapshot->'sheetId'));
    end if;
    if snapshot ? 'docsError' then snapshot:=snapshot || jsonb_build_object('tab',src.snapshot->'tab'); end if;
    if snapshot ? 'driveError' then
      snapshot:=snapshot || jsonb_build_object('folder',src.snapshot->'folder',
        'sermonZip',src.snapshot->'sermonZip','adsZip',src.snapshot->'adsZip');
    end if;
    insert into app_private.worship_materials(sunday,revision,snapshot)
      values(p_day,p_revision+1,jsonb_strip_nulls(snapshot))
      on conflict(sunday) do update set revision=excluded.revision,snapshot=excluded.snapshot,checked_at=now()
      returning * into src;
    perform public.record_audit_log('worship.sync','worship_materials',null,null,null,
      jsonb_build_object('sunday',p_day,'revision',src.revision));
  end if;
  snapshot:=src.snapshot;
  if p_team is null or p_team='service' then
    select state,id::text||':'||version,
      case when editor and (actor.role in ('owner','admin') or 'sermons'=any(permissions))
        then jsonb_build_object('title',data->>'title','passage',data->>'passage') end
      into sermon,sermon_ref,sermon_info
      from public.sermon_materials where data->>'date'=to_char(p_day,'YYYY-MM-DD')
      order by (state='ready') desc,updated_at desc,id limit 1;
    select case when published and (draft_content is null or
      (draft_content=content and draft_title is not distinct from title)) then 'published' else 'draft' end,
      version::text into issue,issue_ref from public.bulletin where event_date=p_day;
  end if;
  refs:=jsonb_strip_nulls(jsonb_build_object(
    'sermon',md5(sermon_ref),'music',snapshot->>'tab','ads',snapshot->>'digest',
    'script',md5(jsonb_build_array(p_day,sermon_ref,snapshot->>'digest')::text),
    'sermonSlides',md5(jsonb_build_array(sermon_ref,snapshot->>'sermonZip')::text),
    'adSlides',md5(jsonb_build_array(snapshot->>'digest',snapshot->>'adsZip')::text),
    'bulletin',md5(jsonb_build_array(sermon_ref,issue_ref,snapshot->>'tab',snapshot->>'digest')::text)));
  if p_step is not null then
    if not editor and p_step in ('sermonSlides','adSlides') and p_state='done'
      and (snapshot is null or snapshot ? 'driveError' or
        nullif(snapshot->>(case p_step when 'sermonSlides' then 'sermonZip' else 'adsZip' end),'') is null)
      then raise exception 'file_required'; end if;
    if p_state='done' and p_basis is distinct from refs->>p_step then raise exception 'changed'; end if;
    if p_state='done' and ((p_step='ads' and snapshot->>'digest' is null)
      or (p_day>current_sunday and p_step in ('ads','adSlides','script','bulletin'))) then
      raise exception 'check_ads';
    end if;
    if p_host is not null and (p_step<>'script' or jsonb_typeof(p_host)<>'object'
      or octet_length(p_host::text)>20000) then raise exception 'invalid'; end if;
    if p_state='done' and p_step in ('ads','adSlides','script','bulletin') and snapshot is not null and
      (snapshot ? 'sheetError' or (p_step<>'ads' and not exists (
        select from app_private.worship_tasks where sunday=p_day and step='ads' and state='done' and basis=snapshot->>'digest'
      ))) then raise exception 'check_ads'; end if;
    if p_step='script' and p_state='done' then
      if not import_allowed or p_day not between local_day and local_day+6 or snapshot->>'digest' is null
        or not exists (select from app_private.worship_tasks t where t.sunday=p_day and t.step='script'
          and t.revision=p_revision and t.state='review' and t.review_id=p_review and t.reviewer=auth.uid()
          and t.reviewed_at>now()-interval '60 seconds' and t.host=p_host and t.script=p_script
          and t.host->>'source'=refs->>'script' and t.script like '할렐루야!%')
        then raise exception 'review_required'; end if;
    end if;
    if p_revision=0 then
      insert into app_private.worship_tasks(sunday,step,state,assignee,note,updated_by,script,basis)
      values(p_day,p_step,p_state,trim(p_assignee),trim(p_note),actor.id,p_script,refs->>p_step)
      on conflict do nothing returning * into saved;
    else
      update app_private.worship_tasks set state=p_state,assignee=trim(p_assignee),note=trim(p_note),
        revision=revision+1,updated_at=now(),updated_by=actor.id,script=p_script,basis=refs->>p_step
      where sunday=p_day and step=p_step and revision=p_revision returning * into saved;
    end if;
    if not found then raise exception 'changed'; end if;
    if p_step='script' then
      update app_private.worship_tasks set host=p_host,review_id=null,reviewer=null,reviewed_at=null,
        published=case when p_state='done' then p_script else published end,
        published_basis=case when p_state='done' then refs->>'script' else published_basis end
        where sunday=p_day and step='script';
      insert into app_private.worship_script_versions(sunday,revision,state,script,host,edited_by,edited_at)
        values(p_day,saved.revision,p_state,p_script,p_host,actor.id,saved.updated_at);
    end if;
    perform public.record_audit_log('worship.update','worship_tasks',null,null,null,
      jsonb_build_object('sunday',p_day,'step',p_step,'state',saved.state,'revision',saved.revision));
  end if;
  -- Share readiness, not sheet IDs, Drive folders, unrelated notes or drafts.
  if limited and snapshot is not null then
    material_keys:=array['digest','managedAds','sheetError','sheetPending','driveError','sermonZip','adsZip'];
    if 'music'=any(teams) then material_keys:=array_append(material_keys,'tab'); end if;
    if 'service'=any(teams) then material_keys:=array_append(material_keys,'folder'); end if;
    snapshot:=(select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) from jsonb_each(snapshot) where key=any(material_keys));
    if not ('music'=any(teams)) then refs:=refs-'music'; end if;
  end if;
  return jsonb_build_object('day',p_day,'editableSteps',writable,
    'overviewTeams',case when limited then teams end,'dutySteps',duties,
    'editor',editor and p_day>=current_sunday,
    'canManageOpening',p_team is null and actor.role in ('owner','admin'),'nextOpen',next_open,
    'canSermon',p_team is null and (actor.role in ('owner','admin') or 'sermons'=any(permissions)),
    'canBulletin',p_team is null and (actor.role in ('owner','admin') or permissions && array['bulletin','publish']),
    'canImport',import_allowed and p_day=current_sunday,'sermonInfo',sermon_info,
    'versions',case when p_history and editor then (select coalesce(jsonb_agg(jsonb_build_object(
      'revision',v.revision,'script',coalesce(v.script,''),'host',v.host,'state',v.state,
      'who',m.name,'at',v.edited_at) order by v.revision desc),'[]'::jsonb)
      from (select * from app_private.worship_script_versions where sunday=p_day
        and (p_before is null or revision<p_before) order by revision desc limit 10) v
      left join public.members m on m.id=v.edited_by) else '[]'::jsonb end,
    'sermon',case when p_team is null then sermon end,
    'bulletin',case when p_team is null or p_team='service' then issue end,
    'basis',case when p_team is null then refs else
      (select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) from jsonb_each(refs) where key=any(team_steps)) end,
    'materials',case when p_team is null or snapshot is null then snapshot else
      (select jsonb_object_agg(key,value) from jsonb_each(snapshot) where key=any(material_keys)) end,
    'advertisementsConfirmed',case when p_team='service' then
      coalesce(not (snapshot ? 'sheetError') and exists(select from app_private.worship_tasks a
        where a.sunday=p_day and a.step='ads' and a.state='done' and a.basis=snapshot->>'digest'),false) end,
    'checked',src.checked_at,'sourceRevision',case when p_team is null then coalesce(src.revision,0) end,'tasks',coalesce((
    select jsonb_object_agg(t.step,jsonb_strip_nulls(jsonb_build_object('state',t.state,'assignee',t.assignee,
      'note',case when not limited or t.step=any(detail_steps) then t.note else '' end,
      'revision',t.revision,'at',t.updated_at,'who',case when not limited or t.step=any(detail_steps) then m.name end,
      'basis',case when not limited or t.step<>'music' or t.basis like 'native-music:%' then t.basis end,
      'script',case when editor or (t.step='script' and t.step=any(writable)) then t.script end,
      'host',case when editor or (t.step='script' and t.step=any(writable)) then t.host end,
      'published',case when (not limited or 'script'=any(duties)) and t.published_basis=refs->>'script' and not (snapshot ? 'sheetError')
        and exists(select from app_private.worship_tasks a where a.sunday=p_day and a.step='ads'
          and a.state='done' and a.basis=snapshot->>'digest') then t.published end)))
    from app_private.worship_tasks t left join public.members m on m.id=t.updated_by where t.sunday=p_day and (p_team is null or t.step=any(team_steps))
  ),'{}'::jsonb));
end $$;
revoke all on function app_private.worship_week_for_viewer(date,text,integer,text,text,text,text,jsonb,text,jsonb,uuid,boolean,integer,text) from public,anon,authenticated,service_role;

-- Status-only projection; never return notes, identities, drafts, hashes or URLs.
create function public.read_shared_worship_dashboard()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  day date:=app_private.duty_sunday();
  w jsonb:=app_private.worship_week_for_viewer(day,p_team=>'shared');
  confirmed boolean:=coalesce((w->>'advertisementsConfirmed')::boolean,
    w#>>'{materials,digest}' is not null and not coalesce((w#>>'{materials,sheetError}')::boolean,false)
    and w#>>'{tasks,ads,state}'='done' and w#>>'{tasks,ads,basis}'=w#>>'{materials,digest}',false);
  progress jsonb;
begin
  select jsonb_object_agg(k,case
    when k='ads' then case when confirmed then 'done' else 'review' end
    when k='music' then case when w#>>'{tasks,music,basis}' ~ '^native-music:[1-9][0-9]*$'
      then coalesce(w#>>'{tasks,music,state}','todo') else 'todo' end
    when k='bulletin' then case w->>'bulletin' when 'published' then 'done' when 'draft' then 'review' else 'todo' end
    when w#>>array['tasks',k,'state']='done' and (
      w#>>array['tasks',k,'basis'] is distinct from w#>>array['basis',k]
      or (k='script' and w#>>'{materials,digest}' is not null and not confirmed)
      or (k in ('sermonSlides','adSlides') and (
        coalesce((w#>>'{materials,driveError}')::boolean,false)
        or w#>>array['materials',case when k='sermonSlides' then 'sermonZip' else 'adsZip' end] is null
        or (k='adSlides' and not confirmed)))) then 'review'
    else coalesce(w#>>array['tasks',k,'state'],'todo') end)
  into progress from unnest(array['sermon','music','ads','sermonSlides','adSlides','bulletin','script']) k;
  return jsonb_build_object('day',day,'progress',progress);
end $$;
revoke all on function public.read_shared_worship_dashboard() from public,anon,authenticated,service_role;
grant execute on function public.read_shared_worship_dashboard() to authenticated;

create or replace function app_private.read_worship_cue_materials(p_day date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public.members := app_private.worship_assignment_actor();
  grants text[] := coalesce(public.my_individual_permissions(),'{}');
  teams text[];
  scope text;
  w jsonb;
  issue jsonb;
  draft boolean;
  lineup jsonb;
  announcements jsonb;
  piano_slots jsonb;
  can_ads boolean;
  can_music boolean;
  digest text;
  song_titles jsonb;
  pastor jsonb;
  host_name text;
  prayer text;
begin
  if auth.uid() is null or actor.id is null then raise exception 'forbidden' using errcode='42501'; end if;
  select array(select a.team from app_private.worship_team_assignments a where a.member_id=actor.id) into teams;
  if actor.role not in ('owner','admin','leader') and not (grants && array['sermons','bulletin','publish','sheetSync','ministryLead']) then
    if 'service'=any(teams) then scope:='service';
    elsif 'music'=any(teams) then scope:='music';
    elsif app_private.has_shared_worship_access(actor) then scope:='shared';
    else raise exception 'forbidden' using errcode='42501'; end if;
  end if;
  -- Reuse the board's account, assignment and Seattle week gates. Do not return the board payload.
  w:=app_private.worship_week_for_viewer(p_day,p_team=>scope);
  can_ads:='read'=any(app_private.announcement_permissions(actor));
  can_music:=actor.role in ('owner','admin') or 'ministryLead'=any(grants) or teams && array['service','music'] or scope='shared';
  select case when scope is distinct from 'shared' and (w->>'canBulletin')::boolean then coalesce(b.draft_content,b.content)
      when b.published then b.content end,
    (w->>'canBulletin')::boolean and b.draft_content is not null and b.draft_content is distinct from b.content
    into issue,draft from public.bulletin b where b.event_date=p_day;
  if issue#>>'{sections,0,visible}'='true' then
    select jsonb_agg(jsonb_build_object('title',r->>'title','person',r->>'person','body',r->>'body') order by i)
      into lineup from jsonb_array_elements(issue#>'{sections,0,rows}') with ordinality a(r,i)
      where regexp_replace(r->>'title','[[:space:]]','','g') in
        ('환영및광고','예배시작광고','인도','사회','경배와찬양','찬양과경배','찬양','기도','대표기도',
         '성경봉독','말씀','설교','결단찬양','축도','파송찬양','예배후광고');
  end if;
  if actor.role in ('owner','admin') or 'bulletin'=any(grants) then
    select r.names[1+((p_day-r.start_date)/7)%cardinality(r.names)] into prayer
      from public.bulletin_prayer_roster r where r.start_date<=p_day and cardinality(r.names)>0;
  end if;
  if actor.role in ('owner','admin') then
    select m.name into host_name from app_private.worship_duties d join public.members m on m.id=d.member_id
      where d.step='script' and d.sunday=p_day and d.account=m.auth_user_id and app_private.duty_account(m);
  end if;
  if scope is distinct from 'shared' and ((w->>'canSermon')::boolean or (w->>'canBulletin')::boolean) then
    select jsonb_build_object('title',s.data->>'title','passage',s.data->>'passage','preacher',s.data->>'preacher')
      into pastor from public.sermon_materials s where s.state='ready' and s.data->>'date'=to_char(p_day,'YYYY-MM-DD')
      order by s.updated_at desc,s.id limit 1;
  end if;
  if can_music then
    select case when p.ready then (select jsonb_agg(song->>'title' order by pos)
      from jsonb_array_elements(p.songs) with ordinality a(song,pos)) else '[]'::jsonb end
      into song_titles from app_private.worship_music_plans p where p.sunday=p_day;
  end if;
  if can_ads and (w#>>'{tasks,ads,state}')='done'
    and w#>>'{tasks,ads,basis}'=w#>>'{materials,digest}'
    and not ((w->'materials') ?| array['sheetError','sheetPending']) then
    digest:=w#>>'{materials,digest}';
    select jsonb_agg(jsonb_build_object('phase',r->>'phase','title',r->>'title','body',r->>'body','url',r->>'url',
        'piano',r->'piano','playback',r->'playback') order by i)
      into announcements from app_private.announcement_weeks a,
        lateral jsonb_array_elements(a.rows) with ordinality e(r,i)
      where a.sunday=p_day and a.digest=w#>>'{materials,digest}';
  elsif not can_ads and 'music'=any(teams) then
    -- Music-only readers never receive ad content, links, counts or playback cues.
    -- Number the entire confirmed phase before selecting just the piano slots.
    select jsonb_agg(jsonb_build_object('phase',phase,'number',position_in_phase) order by i)
    into piano_slots from (
      select r->>'phase' as phase, row_number() over(partition by r->>'phase' order by i) as position_in_phase,
        i, r->'piano' as piano
      from app_private.announcement_weeks a
      join app_private.worship_tasks t on t.sunday=a.sunday and t.step='ads' and t.state='done' and t.basis=a.digest
      join app_private.worship_materials m on m.sunday=a.sunday and m.snapshot->>'digest'=a.digest
      cross join lateral jsonb_array_elements(a.rows) with ordinality e(r,i)
      where a.sunday=p_day and a.digest is not null and not (m.snapshot ?| array['sheetError','sheetPending'])
    ) slots where piano='true'::jsonb;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('day',p_day,'current',app_private.duty_sunday(),
    'early',case when scope='shared' then false else (w->>'nextOpen')::boolean end,
    'team',nullif(scope,'shared'),'shared',case when scope='shared' then true end,'time',issue->>'time','draft',draft,'order',lineup,
    'publishedOnly',coalesce(scope='shared',false) or not ((w->>'canSermon')::boolean or (w->>'canBulletin')::boolean),
    'prayer',prayer,'host',case when scope is distinct from 'shared' then coalesce(host_name,nullif(w#>>'{tasks,script,assignee}','')) end,
    'sermon',pastor,'songs',song_titles,'canAds',can_ads,'ads',announcements,'pianoSlots',piano_slots,
    'legacyDigest',case when (w->>'canImport')::boolean and not coalesce((w#>>'{materials,managedAds}')::boolean,false)
      and not exists(select from app_private.announcement_weeks a where a.sunday=p_day) then digest end,
    'hasClosing',case when scope='shared' then exists(
      select from app_private.announcement_weeks a
      join app_private.worship_tasks t on t.sunday=a.sunday and t.step='ads' and t.state='done' and t.basis=a.digest
      join app_private.worship_materials m on m.sunday=a.sunday and m.snapshot->>'digest'=a.digest
      cross join lateral jsonb_array_elements(a.rows) r
      where a.sunday=p_day and a.digest is not null and not (m.snapshot ?| array['sheetError','sheetPending'])
        and r->>'phase'='end') end,
    'script',case when scope is null then (w#>>'{tasks,script,published}') is not null end,
    'slides',case when scope is distinct from 'music' and scope is distinct from 'shared' then
      (select jsonb_object_agg(k,coalesce(w#>>array['tasks',k,'state']='done'
        and (w#>>array['tasks',k,'basis'])=(w#>>array['basis',k])
        and not coalesce((w#>>'{materials,driveError}')::boolean,false),false))
       from unnest(array['sermonSlides','adSlides']) k) end));
end $$;
revoke all on function app_private.read_worship_cue_materials(date) from public,anon,authenticated,service_role;

-- 167_member_team_batch.sql
-- Read selected assignments once, then compare the entire selection on save.
-- The caller keeps RLS. Only the existing single-member setter writes grants and audit rows.
create function public.member_team_batch(p_members jsonb, p_changes jsonb default null, p_expected jsonb default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  lab boolean := to_regnamespace('role_lab_sync') is not null;
  actor record;
  item record;
  snapshot jsonb := '{}';
  previous text[];
  requested text[];
  labels text[];
  removed_label boolean;
  keep_labels text[];
  combined text[];
  matched integer := 0;
  changed integer := 0;
begin
  if p_changes is not null and not lab then
    perform 1 from public.members where auth_user_id=auth.uid() and role in ('owner','admin') for share;
    if not found then raise exception 'forbidden' using errcode='42501'; end if;
  end if;
  select m.id, m.custom_fields->>'role_lab_run' as run into actor
    from public.members m where m.auth_user_id=auth.uid() and m.status in ('active','care')
      and m.role in ('owner','admin')
      and not exists (select from public.deleted_auth_users where auth_user_id=auth.uid())
      and (not lab or m.custom_fields->>'role_lab'='true');
  if not found then raise exception 'forbidden' using errcode='42501'; end if;
  if jsonb_typeof(p_members) is distinct from 'array' or jsonb_array_length(p_members) not between 1 and 200
    or jsonb_array_length(p_members)<>(select count(distinct (v->>'id')::uuid) from jsonb_array_elements(p_members) v)
    or (p_changes is null)<>(p_expected is null)
    or (p_changes is not null and (jsonb_typeof(p_expected)<>'object' or jsonb_typeof(p_changes)<>'object'
      or p_changes='{}' or p_changes-array['music','service','welcome','groups','admin']<>'{}'
      or exists(select from jsonb_each(p_changes) where value not in ('true'::jsonb,'false'::jsonb))))
  then raise exception 'bulk_invalid'; end if;

  -- Lock in a stable order before re-reading. A preview takes no write locks.
  if p_changes is not null then
    perform m.id from public.members m join jsonb_array_elements(p_members) v on m.id=(v->>'id')::uuid
      where m.role not in ('admin','owner') order by m.id for update of m;
    get diagnostics matched = row_count;
    if matched<>jsonb_array_length(p_members) then raise exception 'bulk_changed'; end if;
  end if;
  matched:=0;
  for item in
    select m.id,m.name,m.role,m.status,m.auth_user_id,m.group_id,m.custom_fields as fields,v as expected
    from public.members m join jsonb_array_elements(p_members) v on m.id=(v->>'id')::uuid
    where m.role not in ('admin','owner') and m.status in ('active','care')
      and lower(btrim(coalesce(m.email,''))) not like '%@merged.local'
      and not exists(select from public.deleted_auth_users d where d.auth_user_id=m.auth_user_id)
      and (not lab or (m.custom_fields->>'role_lab'='true' and m.custom_fields->>'role_lab_run'=actor.run))
    order by m.id
  loop
    if item.expected<>jsonb_build_object('id',item.id,'name',item.name,'role',item.role,
       'status',item.status,'authUserId',item.auth_user_id,'groupId',item.group_id)
    then raise exception 'bulk_changed'; end if;
    matched:=matched+1;
    previous:=public.worship_team_assignments(item.id);
    -- Historical labels alone never confer team workspace permissions.
    labels:=array(select distinct btrim(entry) from unnest(
      case when jsonb_typeof(item.fields->'ministries')='array'
        then array(select jsonb_array_elements_text(item.fields->'ministries'))
        else array[item.fields->>'ministries'] end ||
        array[item.fields->>'ministry_1',item.fields->>'ministry_2']) l(entry)
      where btrim(entry) in ('찬양팀','예배운영팀','예배 진행팀','웰컴팀','순팀','행정팀') order by btrim(entry));
    snapshot:=snapshot||jsonb_build_object(item.id,jsonb_build_object('teams',previous,'labels',labels));
    if p_changes is null then continue; end if;
    if p_expected->item.id::text is distinct from snapshot->item.id::text then raise exception 'bulk_changed'; end if;
    requested:=array(select team from unnest(array['music','service','welcome','groups','admin']) team
      where coalesce((p_changes->>team)::boolean,team=any(previous)) order by team);
    -- The single-member setter synchronizes all supported labels. Preserve old
    -- labels for untouched teams without granting their workspace permissions.
    select bool_or(p_changes->team='false'::jsonb),
      array_agg(label order by team) filter(where not (p_changes ? team))
      into removed_label,keep_labels
      from (values ('music','찬양팀'),('service','예배운영팀'),('welcome','웰컴팀'),
        ('groups','순팀'),('admin','행정팀')) l(team,label)
      where label=any(array_replace(labels,'예배 진행팀','예배운영팀')) and not (team=any(previous));
    if requested=previous and removed_label is not true then continue; end if;
    perform public.set_worship_team_assignments(item.id,requested,previous);
    if cardinality(keep_labels)>0 then
      select array(select jsonb_array_elements_text(m.custom_fields->'ministries')) || keep_labels
        into combined from public.members m where m.id=item.id;
      update public.members set custom_fields=custom_fields || jsonb_build_object(
        'ministries',combined,'ministry_1',combined[1],'ministry_2',combined[2])
        where id=item.id;
      if not found then raise exception 'bulk_changed'; end if;
    end if;
    changed:=changed+1;
  end loop;
  if matched<>jsonb_array_length(p_members) then raise exception 'bulk_changed'; end if;
  if p_changes is null then return snapshot; end if;
  return jsonb_build_object('count',changed);
end $$;
revoke all on function public.member_team_batch(jsonb,jsonb,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.member_team_batch(jsonb,jsonb,jsonb) to authenticated;

-- 168_postcard_challenge.sql
-- Only the current Seattle week and a seed, five opened-gift flags and cumulative counts. No history,
-- theme, note, prayer, recipient, participation timestamp or public ranking.
create table app_private.postcard_gardens (
  account uuid not null references auth.users(id) on delete cascade,
  member uuid not null references public.members(id) on delete cascade,
  week_start date,
  marks integer not null default 0 check (marks between 0 and 127),
  seed text check (seed in ('apple','cherry','star')),
  opened integer not null default 0 check (opened between 0 and 31),
  growth_weeks integer not null default 0 check (growth_weeks >= 0),
  garden integer not null default 0 check (garden >= 0),
  check ((growth_weeks = 0) = (seed is null)),
  primary key (account, member)
);
alter table app_private.postcard_gardens enable row level security;
revoke all on app_private.postcard_gardens from public, anon, authenticated, service_role;

create function public.my_postcard_challenge(expected_account uuid, expected_member uuid, p_day date, p_done boolean, p_seed text default null, p_gift integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account, expected_member);
  today date := (clock_timestamp() at time zone 'America/Los_Angeles')::date;
  dow integer := extract(dow from today)::integer;
  sunday date := today - dow;
  old_marks integer;
  new_marks integer;
  plants integer;
  growth integer;
  chosen text;
  gifts integer;
  gift_bit integer;
begin
  if p_day is distinct from today then return jsonb_build_object('error','changed'); end if;
  if p_seed is not null and (p_done is not true or p_seed not in ('apple','cherry','star')) then
    return jsonb_build_object('error','invalid');
  end if;
  if p_gift is not null and (p_done is not null or p_seed is not null or p_gift not in (5,10,15,20,25)) then
    return jsonb_build_object('error','invalid');
  end if;
  if p_done is not null then
    insert into app_private.postcard_gardens(account,member)
      values (expected_account,me.id) on conflict do nothing;
  end if;
  if p_done is not null or p_gift is not null then
    perform 1 from app_private.postcard_gardens
      where account=expected_account and member=me.id for update;
  end if;
  select case when week_start=sunday then marks else 0 end, garden, growth_weeks, seed, opened into old_marks, plants, growth, chosen, gifts
    from app_private.postcard_gardens where account=expected_account and member=me.id;
  old_marks := coalesce(old_marks,0);
  plants := coalesce(plants,0);
  growth := coalesce(growth,0);
  gifts := coalesce(gifts,0);
  -- The client selects a milestone only. The locked row decides eligibility
  -- and the seed determines the item. Neither reset nor undo clears a gift.
  if p_gift is not null then
    gift_bit := 1 << (p_gift / 5 - 1);
    if (gifts & gift_bit) = 0 then
      if chosen is null or growth < p_gift then return jsonb_build_object('error','invalid'); end if;
      gifts := gifts | gift_bit;
      update app_private.postcard_gardens set opened=gifts where account=expected_account and member=me.id;
    end if;
  end if;
  -- The same row lock serializes the first planting across devices.
  if p_done and chosen is null and p_seed is null then return jsonb_build_object('error','invalid'); end if;
  if p_seed is not null and chosen is not null and chosen <> p_seed then
    return jsonb_build_object('error','changed');
  end if;
  new_marks := old_marks;
  if p_done is not null then
    new_marks := case when p_done then old_marks | (1 << dow) else old_marks & ~(1 << dow) end;
    if new_marks <> old_marks then
      -- Idempotent retries, including undo/recheck on the seventh day.
      -- Only crossing zero changes the weekly stage. Undoing one day of
      -- several keeps this week's growth. Keep the actual count past week 25
      -- so undo in later weeks cannot take away the mature tree.
      growth := growth + (new_marks>0)::integer - (old_marks>0)::integer;
      chosen := case when growth=0 then null else coalesce(chosen,p_seed) end;
      plants := plants + (new_marks=127)::integer - (old_marks=127)::integer;
      update app_private.postcard_gardens set week_start=sunday, marks=new_marks, garden=plants, growth_weeks=growth, seed=chosen
        where account=expected_account and member=me.id;
    end if;
  end if;
  return jsonb_build_object('marks',new_marks,'garden',plants,'stage',least(25,growth),'seed',chosen,'opened',gifts);
end $$;
revoke all on function public.my_postcard_challenge(uuid,uuid,date,boolean,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.my_postcard_challenge(uuid,uuid,date,boolean,text,integer) to authenticated;

-- A check never creates a note. Explicit saves contain only the user's own
-- textarea, one entry per topic and day. Never replace another tab's entry.
create table app_private.postcard_notes (
  id uuid primary key default gen_random_uuid(),
  account uuid not null references auth.users(id) on delete cascade,
  member uuid not null references public.members(id) on delete cascade,
  day date not null,
  topic text not null check (topic in ('greeting','thanks','prayer','rest','word','care')),
  body text not null check (length(body) between 1 and 1500 and body ~ '[^[:space:]]'),
  unique(account,member,day,topic)
);
alter table app_private.postcard_notes enable row level security;
revoke all on app_private.postcard_notes from public,anon,authenticated,service_role;

create function public.my_postcard_notes(expected_account uuid, expected_member uuid, op text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  me public.members := app_private.space_actor(expected_account,expected_member);
  today date := (clock_timestamp() at time zone 'America/Los_Angeles')::date;
  sunday date := today - extract(dow from today)::integer;
  inserted uuid;
begin
  if args->>'day' is distinct from to_char(today,'YYYY-MM-DD') then return jsonb_build_object('error','changed'); end if;
  if op='postcard_save' then
    if jsonb_typeof(args->'body') is distinct from 'string' or jsonb_typeof(args->'topic') is distinct from 'string'
      then return null; end if;
    insert into app_private.postcard_notes(account,member,day,topic,body)
      values(expected_account,me.id,today,args->>'topic',args->>'body')
      on conflict do nothing returning id into inserted;
    return jsonb_build_object('saved', inserted is not null or exists(
      select from app_private.postcard_notes where account=expected_account and member=me.id
        and day=today and topic=args->>'topic' and body=args->>'body'));
  elsif op='postcard_delete' then
    delete from app_private.postcard_notes where account=expected_account and member=me.id
      and day between sunday and today and id=(args->>'id')::uuid;
    return jsonb_build_object('deleted',true);
  elsif op='postcard_list' then
    return jsonb_build_object('items',coalesce((
      select jsonb_agg(jsonb_build_object('id',id,'day',day,'topic',topic,'body',body) order by day desc,topic)
        from app_private.postcard_notes where account=expected_account and member=me.id
          and day between sunday and today),'[]'::jsonb));
  end if;
  return null;
end $$;
revoke all on function public.my_postcard_notes(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.my_postcard_notes(uuid,uuid,text,jsonb) to authenticated;

-- Seattle midnight is 07:00 or 08:00 UTC. Neither pass touches the new week.
-- Reads independently mask expired weeks even if the scheduler is delayed.
do $schedule$
begin
  if exists (select from pg_catalog.pg_available_extensions where name='pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('newavely-postcard-week-reset', '0 7,8 * * 0', $reset$
      update app_private.postcard_gardens set marks=0, week_start=null
        where week_start + 7 <= (now() at time zone 'America/Los_Angeles')::date;
      delete from app_private.postcard_notes
        where day < (now() at time zone 'America/Los_Angeles')::date
          - extract(dow from now() at time zone 'America/Los_Angeles')::integer;
    $reset$);
  end if;
end $schedule$;
