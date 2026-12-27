import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { renderToStaticMarkup } from "react-dom/server";
import { loadTsModule } from "./load-ts-module.mjs";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const { announcementWorkspaceHref, prayerRequestMailto, reviewAnnouncementArchive, announcementImport } =
  loadTsModule("../src/lib/announcements.ts");
const { getVisibleNavItems } = loadTsModule("../src/lib/navigation.ts");
const row = { title: "Welcome", body: "Welcome to worship.", phase: "start", category: "Greeting", url: "" };

test("prayer email links contain only a configured address and a blank draft", () => {
  assert.equal(prayerRequestMailto(undefined, "ko"), null);
  assert.equal(prayerRequestMailto("pastor@example.test\r\nBcc:admin@example.test", "ko"), null);
  assert.equal(prayerRequestMailto("pastor@example.test?bcc=admin@example.test", "en"), null);
  for (const locale of ["ko", "en"]) {
    const address = "pastor+prayer@example.test";
    const mailto = new URL(prayerRequestMailto(` ${address} `, locale));
    assert.equal(mailto.protocol, "mailto:");
    assert.equal(decodeURIComponent(mailto.pathname), address);
    assert.deepEqual([...mailto.searchParams.keys()], ["subject", "body"]);
    assert.equal(mailto.searchParams.get("subject"), locale === "ko"
      ? "[형제교회 뉴웨이브] 중보기도 요청" : "[Community Church of Seattle · Newave] Prayer Request");
    const sections = mailto.searchParams.get("body").split("\r\n\r\n");
    const divider = "━━━━━━━━━━━━━━━━━━━━";
    assert.deepEqual(sections, locale === "ko" ? [
      "목사님, 안녕하세요.", "아래의 기도제목을 두고 함께 기도해 주시기를 부탁드립니다.", divider,
      "01. 기도제목", "[기도를 요청하고 싶은 내용을 자유롭게 작성해 주세요.]",
      "02. 요청자 정보 (선택)", "• 이름\r\n• 소속 순",
      "03. 회신 요청 (선택)", "• 희망 연락 방법 (이메일 / 문자 / 전화)\r\n• 연락처\r\n• 연락 가능한 시간대",
      divider, "함께 마음을 모아 기도해 주셔서 감사합니다.\r\n",
    ] : [
      "Dear Pastor,", "Please join me in praying for the following.", divider,
      "01. Prayer request", "[Share what you would like prayer for.]",
      "02. About me (optional)", "• Name\r\n• Small group",
      "03. Reply preferences (optional)", "• Preferred contact method (email / text / phone)\r\n• Contact information\r\n• Best time to reach me",
      divider, "Thank you for praying with me.\r\n",
    ]);
  }
  const page = read("src/app/prayer-request/page.tsx");
  assert.doesNotMatch(page, /<form|<textarea|<input|\.rpc\(|fetch\(/);
  assert.match(page, /roleLabBlocksExternalEffects\(process\.env\)/);
  assert.match(page, /className="primary-button" href=\{href\}/);
});

test("guests can open a blank mail template from the standalone prayer request page", async () => {
  const env = { PASTORAL_PRAYER_EMAIL: "pastor@example.test" };
  const load = appModuleLoader({
    globals: { process: { env } },
    mocks: {
      "next/headers": { cookies: async () => ({ get: () => undefined }) },
      "@/lib/supabase/env": { hasSupabaseEnv: () => false },
    },
  });
  const { default: PrayerRequestPage, metadata } = load("src/app/prayer-request/page.tsx");
  const props = { searchParams: Promise.resolve({}) };
  const publicPage = renderToStaticMarkup(await PrayerRequestPage(props));
  assert.equal(metadata.title, "형제교회 청장년부 뉴웨이브 중보기도 요청");
  assert.match(publicPage, /<h1>.*형제교회 청장년부 뉴웨이브.*중보기도 요청.*<\/h1>/);
  assert.match(publicPage, /class="primary-button" href="mailto:pastor@example\.test\?/);
  assert.doesNotMatch(publicPage, /href="\/prayer"|mail\.google\.com|role="tablist"|<textarea/);
  env.ROLE_LAB_ENABLED = "true";
  const rolePreview = renderToStaticMarkup(await PrayerRequestPage(props));
  assert.doesNotMatch(rolePreview, /mail\.google\.com|mailto:/);
});

test("public team request controls are available without exposing the team inbox", async () => {
  const load = appModuleLoader({
    globals: { process: { env: { NODE_ENV: "production", PASTORAL_PRAYER_EMAIL: "pastor@example.test" } } },
    mocks: {
      "next/headers": { cookies: async () => ({ get: () => undefined }) },
      "next/navigation": { useRouter: () => ({ refresh() {} }) },
      "@/lib/supabase/env": { hasSupabaseEnv: () => true },
      "@/lib/supabase/render-navigation": { getRenderNavigation: async () => ({ access: [] }) },
    },
  });
  const { default: PrayerRequestPage } = load("src/app/prayer-request/page.tsx");
  const publicPage = renderToStaticMarkup(await PrayerRequestPage({ searchParams: Promise.resolve({}) }));
  assert.match(publicPage, /role="tablist"/);
  assert.match(publicPage, /중보기도팀에 요청/);
  assert.match(publicPage, /익명/);
  assert.match(publicPage, /이름 공개/);
  assert.doesNotMatch(publicPage, /중보기도팀 접수 목록|prayer-team-inbox/);
});

test("the owner can open the pastoral landing page while personal links require a pastoral grant", async () => {
  const navigation = { role: "owner", access: [] };
  let reads = 0;
  const load = appModuleLoader({
    globals: { process: { env: {} } },
    mocks: {
      "next/navigation": { redirect: href => { throw new Error(`redirect:${href}`); } },
      "@/lib/supabase/render-navigation": { getRenderNavigation: async () => ({
        ...navigation, items: getVisibleNavItems(navigation.role, navigation.access),
      }) },
      "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ supabase: { rpc: name => {
        if (name === "read_prayer_team_requests") return { select: () => ({ data: [] }) };
        if (name === "pastoral_contacts") return { data: { total: 0, needed: 0 } };
        assert.equal(name, "read_weekly_announcements");
        reads++;
        return { data: { approved: false } };
      } } }) },
    },
  });
  const { default: PastoralPage } = load("src/app/pastoral/page.tsx");
  const ownerPage = renderToStaticMarkup(await PastoralPage());
  assert.match(ownerPage, /href="\/worship\/announcements\?date=/);
  assert.match(ownerPage, /href="\/sermons"/);
  assert.match(ownerPage, /href="\/prayer-request#prayer-team-inbox"/);
  assert.doesNotMatch(ownerPage, /\/pastoral\/care|mail\.google\.com/);
  navigation.role = "admin";
  await assert.rejects(PastoralPage, /redirect:\//);
  assert.equal(reads, 1);
  navigation.access = ["pastoral"];
  const pastorPage = renderToStaticMarkup(await PastoralPage());
  assert.match(pastorPage, /href="\/pastoral\/care"/);
  assert.match(pastorPage, /href="https:\/\/mail\.google\.com\//);
  assert.doesNotMatch(pastorPage, /prayer-team-inbox/);
});

test("archive retains provenance for review, omits incomplete rows and clears old links from drafts", () => {
  const cells = [
    ["제목", "세부 내용", "종류", "링크", "시작", "종료"],
    ["환영", "함께 예배해요", "1. 인사", "신청", "12/1/2026", "12/6/2026"],
    ["빈 본문", "", "기타", "", "", ""],
  ].map(row => row.map(text => ({ text, links: text === "신청" ? ["https://example.test/expired"] : [] })));
  const result = reviewAnnouncementArchive(cells);
  assert.equal(result.omitted, 1);
  const [first] = result.candidates;
  assert.equal(first.row, 2);
  assert.equal(first.draft.category, "인사");
  assert.equal(first.draft.url, "");
  assert.match(first.originalLink, /expired/);
  assert.equal(announcementImport([{ ...row, phase: "end" }]).sections[0].name, "예배 후 광고");
  assert.equal(announcementWorkspaceHref("2026-12-27"), "/worship/announcements?date=2026-12-27");
});

test("database gates pastoral access, reviews archive rows and pins managed approval across legacy checks", { timeout: 90000 }, async () => {
  const db = new PGlite();
  const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const [owner, pastor, operator, member, team, administration] = [1, 2, 3, 4, 5, 6].map(id);
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to anon,authenticated;`);
    await db.exec(read("test/sql/storage-fixture.sql"));
    await db.exec(read("db/schema.sql"));
    const contactsSql = read("db/124_pastoral_contacts.sql");
    assert.ok(read("db/schema.sql").includes(contactsSql.trim()));
    await db.exec(contactsSql);
    await db.exec(read("db/003_audit_logs.sql").split("create or replace function record_audit_log")[0]);
    const get = async (sql, args = []) => (await db.query(sql, args)).rows[0].value;
    const day = await get(`with d as (select (now() at time zone 'America/Los_Angeles')::date as day)
      select (day+7-extract(isodow from day)::int)::text as value from d`);
    const actor = account => db.exec(`reset role; set role authenticated; set request.jwt.claim.sub='${account}'`);
    const contacts = (page = null) => get("select public.pastoral_contacts($1) as value", [page]);
    for (const role of ["anon", "authenticated", "service_role"]) {
      assert.equal(await get("select has_function_privilege($1,'public.pastoral_contacts(integer)','execute') as value",
        [role]), role === "authenticated");
    }
    const readWeek = () => get("select public.read_weekly_announcements($1) as value", [day]);
    const edit = (action, revision, source = null, rows = null) =>
      get("select public.manage_weekly_announcements($1,$2,$3,$4,$5) as value",
        [day, action, revision, source, rows === null ? null : JSON.stringify(rows)]);
    const template = (archive, reviewed) =>
      get("select public.save_announcement_template($1,null,0,$2,$3) as value", [row, archive, reviewed]);
    for (const [account, role, name] of [[owner, "owner", "Owner"], [pastor, "member", "Pastor"], [operator, "admin", "Operator"],
      [member, "member", "Member"], [team, "member", "Service team"], [administration, "member", "Administration team"]]) {
      await db.query("insert into auth.users(id) values($1)", [account]);
      await db.query("insert into public.members(id,auth_user_id,role,name,status) values($1,$1,$2,$3,'active')", [account, role, name]);
    }
    await db.query("insert into app_private.worship_team_assignments(member_id,team) values($1,'service'),($2,'admin')", [team, administration]);
    await db.query("insert into public.care_followups(member_id,assigned_to_member_id,note) values($1,$2,'private care notes')", [member, pastor]);
    await actor(member);
    await assert.rejects(() => contacts(), /forbidden/);
    await assert.rejects(readWeek, /forbidden/);
    await assert.rejects(() => get("select public.pastoral_followups() as value"), /forbidden/);
    await actor(administration);
    await assert.rejects(readWeek, /forbidden/);
    await assert.rejects(() => get("select public.read_announcement_templates() as value"), /forbidden/);
    await actor(operator);
    const grant = () => db.query("select public.manage_individual_permission('grant',$1,'pastoral','member')", [pastor]);
    await assert.rejects(grant, /access_denied/);
    await assert.rejects(() => template(12, false), /invalid/);
    assert.equal(await template(12, true), await template(12, true));
    assert.equal((await edit("save", 0, "sheet", [row])).source, "sheet");
    await assert.rejects(() => edit("approve", 1), /forbidden/);
    await actor(team);
    assert.equal((await readWeek()).editor, false);
    await assert.rejects(() => edit("save", 1, "app", [row]), /forbidden/);
    await actor(owner);
    await assert.rejects(() => contacts(1), /forbidden/);
    assert.equal((await readWeek()).approver, true);
    assert.equal((await get("select public.read_weekly_announcements($1::date+7) as value", [day])).approver, false);
    await assert.rejects(() => edit("approve", 0), /changed/);
    await assert.rejects(() => get("select public.pastoral_followups() as value"), /forbidden/);
    await grant();
    await actor(pastor);
    const care = await get("select public.pastoral_followups() as value");
    assert.equal(care[0].name, "Member");
    assert.doesNotMatch(JSON.stringify(care), /private care notes/);
    assert.deepEqual(await contacts(), { total: 1, needed: 1 });
    await assert.rejects(() => contacts(0), /invalid page/);
    await db.exec("reset role");
    await db.query(`insert into public.members(id,name,status) values
      ($1,'Member','care'),($2,'Inactive','inactive')`, [id(7), id(8)]);
    await db.query(`insert into public.care_followups(member_id,assigned_to_member_id,status,note,created_at) values
      ($1,$2,'needed','private',now()-interval '2 days'),
      ($1,$2,'contacted','private',now()+interval '1 hour'),
      ($3,$2,'prayer','private',now()-interval '1 day'),
      ($3,$2,'contacted','private',now()),
      ($3,$4,'needed','private',now()),
      ($4,$2,'resolved','private',now()),
      ($5,$2,'needed','private',now())`, [member, pastor, id(7), owner, id(8)]);
    await actor(pastor);
    assert.deepEqual(await contacts(), { total: 2, needed: 1 });
    const first = await contacts(1);
    assert.deepEqual(first.items.map(r => [r.name, r.status]), [["Member", "needed"], ["Member", "contacted"]]);
    assert.deepEqual(Object.keys(first.items[0]).sort(), ["id","name","phone","status"]);
    assert.equal(first.items[0].id, care[0].id);
    assert.equal(first.hasNext, false);
    await db.exec("reset role");
    await db.query(`with more as (
      insert into public.members(name,status) select 'Same','active' from generate_series(1,50) returning id
    ) insert into public.care_followups(member_id,assigned_to_member_id,note)
      select id,$1,'private' from more`, [pastor]);
    await actor(pastor);
    assert.deepEqual(await contacts(), { total: 52, needed: 51 });
    const a = await contacts(1), b = await contacts(2);
    assert.equal(a.items.length, 50);
    assert.equal(a.hasNext, true);
    assert.equal(b.items.length, 2);
    assert.equal(b.hasNext, false);
    assert.equal(new Set([...a.items, ...b.items].map(r => r.id)).size, 52);
    assert.deepEqual(await contacts(3), { items: [], hasNext: false });
    assert.equal((await edit("approve", 1)).approved, true);
    await assert.rejects(() => get("select public.read_managed_announcement_snapshot($1) as value", [day]), /permission denied/);
    await actor(operator);
    const week = await get("select public.worship_week($1) as value", [day]);
    assert.equal(week.materials.managedAds, true);
    assert.equal(week.tasks.ads.state, "done");
    const digest = week.materials.digest;
    const checked = await get("select public.worship_week($1,p_revision=>$2,p_materials=>$3) as value",
      [day, week.sourceRevision, { digest: "a".repeat(64), count: 1 }]);
    assert.equal(checked.materials.digest, digest);
    await assert.rejects(() => get("select public.worship_week($1,p_step=>'ads',p_revision=>$2,p_state=>'done',p_basis=>$3) as value",
      [day, week.tasks.ads.revision, digest]), /check_ads/);
    await assert.rejects(() => edit("save", 1, "app", [row]), /changed/);
    await edit("save", 2, "app", [{ ...row, title: "New draft" }]);
    await db.exec("reset role; set role service_role");
    const draft = await get("select public.read_managed_announcement_snapshot($1) as value", [day]);
    assert.deepEqual(draft, { source: "app", digest: null, rows: null });
    assert.equal((await get("select public.read_bulletin_worship_sync($1) as value", [day])).source.adsDigest, null);
    await db.exec("reset role");
    assert.equal(await get("select rows->0->>'title' as value from app_private.announcement_approvals where sunday=$1", [day]), row.title);
    // Check the incremental migration against the original 113 policy, too.
    const original = read("db/113_pastoral_announcements.sql");
    const start = original.indexOf("create function app_private.announcement_permissions(");
    const end = original.indexOf("revoke all on function app_private.announcement_permissions(",start);
    assert.ok(start>=0 && end>start);
    await db.exec(original.slice(start,end).replace("create function","create or replace function"));
    await actor(owner);
    assert.equal((await readWeek()).approver,false);
    await assert.rejects(() => edit("approve",3), /forbidden/);
    await db.exec("reset role");
    const migration=read("db/123_owner_announcement_approval.sql");
    await db.exec(migration);
    await db.exec(migration);
    for (const role of ["anon","authenticated","service_role"]) {
      assert.equal(await get("select has_function_privilege($1,'app_private.announcement_permissions(public.members)','EXECUTE') as value",[role]),false);
    }
    await actor(operator);
    assert.equal((await readWeek()).approver,false);
    await assert.rejects(() => edit("approve",3), /forbidden/);
    await actor(owner);
    assert.equal((await readWeek()).approver,true);
    await assert.rejects(() => edit("approve",2), /changed/);
    assert.equal((await edit("approve",3)).approved,true);
    await assert.rejects(() => get("select public.pastoral_followups() as value"), /forbidden/);
    await actor(pastor);
    assert.equal((await readWeek()).approver,true);
    await db.exec("reset role");
    assert.equal(await get("select approved_by as value from app_private.announcement_approvals where sunday=$1 and revision=4",[day]),owner);
  } finally { await db.close(); }
});
