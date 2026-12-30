-- Run only in an empty, disposable PostgreSQL database. All fixtures roll back.
\set ON_ERROR_STOP on
begin;
do $$ begin
  if to_regclass('public.members') is not null or to_regclass('public.prayer_meetings') is not null
    or to_regclass('public.prayer_generation_requests') is not null then
    raise exception 'Use an empty disposable database, never production.';
  end if;
end $$;
create role anon;
create role authenticated;
create role service_role;
create schema auth;
-- Match the two JWT settings used by Supabase, including the newer claims JSON.
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),
    nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
$$;
grant usage on schema auth to anon, authenticated;
create table members(id uuid primary key, auth_user_id uuid unique, status text, role text);
create function current_member_id() returns uuid language sql stable security definer set search_path=public as $$
  select id from members where auth_user_id=auth.uid()
$$;
create function current_member_status() returns text language sql stable security definer set search_path=public as $$
  select status from members where auth_user_id=auth.uid()
$$;
create function is_registered_member() returns boolean language sql stable security definer set search_path=public as $$
  select auth.uid() is not null and coalesce(current_member_status() in ('active','care'),false)
$$;
create table test_audit(action text, actor_member_id uuid, actor_auth_user_id uuid, target_id uuid, before_data jsonb, after_data jsonb, metadata jsonb);
create function record_audit_log(text,text,uuid,jsonb default null,jsonb default null,jsonb default '{}')
returns uuid language plpgsql security definer set search_path=public as $$ begin
  insert into test_audit values($1,current_member_id(),auth.uid(),$3,$4,$5,$6); return $3;
end $$;
insert into members values
  ('11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111','active','member'),
  ('22222222-2222-4222-8222-222222222222','22222222-2222-4222-8222-222222222222','active','member'),
  ('33333333-3333-4333-8333-333333333333','33333333-3333-4333-8333-333333333333','care','assistant'),
  ('44444444-4444-4444-8444-444444444444','44444444-4444-4444-8444-444444444444','new','member'),
  ('55555555-5555-4555-8555-555555555555','55555555-5555-4555-8555-555555555555','inactive','owner');
\ir ../../db/041_prayer_meetings.sql
\ir ../../db/042_prayer_source_links.sql
\ir ../../db/044_prayer_registered_members.sql
\ir ../../db/046_prayer_templates.sql
\ir ../../db/047_prayer_bible_links.sql
\ir ../../db/048_prayer_multiple_links.sql
\ir ../../db/049_prayer_link_labels.sql
\ir ../../db/052_prayer_generation_requests.sql
\ir ../../db/053_prayer_responses_dispatch.sql
\ir ../../db/054_prayer_server_completion.sql
\ir ../../db/055_prayer_research_tools.sql
\ir ../../db/056_prayer_api_usage.sql
\ir ../../db/057_prayer_variable_songs.sql
\ir ../../db/059_prayer_score_pages.sql

create function test_assert(condition boolean, message text) returns void language plpgsql as $$ begin
  if condition is distinct from true then raise exception '%',message using errcode='XX000'; end if;
end $$;
create function test_expect_error(command text, codes text[] default array['P0001']) returns void language plpgsql as $$ begin
  begin execute command;
    raise exception 'Expected rejection: %',command using errcode='XX000';
  exception when others then if not (sqlstate=any(codes)) then raise; end if; end;
end $$;
create function test_token_hash(token text) returns text language sql immutable as $$ select encode(sha256(convert_to(token,'UTF8')),'hex') $$;
create function test_generation_input(event_date text) returns jsonb language sql immutable as $$
  select jsonb_build_object('eventDate',event_date,'beforeSongs',jsonb_build_array('목마른 사슴','그 사랑 얼마나'),
    'afterSongs',jsonb_build_array('내 이름 아시죠','주의 아름다움은 말로 다'))
$$;
create function test_generation_result(event_date text) returns jsonb language sql volatile as $$
  select jsonb_build_object('songs',(
    select jsonb_agg(jsonb_build_object('requestedTitle',title,'title',title,'artist','테스트 가수 '||position,
      'lyricsUrl','https://music.bugs.co.kr/track/'||position,'scoreImageUrl','https://example.com/score-'||position||'.png',
      'scoreSourceUrl','https://example.com/song-'||position,'scoreKey','C','lyricsVerified',true,'scoreImageVerified',true,
      'verifiedAt',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) order by position)
    from jsonb_array_elements_text((test_generation_input(event_date)->'beforeSongs')||(test_generation_input(event_date)->'afterSongs')) with ordinality as songs(title,position)
  ),'devotional',jsonb_build_object('date',event_date,'title','검증된 말씀 제목','book',30,'chapter',1,'passage','아모스 1:9–15',
    'sourceUrl','https://www.duranno.com/qt/view/bible.asp?qtDate='||event_date,'verifiedAt',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),'notes',jsonb_build_array('검증한 자료만 사용했습니다.'))
$$;
create function test_generation_entries(event_date text) returns jsonb language plpgsql volatile as $$
declare result jsonb:=test_generation_result(event_date); entries jsonb:='[]'; i integer; song jsonb;
begin
  for i in 0..7 loop
    if i in (1,2,5,6) then
      song:=result->'songs'->(case when i<3 then i-1 else i-3 end);
      entries:=entries||jsonb_build_array(jsonb_build_object('title','찬양','detail',song->>'title','sourceUrl',song->>'lyricsUrl',
        'additionalSourceUrls',jsonb_build_array(song->>'scoreImageUrl'),'sourceLabels',jsonb_build_object(song->>'lyricsUrl','가사',song->>'scoreImageUrl','악보')));
    elsif i=4 then
      entries:=entries||jsonb_build_array(jsonb_build_object('title','묵상/나눔','detail',E'아모스 1:9–15\n생명의삶 — 검증된 말씀 제목',
        'sourceUrl','http://www.holybible.or.kr/mobile/B_GAE/cgi-m/bibleftxt.php?VR=GAE&VL=30&CN=1&CV=99'));
    else
      entries:=entries||jsonb_build_array(jsonb_build_object('title','기도','detail',
        case i when 0 then '시작기도' when 3 then E'릴레이 기도\n마무리 기도' else E'통성기도\n마무리 기도' end));
    end if;
  end loop;
  return entries;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","marker":"original"}',true);
-- An ordinary active member can delegate; retrying the identical request is free.
select test_assert(create_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001',test_generation_input('2026-11-07'),test_token_hash(repeat('a',43)))->>'status'='queued','Member request rejected');
select test_assert(create_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001',test_generation_input('2026-11-07'),test_token_hash(repeat('a',43)))->>'id'='aaaaaaaa-0000-4000-8000-000000000001','Idempotent retry changed ID');
select test_assert(jsonb_array_length(list_prayer_generation_requests())=1,'Retry duplicated request');
select test_assert(not (get_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001') ?| array['token_hash','requester_auth_user_id','member_id','api_trigger_id','run_id','conversation_url','result']),'Private request fields leaked');
select test_expect_error($cmd$select create_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001',test_generation_input('2026-11-08'),test_token_hash(repeat('a',43)))$cmd$);
select test_expect_error($cmd$select create_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001',test_generation_input('2026-11-07'),test_token_hash(repeat('b',43)))$cmd$);
select test_expect_error($cmd$select create_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000002',test_generation_input('2026-11-07'),test_token_hash(repeat('b',43)))$cmd$);
select test_expect_error($cmd$select create_prayer_generation_request(gen_random_uuid(),test_generation_input('2026-02-30'),test_token_hash(repeat('a',43)))$cmd$);
select test_expect_error($cmd$select create_prayer_generation_request(gen_random_uuid(),jsonb_set(test_generation_input('2026-11-08'),'{beforeSongs}','["1","2","3","4","5","6","7"]'),test_token_hash(repeat('a',43)))$cmd$);
select test_expect_error($cmd$select create_prayer_generation_request(gen_random_uuid(),test_generation_input('2026-11-08'),'short')$cmd$);
select test_expect_error($cmd$select * from prayer_generation_requests$cmd$,array['42501']);
select test_expect_error($cmd$update prayer_generation_requests set status='completed'$cmd$,array['42501']);
select test_expect_error($cmd$select lock_prayer_generation_callback('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43))$cmd$,array['42501']);

-- Another member cannot observe/cancel/adopt a request or race its fixed date.
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","marker":"other"}',true);
select test_assert(get_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001') is null,'Cross-owner request leak');
select test_assert(list_prayer_generation_requests()='[]'::jsonb,'Cross-owner list leak');
select test_expect_error($cmd$select cancel_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001')$cmd$);
select test_expect_error($cmd$select claim_prayer_generation_poll('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43))$cmd$);
select test_expect_error($cmd$select mark_prayer_generation_dispatched('aaaaaaaa-0000-4000-8000-000000000001','agtch_test','apirun_test','https://chatgpt.com/c/test')$cmd$);
select test_expect_error($cmd$select create_prayer_generation_request('bbbbbbbb-0000-4000-8000-000000000001',test_generation_input('2026-11-07'),test_token_hash(repeat('b',43)))$cmd$);

-- The anonymous transport has no access without the request-specific capability.
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select set_config('request.jwt.claims','{"role":"anon"}',true);
select test_expect_error($cmd$select get_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001')$cmd$,array['42501']);
select test_expect_error($cmd$select create_prayer_generation_request(gen_random_uuid(),test_generation_input('2026-11-09'),test_token_hash(repeat('a',43)))$cmd$,array['42501']);
select test_expect_error($cmd$select get_prayer_generation_task('aaaaaaaa-0000-4000-8000-000000000001',repeat('b',43))$cmd$);
select test_expect_error($cmd$select report_prayer_generation_status('aaaaaaaa-0000-4000-8000-000000000001',repeat('b',43),'running','확인 중')$cmd$);
select test_expect_error($cmd$select complete_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001',repeat('b',43),test_generation_entries('2026-11-07'),test_generation_result('2026-11-07'))$cmd$);
select test_assert(get_prayer_generation_task('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43))->'input'=test_generation_input('2026-11-07'),'Scoped task unavailable');
select test_assert(not (get_prayer_generation_task('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43)) ?| array['token_hash','member_id','requester_auth_user_id','result']),'Callback exposed unrelated fields');
select test_assert(report_prayer_generation_status('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43),'running','찬양 자료 확인 중')->>'status'='running','Callback progress failed');
select test_expect_error($cmd$select report_prayer_generation_status('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43),'completed','가짜 완료')$cmd$);

-- Reject wrong dates, reordered songs, unverified images, and devotional links.
select test_expect_error($cmd$select complete_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43),test_generation_entries('2026-11-08'),test_generation_result('2026-11-08'))$cmd$);
select test_expect_error($cmd$select complete_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43),test_generation_entries('2026-11-07'),jsonb_set(test_generation_result('2026-11-07'),'{songs,0,requestedTitle}','"다른 곡"'))$cmd$);
select test_expect_error($cmd$select complete_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43),test_generation_entries('2026-11-07'),jsonb_set(test_generation_result('2026-11-07'),'{songs,0,scoreImageVerified}','false'))$cmd$);
select test_expect_error($cmd$select complete_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43),jsonb_set(test_generation_entries('2026-11-07'),'{4,sourceUrl}','"https://www.duranno.com/qt/"'),test_generation_result('2026-11-07'))$cmd$);
select test_expect_error($cmd$select complete_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43),jsonb_set(test_generation_entries('2026-11-07'),'{4,additionalSourceUrls}','["https://www.fondant.kr/"]'),test_generation_result('2026-11-07'))$cmd$);
select test_expect_error($cmd$select complete_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43),jsonb_set(test_generation_entries('2026-11-07'),'{0,detail}','"시작기도 이전 담당자"'),test_generation_result('2026-11-07'))$cmd$);

-- A devotional page must never re-enter the published meeting as an image link.
do $$ declare result jsonb; entries jsonb; url text; bad_passage text; begin
  foreach url in array array['https://www.duranno.com/qt/view/bible.asp?qtDate=2026-11-07','https://cdn.FONDANT.kr:443/series/episode.png','https://media.CGNTV.net:444/episode.png'] loop
    result:=jsonb_set(test_generation_result('2026-11-07'),'{songs,0,scoreImageUrl}',to_jsonb(url));
    entries:=jsonb_set(test_generation_entries('2026-11-07'),'{1,additionalSourceUrls}',jsonb_build_array(url));
    entries:=jsonb_set(entries,'{1,sourceLabels}',jsonb_build_object('https://music.bugs.co.kr/track/1','가사',url,'악보'));
    begin
      perform complete_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43),entries,result);
      raise exception 'Devotional URL was published as score image' using errcode='XX000';
    exception when sqlstate 'P0001' then null; end;
  end loop;
  foreach bad_passage in array array['아모스 1:9–10:5','아모스 1:15–9','나훔 1:9–15'] loop
    result:=jsonb_set(test_generation_result('2026-11-07'),'{devotional,passage}',to_jsonb(bad_passage));
    entries:=jsonb_set(test_generation_entries('2026-11-07'),'{4,detail}',to_jsonb(bad_passage||E'\n생명의삶 — 검증된 말씀 제목'));
    begin
      perform complete_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43),entries,result);
      raise exception 'Invalid scripture range was accepted' using errcode='XX000';
    exception when sqlstate 'P0001' then null; end;
  end loop;
end $$;

-- Stale/future timestamps and capability echoes cannot be stored or published.
select test_expect_error($cmd$select complete_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43),test_generation_entries('2026-11-07'),jsonb_set(test_generation_result('2026-11-07'),'{songs,0,verifiedAt}','"2001-01-01T00:00:00Z"'))$cmd$);
select test_expect_error($cmd$select complete_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43),test_generation_entries('2026-11-07'),jsonb_set(test_generation_result('2026-11-07'),'{devotional,verifiedAt}',to_jsonb(to_char((clock_timestamp()+interval '10 minutes') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))))$cmd$);
select test_expect_error($cmd$select complete_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43),test_generation_entries('2026-11-07'),jsonb_set(test_generation_result('2026-11-07'),'{songs,0,verifiedAt}','"2026-02-30T00:00:00Z"'))$cmd$);
select test_expect_error($cmd$select complete_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43),test_generation_entries('2026-11-07'),jsonb_set(test_generation_result('2026-11-07'),'{songs,0,artist}',to_jsonb(repeat('a',43))))$cmd$);
select test_expect_error($cmd$select report_prayer_generation_status('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43),'running',repeat('a',43))$cmd$);
select test_expect_error($cmd$select complete_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43),test_generation_entries('2026-11-07'),jsonb_set(test_generation_result('2026-11-07'),'{notes}',jsonb_build_array(repeat('x',301))))$cmd$);

-- Provider bookkeeping and polling cannot change the original callback progress.
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select test_assert(mark_prayer_generation_dispatched('aaaaaaaa-0000-4000-8000-000000000001','agtch_test','apirun_test','https://chatgpt.com/c/test')->>'status'='running','Late dispatch regressed progress');
select test_expect_error($cmd$select claim_prayer_generation_poll('aaaaaaaa-0000-4000-8000-000000000001',null)$cmd$);
select test_expect_error($cmd$select claim_prayer_generation_poll('aaaaaaaa-0000-4000-8000-000000000001',repeat('b',43))$cmd$);
select test_assert(claim_prayer_generation_poll('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43))->>'run_id'='apirun_test','First poll lease unavailable');
select test_assert(claim_prayer_generation_poll('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43)) is null,'Poll lease did not throttle');
select test_expect_error($cmd$select mark_prayer_generation_dispatched('aaaaaaaa-0000-4000-8000-000000000001','agtch_other','apirun_other','https://chatgpt.com/c/test')$cmd$);

-- A valid capability saves as its delegating member, then restores the caller.
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","marker":"preserve"}',true);
select test_assert(complete_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43),test_generation_entries('2026-11-07'),test_generation_result('2026-11-07'))->>'status'='completed','Valid result not saved');
select test_assert(auth.uid()='22222222-2222-4222-8222-222222222222'::uuid,'JWT subject not restored');
select test_assert(current_setting('request.jwt.claims')='{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","marker":"preserve"}','JWT claims not restored');
select test_assert(complete_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43),'[]','{}')->>'status'='completed','Completed retry was not idempotent');
select test_assert(report_prayer_generation_status('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43),'failed','늦은 실패')->>'status'='completed','Callback changed completed job');
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select test_assert(fail_prayer_generation_dispatch('aaaaaaaa-0000-4000-8000-000000000001','늦은 API 실패')->>'status'='completed','Provider failure changed completed job');
select test_assert(cancel_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001')->>'status'='completed','Cancel changed completed job');
select test_assert(claim_prayer_generation_poll('aaaaaaaa-0000-4000-8000-000000000001',repeat('a',43)) is null,'Completed request still polled');
select test_assert(get_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001')#>>'{result_summary,songs,0,title}'='목마른 사슴','Result summary missing');
select test_assert(not ((get_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000001')->'result_summary')::text like '%duranno%'),'Private research URL leaked in summary');
reset role;
select test_assert((select count(*) from prayer_meetings)=1,'Idempotent completion created duplicate meetings');
select test_assert((select count(*) from test_audit where action='prayer.create')=1,'Prayer audit duplicated');
select test_assert((select actor_auth_user_id from test_audit where action='prayer.create')='11111111-1111-4111-8111-111111111111'::uuid,'Prayer audit attributed to callback caller');
select test_assert((select actor_auth_user_id from test_audit where action='prayer_generation.complete')='11111111-1111-4111-8111-111111111111'::uuid,'Generation audit missing delegator');
select test_assert(not exists(select 1 from test_audit a where strpos(to_jsonb(a)::text,repeat('a',43))>0),'Capability leaked to audit');
select test_assert((select entries from prayer_meetings where event_date='2026-11-07')=test_generation_entries('2026-11-07'),'Saved order changed');

-- Registration may be revoked or relinked after enqueue and before callback.
set local role authenticated;
select create_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000002',test_generation_input('2026-11-08'),test_token_hash(repeat('b',43)));
reset role;
update members set status='inactive' where id='11111111-1111-4111-8111-111111111111';
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select set_config('request.jwt.claims','{"role":"anon"}',true);
select test_expect_error($cmd$select complete_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000002',repeat('b',43),test_generation_entries('2026-11-08'),test_generation_result('2026-11-08'))$cmd$);
reset role;
update members set status='active',auth_user_id=null where id='11111111-1111-4111-8111-111111111111';
set local role anon;
select test_expect_error($cmd$select get_prayer_generation_task('aaaaaaaa-0000-4000-8000-000000000002',repeat('b',43))$cmd$);
reset role;
update members set auth_user_id='11111111-1111-4111-8111-111111111111' where id='11111111-1111-4111-8111-111111111111';
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select cancel_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000002');
set local role anon;
select test_expect_error($cmd$select complete_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000002',repeat('b',43),test_generation_entries('2026-11-08'),test_generation_result('2026-11-08'))$cmd$);

-- Expiration is enforced by callbacks and materialized by the member's next read.
set local role authenticated;
select create_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000003',test_generation_input('2026-11-09'),test_token_hash(repeat('c',43)));
reset role;
update prayer_generation_requests set expires_at=clock_timestamp()-interval '1 second' where id='aaaaaaaa-0000-4000-8000-000000000003';
set local role anon;
select test_expect_error($cmd$select complete_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000003',repeat('c',43),test_generation_entries('2026-11-09'),test_generation_result('2026-11-09'))$cmd$);
set local role authenticated;
select test_assert(get_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000003')->>'status'='failed','Expired request left running');

-- A manually created meeting wins a date conflict; the agent never overwrites it.
select create_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000004',test_generation_input('2026-11-10'),test_token_hash(repeat('d',43)));
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select save_prayer_meeting(null,0,'2026-11-10','[{"title":"기도","detail":"수동으로 작성한 기도회"}]');
set local role anon;
select test_assert(complete_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000004',repeat('d',43),test_generation_entries('2026-11-10'),test_generation_result('2026-11-10'))->>'status'='needs_input','Date conflict not surfaced');
reset role;
select test_assert((select entries->0->>'detail' from prayer_meetings where event_date='2026-11-10')='수동으로 작성한 기도회','Existing meeting overwritten');

-- Even a failure inside the existing save RPC restores caller identity and rolls back.
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select create_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000005',test_generation_input('2026-11-11'),test_token_hash(repeat('e',43)));
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select set_config('request.jwt.claims','{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","marker":"error"}',true);
select test_expect_error($cmd$select complete_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000005',repeat('e',43),jsonb_set(test_generation_entries('2026-11-11'),'{4,sourceLabels}','{"http://www.holybible.or.kr/mobile/B_GAE/cgi-m/bibleftxt.php?VR=GAE&VL=30&CN=1&CV=99":true}'),test_generation_result('2026-11-11'))$cmd$);
select test_assert(auth.uid()='22222222-2222-4222-8222-222222222222'::uuid,'Error left requester identity installed');
select test_assert(current_setting('request.jwt.claims')='{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","marker":"error"}','Error lost original JWT claims');
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select test_assert(get_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000005')->>'status'='queued','Failed save changed job');
select test_assert(report_prayer_generation_status('aaaaaaaa-0000-4000-8000-000000000005',repeat('e',43),'needs_input','동명곡 확인이 필요합니다.')->>'status'='needs_input','Needs-input status missing');
select test_assert(fail_prayer_generation_dispatch('aaaaaaaa-0000-4000-8000-000000000005','늦은 실패')->>'status'='needs_input','Late dispatch error hid needs-input');
reset role;
select test_assert(not exists(select 1 from prayer_meetings where event_date in ('2026-11-08','2026-11-09','2026-11-11')),'Failed/revoked/expired writes persisted');

-- Pending, inactive and unlinked users cannot enqueue or read generation jobs.
set local role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
select test_expect_error($cmd$select create_prayer_generation_request(gen_random_uuid(),test_generation_input('2026-12-01'),test_token_hash(repeat('p',43)))$cmd$);
select test_expect_error($cmd$select list_prayer_generation_requests()$cmd$);
select set_config('request.jwt.claim.sub','55555555-5555-4555-8555-555555555555',true);
select test_expect_error($cmd$select create_prayer_generation_request(gen_random_uuid(),test_generation_input('2026-12-01'),test_token_hash(repeat('p',43)))$cmd$);
select set_config('request.jwt.claim.sub','66666666-6666-4666-8666-666666666666',true);
select test_expect_error($cmd$select create_prayer_generation_request(gen_random_uuid(),test_generation_input('2026-12-01'),test_token_hash(repeat('p',43)))$cmd$);

-- Two in-flight requests and five admissions/hour are enforced independently.
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select create_prayer_generation_request('bbbbbbbb-0000-4000-8000-000000000002',test_generation_input('2026-12-01'),test_token_hash(repeat('f',43)));
select create_prayer_generation_request('bbbbbbbb-0000-4000-8000-000000000003',test_generation_input('2026-12-02'),test_token_hash(repeat('g',43)));
select test_expect_error($cmd$select create_prayer_generation_request('bbbbbbbb-0000-4000-8000-000000000004',test_generation_input('2026-12-03'),test_token_hash(repeat('h',43)))$cmd$);
select cancel_prayer_generation_request('bbbbbbbb-0000-4000-8000-000000000002');
select cancel_prayer_generation_request('bbbbbbbb-0000-4000-8000-000000000003');
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
do $$ declare i integer; id uuid; saved jsonb; begin
  for i in 1..5 loop
    id:=('cccccccc-0000-4000-8000-00000000000'||i)::uuid;
    saved:=create_prayer_generation_request(id,test_generation_input('2026-12-1'||i),test_token_hash(repeat('z',43)));
    if saved->>'status'<>'queued' then raise exception 'Care member could not create'; end if;
    perform cancel_prayer_generation_request(id);
  end loop;
end $$;
select test_expect_error($cmd$select create_prayer_generation_request('cccccccc-0000-4000-8000-000000000006',test_generation_input('2026-12-16'),test_token_hash(repeat('z',43)))$cmd$);
select test_assert(create_prayer_generation_request('cccccccc-0000-4000-8000-000000000001',test_generation_input('2026-12-11'),test_token_hash(repeat('z',43)))->>'status'='cancelled','Idempotent retry hit admission limit');

-- A stale pending request from another member cannot permanently reserve a date.
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select create_prayer_generation_request('bbbbbbbb-0000-4000-8000-000000000005',test_generation_input('2026-12-20'),test_token_hash(repeat('j',43)));
reset role;
update prayer_generation_requests set expires_at=clock_timestamp()-interval '1 second' where id='bbbbbbbb-0000-4000-8000-000000000005';
update prayer_generation_requests set created_at=clock_timestamp()-interval '2 hours' where member_id='11111111-1111-4111-8111-111111111111';
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select test_assert(create_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000006',test_generation_input('2026-12-20'),test_token_hash(repeat('k',43)))->>'status'='queued','Expired foreign request blocked date');
select cancel_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000006');

-- Older active requests must remain visible and cancellable despite newer history.
select create_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000007',test_generation_input('2027-01-01'),test_token_hash(repeat('l',43)));
select create_prayer_generation_request('aaaaaaaa-0000-4000-8000-000000000008',test_generation_input('2027-01-02'),test_token_hash(repeat('m',43)));
reset role;
update prayer_generation_requests set created_at=clock_timestamp()-interval '6 hours',expires_at=clock_timestamp()+interval '18 hours'
  where id='aaaaaaaa-0000-4000-8000-000000000007';
update prayer_generation_requests set created_at=clock_timestamp()-interval '5 hours',expires_at=clock_timestamp()+interval '19 hours'
  where id='aaaaaaaa-0000-4000-8000-000000000008';
insert into prayer_generation_requests(id,member_id,requester_auth_user_id,event_date,input,token_hash,status,created_at)
select ('dddddddd-0000-4000-8000-00000000000'||i)::uuid,
  '11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111',date '2027-02-01'+i,
  test_generation_input((date '2027-02-01'+i)::text),test_token_hash(repeat('n',43)),'failed',
  clock_timestamp()-interval '55 minutes'-(i-1)*interval '10 minutes'
from generate_series(1,5) as history(i);
set local role authenticated;
do $$ declare listed jsonb; begin
  listed:=list_prayer_generation_requests();
  perform test_assert(jsonb_array_length(listed)=5,'Request history limit changed');
  perform test_assert(listed->0->>'id'='aaaaaaaa-0000-4000-8000-000000000008','Newer active request hidden by terminal history');
  perform test_assert(listed->1->>'id'='aaaaaaaa-0000-4000-8000-000000000007','Older active request hidden by terminal history');
  perform test_assert(cancel_prayer_generation_request((listed->0->>'id')::uuid)->>'status'='cancelled','Visible active request could not be cancelled');
  perform test_assert(cancel_prayer_generation_request((listed->1->>'id')::uuid)->>'status'='cancelled','Older active request could not be cancelled');
end $$;

-- Responses dispatch is single-attempt, owner/capability scoped and cannot change run IDs.
reset role;
update prayer_generation_requests set created_at=clock_timestamp()-interval '2 hours';
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select create_prayer_generation_request('eeeeeeee-0000-4000-8000-000000000001',test_generation_input('2027-03-01'),test_token_hash(repeat('r',43)));
select test_expect_error($cmd$select reserve_prayer_response_dispatch('eeeeeeee-0000-4000-8000-000000000001',repeat('x',43))$cmd$);
select test_assert(reserve_prayer_response_dispatch('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43)),'Initial dispatch not reserved');
select test_assert(not reserve_prayer_response_dispatch('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43)),'Duplicate dispatch allowed');
select test_expect_error($cmd$select mark_prayer_response_dispatched('eeeeeeee-0000-4000-8000-000000000001',repeat('x',43),'resp_test')$cmd$);
select mark_prayer_response_dispatched('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43),'resp_test');
select mark_prayer_response_dispatched('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43),'resp_test');
select test_expect_error($cmd$select mark_prayer_response_dispatched('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43),'resp_other')$cmd$);
select test_assert(claim_prayer_generation_poll('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43))->>'api_trigger_id'='responses_v1','Response poll provider missing');
reset role;
update prayer_generation_requests set polled_at=null where id='eeeeeeee-0000-4000-8000-000000000001';
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select test_expect_error($cmd$select claim_prayer_response_result('eeeeeeee-0000-4000-8000-000000000001',repeat('x',43))$cmd$);
select test_assert(claim_prayer_response_result('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43))->>'run_id'='resp_test','Worker cannot claim');
select test_assert(claim_prayer_response_result('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43))->>'state'='busy','Duplicate worker not throttled');
-- Capability-only continuations serialize contenders and never reclaim uncertain POSTs.
select test_expect_error($cmd$select reserve_prayer_research_step('eeeeeeee-0000-4000-8000-000000000001',repeat('x',43),'resp_test')$cmd$);
select test_expect_error($cmd$select commit_prayer_research_step('eeeeeeee-0000-4000-8000-000000000001',repeat('x',43),'resp_test','resp_next')$cmd$);
select test_assert(not reserve_prayer_research_step('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43),null),'Null previous accepted');
select test_assert(not reserve_prayer_research_step('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43),'resp_stale'),'Stale reservation accepted');
select test_assert(not commit_prayer_research_step('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43),'resp_test','resp_next'),'Commit without reservation accepted');
select test_assert(reserve_prayer_research_step('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43),'resp_test'),'Continuation not reserved');
do $$ declare i integer; begin
  for i in 1..20 loop
    perform test_assert(not reserve_prayer_research_step('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43),'resp_test'),'Serialized contender acquired duplicate reservation');
  end loop;
end $$;
select test_assert(claim_prayer_response_result('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43))->>'state'='busy','Active worker lease lost');
reset role;
select test_assert((select research_step_count=1 and research_pending_previous_id='resp_test' and research_pending_started_at is not null
  from prayer_generation_requests where id='eeeeeeee-0000-4000-8000-000000000001'),'Duplicate reservations consumed rounds');
update prayer_generation_requests set polled_at=clock_timestamp()-interval '46 seconds'
  where id='eeeeeeee-0000-4000-8000-000000000001';
set local role anon;
do $$ declare claimed jsonb; begin
  claimed:=claim_prayer_response_result('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43));
  perform test_assert(claimed->>'state'='busy','Pending continuation must stay busy after lease expiry');
end $$;
select test_assert(not commit_prayer_research_step('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43),'resp_stale','resp_next'),'Stale commit accepted');
select test_assert(not commit_prayer_research_step('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43),'resp_test','invalid'),'Invalid response accepted');
select test_assert(not commit_prayer_research_step('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43),'resp_test',null),'Null response accepted');
select test_assert(not commit_prayer_research_step('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43),'resp_test','resp_test'),'Self continuation accepted');
select test_assert(commit_prayer_research_step('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43),'resp_test','resp_1'),'Valid caller could not commit while pending');
select test_assert(commit_prayer_research_step('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43),'resp_test','resp_1'),'Identical commit retry rejected');
select test_assert(not commit_prayer_research_step('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43),'resp_other','resp_1'),'Different previous ID acknowledged');
reset role;
select test_assert((select polled_at is null and research_pending_previous_id is null and research_pending_started_at is null
  from prayer_generation_requests where id='eeeeeeee-0000-4000-8000-000000000001'),'Commit did not clear pending/lease');
set local role anon;
select test_assert(claim_prayer_response_result('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43))->>'run_id'='resp_1','New run not claimable');
do $$ declare i integer; begin
  for i in 2..8 loop
    perform test_assert(reserve_prayer_research_step('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43),'resp_'||(i-1)),'Round within cap rejected');
    perform test_assert(not commit_prayer_research_step('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43),'resp_test','resp_1'),'Stale commit acknowledged during next reservation');
    perform test_assert(commit_prayer_research_step('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43),'resp_'||(i-1),'resp_'||i),'Round commit rejected');
  end loop;
end $$;
select test_expect_error($cmd$select reserve_prayer_research_step('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43),'resp_8')$cmd$,array['P0002']);
select test_assert(claim_prayer_response_result('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43))->>'run_id'='resp_8','Eighth result must remain claimable');
reset role;
select test_assert((select research_step_count=8 and run_id='resp_8' from prayer_generation_requests
  where id='eeeeeeee-0000-4000-8000-000000000001'),'Cap or stale update corrupted state');
set local role anon;
reset role;
update members set status='inactive' where id='11111111-1111-4111-8111-111111111111';
set local role anon;
select test_expect_error($cmd$select claim_prayer_response_result('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43))$cmd$);
reset role;
update members set status='active' where id='11111111-1111-4111-8111-111111111111';
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select test_expect_error($cmd$select reserve_prayer_response_dispatch('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43))$cmd$);
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select cancel_prayer_generation_request('eeeeeeee-0000-4000-8000-000000000001');
select test_assert(not reserve_prayer_response_dispatch('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43)),'Cancelled dispatch allowed');
select test_assert(claim_prayer_response_result('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43))->>'state'='done','Cancelled worker not stopped');
select test_assert(not commit_prayer_research_step('eeeeeeee-0000-4000-8000-000000000001',repeat('r',43),'resp_7','resp_8'),'Cancelled identical commit accepted');

-- An abandoned reservation stays busy until workflow timeout, without retrying POST.
select create_prayer_generation_request('eeeeeeee-0000-4000-8000-000000000002',test_generation_input('2027-03-02'),test_token_hash(repeat('s',43)));
select reserve_prayer_response_dispatch('eeeeeeee-0000-4000-8000-000000000002',repeat('s',43));
select mark_prayer_response_dispatched('eeeeeeee-0000-4000-8000-000000000002',repeat('s',43),'resp_pending');
set local role anon;
select test_assert(reserve_prayer_research_step('eeeeeeee-0000-4000-8000-000000000002',repeat('s',43),'resp_pending'),'Pending cancellation fixture not reserved');
reset role;
update prayer_generation_requests set research_pending_started_at=clock_timestamp()-interval '2 minutes'
  where id='eeeeeeee-0000-4000-8000-000000000002';
set local role anon;
do $$ declare claimed jsonb; begin
  claimed:=claim_prayer_response_result('eeeeeeee-0000-4000-8000-000000000002',repeat('s',43));
  perform test_assert(claimed->>'state'='busy','Uncertain continuation must wait for workflow timeout');
end $$;
select test_assert(not reserve_prayer_research_step('eeeeeeee-0000-4000-8000-000000000002',repeat('s',43),'resp_pending'),'Expired reservation retried paid POST');
set local role authenticated;
select test_assert(not (get_prayer_generation_request('eeeeeeee-0000-4000-8000-000000000002') ?|
  array['research_step_count','research_pending_previous_id','research_pending_started_at','research_committed_previous_id']),'Private continuation state leaked');
select cancel_prayer_generation_request('eeeeeeee-0000-4000-8000-000000000002');
set local role anon;
select test_assert(not reserve_prayer_research_step('eeeeeeee-0000-4000-8000-000000000002',repeat('s',43),'resp_pending'),'Cancelled reservation accepted');
select test_assert(not commit_prayer_research_step('eeeeeeee-0000-4000-8000-000000000002',repeat('s',43),'resp_pending','resp_cancelled'),'Commit resurrected cancelled pending request');
select test_assert(claim_prayer_response_result('eeeeeeee-0000-4000-8000-000000000002',repeat('s',43))->>'state'='done','Cancelled pending worker not done');

-- Existing public read boundaries remain intact: latest meeting only.
-- Usage writes are capability-scoped, idempotent and contain no raw provider payload.
set local role anon;
select record_prayer_api_usage('eeeeeeee-0000-4000-8000-000000000002',repeat('s',43),
  '{"response_id":"resp_pending","stage":"research","model":"gpt-5.4","input_tokens":100,"cached_tokens":0,"output_tokens":10,"search_calls":1,"estimated_usd":0.0104,"pricing_version":"2026-11-14-standard"}');
select record_prayer_api_usage('eeeeeeee-0000-4000-8000-000000000002',repeat('s',43),
  '{"response_id":"resp_pending","stage":"research","model":"gpt-5.4","input_tokens":100,"cached_tokens":0,"output_tokens":10,"search_calls":1,"estimated_usd":0.0104,"pricing_version":"2026-11-14-standard"}');
select test_expect_error($cmd$select record_prayer_api_usage('eeeeeeee-0000-4000-8000-000000000002',repeat('x',43),'{}')$cmd$);
select test_expect_error($cmd$select * from prayer_api_usage$cmd$,array['42501']);
select test_expect_error($cmd$select get_prayer_api_usage()$cmd$,array['42501']);
reset role;
select test_assert((select count(*) from prayer_api_usage)=1,'Polling counted usage twice');
select test_assert((select status from prayer_generation_requests where id='eeeeeeee-0000-4000-8000-000000000002')='cancelled','Accounting changed generation status');
do $$ declare r text; s text; report jsonb; begin
  foreach r in array array['member','welcome','assistant','staff','leader','admin','owner'] loop
    foreach s in array array['new','inactive','active','care'] loop
      update members set role=r,status=s where id='11111111-1111-4111-8111-111111111111';
      perform set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
      if r in ('owner','admin') and s in ('active','care') then
        report:=get_prayer_api_usage();
        perform test_assert((report->>'calls')::integer=1,'Admin usage aggregation failed');
        perform test_assert((report->>'estimated_usd')::numeric=0.0104,'Usage cost changed');
        perform test_assert(report::text not like '%resp_pending%','Provider response ID leaked');
      else
        perform test_expect_error('select get_prayer_api_usage()',array['42501']);
      end if;
    end loop;
  end loop;
end $$;
update members set role='member',status='active' where id='11111111-1111-4111-8111-111111111111';
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select set_config('request.jwt.claims','{"role":"anon"}',true);
select test_assert(get_latest_prayer_meeting()->>'event_date'='2026-11-10','Public latest behavior changed');
select test_expect_error($cmd$select * from prayer_meetings$cmd$,array['42501']);
select test_expect_error($cmd$select save_prayer_meeting(null,0,'2026-12-31','[{"title":"기도","detail":""}]')$cmd$,array['42501']);
select test_assert(auth.uid() is null,'Anonymous identity polluted');
reset role;
select test_assert((select count(*) from prayer_meetings)=2,'Unexpected meeting write');
select test_assert((select count(*) from test_audit where action='prayer.create')=2,'Missing/duplicate successful-save audit');
-- Variable counts traverse the same capability-authorized save and audit path.
do $$
declare counts integer[]; before_count integer; total integer; i integer; n integer:=0;
  member_id uuid; request_id uuid; event_date text; input jsonb; result jsonb; entries jsonb;
  base_entries jsonb; songs jsonb; song jsonb; titles jsonb; before_titles jsonb; after_titles jsonb; saved jsonb;
begin
  foreach counts slice 1 in array array[[0,1],[1,0],[3,2],[0,8],[8,0]] loop
    n:=n+1; before_count:=counts[1]; total:=counts[1]+counts[2];
    member_id:=gen_random_uuid(); request_id:=gen_random_uuid(); event_date:=('2027-01-01'::date+n)::text;
    insert into members values(member_id,member_id,'active','member');
    perform set_config('request.jwt.claim.sub',member_id::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',member_id,'role','authenticated')::text,true);
    result:=test_generation_result(event_date); base_entries:=test_generation_entries(event_date);
    songs:='[]'; before_titles:='[]'; after_titles:='[]'; entries:=jsonb_build_array(base_entries->0);
    for i in 0..(total-1) loop
      song:=jsonb_set(jsonb_set(result->'songs'->0,'{title}',to_jsonb('Song '||i)), '{requestedTitle}',to_jsonb('Song '||i));
      songs:=songs||jsonb_build_array(song);
      if i<before_count then before_titles:=before_titles||jsonb_build_array('Song '||i);
      else after_titles:=after_titles||jsonb_build_array('Song '||i); end if;
    end loop;
    for i in 0..total loop
      if i=before_count then entries:=entries||jsonb_build_array(base_entries->3,base_entries->4); end if;
      if i<total then entries:=entries||jsonb_build_array(jsonb_set(base_entries->1,'{detail}',to_jsonb('Song '||i))); end if;
    end loop;
    entries:=entries||jsonb_build_array(base_entries->7);
    result:=jsonb_set(result,'{songs}',songs);
    input:=jsonb_build_object('eventDate',event_date,'beforeSongs',before_titles,'afterSongs',after_titles);
    perform test_assert(valid_prayer_generation_result(input,entries,result),'Variable result rejected');
    perform test_assert(not valid_prayer_generation_result(input,entries,jsonb_set(result,'{songs}',songs-'0'::integer)),'Missing song accepted');
    perform create_prayer_generation_request(request_id,input,test_token_hash(repeat('v',43)));
    saved:=complete_prayer_generation_request(request_id,repeat('v',43),entries,result);
    perform test_assert(saved->>'status'='completed','Variable save failed');
    perform test_assert((select jsonb_array_length(m.entries)=total+4 from prayer_meetings m where m.id=(saved->>'meeting_id')::uuid),'Wrong variable row count');
    perform test_assert(complete_prayer_generation_request(request_id,repeat('v',43),entries,result)->>'status'='completed','Variable retry failed');
  end loop;
  perform test_assert((select count(*) from test_audit where action='prayer.create')=7,'Variable save duplicated audit');
end $$;
do $$
declare result jsonb := test_generation_result('2028-02-01'); entries jsonb := test_generation_entries('2028-02-01');
  actor uuid := gen_random_uuid(); request_id uuid := gen_random_uuid(); saved jsonb;
begin
  result := jsonb_set(result,'{songs,0,additionalScoreImageUrls}','["https://example.com/page2.png"]');
  entries := jsonb_set(entries,'{1,additionalSourceUrls}',jsonb_build_array(result#>>'{songs,0,scoreImageUrl}','https://example.com/page2.png'));
  entries := jsonb_set(entries,'{1,sourceLabels}',jsonb_build_object(result#>>'{songs,0,lyricsUrl}','가사',result#>>'{songs,0,scoreImageUrl}','악보 1','https://example.com/page2.png','악보 2'));
  perform test_assert(valid_prayer_generation_result(test_generation_input('2028-02-01'),entries,result),'Multiple score pages rejected');
  perform test_assert(not valid_prayer_generation_result(test_generation_input('2028-02-01'),test_generation_entries('2028-02-01'),result),'Missing saved page accepted');
  insert into members values(actor,actor,'active','member');
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform create_prayer_generation_request(request_id,test_generation_input('2028-02-01'),test_token_hash(repeat('p',43)));
  saved := complete_prayer_generation_request(request_id,repeat('p',43),entries,result);
  perform test_assert(saved->>'status'='completed','Multi-page save failed');
  perform test_assert((select m.entries#>>'{1,additionalSourceUrls,1}'='https://example.com/page2.png' from prayer_meetings m where id=(saved->>'meeting_id')::uuid),'Second page lost in database');
end $$;
\ir ../../db/058_prayer_generation_budget.sql
-- Isolate the budget month from the preceding behavioral fixtures.
update prayer_generation_requests set created_at = date_trunc('month',now() at time zone 'America/Los_Angeles') at time zone 'America/Los_Angeles' - interval '1 day';
do $$
declare i integer; actor uuid; request_id uuid; budget jsonb; input jsonb;
begin
  perform set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
  perform test_expect_error('select get_prayer_generation_budget(4)',array['P0001']);
  for i in 1..6 loop
    actor := gen_random_uuid(); request_id := gen_random_uuid();
    insert into members values(actor,actor,'active','member');
    perform set_config('request.jwt.claim.sub',actor::text,true);
    budget := get_prayer_generation_budget(4);
    perform test_assert(not (budget ? 'estimated_usd'),'Budget leaks money');
    perform test_assert((budget->>'estimatedPercent')::int=12,'Wrong estimate');
    perform test_assert((budget->>'usedPercent')::int=least((i-1)*20,100),'Wrong reserved usage');
    input := test_generation_input('2028-01-'||lpad(i::text,2,'0'));
    if i <= 5 then
      perform test_assert((budget->>'canGenerate')::boolean,'Unexpected budget rejection');
      perform create_prayer_generation_request(request_id,input,test_token_hash(repeat('b',43)));
      perform create_prayer_generation_request(request_id,input,test_token_hash(repeat('b',43)));
      perform test_assert((select budget_reserved_usd=1 from prayer_generation_requests where id=request_id),'Reservation missing');
      perform cancel_prayer_generation_request(request_id);
      perform test_assert(prayer_budget_committed()=i,'Cancellation released paid-risk allowance');
    else
      perform test_assert(not (budget->>'canGenerate')::boolean,'Exhausted budget allowed');
      perform test_expect_error(format('select create_prayer_generation_request(%L,%L::jsonb,%L)',request_id,input,test_token_hash(repeat('b',43))));
    end if;
  end loop;
  perform test_assert(not has_function_privilege('anon','get_prayer_generation_budget(integer)','execute'),'Anonymous budget access');
  perform test_assert(not has_function_privilege('authenticated','prayer_budget_committed()','execute'),'Raw budget access');
end $$;
\ir ../../db/060_remove_prayer_generation_budget.sql
do $$
declare actor uuid := gen_random_uuid(); request_id uuid := gen_random_uuid(); input jsonb := test_generation_input('2028-03-01');
begin
  perform test_assert(to_regprocedure('public.get_prayer_generation_budget(integer)') is null,'Budget RPC remains');
  perform test_assert(not exists(select 1 from pg_trigger where tgname='prayer_monthly_budget'),'Budget trigger remains');
  insert into members values(actor,actor,'active','member');
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform create_prayer_generation_request(request_id,input,test_token_hash(repeat('r',43)));
  perform create_prayer_generation_request(request_id,input,test_token_hash(repeat('r',43)));
  perform test_assert((select count(*)=1 from prayer_generation_requests where id=request_id),'Idempotency lost');
  perform test_assert((select budget_reserved_usd=0 from prayer_generation_requests where id=request_id),'New reservation created');
  perform cancel_prayer_generation_request(request_id);
  perform set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
  perform test_expect_error(format('select create_prayer_generation_request(%L,%L::jsonb,%L)',gen_random_uuid(),input,test_token_hash(repeat('r',43))),array['P0001']);
end $$;
\ir ../../db/061_prayer_partial_drafts.sql
do $$
declare actor uuid := gen_random_uuid(); other_actor uuid := gen_random_uuid(); request_id uuid := gen_random_uuid();
  draft jsonb; saved jsonb; count_before integer;
begin
  insert into members values(actor,actor,'active','member'),(other_actor,other_actor,'active','member');
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform create_prayer_generation_request(request_id,test_generation_input('2028-04-01'),test_token_hash(repeat('d',43)));
  draft := jsonb_build_object('eventDate','2028-04-01','entries',test_generation_entries('2028-04-01'),'issues',jsonb_build_array(jsonb_build_object('entryIndex',6,'message','Score missing')));
  select count(*) into count_before from prayer_meetings;
  perform test_expect_error(format('select save_prayer_generation_draft(%L,%L,%L::jsonb)',request_id,repeat('x',43),draft));
  saved := save_prayer_generation_draft(request_id,repeat('d',43),draft);
  perform test_assert(saved->>'status'='needs_input' and saved->'draft'=draft,'Draft was not retained');
  perform test_assert((select count(*)=count_before from prayer_meetings),'Draft published a meeting');
  perform test_assert(save_prayer_generation_draft(request_id,repeat('d',43),draft)=saved,'Draft retry changed result');
  perform test_assert(get_prayer_generation_request(request_id)->'draft'=draft,'Owner cannot retrieve draft');
  perform set_config('request.jwt.claim.sub',other_actor::text,true);
  perform test_assert(get_prayer_generation_request(request_id) is null,'Another member can retrieve draft');
  update members set status='inactive' where id=actor;
  perform test_expect_error(format('select save_prayer_generation_draft(%L,%L,%L::jsonb)',request_id,repeat('d',43),draft));
  update members set status='active' where id=actor;
  update prayer_generation_requests set expires_at=now()-interval '1 minute' where id=request_id;
  perform test_expect_error(format('select save_prayer_generation_draft(%L,%L,%L::jsonb)',request_id,repeat('d',43),draft));
  update prayer_generation_requests set expires_at=now()+interval '1 hour', status='cancelled' where id=request_id;
  perform test_expect_error(format('select save_prayer_generation_draft(%L,%L,%L::jsonb)',request_id,repeat('d',43),draft));
  perform test_assert(not has_table_privilege('anon','prayer_generation_requests','select'),'Anonymous raw draft access');
end $$;
\ir ../../db/062_prayer_link_display_modes.sql
do $$
declare saved jsonb; entries jsonb := '[{"title":"찬양","detail":"test","sourceUrl":"https://example.com/a.png","sourceModes":{"https://example.com/a.png":"external"}}]';
begin
  perform set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
  saved := save_prayer_meeting(null,0,'2030-12-30',entries);
  perform test_assert(saved->'entries'=entries,'Meeting display preferences lost');
  saved := save_prayer_template(null,0,'Display test',entries);
  perform test_assert(saved->'entries'=entries,'Template display preferences lost');
  perform test_assert(valid_prayer_additional_links('{"sourceUrl":"https://example.com/a.png","sourceModes":{"https://example.com/a.png":"external"}}'), 'Display mode rejected');
  perform test_assert(not valid_prayer_additional_links('{"sourceUrl":"https://example.com/a.png","sourceModes":{"https://example.com/a.png":"invalid"}}'), 'Invalid display mode accepted');
  perform test_assert(not valid_prayer_additional_links('{"sourceModes":{"https://example.com/absent":"image"}}'), 'Orphan mode accepted');
end $$;
\ir ../../db/091_prayer_resource_research.sql

-- The optimized path preserves the existing capability boundary and publishes only validated links.
insert into members values ('66666666-6666-4666-8666-666666666666','66666666-6666-4666-8666-666666666666','active','member');
set local role authenticated;
select set_config('request.jwt.claim.sub','66666666-6666-4666-8666-666666666666',true);
select create_prayer_generation_request('eeeeeeee-0000-4000-8000-000000000009',test_generation_input('2031-01-06'),test_token_hash(repeat('h',43)));
select reserve_prayer_response_dispatch('eeeeeeee-0000-4000-8000-000000000009',repeat('h',43));
select mark_prayer_response_dispatched('eeeeeeee-0000-4000-8000-000000000009',repeat('h',43),'resp_resource_initial');
select test_assert(not (get_prayer_generation_request('eeeeeeee-0000-4000-8000-000000000009') ? 'resource_retry_checkpoint'),'Browser sees research checkpoint');
set local role anon;
select test_expect_error($cmd$select get_prayer_resource_research('eeeeeeee-0000-4000-8000-000000000009',repeat('x',43))$cmd$);
select test_expect_error($cmd$select reserve_prayer_resource_retry('eeeeeeee-0000-4000-8000-000000000009',repeat('x',43),'resp_resource_initial','{}')$cmd$);
select test_expect_error($cmd$select checkpoint_prayer_resource_review('eeeeeeee-0000-4000-8000-000000000009',repeat('x',43),'resp_resource_initial',null)$cmd$);
select test_expect_error($cmd$select resource_retry_checkpoint from prayer_generation_requests$cmd$,array['42501']);
select test_assert((get_prayer_resource_research('eeeeeeee-0000-4000-8000-000000000009',repeat('h',43))->'usage'->>'searches')::int=0,'Usage projection missing');
do $$ declare checkpoint jsonb:='{"songs":[{},{},{},{}],"devotional":null,"verifiedAt":"2026-12-28T00:00:00Z"}'; begin
  perform test_assert((checkpoint_prayer_resource_review('eeeeeeee-0000-4000-8000-000000000009',repeat('h',43),'resp_resource_initial',null)->>'claimed')::boolean,'Image review reservation denied');
  perform test_assert((checkpoint_prayer_resource_review('eeeeeeee-0000-4000-8000-000000000009',repeat('h',43),'resp_resource_initial',null)->>'pending')::boolean,'Concurrent worker allowed to repeat image review');
  perform test_assert(checkpoint_prayer_resource_review('eeeeeeee-0000-4000-8000-000000000009',repeat('h',43),'resp_resource_initial',checkpoint)->'checkpoint'=checkpoint,'Review checkpoint was not stored');
  perform test_assert(checkpoint_prayer_resource_review('eeeeeeee-0000-4000-8000-000000000009',repeat('h',43),'resp_resource_initial',null)->'checkpoint'=checkpoint,'Resume cannot read verified review');
  perform test_assert(reserve_prayer_resource_retry('eeeeeeee-0000-4000-8000-000000000009',repeat('h',43),'resp_resource_initial',checkpoint),'V2 retry not reserved');
  perform test_assert(get_prayer_resource_research('eeeeeeee-0000-4000-8000-000000000009',repeat('h',43))->'checkpoint'=checkpoint,'Checkpoint lost across requests');
  perform test_assert(not reserve_prayer_resource_retry('eeeeeeee-0000-4000-8000-000000000009',repeat('h',43),'resp_resource_initial',checkpoint),'Duplicate retry reserved');
  perform test_assert(commit_prayer_research_step('eeeeeeee-0000-4000-8000-000000000009',repeat('h',43),'resp_resource_initial','resp_resource_retry'),'Retry was not committed');
  perform test_assert(not reserve_prayer_resource_retry('eeeeeeee-0000-4000-8000-000000000009',repeat('h',43),'resp_resource_retry',checkpoint),'Second retry reserved');
end $$;
do $$
declare day text:='2031-01-06'; result jsonb:=test_generation_result(day); entries jsonb:=test_generation_entries(day);
  original text:='https://music.bugs.co.kr/track/1'; alternate text:='https://www.melon.com/song/detail.htm?songId=123';
  score text:='https://example.com/score-1.png'; saved jsonb;
begin
  result:=jsonb_set(result,'{songs,0,lyricsUrl}',to_jsonb(alternate));
  entries:=jsonb_set(jsonb_set(entries,'{1,sourceUrl}',to_jsonb(alternate)), '{1,sourceLabels}',
    jsonb_build_object(alternate,'가사',score,'악보'));
  perform test_expect_error(format('select complete_prayer_generation_request(%L,%L,%L,%L)',
    'eeeeeeee-0000-4000-8000-000000000009',repeat('h',43),replace(entries::text,alternate,alternate||'&redirect=123'),
    replace(result::text,alternate,alternate||'&redirect=123')));
  saved:=complete_prayer_generation_request('eeeeeeee-0000-4000-8000-000000000009',repeat('h',43),entries,result);
  perform test_assert(saved->>'status'='completed','Verified canonical alternate was rejected');
  perform test_assert(get_latest_prayer_meeting()->'entries'->1->>'sourceUrl'=alternate,'Public re-read missing saved alternate');
  perform test_assert(not (saved ?| array['resource_retry_checkpoint','resource_review']) and saved::text not like '%'||original||'%','Internal research data leaked');
end $$;
reset role;
set local role authenticated;
select create_prayer_generation_request('eeeeeeee-0000-4000-8000-000000000010',test_generation_input('2031-02-01'),test_token_hash(repeat('j',43)));
select reserve_prayer_response_dispatch('eeeeeeee-0000-4000-8000-000000000010',repeat('j',43));
set local role anon;
do $$ declare history jsonb; begin
  history:=get_prayer_resource_research('eeeeeeee-0000-4000-8000-000000000010',repeat('j',43))->'history';
  perform test_assert(history @> '[{"lyricsUrl":"https://www.melon.com/song/detail.htm?songId=123"}]','Verified cache hint missing');
  perform test_assert(not (history::text like '%scoreImageUrl%' or history::text like '%devotional%'),'Cache hint exposes private data');
end $$;
reset role;
\ir ../../db/092_prayer_regeneration.sql
insert into members values ('98765432-6765-4abc-8def-012345678901','98765432-6765-4abc-8def-012345678901','active','member');
set local role authenticated;
select set_config('request.jwt.claim.sub','98765432-6765-4abc-8def-012345678901',true);
do $$
declare day text:='2032-01-01'; meeting jsonb; request_input jsonb; request_id uuid:='abcdef12-0000-4000-8000-000000000001';
begin
  meeting:=save_prayer_meeting(null,0,day::date,'[{"title":"기도","detail":"기존 공개 순서"}]');
  request_input:=test_generation_input(day)||jsonb_build_object('replacement',jsonb_build_object('id',meeting->'id','version',meeting->'version'));
  perform test_expect_error(format('select create_prayer_generation_request(gen_random_uuid(),%L::jsonb,%L)',test_generation_input(day),test_token_hash(repeat('n',43))));
  perform test_expect_error(format('select create_prayer_generation_request(gen_random_uuid(),%L::jsonb,%L)',jsonb_set(request_input,'{replacement,version}','999'),test_token_hash(repeat('n',43))));
  perform test_expect_error(format('select create_prayer_generation_request(gen_random_uuid(),%L::jsonb,%L)',jsonb_set(request_input,'{eventDate}','"2032-01-02"'),test_token_hash(repeat('n',43))));
  perform test_assert(create_prayer_generation_request(request_id,request_input,test_token_hash(repeat('n',43)))->>'status'='queued','Published program could not be regenerated');
  perform test_assert(create_prayer_generation_request(request_id,request_input,test_token_hash(repeat('n',43)))->>'id'=request_id::text,'Replacement admission was not idempotent');
  perform test_expect_error(format('select create_prayer_generation_request(gen_random_uuid(),%L::jsonb,%L)',request_input,test_token_hash(repeat('n',43))));
end $$;
set local role anon;
do $$
declare day text:='2032-01-01'; entries jsonb:=test_generation_entries(day); result jsonb:=test_generation_result(day);
  request_id uuid:='abcdef12-0000-4000-8000-000000000001'; callback_result jsonb;
begin
  callback_result:=complete_prayer_generation_request(request_id,repeat('n',43),entries,result);
  perform test_assert(callback_result->>'status'='needs_input' and callback_result->'draft'->'entries'=entries
    and callback_result->'draft'->'issues'='[]' and callback_result->>'meeting_id' is null,'Verified replacement did not remain private');
  perform test_assert(get_latest_prayer_meeting()->'entries'->0->>'detail'='기존 공개 순서','Callback replaced the published meeting');
  perform test_assert(complete_prayer_generation_request(request_id,repeat('n',43),entries,result)=callback_result,'Replacement completion was not idempotent');
  perform test_expect_error(format('select get_prayer_generation_request(%L)',request_id),array['42501']);
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select test_assert(get_prayer_generation_request('abcdef12-0000-4000-8000-000000000001') is null,'Another member could read the replacement draft');
select set_config('request.jwt.claim.sub','98765432-6765-4abc-8def-012345678901',true);
do $$
declare request jsonb:=get_prayer_generation_request('abcdef12-0000-4000-8000-000000000001');
  target uuid:=(request#>>'{input,replacement,id}')::uuid; version integer:=(request#>>'{input,replacement,version}')::integer;
  day date:=(request->>'event_date')::date; published jsonb;
begin
  published:=save_prayer_meeting(target,version,day,request->'draft'->'entries');
  perform test_assert(published->>'id'=target::text and (published->>'version')::integer=version+1
    and get_latest_prayer_meeting()->'entries'=request->'draft'->'entries','Explicit publish did not update the original meeting');
  perform test_expect_error(format('select save_prayer_meeting(%L,%s,%L,%L)',target,version,day,request->'draft'->'entries'));
  perform test_expect_error(format('select create_prayer_generation_request(gen_random_uuid(),%L::jsonb,%L)',request->'input',test_token_hash(repeat('x',43))));
end $$;
reset role;
\ir ../../db/133_prayer_song_archive.sql
set local role authenticated;
select save_prayer_meeting(null,0,'2001-01-01','[
  {"title":"기도","detail":"목마른 사슴","sourceUrl":"https://music.bugs.co.kr/track/456"},
  {"title":"찬양","detail":"목마른사슴","sourceUrl":"https://example.com/private.png","additionalSourceUrls":["https://music.bugs.co.kr/track/123"]},
  {"title":"찬양","detail":"그 사랑 얼마나","sourceUrl":"https://music.bugs.co.kr/track/1"},
  {"title":"찬양","detail":"그 사랑 얼마나","sourceUrl":"https://music.bugs.co.kr/track/2"},
  {"title":"찬양","detail":"내 이름 아시죠","sourceUrl":"https://music.bugs.co.kr/track/3?token=secret"}
]');
select save_prayer_meeting(null,0,'2000-01-01','[{"title":"찬양","detail":"목마른 사슴","sourceUrl":"https://music.bugs.co.kr/track/9"}]');
select create_prayer_generation_request('abcdef12-0000-4000-8000-000000000002',test_generation_input('2001-01-02'),test_token_hash(repeat('z',43)));
select reserve_prayer_response_dispatch('abcdef12-0000-4000-8000-000000000002',repeat('z',43));
set local role anon;
select test_expect_error($cmd$select get_prayer_resource_research('abcdef12-0000-4000-8000-000000000002',repeat('x',43))$cmd$);
select test_assert(get_prayer_resource_research('abcdef12-0000-4000-8000-000000000002',repeat('z',43))->'archive' =
  '[{"index":0,"url":"https://music.bugs.co.kr/track/123"}]'::jsonb, 'Archive must only include one unambiguous published track');
reset role;
\ir ../../db/135_prayer_hybrid.sql
set local role authenticated;
do $$
declare day text := '2001-01-04'; request_id uuid := gen_random_uuid(); token text := repeat('k',43);
  program jsonb := test_generation_entries(day); source jsonb; payload jsonb; result jsonb := test_generation_result(day);
  second_id uuid := gen_random_uuid(); draft jsonb;
begin
  program := jsonb_set(program,'{1,sourceModes}','{"https://example.com/score-1.png":"external"}');
  source := jsonb_build_array(program->1, program->6);
  perform save_prayer_meeting(null,0,'2001-01-03',source);
  payload := test_generation_input(day) || jsonb_build_object('reuse',jsonb_build_object(
    '0',jsonb_build_object('date','2001-01-03','entry',program->1),
    '3',jsonb_build_object('date','2001-01-03','entry',program->6)));
  perform test_expect_error(format('select create_prayer_generation_request(%L,%L,%L)',request_id,
    jsonb_set(payload,'{reuse,0,entry,sourceUrl}','"https://example.com/forged"'),test_token_hash(token)));
  perform test_assert(create_prayer_generation_request(request_id,payload,test_token_hash(token))->'input'=payload,'Missing archive snapshot');
  result := jsonb_set(result,'{songs}',jsonb_build_array(result#>'{songs,1}',result#>'{songs,2}'));
  perform test_expect_error(format('select complete_prayer_generation_request(%L,%L,%L,%L)',request_id,token,
    program #- '{1,sourceModes}',result));
  perform test_expect_error(format('select complete_prayer_generation_request(%L,%L,%L,%L)',request_id,token,
    program,jsonb_set(result,'{songs,0,scoreImageVerified}','false')));
  perform test_assert(complete_prayer_generation_request(request_id,token,program,result)->>'status'='completed','Mixed save failed');
  perform test_assert(exists(select from prayer_meetings where event_date=day::date and entries=program),'Mixed program changed');
  day := '2001-01-05';
  payload := jsonb_set(payload,'{eventDate}',to_jsonb(day));
  perform create_prayer_generation_request(second_id,payload,test_token_hash(token));
  draft := jsonb_build_object('eventDate',day,'entries',program,'issues','[{"entryIndex":2,"message":"research:score"}]'::jsonb);
  perform test_expect_error(format('select save_prayer_generation_draft(%L,%L,%L)',second_id,token,draft #- '{entries,1,sourceModes}'));
  perform test_assert(save_prayer_generation_draft(second_id,token,draft)->'draft'=draft,'Partial draft lost original modes');
  day := '2001-01-06';
  request_id := gen_random_uuid();
  payload := jsonb_build_object('eventDate',day,'beforeSongs','[]'::jsonb,'afterSongs',jsonb_build_array(program#>>'{1,detail}'),
    'reuse',jsonb_build_object('0',payload#>'{reuse,0}'));
  perform create_prayer_generation_request(request_id,payload,test_token_hash(token));
  result := jsonb_set(test_generation_result(day),'{songs}','[]');
  program := jsonb_build_array(program->0,program->3,program->4,program->1,program->7);
  perform test_assert(complete_prayer_generation_request(request_id,token,program,result)->>'status'='completed','All reused save failed');
end $$;
reset role;
select test_assert(valid_prayer_generation_result(test_generation_input('2001-02-01'),test_generation_entries('2001-02-01'),test_generation_result('2001-02-01')), 'Legacy requests should still validate');
rollback;
\echo 'Prayer generation capability, permissions, state and save integration tests passed'
