import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

// Keep the WASM database in a separate test process from VM-transpiled UI modules.
const bulletinSections = ["예배 순서", "광고", "말씀노트", "캘린더", "섬기는 사람들"];
const content = () => ({ time: "14:00", sections: Array.from(bulletinSections, title => ({ title, visible: true, rows: [] })) });
const row = () => ({ id: "one", title: "기도", body: "공동체를 위한 기도", person: "인도자", url: "", image: "", standing: false });
const sql = readFileSync(new URL("../db/065_web_bulletins.sql", import.meta.url), "utf8");
test("web bulletin drafts, publication, roles, stale versions and hidden content are isolated", { timeout: 120000 }, async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create schema storage;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
      create table storage.objects(bucket_id text,name text);
      create table bulletin(title text not null,event_date date primary key,image_path text not null,version integer default 1,updated_at timestamptz default now());
      alter table bulletin enable row level security; revoke all on bulletin from public,anon,authenticated;
      create function can_manage_bulletin() returns boolean language sql stable as $$ select coalesce(current_setting('test.admin',true),'')='yes' $$;
      create function record_audit_log(text,text,uuid,jsonb,jsonb) returns void language plpgsql as $$begin if current_setting('test.fail_audit',true)='yes' then raise exception 'audit failed';end if;end;$$;
      insert into bulletin values('Legacy','2026-11-01','old.jpg',1,now());`);
    await db.exec(sql);
    const save = (value, version, publish, date = "2026-12-06") => db.query("select save_web_bulletin($1,$2,$3,$4,$5) as result", ["Web bulletin", date, JSON.stringify(value), version, publish]);
    await db.exec("set role authenticated; set test.admin='no'");
    await assert.rejects(save(content(), 0, false), /관리자/);
    await assert.rejects(db.query("select get_bulletin_history()"), /관리자/);
    await assert.rejects(db.query("select * from bulletin"), /permission denied/);
    await db.exec("set test.admin='yes'");
    const value = content(); value.sections[0].rows.push({ ...row(), announcementPriority: "deadline", deadlineDate: "2026-12-13", linkLabel: "신청하기" });
    value.sections[2].rows.push({ ...row(), title: "묵상하기", reflectionNotes: [{ text: "공동체를 위한 기도", note: "순장 자료 해설" }] });
    value.titleEn = { source: "Web bulletin", value: "English bulletin" };
    value.sections[0].rows[0].en = { title: { source: "기도", value: "Prayer" } };
    await save(value, 0, false);
    let published = (await db.query("select get_public_bulletin() as b")).rows[0].b;
    assert.equal(published.title, "Legacy");
    await assert.rejects(save(value, 0, true), /변경/);
    value.sections[1].visible = false; value.sections[1].rows.push({ ...row(), body: "Hidden draft" });
    await save(value, 1, true);
    published = (await db.query("select get_public_bulletin() as b")).rows[0].b;
    assert.equal(published.event_date, "2026-12-06");
    assert.equal(published.draft_content, undefined);
    assert.equal(published.content.sections.length, 4);
    assert.equal(published.content.sections[0].rows[0].announcementPriority, "deadline");
    assert.equal(published.content.sections[0].rows[0].deadlineDate, "2026-12-13");
    assert.equal(published.content.sections[0].rows[0].linkLabel, "신청하기");
    assert.equal(published.content.titleEn.value, "English bulletin");
    assert.equal(published.content.sections[0].rows[0].en.title.value, "Prayer");
    assert.equal(JSON.stringify(published).includes("Hidden draft"), false);
    assert.deepEqual(published.content.sections.find(section => section.title === "말씀노트").rows[0].reflectionNotes, [{ text: "공동체를 위한 기도", note: "순장 자료 해설" }]);
    value.sections[0].rows[0].body = "New draft";
    value.sections[0].rows[0].en.title.value = "Unpublished English";
    await save(value, 2, false);
    published = (await db.query("select get_public_bulletin() as b")).rows[0].b;
    assert.equal(published.content.sections[0].rows[0].body, "공동체를 위한 기도");
    assert.equal(published.content.sections[0].rows[0].en.title.value, "Prayer");
    await db.exec("set test.fail_audit='yes'");
    await assert.rejects(save(value, 3, true), /audit failed/);
    await db.exec("set test.fail_audit='no'; set role anon; set test.admin='no'");
    await assert.rejects(save(value, 3, true), /permission denied/);
    await assert.rejects(db.query("select get_bulletin_history()"), /관리자|permission denied/);
    assert.equal((await db.query("select get_public_bulletin() as b")).rows[0].b.content.sections[0].rows[0].body, "공동체를 위한 기도");
  } finally { await db.close(); }
});

test("bulletin deletion enforces roles, versions, audit atomicity and public fallback", { timeout: 120000 }, async () => {
  const db = new PGlite();
  const deleteSql = readFileSync(new URL("../db/067_delete_bulletin.sql", import.meta.url), "utf8");
  const baseSql = readFileSync(new URL("../db/050_public_bulletin.sql", import.meta.url), "utf8");
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth; create schema storage;
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
      create function current_member_role() returns text language sql stable as $$select current_setting('test.member_role',true)$$;
      create function current_member_status() returns text language sql stable as $$select current_setting('test.status',true)$$;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
      create table storage.objects(bucket_id text,name text);
      create table bulletin(title text not null,event_date date primary key,image_path text not null,version integer default 1,updated_at timestamptz default now());
      alter table bulletin enable row level security; revoke all on bulletin from public,anon,authenticated;
      create table test_audit(action text, before_data jsonb, after_data jsonb);
      create function record_audit_log(text,text,uuid,jsonb,jsonb) returns void language plpgsql as $$begin
        if current_setting('test.fail_audit',true)='yes' then raise exception 'audit failed';end if;
        insert into test_audit values($1,$4,$5);end;$$;`);
    await db.exec(baseSql.match(/create or replace function public.can_manage_bulletin\(\)[\s\S]*?\$\$;/)[0]);
    await db.exec(sql);
    await db.exec(deleteSql);
    await db.exec("insert into bulletin(title,event_date,image_path) values('Legacy','2026-11-01','old.jpg'); insert into storage.objects values('bulletins','old.jpg')");
    const remove = (date = "2026-11-01", version = 1) => db.query("select delete_bulletin($1,$2)", [date, version]);
    await db.exec("set role anon");
    await assert.rejects(remove(), /permission denied/);
    await db.exec("set role authenticated; set test.uid='11111111-1111-4111-8111-111111111111'");
    for (const role of ["owner", "admin", "leader", "staff", "assistant", "welcome", "member"]) {
      for (const status of ["active", "care", "new", "inactive"]) {
        await db.exec(`set test.member_role='${role}'; set test.status='${status}'`);
        if (["owner", "admin"].includes(role) && ["active", "care"].includes(status)) {
          await assert.rejects(remove("2026-11-01", 99), error => error.code === "40001");
        } else {
          await assert.rejects(remove(), error => error.code === "42501");
        }
      }
    }
    await db.exec("set test.member_role='admin'; set test.status='active'; set test.uid=''");
    await assert.rejects(remove(), error => error.code === "42501");
    await db.exec("set test.uid='11111111-1111-4111-8111-111111111111'");
    await assert.rejects(remove(null), error => error.code === "22023");
    await assert.rejects(remove("2026-11-01", null), error => error.code === "22023");
    await assert.rejects(db.query("delete from bulletin"), /permission denied/);
    const save = (date, publish) => db.query("select save_web_bulletin('Web',$1,$2,0,$3)", [date, JSON.stringify(content()), publish]);
    await save("2026-12-06", true);
    await save("2026-12-13", false);
    const latest = async () => (await db.query("select get_public_bulletin() as b")).rows[0].b;
    await remove("2026-12-13");
    assert.equal((await latest()).event_date, "2026-12-06");
    await db.exec("set test.fail_audit='yes'");
    await assert.rejects(remove("2026-12-06"), /audit failed/);
    assert.equal((await latest()).event_date, "2026-12-06");
    await db.exec("set test.fail_audit='no'");
    await remove("2026-12-06");
    assert.equal((await latest()).event_date, "2026-11-01");
    await assert.rejects(remove("2026-12-06"), error => error.code === "40001");
    await assert.rejects(db.query("select save_web_bulletin('Stale','2026-12-06',$1,1,true)", [JSON.stringify(content())]), /변경/);
    await remove();
    assert.equal(await latest(), null);
    assert.deepEqual((await db.query("select get_bulletin_history() as b")).rows[0].b, []);
    await db.exec("reset role");
    const audits = (await db.query("select * from test_audit where action='bulletin.delete'")).rows;
    assert.equal(audits.length, 3);
    assert.equal(audits[0].before_data.published, false);
    assert.equal(audits[1].before_data.event_date, "2026-12-06");
    assert.equal(audits[1].after_data, null);
    assert.equal((await db.query("select count(*)::int as n from storage.objects")).rows[0].n, 1);
  } finally { await db.close(); }
});
