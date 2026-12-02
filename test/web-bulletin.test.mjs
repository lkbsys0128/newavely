import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { loadTsModule } from "./load-ts-module.mjs";

const { validBulletinContent, safeBulletinUrl, bulletinSections } = loadTsModule("../src/lib/bulletin-content.ts");
const content = () => ({ time: "14:00", sections: Array.from(bulletinSections, title => ({ title, visible: true, rows: [] })) });
const row = () => ({ id: "one", title: "기도", body: "공동체를 위한 기도", person: "인도자", url: "", image: "", standing: false });
const sql = readFileSync(new URL("../db/065_web_bulletins.sql", import.meta.url), "utf8");

test("web bulletin validation limits payloads and rejects unsafe URLs", () => {
  const value = content(); value.sections[0].rows.push(row());
  assert.equal(validBulletinContent(value), true);
  value.sections[0].rows[0].url = "javascript:alert(1)";
  assert.equal(validBulletinContent(value), false);
  value.sections[0].rows[0].url = "https://example.com";
  value.sections[0].rows.push(row());
  assert.equal(validBulletinContent(value), false);
  assert.equal(safeBulletinUrl("https://user:password@example.com"), "");
  assert.equal(safeBulletinUrl("//example.com/image.png", true), "");
  assert.equal(safeBulletinUrl("/api/bulletin-image?path=12345678-1234-1234-1234-123456789abc.png", true).startsWith("/api/"), true);
  assert.ok(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8").includes(sql.trim()));
});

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
    const value = content(); value.sections[0].rows.push(row());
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
    value.sections[0].rows[0].body = "New draft";
    await save(value, 2, false);
    published = (await db.query("select get_public_bulletin() as b")).rows[0].b;
    assert.equal(published.content.sections[0].rows[0].body, "공동체를 위한 기도");
    await db.exec("set test.fail_audit='yes'");
    await assert.rejects(save(value, 3, true), /audit failed/);
    await db.exec("set test.fail_audit='no'; set role anon; set test.admin='no'");
    await assert.rejects(save(value, 3, true), /permission denied/);
    await assert.rejects(db.query("select get_bulletin_history()"), /관리자|permission denied/);
    assert.equal((await db.query("select get_public_bulletin() as b")).rows[0].b.content.sections[0].rows[0].body, "공동체를 위한 기도");
  } finally { await db.close(); }
});
