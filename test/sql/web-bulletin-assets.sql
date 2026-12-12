-- Empty disposable database only. No files or real user records are used.
\set ON_ERROR_STOP on
begin;
do $$ begin
  if to_regclass('public.members') is not null or to_regclass('public.bulletin') is not null then
    raise exception 'Use empty disposable DB';
  end if;
end $$;
create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('test.uid',true),'')::uuid
$$;
grant usage on schema auth to anon,authenticated;
create function current_member_status() returns text language sql stable as $$ select current_setting('test.status',true) $$;
create function current_member_role() returns text language sql stable as $$ select current_setting('test.role',true) $$;
create function record_audit_log(text,text,uuid,jsonb,jsonb) returns void language plpgsql as $$ begin return; end; $$;
\ir storage-fixture.sql
\ir ../../db/050_public_bulletin.sql
\ir ../../db/051_bulletin_history.sql
\ir ../../db/065_web_bulletins.sql
\ir ../../db/067_delete_bulletin.sql

create function test_content(p_image text,p_hidden text) returns jsonb language sql as $$
  select jsonb_build_object('time','14:00','sections',jsonb_agg(jsonb_build_object(
    'title',title,'visible',n<>2,'rows',case when n in (1,2) then jsonb_build_array(jsonb_build_object(
      'id','fixture','title','Synthetic','body','','person','','url','','standing',false,
      'image','/api/bulletin-image?path='||case when n=1 then p_image else p_hidden end
    )) else '[]'::jsonb end) order by n))
  from unnest(array['예배 순서','광고','말씀노트','캘린더','섬기는 사람들']) with ordinality as s(title,n)
$$;
create function test_expect_assets(expected text[]) returns void language plpgsql as $$
declare actual text[];
begin
  select coalesce(array_agg(name order by name),'{}'::text[]) into actual from storage.objects;
  if actual is distinct from expected then raise exception 'Unexpected visible asset set: % / %',actual,expected; end if;
end $$;

insert into storage.objects(bucket_id,name) values
  ('bulletin-assets','11111111-1111-4111-8111-111111111111.png'),
  ('bulletin-assets','22222222-2222-4222-8222-222222222222.png'),
  ('bulletin-assets','33333333-3333-4333-8333-333333333333.png'),
  ('bulletin-assets','44444444-4444-4444-8444-444444444444.png'),
  ('bulletin-assets','55555555-5555-4555-8555-555555555555.png'),
  ('unrelated-private','11111111-1111-4111-8111-111111111111.png');
do $$ begin
  if (select public from storage.buckets where id='bulletin-assets') then raise exception 'Bucket became public'; end if;
end $$;
set local role authenticated;
select set_config('test.uid','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
select set_config('test.status','active',true);
select set_config('test.role','admin',true);
select save_web_bulletin('Older','2026-11-29',test_content('44444444-4444-4444-8444-444444444444.png',''),0,true);
select save_web_bulletin('Current','2026-12-06',test_content('11111111-1111-4111-8111-111111111111.png','22222222-2222-4222-8222-222222222222.png'),0,true);
select save_web_bulletin('Future draft','2026-12-13',test_content('33333333-3333-4333-8333-333333333333.png',''),0,false);

do $$ declare r text; s text; expected text[]; begin
  foreach r in array array['owner','admin','leader','staff','assistant','welcome','member'] loop
    foreach s in array array['active','care','new','inactive'] loop
      perform set_config('test.role',r,true); perform set_config('test.status',s,true);
      expected:=array['11111111-1111-4111-8111-111111111111.png'];
      if r in ('owner','admin') and s in ('active','care') then
        expected:=expected||array['22222222-2222-4222-8222-222222222222.png','33333333-3333-4333-8333-333333333333.png',
          '44444444-4444-4444-8444-444444444444.png','55555555-5555-4555-8555-555555555555.png'];
      end if;
      perform test_expect_assets(expected);
    end loop;
  end loop;
end $$;
-- A claimed admin role without an authenticated identity is still public-only.
select set_config('test.role','admin',true);
select set_config('test.status','active',true);
select set_config('test.uid','',true);
select test_expect_assets(array['11111111-1111-4111-8111-111111111111.png']);
set local role anon;
select test_expect_assets(array['11111111-1111-4111-8111-111111111111.png']);

-- A saved draft does not change current public assets. Publication does.
set local role authenticated;
select set_config('test.uid','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
select save_web_bulletin('Replacement','2026-12-06',test_content('22222222-2222-4222-8222-222222222222.png','55555555-5555-4555-8555-555555555555.png'),1,false);
set local role anon;
select test_expect_assets(array['11111111-1111-4111-8111-111111111111.png']);
set local role authenticated;
select save_web_bulletin('Replacement','2026-12-06',test_content('22222222-2222-4222-8222-222222222222.png','55555555-5555-4555-8555-555555555555.png'),2,true);
set local role anon;
select test_expect_assets(array['22222222-2222-4222-8222-222222222222.png']);

-- Deleting current content falls back to the previous publication, not a future draft.
set local role authenticated;
select delete_bulletin('2026-12-06',3);
set local role anon;
select test_expect_assets(array['44444444-4444-4444-8444-444444444444.png']);
set local role authenticated;
select save_web_bulletin('Future published','2026-12-13',test_content('33333333-3333-4333-8333-333333333333.png',''),1,true);
set local role anon;
select test_expect_assets(array['33333333-3333-4333-8333-333333333333.png']);
set local role authenticated;
select delete_bulletin('2026-12-13',2);
select delete_bulletin('2026-11-29',1);
set local role anon;
select test_expect_assets('{}'::text[]);
rollback;
\echo 'Web bulletin asset boundary tests passed'
