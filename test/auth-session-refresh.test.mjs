import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { createServerClient, isChunkLike } from "@supabase/ssr";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const { NextRequest } = createRequire(import.meta.url)("next/server");
const url = "https://fixture.supabase.co";
const key = "sb-fixture-auth-token";
const encode = value => "base64-" + Buffer.from(JSON.stringify(value)).toString("base64url");
const session = seconds => encode({
  access_token: "example", refresh_token: "old", user: { id: "example" },
  expires_at: Math.floor(Date.now() / 1000) + seconds,
});
const refreshed = () => Response.json({
  access_token: "new", refresh_token: "rotated", expires_in: 3600,
  token_type: "bearer", user: { id: "example" },
});
const rejected = () => Response.json({
  code: "refresh_token_not_found", message: "Invalid Refresh Token: Refresh Token Not Found",
}, { status: 400, headers: { "x-supabase-api-version": "2024-01-01" } });

test("the server session hint fast-path only skips requests without this project's cookies", async () => {
  let names = [];
  const { hasRequestSessionCookie } = appModuleLoader({ mocks: {
    "next/headers": { cookies: async () => ({ getAll: () => names.map(name => ({ name })) }) },
    "@/lib/supabase/env": { getSupabaseEnv: () => ({ supabaseUrl: url }) },
  } })("src/lib/supabase/request-session.ts");
  for (const [name, expected] of [
    ["newavely-locale", false],
    ["sb-other-auth-token.0", false],
    [key, true],
    [key + ".1", true],
    [key + "-" + "a".repeat(32) + ".0", true],
    [key + "-code-verifier", true],
  ]) {
    names = [name];
    assert.equal(await hasRequestSessionCookie(), expected, name);
  }
});

// Use the actual SSR cookie adapter and auth client. Only the Auth HTTP API is simulated.
function fixture(refresh) {
  const calls = [];
  async function fetch(input, init) {
    const endpoint = new URL(input);
    const op = endpoint.searchParams.get("grant_type") || endpoint.pathname;
    calls.push(op);
    if (op === "refresh_token") return refresh();
    if (op === "/auth/v1/user") return Response.json({ id: "example" });
    if (op === "pkce") {
      const { auth_code, code_verifier } = JSON.parse(init.body);
      assert.equal(code_verifier, "new-verifier");
      if (auth_code === "invalid") return Response.json({ message: "invalid code" }, { status: 400 });
      return refreshed();
    }
    throw new Error("Unexpected auth request");
  }
  const { updateSession } = appModuleLoader({ mocks: {
    "@/lib/supabase/env": {
      hasSupabaseEnv: () => true,
      getSupabaseEnv: () => ({ supabaseUrl: url, supabaseAnonKey: "fixture" }),
    },
    "@supabase/ssr": { isChunkLike, createServerClient: (host, anon, options) =>
      createServerClient(host, anon, { ...options, global: { fetch } }) },
  } })("src/lib/supabase/middleware.ts");
  return { calls, fetch, async run(cookie, path = "/space") {
    const request = new NextRequest("https://app.test" + path, { headers: { cookie } });
    const response = await updateSession(request);
    return { request, response };
  } };
}

test("a rejected early refresh still verifies the unexpired access token with Auth", async () => {
  const auth = fixture(rejected);
  const value = session(30);
  const { request, response } = await auth.run(key + "=" + value);
  assert.deepEqual(auth.calls, ["refresh_token", "/auth/v1/user"]);
  assert.equal(request.cookies.get(key).value, value);
  assert.equal(response.cookies.get(key), undefined);
});

test("expired sessions are cleared once without consuming a pending Google sign-in", async t => {
  const auth = fixture(rejected);
  const warnings = t.mock.method(console, "warn", () => {});
  const errors = t.mock.method(console, "error", () => {});
  const generation = "a".repeat(32);
  const active = key + "-" + generation;
  const verifier = active + "-code-verifier";
  const value = session(-60);
  const { request, response } = await auth.run([
    "newavely-auth-generation=" + generation, key + "=previous", "newavely-locale=en",
    active + ".0=" + value.slice(0, 60), active + ".1=" + value.slice(60),
    verifier + "=" + encode("new-verifier"),
  ].join("; "));
  assert.deepEqual(auth.calls, ["refresh_token"]);
  assert.equal(errors.mock.callCount(), 0);
  for (const { arguments: [warning] } of warnings.mock.calls) assert.equal(warning.code, "refresh_token_not_found");
  assert.match(response.headers.get("cache-control"), /no-store/);
  for (const name of [active + ".0", active + ".1"]) {
    assert.equal(request.cookies.has(name), false);
    assert.equal(response.cookies.get(name).maxAge, 0);
  }
  assert.equal(response.cookies.has(verifier), false);
  assert.equal(request.cookies.get(key).value, "previous");
  assert.equal(request.cookies.get("newavely-locale").value, "en");
  await auth.run(request.headers.get("cookie"));
  assert.deepEqual(auth.calls, ["refresh_token"]);
});

for (const code of ["example", "invalid"]) {
  test(`Google callback (${code}) writes a session only after a successful exchange, without refreshing first`, async () => {
    const auth = fixture(rejected);
    const active = key + "-" + "a".repeat(32);
    const verifier = active + "-code-verifier";
    const old = session(-60);
    const { request, response } = await auth.run([
      "newavely-auth-generation=" + "a".repeat(32), key + "=previous",
      active + ".0=" + old.slice(0, 60), active + ".1=" + old.slice(60),
      verifier + "=" + encode("new-verifier"),
    ].join("; "), "/auth/callback?code=" + code);
    assert.equal(response.cookies.getAll().length, 0);
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.equal(request.cookies.get(active + ".0").value, "");

    const jar = request.cookies;
    const writes = [];
    const callback = createServerClient(url, "fixture", {
      global: { fetch: auth.fetch }, cookieOptions: { name: active },
      cookies: {
        getAll: () => jar.getAll(),
        setAll: changes => {
          writes.push(...changes.map(c => c.name));
          for (const { name, value, options } of changes) {
            if (options.maxAge === 0) jar.delete(name);
            else jar.set(name, value);
          }
        },
      },
    });
    const { data, error } = await callback.auth.exchangeCodeForSession(code);
    assert.deepEqual(auth.calls, ["pkce"]);
    assert.equal(jar.get(key).value, "previous");
    if (code === "invalid") {
      assert.ok(error);
      assert.equal(data.session, null);
      assert.deepEqual(writes, []);
      return;
    }
    assert.equal(writes.filter(name => name === active).length, 1);
    assert.ifError(error);
    assert.equal(data.user.id, "example");
    assert.ok(jar.has(active));
    assert.ok(!jar.has(verifier));
    assert.ok(!jar.has(active + ".0") && !jar.has(active + ".1"));
  });
}

test("rotated cookies reach both the next handler and browser with the SDK cache controls", async () => {
  const auth = fixture(refreshed);
  const { request, response } = await auth.run(key + "=" + session(-60));
  assert.deepEqual(auth.calls, ["refresh_token", "/auth/v1/user"]);
  const rotated = response.cookies.get(key).value;
  assert.equal(request.cookies.get(key).value, rotated);
  assert.match(response.headers.get("cache-control"), /private.*no-store/);
  assert.equal(response.headers.get("pragma"), "no-cache");
  const next = await auth.run(key + "=" + rotated);
  assert.deepEqual(auth.calls, ["refresh_token", "/auth/v1/user", "/auth/v1/user"]);
  assert.equal(next.response.cookies.getAll().length, 0);
  assert.equal(next.response.headers.get("cache-control"), null);
});
