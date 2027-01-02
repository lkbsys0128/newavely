import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const date = "2027-01-03";
const content = name => ({ sections: [], englishSermon: { title: name + " title", text: name + " text" } });

function reader() {
  const state = {
    user: { id: "viewer" }, member: { status: "active", role: "member" }, access: [],
    live: { data: { event_date: "2026-12-27", content: content("Other week") } },
    history: { data: [
      { event_date: "2027-01-10", draft_content: content("Other draft") },
      { event_date: date, draft_content: content("Private"), content: content("Old snapshot") },
    ] },
    calls: [],
  };
  const supabase = { rpc: async name => {
    state.calls.push(name);
    if (name === "get_public_bulletin") return state.live;
    assert.equal(name, "get_bulletin_history");
    return state.history;
  } };
  const getModule = appModuleLoader({ mocks: {
    "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ supabase, user: state.user }) },
    "@/lib/supabase/current-member-row": { getRenderMemberRow: async (client, id) => {
      assert.equal(client, supabase);
      assert.equal(id, "viewer");
      return { data: state.member, error: state.memberError };
    } },
    "@/lib/supabase/individual-access": { renderAccess: async () => state.access },
  } });
  const { default: Page } = getModule("src/app/bulletin/sermon/[date]/page.tsx");
  state.render = async (preview, day = date) => {
    state.calls = [];
    const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ date: day }), searchParams: Promise.resolve({ preview }) }));
    assert.doesNotMatch(html, /Other week|Other draft|Old snapshot/);
    return load(html);
  };
  return state;
}

test("unpublished links show the same notice to guests and non-editors without reading private history", async () => {
  const s = reader();
  for (const options of [
    { access: [] }, { access: ["sermons", "sheetSync"] },
    { access: ["publish"], member: { status: "inactive", role: "admin" } },
    { member: { status: "active", role: "admin" }, memberError: true },
    { user: null },
  ]) {
    Object.assign(s, options);
    for (const preview of [undefined, "1"]) {
      const $ = await s.render(preview);
      assert.equal($("[data-sermon-notice] h1").length, 1);
      assert.equal($('a[href="/bulletin"]').length, 1);
      assert.doesNotMatch($.html(), /Private|data-sermon-reader|data-sermon-preview/);
      assert.deepEqual(s.calls, ["get_public_bulletin"]);
    }
  }
  await assert.rejects(s.render("1", "2027-02-30"), /404/);
  assert.deepEqual(s.calls, []);
});

test("owners, admins, editors and publishers can preview only the saved draft on the requested date", async () => {
  const s = reader();
  for (const [role, access] of [["owner", []], ["admin", []], ["member", ["bulletin"]], ["member", ["publish"]]]) {
    s.member.role = role;
    s.access = access;
    const $ = await s.render();
    assert.match($("[data-sermon-preview]").text(), /초안/);
    assert.match($("h1").text(), /Private title/);
    assert.match($("article").text(), /Private text/);
    assert.equal($('a[href="/bulletin?date=2027-01-03"]').length, 1);
    assert.deepEqual(s.calls, ["get_public_bulletin", "get_bulletin_history"]);
  }
  s.history.data[1].draft_content.englishSermon.text = " ";
  assert.equal((await s.render())("[data-sermon-notice]").length, 1);
  s.history.data.splice(1);
  assert.equal((await s.render())("[data-sermon-notice]").length, 1);
});

test("public and updated draft links stay separate and revoking access prevents preview", async () => {
  const s = reader();
  s.live.data = { event_date: date, content: content("Published") };
  s.access = ["bulletin"];
  const published = await s.render();
  assert.match(published("article").text(), /Published text/);
  assert.doesNotMatch(published.html(), /Private|data-sermon-preview/);
  assert.deepEqual(s.calls, ["get_public_bulletin"]);
  assert.match((await s.render("1"))("article").text(), /Private text/);
  s.history.error = { message: "denied" };
  const denied = await s.render("1");
  assert.equal(denied("[data-sermon-notice]").length, 1);
  assert.doesNotMatch(denied.html(), /Private|denied/);
  s.access = [];
  assert.match((await s.render("1"))("article").text(), /Published text/);
  assert.deepEqual(s.calls, ["get_public_bulletin"]);
  s.live.error = { message: "offline" };
  assert.doesNotMatch((await s.render()).html(), /Published|Private|offline/);
});
