import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const { unstable_doesMiddlewareMatch } = createRequire(import.meta.url)("next/experimental/testing/server");
const { config } = appModuleLoader()("middleware.ts");
const matches = (url, cookies = {}) => unstable_doesMiddlewareMatch({config, url, cookies, headers:{rsc:"1"}});

test("only an empty cookie jar skips refresh on exact public routes", () => {
  for (const url of ["/", "/bulletin", "/guide", "/prayer?id=example", "/links", "/api/seasonal-setting"]) {
    assert.equal(matches(url), false, url);
    for (const cookies of [{locale:"ko"}, {"sb-test-auth-token.1":"chunk"}, {custom:"expired"}]) {
      assert.equal(matches(url, cookies), true, url);
    }
  }
  for (const url of ["/auth/callback", "/auth/sign-out", "/api/member-space", "/members", "/attendance",
    "/bulletin/sermon/date", "/prayer-extra", "/role-lab", "/permissions", "/space", "/api/cron/sync-new-family"]) {
    assert.equal(matches(url), true, url);
  }
  for (const url of ["/_next/static/test.js", "/_next/image", "/.well-known/workflow/v1/flow", "/tree.svg"]) {
    assert.equal(matches(url, {locale:"en"}), false, url);
  }
});
