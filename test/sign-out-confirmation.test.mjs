import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const source = readFileSync(new URL("../src/components/sign-out-button.tsx", import.meta.url), "utf8");
const handler = source.match(/async function signOut\(\) \{([\s\S]*?)\n  \}/)[1];

function fixture(result) {
  const calls = [];
  const dialog = { current: { open: false } };
  const locked = { current: false };
  let deadline;
  const run = vm.runInNewContext(`(async () => {${handler}})`, {
    dialog, locked, enabled: true,
    notifyAuthChange: event => calls.push(event),
    AbortController,
    window: {
      location: { replace: path => calls.push(path) },
      setTimeout: (fn, ms) => { assert.equal(ms, 9000); deadline = fn; },
      clearTimeout: () => { deadline = undefined; },
    },
    setStatus: state => calls.push(state),
    fetch: async (url, options) => {
      assert.equal(options.method, "POST");
      assert.equal(options.credentials, "same-origin");
      assert.equal(options.headers["x-newavely"], "sign-out");
      calls.push(url);
      return result(options.signal);
    },
  });
  return { calls, dialog, run, expire: () => deadline() };
}

test("sign out requires the in-app dialog and ignores repeated confirmations", async () => {
  assert.match(source, /showModal\(\)/);
  assert.doesNotMatch(source, /window\.confirm/);
  const {calls, dialog, run} = fixture(() => ({status:204}));
  await run();
  assert.deepEqual(calls, []);
  dialog.current.open = true;
  await Promise.all([run(),run()]);
  assert.deepEqual(calls, ["pending","/auth/sign-out","done","SIGNED_OUT","/"]);
});

test("returned and thrown sign-out errors preserve the page and allow retry", async () => {
  for (const fail of [() => ({status:503}), () => ({status:200}), () => {throw new Error("offline");}]) {
    let first = true;
    const {calls, dialog, run} = fixture(() => first ? fail() : {status:204});
    dialog.current.open = true;
    await run();
    assert.deepEqual(calls, ["pending","/auth/sign-out","failed"]);
    first = false;
    await run();
    assert.deepEqual(calls.slice(3), ["pending","/auth/sign-out","done","SIGNED_OUT","/"]);
  }
});

test("a stalled sign-out aborts and releases the confirmation lock", async () => {
  let stall = true;
  const { calls, dialog, run, expire } = fixture(signal => stall ?
    new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))) : {status: 204});
  dialog.current.open = true;
  const pending = run();
  expire();
  await pending;
  assert.deepEqual(calls, ["pending", "/auth/sign-out", "failed"]);
  stall = false;
  await run();
  assert.deepEqual(calls.slice(3), ["pending", "/auth/sign-out", "done", "SIGNED_OUT", "/"]);
});

test("only same-origin requests can end the cookie session; server errors are not success", async () => {
  const calls = [];
  const cleared = [], rotations = [];
  const names = ["sb-fixture-auth-token.0", "sb-fixture-auth-token.1",
    "sb-fixture-auth-token-" + "a".repeat(32) + "-code-verifier", "newavely-return", "newavely-auth-complete",
    "newavely-role-lab-controller", "sb-other-auth-token", "newavely-locale", "sb-fixture-auth-token-unrelated"];
  let error = null;
  const { POST } = appModuleLoader({ globals: { crypto }, mocks: {
    "next/headers": { cookies: async () => ({
      getAll: () => names.map(name => ({ name })),
      delete: name => cleared.push(name),
      set: (...args) => rotations.push(args),
    }) },
    "@/lib/supabase/env": { getSupabaseEnv: () => ({ supabaseUrl: "https://fixture.supabase.co" }) },
    "@/lib/supabase/server": { createClient: async ({ signal, requireCookieWrites }) => {
      assert.ok(signal instanceof AbortSignal);
      assert.equal(requireCookieWrites, true);
      return { auth: { signOut: async ({scope}) => { calls.push(scope); return { error }; } } };
    } },
  } })("src/app/auth/sign-out/route.ts");
  const send = headers => POST(new Request("https://internal.test/auth/sign-out", {
    method: "POST", headers: { host: "app.example.test", origin: "https://app.example.test", "x-newavely": "sign-out", ...headers },
  }));
  for (const headers of [{ origin: "https://other.example.test" }, { origin: "https://internal.test" },
    { origin: "http://app.example.test" }, { "sec-fetch-site": "cross-site" }, { "x-newavely": "" }]) {
    assert.equal((await send(headers)).status, 403);
  }
  assert.deepEqual(calls, []);
  const ok = await send();
  assert.equal(ok.status, 204);
  assert.deepEqual(cleared, names.slice(0, 6));
  assert.equal(rotations[0][0], "newavely-auth-generation");
  assert.match(rotations[0][1], /^[a-f0-9]{32}$/);
  assert.equal(rotations[0][2].secure, true);
  assert.match(ok.headers.get("cache-control"), /no-store/);
  error = new Error("private provider detail");
  const failed = await send();
  assert.equal(failed.status, 503);
  assert.equal(await failed.text(), "");
  assert.equal(rotations.length, 1);
  assert.equal(cleared.length, 6);
  assert.deepEqual(calls, ["global","global"]);
});

test("confirmation includes Korean and English translations", () => {
  const messages = readFileSync(new URL("../src/lib/i18n.ts", import.meta.url), "utf8");
  assert.match(messages, /signOutConfirm: "로그아웃하시겠습니까\?"/);
  assert.match(messages, /signOutConfirm: "Are you sure you want to sign out\?"/);
});
