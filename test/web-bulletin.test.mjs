import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { loadTsModule } from "./load-ts-module.mjs";

const { validBulletinContent, safeBulletinUrl, bulletinSections, emptyBulletinContent } = loadTsModule("../src/lib/bulletin-content.ts");
const content = () => ({ time: "14:00", sections: Array.from(bulletinSections, title => ({ title, visible: true, rows: [] })) });
const row = () => ({ id: "one", title: "기도", body: "공동체를 위한 기도", person: "인도자", url: "", image: "", standing: false });
const sql = readFileSync(new URL("../db/065_web_bulletins.sql", import.meta.url), "utf8");

test("bulletin editor scopes sortable rows to each section and keeps heading numbers distinct", () => {
  const editor = readFileSync(new URL("../src/components/web-bulletin.tsx", import.meta.url), "utf8");
  const sortable = readFileSync(new URL("../src/components/bulletin-sortable-row.tsx", import.meta.url), "utf8");
  assert.match(editor, /id=\{`bulletin-section-\$\{si\}`\}/);
  assert.match(editor, /if \(pending \|\| !over \|\| active.id === over.id\) return/);
  assert.match(editor, /next.sections\[si\].rows = arrayMove\(rows, from, to\)/);
  assert.match(editor, /sortableKeyboardCoordinates/);
  assert.match(editor, /<h3>\{section.title\}<\/h3>/);
  assert.match(sortable, /setActivatorNodeRef/);
  assert.match(sortable, /event.stopPropagation\(\)/);
});

test("new bulletins have editable worship and staff defaults without sharing mutable rows", () => {
  const value = emptyBulletinContent();
  assert.equal(validBulletinContent(value), true);
  const worship = Object.fromEntries(value.sections[0].rows.map(row => [row.title, row.person]));
  for (const title of ["인도", "말씀", "축도", "교회소식"]) assert.equal(worship[title], "이사야 목사");
  assert.equal(worship["결단찬양"], "다같이");
  assert.equal(worship["경배와 찬양"], "뉴웨이브 찬양팀");
  assert.equal(worship["기도"], "");
  assert.equal(value.sections[4].rows[0].person, "이사야 목사");
  value.sections[0].rows[0].person = "변경";
  assert.equal(emptyBulletinContent().sections[0].rows[0].person, "이사야 목사");
});

test("bulletin links keep Linktree first without changing source order or accepting unsafe URLs", () => {
  const { bulletinLinks } = loadTsModule("../src/lib/bulletin-links.ts");
  const links = [{ id: "site", url: "https://ccsnewave.org" }, { id: "tree", url: "https://linktr.ee/ccsnewave" }, { id: "video", url: "https://youtube.com/@ccsnewave" }, { id: "bad", url: "javascript:alert(1)" }, { id: "credentials", url: "https://user:pass@example.com" }];
  assert.deepEqual(Array.from(bulletinLinks(links), link => link.id), ["tree", "site", "video"]);
  assert.equal(links[0].id, "site");
});

test("bulletin link icons identify exact provider hosts and safe fallbacks", () => {
  const { bulletinLinkKind } = loadTsModule("../src/lib/bulletin-links.ts");
  assert.equal(bulletinLinkKind("https://linktr.ee/ccsnewave"), "linktree");
  assert.equal(bulletinLinkKind("https://www.youtube.com/@ccsnewave"), "youtube");
  assert.equal(bulletinLinkKind("https://youtu.be/abc"), "youtube");
  assert.equal(bulletinLinkKind("https://instagram.com/ccsnewave"), "instagram");
  assert.equal(bulletinLinkKind("https://youtube.com.example.org"), "website");
  assert.equal(bulletinLinkKind("not a URL"), "website");
});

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
