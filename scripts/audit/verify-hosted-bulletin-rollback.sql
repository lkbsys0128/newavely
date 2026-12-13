-- Explicitly verified isolated test project only, never Production.
-- No existing bulletin is modified; synthetic identity and writes all roll back.
begin;
set local statement_timeout = '20s';
set local lock_timeout = '3s';
create temporary table bulletin_probe_results(
  role_name text, member_state text, expected_allowed boolean, allowed boolean,
  draft_private boolean, publication_ok boolean, edit_private boolean,
  conflict_blocked boolean, deletion_ok boolean, audit_ok boolean
) on commit drop;
do $$
declare
  actor_auth uuid := gen_random_uuid();
  actor_id uuid := gen_random_uuid();
  probe_date date := '2099-12-27';
  payload jsonb;
  baseline jsonb;
  public_result jsonb;
  role_name text;
  member_state text;
  expected boolean;
  allowed boolean;
  draft_private boolean;
  publication_ok boolean;
  edit_private boolean;
  conflict_blocked boolean;
  deletion_ok boolean;
  before_audits integer;
begin
  if current_user <> 'postgres' then raise exception 'Isolated maintenance connection required'; end if;
  if exists(select 1 from public.bulletin where event_date >= probe_date) then
    raise exception 'Synthetic date must be unused and later than existing bulletins';
  end if;
  select jsonb_build_object('time','14:00','sections',jsonb_agg(jsonb_build_object(
    'title',title,'visible',n<>2,'rows',case when n in (1,2) then jsonb_build_array(jsonb_build_object(
      'id','fixture','title','AUDIT original','body','Synthetic rollback only',
      'person','','url','','image','','standing',false
    )) else '[]'::jsonb end) order by n)) into payload
    from unnest(array['예배 순서','광고','말씀노트','캘린더','섬기는 사람들']) with ordinality as s(title,n);
  insert into auth.users(id,raw_user_meta_data)
    values(actor_auth,'{"audit_fixture":"bulletin-rollback"}');
  insert into public.members(id,auth_user_id,name,role,status,custom_fields)
    values(actor_id,actor_auth,'AUDIT bulletin actor','admin','active','{"audit_fixture":"bulletin-rollback"}');
  perform set_config('request.jwt.claim.sub',actor_auth::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor_auth,'role','authenticated')::text,true);
  set local role anon;
  baseline := public.get_public_bulletin();
  reset role;
  foreach role_name in array array['owner','admin','leader','staff','assistant','welcome','member'] loop
    foreach member_state in array array['active','care','new','inactive'] loop
      update public.members set role=role_name::public.member_role,status=member_state::public.member_status where id=actor_id;
      expected := role_name in ('owner','admin') and member_state in ('active','care');
      select count(*) into before_audits from public.audit_logs where actor_member_id=actor_id;
      allowed := false;
      set local role authenticated;
      begin
        perform public.save_web_bulletin('AUDIT rollback bulletin',probe_date,payload,0,false);
        allowed := true;
      exception when others then null;
      end;
      set local role anon;
      draft_private := public.get_public_bulletin() is not distinct from baseline;
      reset role;
      publication_ok := true; edit_private := true; conflict_blocked := true; deletion_ok := true;
      if allowed then
        set local role authenticated;
        perform public.save_web_bulletin('AUDIT rollback bulletin',probe_date,payload,1,true);
        set local role anon;
        public_result := public.get_public_bulletin();
        publication_ok := public_result->>'event_date'=probe_date::text
          and jsonb_array_length(public_result->'content'->'sections')=4
          and public_result->'content'->'sections'->0->'rows'->0->>'title'='AUDIT original'
          and not (public_result ? 'draft_content');
        set local role authenticated;
        perform public.save_web_bulletin('AUDIT unpublished edit',probe_date,
          jsonb_set(payload,'{sections,0,rows,0,title}','"AUDIT edited"'),2,false);
        conflict_blocked := false;
        begin
          perform public.save_web_bulletin('AUDIT stale overwrite',probe_date,payload,2,true);
        exception when others then conflict_blocked := true;
        end;
        set local role anon;
        public_result := public.get_public_bulletin();
        edit_private := public_result->>'title'='AUDIT rollback bulletin'
          and public_result->'content'->'sections'->0->'rows'->0->>'title'='AUDIT original';
        set local role authenticated;
        deletion_ok := false;
        begin
          perform public.delete_bulletin(probe_date,2);
        exception when sqlstate '40001' then deletion_ok := true;
        end;
        perform public.delete_bulletin(probe_date,3);
        set local role anon;
        deletion_ok := deletion_ok and public.get_public_bulletin() is not distinct from baseline;
        reset role;
      end if;
      insert into bulletin_probe_results values(role_name,member_state,expected,allowed,
        draft_private,publication_ok,edit_private,conflict_blocked,
        deletion_ok and not exists(select 1 from public.bulletin where event_date=probe_date),
        (select count(*)=before_audits + case when allowed then 4 else 0 end
          from public.audit_logs where actor_member_id=actor_id));
    end loop;
  end loop;
end;
$$;
select *,allowed=expected_allowed and draft_private and publication_ok and edit_private
  and conflict_blocked and deletion_ok and audit_ok as passed
from bulletin_probe_results order by role_name,member_state;
rollback;
