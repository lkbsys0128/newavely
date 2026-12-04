import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../src/components/sign-out-button.tsx", import.meta.url), "utf8");
const handler = source.match(/async function signOut\(\) \{([\s\S]*?)\n  \}/)[1];

for (const confirmed of [false, true]) {
  test(`sign out ${confirmed ? "runs after confirmation" : "cancellation preserves the session and page"}`, async () => {
    const calls = [];
    const window = { confirm: message => { calls.push(message); return confirmed; }, location: { href: "/prayer" } };
    await vm.runInNewContext(`(async () => {${handler}})()`, {
      window,
      t: key => key,
      createClient: () => { calls.push("client"); return { auth: { signOut: async () => calls.push("signOut") } }; },
    });
    assert.deepEqual(calls, confirmed ? ["signOutConfirm", "client", "signOut"] : ["signOutConfirm"]);
    assert.equal(window.location.href, confirmed ? "/" : "/prayer");
  });
}

test("confirmation includes Korean and English translations", () => {
  const messages = readFileSync(new URL("../src/lib/i18n.ts", import.meta.url), "utf8");
  assert.match(messages, /signOutConfirm: "로그아웃하시겠습니까\?"/);
  assert.match(messages, /signOutConfirm: "Are you sure you want to sign out\?"/);
});
