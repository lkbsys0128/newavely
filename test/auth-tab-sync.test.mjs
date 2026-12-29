import assert from "node:assert/strict";
import test from "node:test";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

function fixture(cookie = "", blocked = false) {
  const listeners = new Map();
  const calls = [];
  const document = { cookie };
  const sync = appModuleLoader({ globals: {
    document,
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: "https://fixture.supabase.co" } },
    localStorage: { setItem(key, value) {
      if (blocked) throw new Error("storage disabled");
      assert.match(value, /^\d+$/);
      calls.push(key);
    } },
    BroadcastChannel: class {
      postMessage(key) { calls.push("broadcast:" + key); }
      close() {}
    },
    window: {
      location: { reload: () => calls.push("reload"), replace: url => calls.push(url) },
      addEventListener: (key, fn) => listeners.set(key, fn),
      removeEventListener(key, fn) { if (listeners.get(key) === fn) listeners.delete(key); },
    },
  } })("src/lib/auth-tab-sync.ts");
  const stop = sync.watchAuthChanges();
  return { ...sync, stop, calls, document, listeners };
}

test("guest and member tabs re-read the server session once, never navigate to storage values", () => {
  for (const [key, expected] of [["newavely:signed-in", "reload"], ["newavely:signed-out", "/"]]) {
    const { calls, listeners, stop } = fixture();
    const storage = listeners.get("storage");
    storage({ key: "newavely-theme", newValue: "light" });
    storage({ key, newValue: null });
    assert.deepEqual(calls, []);
    storage({ key, newValue: "https://example.invalid/" });
    storage({ key, newValue: "duplicate" });
    assert.deepEqual(calls, [expected]);
    stop();
    assert.equal(listeners.size, 0);
  }
});

test("a suspended tab reconciles missed auth changes but not token rotation", () => {
  const tab = fixture("sb-fixture-auth-token.0=one");
  tab.document.cookie = "sb-fixture-auth-token.0=two";
  tab.listeners.get("focus")();
  assert.deepEqual(tab.calls, []);
  tab.document.cookie += "; newavely-auth-generation=" + "a".repeat(32);
  tab.listeners.get("popstate")();
  assert.deepEqual(tab.calls, ["/"]);

  const guest = fixture("newavely-auth-generation=" + "a".repeat(32));
  guest.document.cookie += "; sb-fixture-auth-token.0=late";
  guest.listeners.get("focus")();
  assert.deepEqual(guest.calls, []);
  guest.document.cookie += "; sb-fixture-auth-token-" + "a".repeat(32) + ".0=fresh";
  guest.listeners.get("focus")();
  assert.deepEqual(guest.calls, ["reload"]);
});

test("restores cached pages, not ordinary pages; blocked storage uses a credential-free signal", () => {
  const { listeners, notifyAuthChange, calls } = fixture("", true);
  listeners.get("pageshow")({ persisted: false });
  notifyAuthChange("SIGNED_OUT");
  listeners.get("pageshow")({ persisted: true });
  assert.deepEqual(calls, ["broadcast:newavely:signed-out", "reload"]);
});

test("only a successful OAuth callback emits a one-shot cross-tab sign-in", async () => {
  for (const code of [null, "failed", "valid"]) {
    const markers = [];
    const { GET } = appModuleLoader({ mocks: {
      "next/server": { NextResponse: { redirect: url => url } },
      "next/headers": { cookies: async () => ({
        get: () => ({ value: "/prayer#notes" }), delete() {},
        set: (key, value, options) => markers.push({ key, value, options }),
      }) },
      "@/lib/supabase/server": { createClient: async () => ({ auth: {
        exchangeCodeForSession: async value => ({ error: value === "valid" ? null : new Error("failure") }),
      } }) },
    } })("src/app/auth/callback/route.ts");
    const dest = await GET(new Request("https://local.test/auth/callback" + (code ? "?code=" + code : "")));
    if (code !== "valid") {
      assert.equal(markers.length, 0);
      continue;
    }
    assert.equal(dest.hash, "#notes");
    const [{ key, value, options }] = markers;
    assert.equal(options.secure, true);
    assert.equal(options.maxAge, 60);
    const { calls, document } = fixture("theme=dark; " + key + "=" + value);
    assert.deepEqual(calls, ["newavely:signed-in"]);
    assert.match(document.cookie, /Max-Age=0/);
  }
});
