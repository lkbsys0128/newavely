import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const read = name => readFileSync(new URL("../db/" + name, import.meta.url), "utf8");

test("the public prayer RPC returns only preset keys for matching lines in the latest order", async () => {
  const db = new PGlite();
  const migration = read("094_public_prayer_leader_avatars.sql");
  assert.ok(read("schema.sql").includes(migration.trimEnd()));
  try {
    await db.exec(`
      create role anon; create role authenticated; create schema app_private;
      revoke all on schema app_private from public, anon, authenticated;
      create table public.members(name text, email text, status text, custom_fields jsonb);
      create table public.prayer_meetings(id uuid default gen_random_uuid(), event_date date unique,
        entries jsonb, version integer default 1, created_at timestamptz default now(), updated_at timestamptz default now());
      revoke all on public.members, public.prayer_meetings from public, anon, authenticated;
    `);
    await db.exec(read("088_bible_avatar_presets.sql").split("create or replace function public.save_my_member_avatar")[0]);
    await db.exec(migration);
    await db.exec(read("095_newave_avatar_presets.sql"));
    await db.exec(read("096_member_avatar_appearance.sql"));
    await db.exec("set role anon");
    const readOrder = async () => (await db.query("select get_latest_prayer_meeting() as order")).rows[0].order;
    assert.equal(await readOrder(), null);
    await db.exec("reset role");
    const roster = [
      ["김하늘", "active", "newave-guitar:bold:warm"],
      ["나예은", "care", "bible-ruth"],
      ["임소망", "active", "bible-mary"],
      ["장소망", "active", "bible-esther"],
      ["이도현", "active", "star"],
      ["이도현", "care", "heart"],
      ["박이전", "active", "bible-moses"],
      ["김비공", "active", "bible-dove"],
      ["최비활", "inactive", "bible-fish"],
      ["한병합", "active", "bible-ark", "merged@merged.local"],
      ["김조작", "active", "https://private.invalid/avatar"],
    ];
    for (const [name, status, preset, email] of roster) {
      await db.query("insert into members values ($1,$2,$3,$4)", [name, email ?? null, status, JSON.stringify({
        profile_avatar: { kind: "preset", preset, private: "secret" }, private: "secret",
      })]);
    }
    const entries = [
      { title: "기도", detail: "시작기도 - 하늘\n\n마무리 기도 : 나예은 자매" },
      { title: "기도", detail: "중보기도\n기도 - 소망\n기도 - 이도현" },
      { title: "찬양", detail: "김비공" },
      { title: "기도", detail: "기도 최비활\n기도 - 한병합\n기도 - 김조작" },
      { title: "기도", detail: "하늘" },
      { title: "기도", detail: "기도 - " + "나예은".normalize("NFD") },
    ];
    await db.query("insert into prayer_meetings(event_date,entries) values ($1,$2),($3,$4)", [
      "2026-12-16", JSON.stringify([{ title: "기도", detail: "기도 - 박이전" }]), "2026-12-23", JSON.stringify(entries),
    ]);
    await db.exec("set role anon");
    const order = await readOrder();
    assert.equal(order.event_date, "2026-12-23");
    assert.deepEqual(order.entries, entries);
    assert.deepEqual(order.leader_avatars, {
      "0:0": "newave-guitar:bold:warm", "0:2": "bible-ruth", "3:2": "default", "5:0": "bible-ruth",
    });
    assert.doesNotMatch(JSON.stringify(order), /김하늘|박이전|private|secret|bible-moses|bible-dove|@merged/);
    await assert.rejects(db.query("select * from members"), /permission denied/);
    await assert.rejects(db.query("select * from prayer_meetings"), /permission denied/);
    await assert.rejects(db.query("select get_latest_prayer_meeting('2026-12-16'::date)"), /does not exist/);
    await db.exec("reset role; set role authenticated");
    assert.deepEqual(await readOrder(), order);
  } finally {
    await db.close();
  }
});
