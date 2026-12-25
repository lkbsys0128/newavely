import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { loadTsModule } from "./load-ts-module.mjs";
const { translatedBulletinRow } = loadTsModule("../src/lib/bulletin-translation.ts");
const { parseBulletinGeneration } = loadTsModule("../src/lib/bulletin-generation.ts");
const { reflectionParts } = loadTsModule("../src/lib/bulletin-reflection.ts");
const sql = readFileSync(new URL("../db/068_sermon_materials.sql", import.meta.url), "utf8");
test("sermon RPCs preserve role boundaries, versions, private revisions, audit and generation claims", { timeout: 120000 }, async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth; grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
      create function can_manage_bulletin() returns boolean language sql stable as $$select auth.uid() is not null and current_setting('test.role',true) in ('owner','admin') and current_setting('test.status',true) in ('active','care')$$;
      create table bulletin(title text,event_date date,image_path text,version int,published boolean,content jsonb);
      create table audits(action text);
      create function record_audit_log(text,text,uuid,jsonb,jsonb) returns void language plpgsql as $$begin if current_setting('test.fail_audit',true)='yes' then raise exception 'audit failed'; end if; insert into audits values($1); end;$$;`);
    await db.exec(sql);
    // Reuse the isolated PostgreSQL instance to exercise real JSONB key ordering.
    const source = { applications: "첫 질문\n\n둘째 질문", reflections: [
      { text: "삶은 왕을 찾는 데서 시작됩니다.", answer: "왕을 찾는 데서" },
      { text: "왕좌를 내어드리는 것입니다.", answer: "왕좌를 내어드리는 것" },
      { text: "다른 길을 걷는 것입니다.", answer: "다른 길을 걷는 것" },
    ] };
    const candidate = parseBulletinGeneration("sharing", {
      introduction: { ko: "도입", en: "Introduction" }, applications: "First question\n\nSecond question", warnings: [],
      points: ["seeking the King", "yielding the throne", "walking a different road"].map((answer, i) => ({
        number: i + 1, before: "A new life means", answer, after: ".", note: { ko: "해설 " + i, en: "Notes " + i },
      })),
    }, [], source);
    const stored = (await db.query("select $1::jsonb as draft", [JSON.stringify(candidate)])).rows[0].draft;
    assert.equal(stored.rows[2].body, source.applications);
    const reflection = stored.rows[1];
    const translated = translatedBulletinRow(reflection, "en");
    assert.equal(translated.reflectionNotes.length, 3);
    for (const [i, { text, note }] of translated.reflectionNotes.entries()) {
      assert.equal(text, translated.body.split("\n\n")[i]);
      assert.equal(note, "Notes " + i);
      assert.equal(reflectionParts(text).filter(p => p.answer).length, 1);
      assert.equal(reflectionParts(reflection.reflectionNotes[i].text).find(p => p.answer).text, source.reflections[i].answer);
    }
    reflection.reflectionNotes.reverse();
    assert.equal(translatedBulletinRow(reflection, "en").reflectionNotes.length, 0);
    await db.exec(`insert into bulletin values('Public','2026-12-06','',1,true,'{"sermonSource":{"id":"private"},"englishSermon":{"title":"T","text":"Translation"},"sections":[{"title":"예배 순서","visible":false,"rows":[]}]}');`);
    const data = { date: "2026-12-06", title: "Title", preacher: "이사야 목사", passage: "이사야 9:1-7", bibleUrl: "https://example.test", manuscript: "Private manuscript", introduction: "Intro", reflections: [{ text: "빛은", answer: "빛", note: "Notes" }], applications: "Question" };
    const save = (id, version, state = "ready", value = data) => db.query("select save_sermon_material($1,$2,$3,$4) as result", [id, version, state, JSON.stringify(value)]);
    await db.exec("set role anon"); await assert.rejects(save(null, 0), /permission denied/);
    const publicContent = (await db.query("select get_public_bulletin() as b")).rows[0].b.content;
    assert.equal(publicContent.sermonSource, undefined); assert.equal(publicContent.englishSermon, undefined);
    await db.exec("set role authenticated; set test.uid='11111111-1111-4111-8111-111111111111'");
    for (const role of ["owner","admin","leader","staff","assistant","welcome","member"]) for (const status of ["active","care","new","inactive"]) {
      await db.exec(`set test.role='${role}'; set test.status='${status}'`);
      if (["owner","admin"].includes(role) && ["active","care"].includes(status)) continue;
      await assert.rejects(save(null, 0), error => error.code === "42501");
      assert.equal((await db.query("select * from sermon_materials")).rows.length, 0);
    }
    await db.exec("set test.role='admin'; set test.status='active'");
    await assert.rejects(save(null, 0, "ready", { ...data, manuscript: "" }), /incomplete/);
    const first = (await save(null, 0)).rows[0].result;
    assert.equal(first.version, 1);
    await assert.rejects(save(first.id, 0), error => error.code === "40001");
    await save(first.id, 1, "draft", { ...data, preacher: "초청 목사" });
    assert.equal((await db.query("select * from sermon_material_revisions")).rows.length, 2);
    await assert.rejects(db.query("update sermon_materials set version=99"), /permission denied/);
    await db.exec("set test.fail_audit='yes'"); await assert.rejects(save(first.id, 2), /audit failed/);
    await db.exec("set test.fail_audit='no'"); assert.equal((await db.query("select version from sermon_materials")).rows[0].version, 2);
    const id = "22222222-2222-4222-8222-222222222222";
    const claim = () => db.query("select claim_bulletin_generation($1,$2) as r", [id, "a".repeat(64)]);
    assert.equal((await claim()).rows[0].r.claimed, true); assert.equal((await claim()).rows[0].r.claimed, false);
    assert.equal((await db.query("select finish_bulletin_generation($1,'cancelled',null,null) as ok", [id])).rows[0].ok, true);
    assert.equal((await db.query("select finish_bulletin_generation($1,'completed','{}','{}') as ok", [id])).rows[0].ok, false);
    const cancelledBeforeClaim = "33333333-3333-4333-8333-333333333333";
    assert.equal((await db.query("select finish_bulletin_generation($1,'cancelled',null,null) as ok", [cancelledBeforeClaim])).rows[0].ok, true);
    await assert.rejects(db.query("select claim_bulletin_generation($1,$2)", [cancelledBeforeClaim, "b".repeat(64)]), /conflict/);
    const auditFailure = "55555555-5555-4555-8555-555555555555";
    await db.query("select claim_bulletin_generation($1,$2)",[auditFailure,"c".repeat(64)]);
    await db.exec("set test.fail_audit='yes'");
    await assert.rejects(db.query("select finish_bulletin_generation($1,'completed','{\"kind\":\"sermon\"}','{\"total_tokens\":42}')",[auditFailure]),/audit failed/);
    const afterFailure=(await db.query("select state,result,usage from bulletin_generation_runs where id=$1",[auditFailure])).rows[0];
    assert.equal(afterFailure.state,"running"); assert.equal(afterFailure.result,null); assert.equal(afterFailure.usage,null);
    await db.exec("set test.fail_audit='no'");
    assert.equal((await db.query("select finish_bulletin_generation($1,'completed','{\"kind\":\"sermon\"}','{\"total_tokens\":42}') as ok",[auditFailure])).rows[0].ok,true);
    assert.equal((await db.query("select finish_bulletin_generation($1,'failed',null,null) as ok",[auditFailure])).rows[0].ok,false);
    const recovered=(await db.query("select claim_bulletin_generation($1,$2) as r",[auditFailure,"c".repeat(64)])).rows[0].r;
    assert.equal(recovered.claimed,false); assert.equal(recovered.result.kind,"sermon");
    const expired="66666666-6666-4666-8666-666666666666";
    await db.query("select claim_bulletin_generation($1,$2)",[expired,"d".repeat(64)]);
    await db.exec("reset role");
    await db.query("update bulletin_generation_runs set created_at=now()-interval '4 minutes' where id=$1",[expired]);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select finish_bulletin_generation($1,'completed','{}','{}') as ok",[expired])).rows[0].ok,false);
    assert.equal((await db.query("select claim_bulletin_generation($1,$2) as r",[expired,"d".repeat(64)])).rows[0].r.claimed,false);
    await db.exec("set test.uid='44444444-4444-4444-8444-444444444444'");
    assert.equal((await db.query("select * from bulletin_generation_runs")).rows.length, 0);
    assert.equal((await db.query("select finish_bulletin_generation($1,'cancelled',null,null) as ok", [id])).rows[0].ok, false);
    await db.exec("set test.uid='11111111-1111-4111-8111-111111111111'");
    await db.exec("set test.role='member'");
    assert.equal((await db.query("select * from sermon_materials")).rows.length, 0);
    assert.equal((await db.query("select * from sermon_material_revisions")).rows.length, 0);
    assert.equal((await db.query("select * from bulletin_generation_runs")).rows.length, 0);
    await assert.rejects(claim(), error => error.code === "42501");
  } finally { await db.close(); }
});
