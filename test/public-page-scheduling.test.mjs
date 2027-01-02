import assert from "node:assert/strict";
import test from "node:test";
import { publicPageFixture, publishedBulletin, olderBulletin, latestMeeting, olderMeeting, meetingHistory } from "./helpers/public-page-fixture.mjs";

const roles = ["owner", "admin", "leader", "staff", "assistant", "welcome", "member"];
const statuses = ["active", "care", "new", "inactive"];
const tick = () => new Promise(resolve => setImmediate(resolve));
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test("only web draft and publishing access extend bulletin history, without admin controls", async () => {
  for (const key of ["bulletin","publish","sermons","sheetSync","calendar"]) {
    const fixture = publicPageFixture({access:[key]});
    const result = await fixture.render("bulletin",{date:olderBulletin.event_date});
    assert.equal(result.canEdit,false);
    assert.equal(result.bulletin, ["bulletin","publish"].includes(key) ? olderBulletin : publishedBulletin);
    assert.deepEqual(result.access,[key]);
  }
});

test("bulletin role/status matrix without grants preserves admin-only drafts/history and ignores public dates", async () => {
  for (const role of roles) for (const status of statuses) {
    const fixture = publicPageFixture({ role, status });
    const result = await fixture.render("bulletin", { date: "2026-11-29" });
    const admin = ["owner", "admin"].includes(role) && ["active", "care"].includes(status);
    assert.equal(result.error, "");
    assert.equal(result.canEdit, admin, `${role}/${status}`);
    assert.equal(result.bulletin, admin ? olderBulletin : publishedBulletin);
    assert.equal(result.history.length, admin ? 2 : 0);
    assert.equal(fixture.calls.filter(call => call.name === "get_bulletin_history").length, Number(admin));
    assert.equal(fixture.calls.find(call => call.name === "get_public_bulletin").args, undefined);
    assert.equal(result.latestDate, "2026-12-06");
  }
});

test("anonymous and unlinked viewers use only latest public content, without history or editor props", async () => {
  for (const identity of [{ user: false }, { member: false }]) for (const route of ["bulletin", "prayer"]) {
    const fixture = publicPageFixture(identity);
    const result = await fixture.render(route, { date: "2026-11-29", id: "older", page: "5", new: "1", edit: "1" });
    if (route === "bulletin" && identity.user === false) {
      assert.equal(result.publicReader.date, publishedBulletin.event_date);
      assert.equal(result.publicReader.title, publishedBulletin.title);
      for (const key of ["history", "canEdit", "access", "syncDate", "reviewDate"])
        assert.equal(Object.hasOwn(result.publicReader, key), false);
      assert.ok(!fixture.calls.some(call => ["auth", "get_bulletin_history", "member"].includes(call.name)));
      continue;
    }
    assert.equal(result.error, "");
    assert.equal(result.canEdit, false);
    assert.equal(result.history.length, 0);
    assert.deepEqual({ ...(result.bulletin ?? result.meeting) }, route === "bulletin" ? publishedBulletin : latestMeeting);
    assert.ok(!fixture.calls.some(call => ["get_bulletin_history", "history", "selected"].includes(call.name)));
    if (identity.user === false) assert.ok(!fixture.calls.some(call => call.name === "member"));
    if (route === "prayer") {
      assert.ok(!fixture.calls.some(call => call.name === "get_member_profile_directory"));
      assert.equal(result.leaders.length, 0);
      assert.equal(result.creating, false);
      assert.equal(result.editingRequested, false);
      assert.equal(fixture.calls.find(call => call.name === "get_latest_prayer_meeting").args, undefined);
    }
  }
});

test("bulletin independent reads overlap but history waits for verified admin membership", async () => {
  const auth = deferred(), member = deferred(), links = deferred(), latest = deferred();
  const fixture = publicPageFixture({ role: "admin", overrides: {
    auth: () => auth.promise, member: () => member.promise,
    get_public_important_links: () => links.promise, get_public_bulletin: () => latest.promise,
  } });
  const pending = fixture.render("bulletin");
  await tick();
  assert.deepEqual(fixture.calls.map(call => call.name), ["auth"]);
  auth.resolve({ user: { id: "synthetic-auth" } });
  await tick();
  assert.deepEqual(new Set(fixture.calls.map(call => call.name)), new Set(["auth", "member", "get_public_important_links", "get_public_bulletin"]));
  links.resolve({ data: [], error: null }); latest.resolve({ data: publishedBulletin, error: null });
  await tick();
  assert.ok(!fixture.calls.some(call => call.name === "get_bulletin_history"));
  member.resolve({ data: { role: "admin", status: "active" }, error: null });
  assert.equal((await pending).canEdit, true);
  assert.ok(fixture.calls.some(call => call.name === "get_bulletin_history"));
});

test("bulletin link failures stay isolated and image signing waits for the selected bulletin", async () => {
  for (const failure of [async () => ({ data: null, error: new Error("links unavailable") }), async () => { throw new Error("network"); }]) {
    const fixture = publicPageFixture({ user: false, overrides: { get_public_important_links: failure } });
    const { publicReader: result } = await fixture.render("bulletin");
    assert.ok(result.linksError);
    assert.equal(result.links.length, 0);
    assert.equal(result.title, publishedBulletin.title);
  }
  const selected = { ...olderBulletin, image_path: "synthetic/older.png" };
  const fixture = publicPageFixture({ role: "admin", overrides: { get_bulletin_history: async () => ({ data: [selected], error: null }) } });
  const result = await fixture.render("bulletin", { date: "2026-11-29" });
  assert.equal(result.bulletin, selected);
  assert.equal(result.imageUrl, "https://example.com/synthetic-signed-image");
  assert.deepEqual(fixture.calls.at(-1), { name: "signed", bucket: "bulletins", path: selected.image_path, ttl: 3600 });
});

test("prayer role/status matrix gates concurrent private reads on active/care membership", async () => {
  for (const role of roles) for (const status of statuses) {
    const fixture = publicPageFixture({ role, status, overrides: { selected: async () => ({ data: olderMeeting, error: null }) } });
    const result = await fixture.render("prayer", { id: "older", page: "2", edit: "1" });
    const registered = ["active", "care"].includes(status);
    assert.equal(result.error, "");
    assert.equal(result.canEdit, registered, `${role}/${status}`);
    assert.equal(result.meeting, registered ? olderMeeting : latestMeeting);
    assert.equal(result.editingRequested, registered);
    assert.equal(fixture.calls.some(call => call.name === "get_member_profile_directory"), registered);
    assert.equal(result.history.length, registered ? 2 : 0);
    const history = fixture.calls.find(call => call.name === "history");
    const selected = fixture.calls.find(call => call.name === "selected");
    assert.equal(Boolean(history), registered);
    assert.equal(Boolean(selected), registered);
    if (registered) {
      assert.deepEqual(history.range, [20, 39]);
      assert.deepEqual(structuredClone(history.orders), [["created_at", { ascending: false }], ["id", { ascending: false }]]);
      assert.deepEqual(selected.filters, [["id", "older"]]);
    }
  }
});

test("guest and pending prayer routes pass only the latest public avatar projection", async () => {
  const meeting = { ...latestMeeting, entries: [{ title: "기도", detail: "시작기도 - 하늘" }],
    leader_avatars: { "0:0": "bible-noah" } };
  for (const identity of [{ user: false }, { status: "new" }]) {
    const fixture = publicPageFixture({ ...identity, overrides: {
      get_latest_prayer_meeting: async () => ({ data: meeting, error: null }),
    } });
    const view = await fixture.render("prayer", { id: "older", edit: "1" });
    assert.equal(view.meeting, meeting);
    assert.equal(view.meeting.leader_avatars["0:0"], "bible-noah");
    assert.equal(view.leaders.length, 0);
    assert.equal(view.history.length, 0);
    assert.ok(!fixture.calls.some(call => call.name === "get_member_profile_directory"));
  }
});

test("prayer readers receive only matches and directory errors never block the order", async () => {
  const meeting = { ...latestMeeting, entries: [{ title: "기도", detail: "시작기도 - 김하늘" }] };
  const data = ["김하늘", "이소망"].map(name => ({ name, id: "private", profile_avatar: {kind: "preset", preset: "star"} }));
  const overrides = {
    selected: async () => ({ data: meeting, error: null }),
    get_member_profile_directory: async () => ({ data, count: 2, error: null }),
  };
  const fixture = publicPageFixture({ overrides });
  const reader = await fixture.render("prayer");
  assert.deepEqual(Array.from(reader.leaders, person => person.name), ["김하늘"]);
  assert.doesNotMatch(JSON.stringify(reader.leaders), /private/);
  assert.equal(fixture.calls.find(call => call.name === "get_member_profile_directory").columns, "name,profile_avatar");
  assert.equal((await fixture.render("prayer", { edit: "1" })).leaders.length, 2);
  for (const failure of [async () => ({ data, count: 3 }), async () => { throw new Error("offline"); }]) {
    const fallback = publicPageFixture({ overrides: { ...overrides, get_member_profile_directory: failure } });
    const result = await fallback.render("prayer");
    assert.equal(result.error, "");
    assert.equal(result.meeting, meeting);
    assert.equal(result.leaders.length, 0);
  }
});

test("prayer history and body overlap only after membership; creation skips both reads", async () => {
  const member = deferred(), history = deferred(), selected = deferred();
  const fixture = publicPageFixture({ overrides: {
    member: () => member.promise, history: () => history.promise, selected: () => selected.promise,
  } });
  const pending = fixture.render("prayer");
  await tick();
  assert.deepEqual(fixture.calls.map(call => call.name), ["auth", "member"]);
  member.resolve({ data: { role: "member", status: "active" }, error: null });
  await tick();
  assert.deepEqual(new Set(fixture.calls.map(call => call.name)), new Set(["auth", "member", "history", "selected", "get_member_profile_directory"]));
  const body = fixture.calls.find(call => call.name === "selected");
  assert.deepEqual(structuredClone(body.orders), [["event_date", { ascending: false }]]);
  assert.equal(body.limit, 1);
  history.resolve({ data: meetingHistory, count: 2, error: null });
  selected.resolve({ data: latestMeeting, error: null });
  assert.equal((await pending).meeting, latestMeeting);
  const creating = publicPageFixture();
  const created = await creating.render("prayer", { new: "1", id: "older" });
  assert.equal(created.creating, true);
  assert.equal(created.meeting, null);
  assert.ok(!creating.calls.some(call => call.name === "selected" || call.name === "history"));
  assert.ok(creating.calls.some(call => call.name === "get_member_profile_directory"));
});

test("bulletin history exposes bilingual labels, never the other draft bodies or paths", async () => {
  const titleEn = {source:"Draft",value:"English"};
  const older = {...olderBulletin, published:false, draft_title:"Draft", image_path:"private/path",
    draft_content:{titleEn,sections:[{title:"Only when selected"}]}};
  const fixture = publicPageFixture({role:"admin", overrides:{
    get_bulletin_history:async()=>({data:[publishedBulletin,older],error:null}),
  }});
  const current = await fixture.render("bulletin");
  assert.deepEqual(structuredClone(current.history[1]),{
    event_date:older.event_date,title:"Draft",titleEn,published:false,
  });
  assert.doesNotMatch(JSON.stringify(current),/Only when selected|private\/path/);
  const selected = await fixture.render("bulletin",{date:older.event_date});
  assert.equal(selected.bulletin,older);
});

test("failed auth or membership never exposes private history; selected failures remain read-only", async () => {
  for (const route of ["bulletin", "prayer"]) for (const name of ["auth", "member"]) {
    const fixture = publicPageFixture({ role: "admin", overrides: {
      [name]: async () => { throw new Error("unavailable"); },
    } });
    const result = await fixture.render(route);
    assert.ok(result.error);
    assert.equal(result.canEdit, false);
    assert.ok(!fixture.calls.some(call => ["get_bulletin_history", "history", "selected"].includes(call.name)));
  }
  const missing = publicPageFixture({ overrides: { selected: async () => ({ data: null, error: null }) } });
  const missingResult = await missing.render("prayer", { id: "missing" });
  assert.ok(missingResult.error);
  assert.equal(missingResult.canEdit, false);
  assert.equal(missingResult.count, 2);
  const failed = publicPageFixture({ overrides: { selected: async () => ({ data: null, error: new Error("database") }) } });
  const failedResult = await failed.render("prayer");
  assert.ok(failedResult.error);
  assert.equal(failedResult.canEdit, false);
});

test("a fast rejected read also handles a later rejection from the parallel sibling", async () => {
  const history = deferred(), selected = deferred();
  const fixture = publicPageFixture({ overrides: { history: () => history.promise, selected: () => selected.promise } });
  const pending = fixture.render("prayer");
  await tick();
  history.reject(new Error("history unavailable"));
  assert.ok((await pending).error);
  selected.reject(new Error("body unavailable"));
  await tick();
});

test("returned database errors disable editing and do not fall back to broader data", async () => {
  for (const [route, operation] of [["bulletin", "member"], ["bulletin", "get_public_bulletin"], ["bulletin", "get_bulletin_history"], ["prayer", "member"], ["prayer", "history"]]) {
    const fixture = publicPageFixture({ role: "admin", overrides: { [operation]: async () => ({ data: null, error: new Error("denied") }) } });
    const result = await fixture.render(route);
    assert.ok(result.error, `${route}/${operation}`);
    assert.equal(result.canEdit, false);
    if (operation === "member") assert.ok(!fixture.calls.some(call => ["history", "selected", "get_bulletin_history"].includes(call.name)));
  }
});

test("the reader uses the latest publication when the public read refreshes", async () => {
  for (const route of ["bulletin", "prayer"]) {
    let data = route === "bulletin" ? publishedBulletin : latestMeeting;
    const operation = route === "bulletin" ? "get_public_bulletin" : "get_latest_prayer_meeting";
    const fixture = publicPageFixture({ user: false, overrides: { [operation]: async () => ({ data, error: null }) } });
    const first = await fixture.render(route);
    data = { ...data, event_date: "2026-12-13" };
    const second = await fixture.render(route);
    assert.equal(first.publicReader?.date ?? first.meeting.event_date, "2026-12-06");
    assert.equal(second.publicReader?.date ?? second.meeting.event_date, "2026-12-13");
    assert.equal(fixture.calls.filter(call => call.name === operation).length, 2);
  }
});

test("only the selected 2027 draft gets new staff defaults, never its public snapshot or history", async () => {
  const team = { id: "team", title: "팀장", person: "기존 담당자", body: "", url: "", image: "", standing: false };
  const saved = { sections: [{ title: "섬기는 사람들", visible: true, rows: [team] }] };
  const issue = { ...publishedBulletin, event_date: "2027-01-03", image_path: "", content: saved, draft_content: saved };
  const fixture = publicPageFixture({ role: "admin", overrides: {
    get_bulletin_history: async () => ({ data: [issue, publishedBulletin], error: null }),
  } });
  const result = await fixture.render("bulletin", { date: issue.event_date });
  assert.equal(result.error, "");
  assert.equal(result.bulletin.content, saved);
  assert.equal(result.bulletin.draft_content.sections[0].rows[0].title, "청년 리더 · 순장");
  assert.equal(issue.draft_content.sections[0].rows[0].title, "팀장");
  assert.doesNotMatch(JSON.stringify(result.history), /청년 리더|기존 담당자/);
});
test("anonymous bulletin cache discards draft fields and rejects unpublished results", async () => {
  const candidate = { title: "Public", event_date: "2026-12-06", image_path: "", version: 3,
    content: { sections: [], englishSermon: { title: "Translation", text: "Full translation" } },
    published: true, draft_title: "Private", draft_content: { sections: [] } };
  const fixture = publicPageFixture({ user: false, overrides: {
    get_public_bulletin: () => ({ data: candidate, error: null }),
  } });
  const published = await fixture.render("bulletin");
  assert.equal(published.publicReader.title, "Public");
  assert.equal(published.publicReader.draft_content, undefined);
  assert.equal(published.publicReader.draft_title, undefined);
  assert.equal(published.publicReader.englishSermon, true);
  assert.equal(published.publicReader.content.englishSermon, undefined);
  assert.equal(candidate.content.englishSermon.text, "Full translation");
  assert.equal(fixture.calls.some(call => call.name === "get_bulletin_history"), false);
  candidate.published = false;
  const denied = await fixture.render("bulletin");
  assert.equal(denied.bulletin, null);
  assert.ok(denied.error);
});

test("a published image still uses the legacy signer without resolving a guest session", async () => {
  const fixture = publicPageFixture({ user: false, overrides: {
    get_public_bulletin: async () => ({ data: { ...publishedBulletin, content: null, image_path: "synthetic/current.png" }, error: null }),
  } });
  const result = await fixture.render("bulletin");
  assert.equal(result.error, "");
  assert.equal(result.canEdit, false);
  assert.equal(result.imageUrl, "https://example.com/synthetic-signed-image");
  assert.ok(!fixture.calls.some(call => call.name === "auth"));
  assert.deepEqual(fixture.calls.at(-1), { name: "signed", bucket: "bulletins", path: "synthetic/current.png", ttl: 3600 });
});
