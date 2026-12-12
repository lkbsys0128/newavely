import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
import { createClient } from "@supabase/supabase-js";

const source = readFileSync(new URL("../src/app/api/bulletin-image/route.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const asset = "11111111-1111-4111-8111-111111111111.png";

function fixture() {
  const calls = [];
  const state = { denied: false, clients: 0 };
  const client = createClient("https://synthetic.invalid", "synthetic-anon", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (input, options) => {
      const url = new URL(typeof input === "string" ? input : input.url ?? input);
      assert.equal(url.origin, "https://synthetic.invalid");
      calls.push({ path: url.pathname, method: options.method, body: JSON.parse(options.body) });
      return new Response(JSON.stringify(state.denied
        ? { message: "synthetic private storage failure", statusCode: "403", error: "denied" }
        : { signedURL: `/object/sign/bulletin-assets/${asset}?token=synthetic-${calls.length}` }), {
        status: state.denied ? 403 : 200, headers: { "content-type": "application/json" },
      });
    } },
  });
  const exports = {};
  vm.runInNewContext(code, { exports, module: { exports }, Request, Response, URL,
    require(name) {
      assert.equal(name, "@/lib/supabase/server");
      return { createClient: async () => { state.clients++; return client; } };
    },
  });
  return { calls, state, invoke: path => exports.GET(new Request(`https://local.invalid/api/bulletin-image?path=${encodeURIComponent(path)}`)) };
}

test("invalid image paths never create a client or reach storage", async () => {
  const f = fixture();
  for (const path of ["", "../private.png", `folder/${asset}`, `https://other.invalid/${asset}`, `${asset}?download=1`, asset.replace(".png", ".svg"), "a".repeat(3000)]) {
    const response = await f.invoke(path);
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("location"), null);
    assert.equal(await response.text(), "");
  }
  assert.equal(f.state.clients, 0);
  assert.deepEqual(f.calls, []);
});

test("each valid image request signs through the current client with a 60 second TTL", async () => {
  const f = fixture();
  const first = await f.invoke(asset);
  const second = await f.invoke(asset);
  for (const response of [first, second]) {
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(await response.text(), "");
    assert.ok(response.headers.get("location").startsWith("https://synthetic.invalid/storage/v1/object/sign/bulletin-assets/"));
  }
  assert.notEqual(first.headers.get("location"), second.headers.get("location"));
  assert.equal(f.state.clients, 2);
  assert.deepEqual(f.calls, Array.from({ length: 2 }, () => ({
    path: `/storage/v1/object/sign/bulletin-assets/${asset}`, method: "POST", body: { expiresIn: 60 },
  })));
  assert.doesNotMatch(source, /service.role|createServiceRoleClient|getPublicUrl|unstable_cache/i);
});

test("access denial is empty and noncacheable; a later request rechecks storage", async () => {
  const f = fixture();
  f.state.denied = true;
  const denied = await f.invoke(asset);
  assert.equal(denied.status, 404);
  assert.equal(denied.headers.get("cache-control"), "private, no-store");
  assert.equal(denied.headers.get("location"), null);
  assert.equal(await denied.text(), "");
  f.state.denied = false;
  assert.equal((await f.invoke(asset)).status, 302);
  f.state.denied = true;
  assert.equal((await f.invoke(asset)).status, 404);
  assert.equal(f.calls.length, 3);
});
