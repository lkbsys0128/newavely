import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest, NextResponse } from "next/server.js";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const load = appModuleLoader({
  globals: { process: { env: { NEXT_PUBLIC_SUPABASE_URL: "https://fixture.supabase.co" } } },
  mocks: { "@/lib/supabase/middleware": { updateSession: () => NextResponse.next({ headers: { "x-test-auth": "1" } }) } },
});
const { middleware } = load("middleware.ts");
const request = (path, cookie = "", method = "GET") =>
  middleware(new NextRequest("https://fixture.invalid" + path, { method, headers: cookie ? { cookie } : {} }));

test("only default guest QR requests redirect to the standalone public document", async () => {
  const guest = await request("/bulletin");
  assert.equal(guest.status, 307);
  assert.equal(guest.headers.get("location"), "https://fixture.invalid/bulletin/public");
  assert.equal(guest.headers.get("cache-control"), "private, no-store");
  for (const path of ["/bulletin?live=1", "/bulletin?date=2027-01-03&worshipSync=1", "/bulletin/sermon/2027-01-03"])
    assert.equal((await request(path)).headers.has("location"), false, path);
  assert.equal((await request("/bulletin", "", "POST")).headers.get("x-test-auth"), "1");
});

test("personalized and signed-in visitors keep the interactive bulletin, never the ISR shell", async () => {
  for (const cookie of ["sb-fixture-auth-token.0=value", "newavely-locale=en", "newavely-text-size=large"]) {
    const interactive = await request("/bulletin", cookie);
    assert.equal(interactive.headers.has("location"), false);
    assert.equal(interactive.headers.get("x-test-auth"), "1");
    const fromPublic = await request("/bulletin/public", cookie);
    assert.equal(fromPublic.headers.get("location"), "https://fixture.invalid/bulletin");
    assert.equal(fromPublic.headers.get("cache-control"), "private, no-store");
  }
  const guest = await request("/bulletin/public");
  assert.equal(guest.headers.has("location"), false);
  assert.equal(guest.headers.has("x-test-auth"), false);
});
