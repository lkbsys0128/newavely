import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { loadTsModule } from "./load-ts-module.mjs";

const { validBulletinContent, safeBulletinUrl, bulletinSections, emptyBulletinContent, bulletinReaderSections, bulletinStaffForDate } = loadTsModule("../src/lib/bulletin-content.ts");
const { translatedBulletinRow } = loadTsModule("../src/lib/bulletin-translation.ts");
const content = () => ({ time: "14:00", sections: Array.from(bulletinSections, title => ({ title, visible: true, rows: [] })) });
const row = () => ({ id: "one", title: "기도", body: "공동체를 위한 기도", person: "인도자", url: "", image: "", standing: false });
const sql = readFileSync(new URL("../db/065_web_bulletins.sql", import.meta.url), "utf8");

test("each printed bulletin month has a self-contained 10:3 cover including the January original", () => {
  const reader = readFileSync(new URL("../src/components/web-bulletin.tsx", import.meta.url), "utf8");
  const styles = readFileSync(new URL("../src/components/bulletin-booklet.module.css", import.meta.url), "utf8");
  assert.match(reader, /data-month=\{date\.slice\(5, 7\)\}/);
  const months = "january february march april may june july august september october november december".split(" ");
  for (const [i, name] of months.entries()) {
    const month = String(i + 1).padStart(2, "0");
    const path = `/newave/bulletin/${name}.svg`;
    const rule = styles.split(`.cover[data-month="${month}"]`)[1]?.split("}")[0];
    assert.ok(rule?.includes(`url("${path}")`), name);
    const svg = readFileSync(new URL(`../public${path}`, import.meta.url), "utf8");
    const [, width, height] = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
    assert.equal(Number(width) * 3, Number(height) * 10, name);
    assert.doesNotMatch(svg, /<script|href="(?!#)|url\((?!#)/i);
    for (const [, id] of svg.matchAll(/(?:href="#|url\(#)([\w-]+)/g)) {
      assert.ok(svg.includes(`id="${id}"`), `${name} missing #${id}`);
    }
  }
});

test("switching tabs after sermon notes replaces the sharing fragment and preserves the edition", () => {
  const { bulletinTabFromHash, bulletinTabHash } = loadTsModule("../src/lib/bulletin-tabs.ts");
  assert.equal(bulletinTabFromHash("#notes"), "말씀노트");
  const url = new URL("https://example.org/bulletin?date=2026-12-27#sharing");
  for (const title of bulletinSections) {
    url.hash = bulletinTabHash(title, url.hash);
    assert.equal(bulletinTabFromHash(url.hash), title);
    assert.equal(url.search, "?date=2026-12-27");
  }
  assert.equal(bulletinTabHash("말씀노트", ""), "#sharing");
  assert.equal(bulletinTabHash("예배 순서", "#notes"), undefined);
  assert.equal(bulletinTabHash("예배 순서", "#worship-bulletin-sync"), undefined);
  assert.equal(bulletinTabFromHash("#unknown"), "");
});

test("web bulletin SQL tests stay isolated from VM-transpiled modules", () => {
  const integration = readFileSync(new URL("./web-bulletin-sql.test.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(integration, /loadTsModule|load-ts-module|node:vm/);
  const titles = JSON.parse(integration.match(/const bulletinSections = (\[[^;]+\]);/)[1]);
  assert.deepEqual(titles, Array.from(bulletinSections));
});

test("bulletin editor scopes sortable rows to each section and keeps heading numbers distinct", () => {
  const editor = readFileSync(new URL("../src/components/web-bulletin-editor.tsx", import.meta.url), "utf8");
  const sortable = readFileSync(new URL("../src/components/bulletin-sortable-row.tsx", import.meta.url), "utf8");
  assert.match(editor, /id=\{`bulletin-section-\$\{si\}`\}/);
  assert.match(editor, /if \(pending \|\| !over \|\| active.id === over.id\) return/);
  assert.match(editor, /next.sections\[si\].rows = arrayMove\(rows, from, to\)/);
  assert.match(editor, /sortableKeyboardCoordinates/);
  const reader = readFileSync(new URL("../src/components/web-bulletin.tsx", import.meta.url), "utf8");
  assert.match(reader, /section.title === "말씀노트" \? t\("bulletinDiscussion"\) : section.title/);
  assert.match(sortable, /setActivatorNodeRef/);
  assert.match(sortable, /event.stopPropagation\(\)/);
});

test("legacy congregation labels are bilingual only in worship, without changing saved snapshots", () => {
  const content = emptyBulletinContent();
  const legacy = { ...row(), title: "결단찬양", person: "다같이", en: { person: { source: "다같이", value: "Everyone" } } };
  content.sections[0].rows = [legacy, { ...legacy, id: "two", person: "다 같이" }, { ...legacy, id: "three", person: "찬양팀" }];
  content.sections[1].rows = [legacy];
  const [worship, news] = bulletinReaderSections(content);
  for (const song of worship.rows.slice(0, 2)) {
    assert.equal(translatedBulletinRow(song, "ko").person, "다 함께");
    assert.equal(translatedBulletinRow(song, "en").person, "All Together");
  }
  assert.equal(translatedBulletinRow(worship.rows[2], "en").person, "찬양팀");
  assert.equal(news.rows[0].person, "다같이");
  assert.equal(legacy.en.person.value, "Everyone");
});
test("new bulletins have editable worship and staff defaults without sharing mutable rows", () => {
  const value = emptyBulletinContent();
  assert.equal(validBulletinContent(value), true);
  const worship = Object.fromEntries(value.sections[0].rows.map(row => [row.title, row.person]));
  for (const title of ["말씀", "축도"]) assert.equal(worship[title], "이사야 목사");
  for (const title of ["결단 찬양", "파송 찬양"]) {
    assert.equal(worship[title], "다 함께");
    assert.equal(translatedBulletinRow(value.sections[0].rows.find(row => row.title === title), "en").person, "All Together");
  }
  assert.equal(worship["경배와 찬양"], "뉴웨이브 찬양팀");
  assert.deepEqual(Array.from(value.sections[0].rows, row => row.title), ["환영 및 광고", "경배와 찬양", "기도", "성경 봉독", "말씀", "결단 찬양", "축도", "파송 찬양", "예배 후 광고"]);
  assert.equal(worship["기도"], "");
  assert.equal(value.sections[4].rows[0].person, "이사야 목사");
  value.sections[0].rows[0].person = "변경";
  assert.equal(emptyBulletinContent().sections[0].rows[0].person, "");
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

test("home links open one published announcement regardless of display order and reject stale sheet positions",()=>{
  const {announcementHash,linkedAnnouncement,bulletinTabFromHash,bulletinTabHash}=loadTsModule("../src/lib/bulletin-tabs.ts");
  const day="2026-12-27";
  const row={id:"sheet-0-row-1",title:"겨울 MT & 모임 #1"};
  const hash=announcementHash(day,row);
  assert.equal(bulletinTabFromHash(hash),"광고");
  assert.equal(bulletinTabHash("예배 순서",hash),"#worship");
  assert.equal(linkedAnnouncement(hash,day,[{id:"other",title:row.title},row]),row.id);
  assert.equal(linkedAnnouncement(hash,"2027-01-03",[row]),undefined);
  assert.equal(linkedAnnouncement(hash,day,[{...row,title:"다른 광고"}]),undefined);
  assert.equal(linkedAnnouncement(hash,day,[]),undefined);
  assert.equal(linkedAnnouncement("#news",day,[row]),undefined);
  assert.equal(linkedAnnouncement("#news?id=bad%",day,[row]),undefined);
  const other={id:"event &= #1",title:"겨울 MT"};
  assert.equal(linkedAnnouncement(announcementHash(day,other),day,[other]),other.id);
});

test("2027 bulletin staff uses the assigned leaders, without editing historical or custom entries", () => {
  const date = "2027-01-03";
  const fresh = emptyBulletinContent(date);
  assert.ok(validBulletinContent(fresh));
  const staff = fresh.sections[4].rows;
  assert.deepEqual(Array.from(staff, r => r.title), ["담당 교역자", "부장", "청년 리더 · 순장"]);
  const roster = staff[2];
  assert.deepEqual(roster.person.split(/, |\n/), ["김도현", "김우영", "김한솔", "이준혁", "이진혁", "최영민"]);
  assert.equal(translatedBulletinRow(roster, "en").person, roster.person);
  const team = { ...row(), title: "팀장", body: "", person: "이전 담당자" };
  const ministry = { ...team, id: "ministry", title: "청년 리더 · 찬양팀장" };
  const next = { ...team, id: "next", title: "다음 주 기도" };
  const draft = [team, ministry, next];
  const seeded = bulletinStaffForDate(draft, date);
  assert.deepEqual(structuredClone(seeded), structuredClone([{ ...roster, id: team.id }, ministry, next]));
  assert.deepEqual(bulletinStaffForDate(seeded, date), seeded);
  assert.deepEqual(bulletinStaffForDate([ministry, next], date), [ministry, next]);
  assert.equal(bulletinStaffForDate(draft, "2026-12-27"), draft);
  assert.equal(draft[0].title, "팀장");
  const custom = { ...roster, person: "직접 입력" };
  assert.deepEqual(bulletinStaffForDate([team, custom, next], date, true), [custom, next]);
  assert.deepEqual(bulletinStaffForDate([custom], "2028-01-02", true), [custom]);
  assert.deepEqual(bulletinStaffForDate([roster], "2028-01-02", true), []);
  assert.equal(bulletinStaffForDate(Array(50).fill(ministry), date, true).length, 50);
});

test("copying the former small group list replaces stale names in both languages only once", () => {
  for (const separator of [" / ", "\n"]) {
    const person = "임주환, 이진혁, 이준혁, 김도현 형제" + separator + "안은지, 강주은 자매";
    const legacy = { ...row(), title: "청년리더 · 순장", person, en: { person: { source: person, value: "Old names" } } };
    const [updated] = bulletinStaffForDate([legacy], "2027-01-10", true);
    assert.equal(updated.id, legacy.id);
    assert.equal(updated.person, emptyBulletinContent("2027-01-10").sections[4].rows[2].person);
    assert.equal(translatedBulletinRow(updated, "en").person, updated.person);
    assert.equal(legacy.en.person.value, "Old names");
  }
});
