-- Empty disposable PostgreSQL only. Never run on production.
\set ON_ERROR_STOP on
begin;
do $$ begin
  if to_regclass('public.members') is not null then raise exception 'Use empty disposable database'; end if;
end $$;
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth to authenticated, anon;
\ir storage-fixture.sql
\ir ../../db/schema.sql
\ir ../../db/003_audit_logs.sql
\ir ../../db/045_onboarding_access_boundary.sql
\ir ../../db/047_prayer_bible_links.sql
\ir ../../db/048_prayer_multiple_links.sql
\ir ../../db/049_prayer_link_labels.sql
insert into auth.users values ('11111111-1111-4111-8111-111111111111'), ('22222222-2222-4222-8222-222222222222');
insert into members(id, auth_user_id, name, status) values
 ('11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111','Pending','new'),
 ('22222222-2222-4222-8222-222222222222','22222222-2222-4222-8222-222222222222','Registered','active');
set local role authenticated;
select set_config('test.uid','22222222-2222-4222-8222-222222222222',true);
do $$ declare entries jsonb; saved jsonb; invalid jsonb; begin
  entries := '[{"title":"찬양","detail":"Song","sourceUrl":"https://example.com/one","sourceLabels":{"https://example.com/one":"찬양 영상","https://example.com/two":"악보"},"additionalSourceUrls":["https://example.com/two","http://www.holybible.or.kr/mobile/B_GAE/cgi-m/bibleftxt.php?VR=GAE&VL=1&CN=1&CV=99"]}]';
  saved := save_prayer_meeting(null,0,'2026-10-10',entries);
  if saved->'entries' <> entries then raise exception 'Extra links not preserved'; end if;
  saved := save_prayer_template(null,0,'Multiple links',entries);
  if saved->'entries' <> entries then raise exception 'Template extra links not preserved'; end if;
  for invalid in select value from jsonb_array_elements('[null,[],{"https://example.com/one":1},{"https://example.com/missing":"orphan"}]') loop
    entries := jsonb_build_array(jsonb_build_object('title','찬양','detail','','sourceUrl','https://example.com/one','sourceLabels',invalid));
    begin
      perform save_prayer_meeting(null,0,'2026-10-12',entries);
      raise exception 'Invalid labels accepted' using errcode='XX000';
    exception when sqlstate 'P0001' then null; end;
    begin
      perform save_prayer_template(null,0,'Invalid labels',entries);
      raise exception 'Invalid template labels accepted' using errcode='XX000';
    exception when sqlstate 'P0001' then null; end;
  end loop;
  for invalid in select value from jsonb_array_elements('[null,{},[1],["javascript:alert(1)"],["http://example.com"],["http://www.holybible.or.kr/mobile/B_GAE/cgi-m/bibleftxt.php?VR=GAE&VL=1&CN=99&CV=99"],["","","","","","","","","",""]]') loop
    entries := jsonb_build_array(jsonb_build_object('title','찬양','detail','','additionalSourceUrls',invalid));
    begin
      perform save_prayer_meeting(null,0,'2026-10-11',entries);
      raise exception 'Invalid extra links accepted' using errcode='XX000';
    exception when sqlstate 'P0001' then null; end;
    begin
      perform save_prayer_template(null,0,'Invalid',entries);
      raise exception 'Invalid template extra links accepted' using errcode='XX000';
    exception when sqlstate 'P0001' then null; end;
  end loop;
end $$;
do $$ declare saved jsonb; template_id uuid; begin
  saved := save_prayer_template(null,0,'Weekly','[{"title":"기도","detail":"Opening"}]');
  template_id := (saved->>'id')::uuid;
  perform save_prayer_meeting(null,0,'2026-10-07',saved->'entries');
  saved := save_prayer_template(template_id,1,'Renamed','[{"title":"찬양","detail":""}]');
  if (saved->>'version')::int <> 2 then raise exception 'Version not incremented'; end if;
  begin
    perform save_prayer_template(template_id,1,'Stale','[{"title":"기도","detail":""}]');
    raise exception 'Stale save allowed' using errcode='XX000';
  exception when sqlstate 'P0001' then null; end;
  begin
    perform delete_prayer_template(template_id,1);
    raise exception 'Stale delete allowed' using errcode='XX000';
  exception when sqlstate 'P0001' then null; end;
  begin
    insert into prayer_templates(name, entries) values ('Direct','[]');
    raise exception 'Direct write allowed' using errcode='XX000';
  exception when insufficient_privilege then null; end;
  perform delete_prayer_template(template_id,2);
  if (select entries->0->>'detail' from prayer_meetings where event_date = '2026-10-07') <> 'Opening' then raise exception 'Meeting mutated'; end if;
  perform save_prayer_template(null,0,'Private','[{"title":"기도","detail":""}]');
end $$;
do $$ declare entries jsonb; saved jsonb; begin
  entries := '[{"title":"묵상/나눔","detail":"Keep notes","sourceUrl":"http://www.holybible.or.kr/mobile/B_GAE/cgi-m/bibleftxt.php?VR=GAE&VL=13&CN=19&CV=99"}]';
  saved := save_prayer_meeting(null,0,'2026-10-08',entries);
  if saved->'entries' <> entries then raise exception 'Bible link not preserved'; end if;
  saved := save_prayer_template(null,0,'Bible',entries);
  if saved->'entries' <> entries then raise exception 'Template Bible link not preserved'; end if;
  if is_prayer_bible_link('http://www.holybible.or.kr/mobile/B_GAE/cgi-m/bibleftxt.php?VR=GAE&VL=13&CN=30&CV=99') then raise exception 'Invalid chapter accepted'; end if;
  entries := '[{"title":"묵상/나눔","detail":"","sourceUrl":"http://example.com"}]';
  begin
    perform save_prayer_meeting(null,0,'2026-10-09',entries);
    raise exception 'Arbitrary HTTP accepted' using errcode='XX000';
  exception when sqlstate 'P0001' then null; end;
  begin
    perform save_prayer_template(null,0,'Invalid',entries);
    raise exception 'Arbitrary template HTTP accepted' using errcode='XX000';
  exception when sqlstate 'P0001' then null; end;
end $$;
select set_config('test.uid','11111111-1111-4111-8111-111111111111',true);
do $$ begin
  if (select count(*) from prayer_templates) <> 0 then raise exception 'Pending read allowed'; end if;
  begin
    perform save_prayer_template(null,0,'Denied','[{"title":"기도","detail":""}]');
    raise exception 'Pending save allowed' using errcode='XX000';
  exception when sqlstate 'P0001' then null; end;
  begin
    perform delete_prayer_template(gen_random_uuid(),1);
    raise exception 'Pending delete allowed' using errcode='XX000';
  exception when sqlstate 'P0001' then null; end;
end $$;
set local role anon;
do $$ begin
  begin
    perform * from prayer_templates;
    raise exception 'Anonymous read allowed' using errcode='XX000';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if (select count(*) from audit_logs where action like 'prayer_template.%') <> 6 then raise exception 'Audit missing'; end if;
end $$;
rollback;
\echo 'Prayer template integration tests passed'
