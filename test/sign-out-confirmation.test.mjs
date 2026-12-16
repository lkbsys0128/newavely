import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../src/components/sign-out-button.tsx", import.meta.url), "utf8");
const handler = source.match(/async function signOut\(\) \{([\s\S]*?)\n  \}/)[1];

function fixture(result) {
  const calls = [];
  const dialog = { current: { open: false } };
  const locked = { current: false };
  const run = vm.runInNewContext(`(async () => {${handler}})`, {
    dialog, locked, enabled: true,
    window: { location: { replace: path => calls.push(path) } },
    setStatus: state => calls.push(state),
    createClient: () => ({ auth: { signOut: async ({scope}) => { calls.push(scope); return result(); } } }),
  });
  return { calls, dialog, run };
}

test("sign out requires the in-app dialog and ignores repeated confirmations", async () => {
  assert.match(source, /showModal\(\)/);
  assert.doesNotMatch(source, /window\.confirm/);
  const {calls, dialog, run} = fixture(() => ({error:null}));
  await run();
  assert.deepEqual(calls, []);
  dialog.current.open = true;
  await Promise.all([run(),run()]);
  assert.deepEqual(calls, ["pending","global","/"]);
});

test("returned and thrown sign-out errors preserve the page and allow retry", async () => {
  for (const fail of [() => ({error: new Error("offline")}), () => {throw new Error("timeout");}]) {
    let first = true;
    const {calls, dialog, run} = fixture(() => first ? fail() : {error:null});
    dialog.current.open = true;
    await run();
    assert.deepEqual(calls, ["pending","global","failed"]);
    first = false;
    await run();
    assert.deepEqual(calls.slice(3), ["pending","global","/"]);
  }
});

test("confirmation includes Korean and English translations", () => {
  const messages = readFileSync(new URL("../src/lib/i18n.ts", import.meta.url), "utf8");
  assert.match(messages, /signOutConfirm: "로그아웃하시겠습니까\?"/);
  assert.match(messages, /signOutConfirm: "Are you sure you want to sign out\?"/);
});
