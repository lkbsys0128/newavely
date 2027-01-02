import assert from "node:assert/strict";
import React from "react";
import { createRequire } from "node:module";
import { createClient } from "@supabase/supabase-js";
import { appModuleLoader } from "../../test/helpers/load-app-module.mjs";

const require = createRequire(import.meta.url);
const { renderToReadableStream } = require("next/dist/compiled/react-server-dom-webpack/server.node");
const load = appModuleLoader();
const { readCurrentMemberRow, getRenderMemberRow } = load("src/lib/supabase/current-member-row.ts");
const { getOrCreateCurrentMember } = load("src/lib/supabase/data.ts");
const { measureServerWork } = load("src/lib/server-performance.ts");
const user = { id: "synthetic-actor" };

function fixture() {
  const rows = new Map([[user.id, { id: "synthetic-member", group_id: "synthetic-group", role: "member", status: "active" }]]);
  const calls = [];
  const state = { deleted: false, error: null };
  const client = createClient("https://synthetic.invalid", "synthetic-anon-key", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async input => {
      const url = new URL(typeof input === "string" ? input : input.url ?? input);
      assert.equal(url.origin, "https://synthetic.invalid");
      const response = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
      const table = url.pathname.split("/").at(-1);
      const columns = url.searchParams.get("select");
      const filter = url.searchParams.get("auth_user_id");
      assert.ok(filter.startsWith("eq."));
      const value = filter.slice(3);
      calls.push({ table, columns, value });
      if (table === "deleted_auth_users") return response(state.deleted ? [{ auth_user_id: value }] : []);
      assert.equal(table, "members");
      assert.equal(columns, "id,group_id,role,status");
      if (state.error) return response(state.error, 403);
      return response(rows.has(value) ? [{ ...rows.get(value) }] : []);
    } },
  });
  return { client, rows, calls, state, reads: () => calls.filter(call => call.table === "members").length };
}

async function render(...operations) {
  const results = [];
  const errors = [];
  async function Read({ operation, index }) {
    results[index] = await operation();
    return React.createElement("span", null, "synthetic");
  }
  const stream = await renderToReadableStream(React.createElement(React.Fragment, null,
    ...operations.map((operation, index) => React.createElement(Read, { operation, index, key: index }))), {},
  { onError(error) { errors.push(error); } });
  await new Response(stream).text();
  assert.deepEqual(errors, []);
  return results;
}

const before = fixture();
await render(() => readCurrentMemberRow(before.client, user.id), () => readCurrentMemberRow(before.client, user.id));
assert.equal(before.reads(), 2);
const after = fixture();
await render(() => getRenderMemberRow(after.client, user.id), () => getRenderMemberRow(after.client, user.id));
assert.equal(after.reads(), 1);

const loggingBefore = process.env.PERFORMANCE_LOGGING;
const infoBefore = console.info;
const measuredMemberReads = [];
try {
  for (const enabled of [false, true]) {
    if (enabled) process.env.PERFORMANCE_LOGGING = "1";
    else delete process.env.PERFORMANCE_LOGGING;
    const logs = [];
    console.info = value => logs.push(JSON.parse(value));
    const db = fixture();
    await render(
      () => measureServerWork("query.navigation-member", () => getRenderMemberRow(db.client, user.id)),
      () => measureServerWork("auth.member", () => getOrCreateCurrentMember(db.client, user, { renderSnapshot: true })),
    );
    assert.equal(db.reads(), 1, "Timing wrappers must preserve React render-local reuse");
    measuredMemberReads.push(db.reads());
    assert.equal(logs.length, enabled ? 2 : 0);
    assert.equal(JSON.stringify(logs).includes(user.id), false);
  }
} finally {
  console.info = infoBefore;
  if (loggingBefore === undefined) delete process.env.PERFORMANCE_LOGGING;
  else process.env.PERFORMANCE_LOGGING = loggingBefore;
}

for (const role of ["owner", "admin", "leader", "staff", "assistant", "welcome", "member"]) {
  for (const status of ["active", "care", "new", "inactive"]) {
    const db = fixture();
    Object.assign(db.rows.get(user.id), { role, status });
    const result = await render(
      () => getRenderMemberRow(db.client, user.id),
      async () => {
        if (status === "inactive") {
          await assert.rejects(getOrCreateCurrentMember(db.client, user, { renderSnapshot: true }), /비활성화/);
          return "inactive";
        }
        return getOrCreateCurrentMember(db.client, user, { renderSnapshot: true });
      },
    );
    assert.equal(db.reads(), 1, `${role}/${status}`);
    assert.equal(result[0].data.role, role);
    if (status !== "inactive") {
      assert.equal(result[1].role, role);
      assert.equal(result[1].status, status);
      assert.equal(result[1].needsOnboarding, status === "new");
    }
  }
}

const revoked = fixture();
await render(() => getRenderMemberRow(revoked.client, user.id));
revoked.rows.get(user.id).role = "member";
revoked.rows.get(user.id).status = "inactive";
const fresh = await render(() => getRenderMemberRow(revoked.client, user.id));
assert.equal(revoked.reads(), 2);
assert.equal(fresh[0].data.status, "inactive");

const concurrent = fixture();
await Promise.all(Array.from({ length: 10 }, () => render(
  () => getRenderMemberRow(concurrent.client, user.id),
  () => getRenderMemberRow(concurrent.client, user.id),
)));
assert.equal(concurrent.reads(), 10, "Requests must not share even the same client/ID cache entry");

const a = fixture(), b = fixture();
b.rows.get(user.id).role = "admin";
a.rows.set("other-auth", { id: "other-member", group_id: null, role: "staff", status: "care" });
const isolated = await render(
  () => getRenderMemberRow(a.client, user.id),
  () => getRenderMemberRow(b.client, user.id),
  () => getRenderMemberRow(a.client, "other-auth"),
);
assert.deepEqual(isolated.map(result => result.data.role), ["member", "admin", "staff"]);
assert.equal(a.reads(), 2); assert.equal(b.reads(), 1);

const actions = fixture();
await render(async () => {
  await getRenderMemberRow(actions.client, user.id);
  actions.rows.get(user.id).role = "admin";
  assert.equal((await getOrCreateCurrentMember(actions.client, user)).role, "admin");
  actions.rows.get(user.id).status = "inactive";
  await assert.rejects(getOrCreateCurrentMember(actions.client, user), /비활성화/);
});
assert.equal(actions.reads(), 3, "Default action reader must ignore the render snapshot");

const deleted = fixture(); deleted.state.deleted = true;
await render(async () => {
  await assert.rejects(getOrCreateCurrentMember(deleted.client, user, { renderSnapshot: true }), /삭제된 멤버/);
});
assert.equal(deleted.reads(), 0, "Deleted-account check must precede page member access");

const missing = fixture(); missing.rows.clear();
const unlinked = await render(() => getOrCreateCurrentMember(missing.client, user, { renderSnapshot: true }));
assert.equal(unlinked[0].needsOnboarding, true);
assert.equal(unlinked[0].id, "");

const failed = fixture(); failed.state.error = { code: "42501", message: "synthetic denied" };
await render(async () => {
  const first = await getRenderMemberRow(failed.client, user.id);
  const second = await getRenderMemberRow(failed.client, user.id);
  assert.equal(first.error.code, "42501"); assert.equal(second, first);
});
failed.state.error = null;
const recovered = await render(() => getRenderMemberRow(failed.client, user.id));
assert.equal(recovered[0].error, null);
assert.equal(failed.reads(), 2, "An error snapshot must not survive to the next request");

async function sermonPageFixture(role, status, signedIn = true, date) {
  const db = fixture();
  Object.assign(db.rows.get(user.id), { role, status });
  let listCalls = 0;
  const requestedDates = [];
  const pages = appModuleLoader({ mocks: {
    "@/lib/supabase/individual-access": { renderAccess: async () => [] },
    "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ supabase: db.client, user: signedIn ? user : null }) },
    "@/components/sermon-manager": { SermonManager: "sermons-view" },
    "@/components/sermon-downloads": { SermonDownloads: "sermon-downloads" },
    "@/lib/supabase/worship-team-access": { myWorshipAccess: async () => ({ teams: [] }) },
    "next/navigation": { redirect: () => { throw new Error("synthetic-redirect"); } },
    "./actions": {
      listSermons: async () => { listCalls++; return { sermons: [], error: false }; },
      getSermonForWorshipDate: async day => { requestedDates.push(day); return { sermon: null }; },
    },
  } });
  const shared = pages("src/lib/supabase/current-member-row.ts");
  const page = pages("src/app/sermons/page.tsx").default;
  const result = await render(
    () => signedIn ? shared.getRenderMemberRow(db.client, user.id) : null,
    async () => {
      try { return await page({ searchParams: Promise.resolve({ date }) }); }
      catch (error) { assert.equal(error.message, "synthetic-redirect"); return "redirect"; }
    },
  );
  assert.equal(db.reads(), Number(signedIn), `sermons/${role}/${status}`);
  return { page: result[1], listCalls, requestedDates };
}
for (const role of ["owner", "admin", "leader", "staff", "assistant", "welcome", "member"]) {
  for (const status of ["active", "care", "new", "inactive"]) {
    const sermons = await sermonPageFixture(role, status, true, "2027-01-03");
    const allowed = ["active", "care"].includes(status) && ["owner", "admin"].includes(role);
    assert.equal(sermons.page === "redirect", !allowed);
    assert.equal(sermons.listCalls, Number(allowed));
    assert.deepEqual(sermons.requestedDates, allowed ? ["2027-01-03"] : []);
  }
}
assert.equal((await sermonPageFixture("member", "new", false)).page, "redirect");

async function linksPageFixture(role, status, { signedIn = true, missing = false, memberError = false, publicError = false } = {}) {
  const db = fixture();
  Object.assign(db.rows.get(user.id), { role, status });
  if (missing) db.rows.clear();
  if (memberError) db.state.error = { code: "42501", message: "synthetic private detail" };
  let authReads = 0;
  let publicReads = 0;
  db.client.auth.getUser = async () => {
    authReads++;
    return { data: { user: signedIn ? user : null }, error: null };
  };
  const authLoader = appModuleLoader({ mocks: { "./server": { createClient: async () => db.client } } });
  const auth = authLoader("src/lib/supabase/request-auth.ts");
  const pages = appModuleLoader({ mocks: {
    "@/lib/supabase/individual-access": { renderAccess: async () => [] },
    "@/lib/supabase/request-auth": auth,
    "@/lib/supabase/env": { hasSupabaseEnv: () => true },
    "@/components/language-provider": { LocalizedText: "localized-text" },
    "@/components/page-help-button": { TitleHelp: "title-help" },
    "@/components/dashboard": { LinksPageContent: "links-view" },
    "@/lib/supabase/cached-public-read": {
      cachedPublicRead: (_, project) => () => {
        assert.equal(signedIn, false);
        return project({});
      },
    },
    "@/lib/public-links": { getPublicLinks: async () => {
      publicReads++;
      if (publicError) throw new Error("synthetic private detail");
      return [{ id: "public-link", title: "Public", url: "https://example.com", description: "", iconKey: "website" }];
    } },
  } });
  const shared = pages("src/lib/supabase/current-member-row.ts");
  const page = pages("src/app/links/page.tsx").default;
  const result = await render(async () => {
    const { supabase, user: actor } = await auth.getRequestAuth();
    return actor ? shared.getRenderMemberRow(supabase, actor.id) : null;
  }, () => page());
  assert.equal(authReads, 1, `links auth/${role}/${status}`);
  assert.equal(db.reads(), Number(signedIn), `links member/${role}/${status}`);
  assert.equal(publicReads, 1);
  const view = result[1].props.children;
  if (publicError) {
    assert.equal(view.type, "section");
    assert.ok(!JSON.stringify(view).includes("synthetic private detail"));
  } else {
    assert.equal(view.type, "links-view");
    const allowed = signedIn && !missing && !memberError && ["active", "care"].includes(status)
      && ["owner", "admin", "leader", "staff", "assistant", "welcome", "member"].includes(role);
    assert.equal(Boolean(view.props.user), allowed);
    if (allowed) assert.deepEqual(Object.keys(view.props.user), ["role"]);
    assert.equal(view.props.importantLinks.length, 1);
  }
}
for (const role of ["owner", "admin", "leader", "staff", "assistant", "welcome", "member"]) {
  for (const status of ["active", "care", "new", "inactive"]) await linksPageFixture(role, status);
}
await linksPageFixture("member", "new", { signedIn: false });
await linksPageFixture("admin", "active", { missing: true });
await linksPageFixture("admin", "active", { memberError: true });
await linksPageFixture("admin", "active", { publicError: true });
await linksPageFixture("invalid-role", "active");

console.log(JSON.stringify({ environment: "Real React Server Component renderer and Supabase SDK with synthetic fetch; no network or database",
  beforeMemberReads: before.reads(), afterMemberReads: after.reads(), measuredMemberReads, roleStateCases: 28,
  concurrentRenders: 10, isolatedRequests: true, freshActions: true, revocationOnNextRequest: true,
  deletedUnlinkedAndErrorRecovery: true, sermonPageRoleCases: 28, linksPageRoleCases: 28,
  linksAuthReads: 1, linksMemberReads: 1, linksAnonymousUnlinkedAndErrors: true }));
