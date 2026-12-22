import test from "node:test";
import assert from "node:assert/strict";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

test("member login returns only to local, fixed member contexts", () => {
  const { spaceReturnPath } = appModuleLoader()("src/lib/member-space.ts");
  for (const v of [
    "/community?kind=prayer",
    "/community?kind=worship",
    "/bulletin?date=2026-12-13#notes",
    "/prayer#notes",
    "/space/notes",
    "/community?session=00000000-0000-4000-8000-000000000001",
    "/community?prayer=00000000-0000-4000-8000-000000000001",
    "/community?attendance=00000000-0000-4000-8000-000000000001",
  ])
    assert.equal(spaceReturnPath(v), v);
  for (const invalid of [
    "//other.test",
    "/space?next=other",
    "/audit",
    "https://example.test/",
    "/community%2fother",
    "/community?kind=worship&next=other",
    "/community?prayer=not-a-uuid",
    "/prayer?next=https://example.test/#notes",
    "/prayer#notes/extra",
    "/community?session=00000000-0000-4000-8000-000000000001#check=ABCDEF",
  ])
    assert.equal(spaceReturnPath(invalid), "/");
});

test("attendance history translates built-in events only", () => {
  const load = appModuleLoader();
  const { visitTitle } = load("src/lib/member-space.ts");
  const { spaceKo, spaceEn } = load("src/lib/space-messages.ts");
  for (const [messages, expected] of [
    [spaceKo, ["주일 예배", "순모임", "오늘의 기도회", "특별 모임"]],
    [spaceEn, ["Sunday worship", "Small group", "Prayer meeting", "특별 모임"]],
  ]) {
    assert.deepEqual(["주일 예배", "순모임", null, "특별 모임"].map(title =>
      visitTitle(title, key => messages[key])), expected);
  }
});

test("member API validates the current viewer, rejects stale tabs and never forwards diagnostics", async () => {
  let viewer = "guest";
  const calls = [];
  const supabase = {
    rpc: async (name, args) => {
      calls.push([name, args.op, args.expected_account, args.expected_member]);
      if (args.op === "save") throw new Error("private database detail");
      return { data: [], error: null };
    },
  };
  const { POST } = appModuleLoader({
    mocks: {
      "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ supabase }) },
      "@/lib/supabase/member-space": { spaceEnabled: true, readViewer: async () => viewer },
      "@/lib/supabase/env": { hasSupabaseEnv: () => true },
    },
  })("src/app/api/member-space/route.ts");
  const send = (op = "archive", site = "same-origin", args = {}) =>
    POST(
      new Request("https://example.test/api/member-space", {
        method: "POST",
        headers: { "content-type": "application/json", "x-newavely": "member", "sec-fetch-site": site },
        body: JSON.stringify({ op, account: "a", member: "m", args }),
      }),
    );
  for (viewer of [
    "guest",
    "pending",
    { account: "other", member: "m" },
    { account: "a", member: "relinked" },
  ]) {
    for (const op of ["archive", "board", "share_for", "reflection", "prayer_attendance_view", "prayer_attendance_self"])
      assert.equal((await send(op, "same-origin", { prayer: "00000000-0000-4000-8000-000000000001" })).status, 403);
  }
  viewer = { account: "a", member: "m" };
  assert.equal((await send("archive", "cross-site")).status, 403);
  assert.equal((await send("unlisted")).status, 403);
  assert.equal(calls.length, 0);
  assert.equal((await send()).headers.get("cache-control"), "private, no-store");
  assert.equal((await send("prayers")).status, 200);
  assert.deepEqual(calls, [
    ["my_sermon_notes", "archive", "a", "m"],
    ["my_gatherings", "prayers", "a", "m"],
  ]);
  assert.deepEqual(await (await send("save")).json(), { error: "retry" });
  for (const op of ["reflection", "board", "share_for"]) {
    assert.equal((await send(op)).status, 200);
    assert.deepEqual(calls.at(-1), [op === "reflection" ? "my_sermon_notes" : "my_gatherings", op, "a", "m"]);
  }
  const prayer = "00000000-0000-4000-8000-000000000001";
  assert.equal((await send("prayer_attendance_mark", "same-origin", { prayer })).status, 403);
  assert.equal((await send("prayer_attendance_find", "same-origin", { prayer, purpose: "other", query: "Name" })).status, 403);
  assert.equal((await send("confirm_prayer", "same-origin", { prayer })).status, 403);
  assert.equal((await send("prayer_attendance_view", "same-origin", { prayer })).status, 200);
  assert.deepEqual(calls.at(-1), ["my_prayer_attendance", "prayer_attendance_view", "a", "m"]);
  assert.equal((await send("prayer_attendance_self", "same-origin", { prayer, member: prayer })).status, 403);
  assert.equal((await send("prayer_attendance_self", "same-origin", { prayer })).status, 200);
  assert.deepEqual(calls.at(-1), ["my_prayer_attendance", "prayer_attendance_self", "a", "m"]);
  assert.equal((await send("prayer_attendance_dates")).status, 403);
  assert.equal((await send("prayer_attendance_dates", "same-origin", { target: "bad" })).status, 403);
  for (const target of [null, prayer]) {
    const result = await send("prayer_attendance_dates", "same-origin", { target });
    assert.equal(result.status, 200);
    assert.equal(result.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(calls.at(-1), ["prayer_attendance_dates", undefined, "a", "m"]);
  }
});
