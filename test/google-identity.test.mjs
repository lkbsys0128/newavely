import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createGoogleNonce, createGoogleIdentitySession, isGoogleWebClientId } from "../src/lib/google-identity.ts";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

test("Google sign-in is opt-in with a Web OAuth client ID", () => {
  for (const invalid of [undefined, "", "secret", "https://google.com", "abc.apps.googleusercontent.com.evil.test"]) {
    assert.equal(isGoogleWebClientId(invalid), false);
  }
  assert.equal(isGoogleWebClientId("123-abc.apps.googleusercontent.com"), true);
});

test("Google uses FedCM by default and supports an explicit popup-only Preview", async () => {
  for (const [setting, expected] of [[undefined, true], ["false", false]]) {
    let buttonMode, buttonConfig;
    const google = { accounts: { id: {
      initialize(config) { buttonMode = config.use_fedcm_for_button; },
      renderButton(_, config) { buttonConfig = config; },
    } } };
    const { renderGoogleIdentityButton } = appModuleLoader({
      globals: {
        crypto,
        process: { env: { NEXT_PUBLIC_GOOGLE_FEDCM_BUTTON: setting } },
        TextEncoder,
        window: { google },
      },
    })("src/lib/google-identity.ts");
    const controller = new AbortController();
    await renderGoogleIdentityButton({
      clientId: "123-abc.apps.googleusercontent.com",
      container: { isConnected: true, clientWidth: 288, parentElement: { clientWidth: 360 }, replaceChildren() {} },
      locale: "ko",
      signal: controller.signal,
      onCredential() {},
      onUnavailable() {},
    });
    assert.equal(buttonMode, expected);
    assert.equal(buttonConfig.shape, "pill");
    assert.equal(buttonConfig.logo_alignment, "center");
    assert.equal(buttonConfig.width, 288);
    controller.abort();
  }
});

test("Google sign-in refits after the scrollbar returns without replacing the login session", async () => {
  const buttons = [];
  let resize, pending, receive, disconnects = 0, exchanges = 0;
  const google = { accounts: { id: {
    initialize(config) { receive = config.callback; },
    renderButton(_, config) { buttons.push(config); },
  } } };
  const { renderGoogleIdentityButton } = appModuleLoader({
    globals: {
      crypto, TextEncoder,
      window: {
        google,
        setTimeout(callback) { pending = callback; return 1; },
        clearTimeout() { pending = undefined; },
      },
      ResizeObserver: class {
        constructor(callback) { resize = callback; }
        observe() {}
        disconnect() { disconnects++; }
      },
    },
  })("src/lib/google-identity.ts");
  const container = { isConnected: true, clientWidth: 288, replaceChildren() {} };
  const controller = new AbortController();
  await renderGoogleIdentityButton({
    clientId: "fixture.apps.googleusercontent.com", container, locale: "en", signal: controller.signal,
    onCredential() { exchanges++; }, onUnavailable: assert.fail,
  });
  resize();
  assert.equal(pending, undefined);
  container.clientWidth = 273;
  resize();
  pending();
  assert.deepEqual(buttons.map(button => button.width), [288, 273]);
  assert.equal(buttons[0].state, buttons[1].state);
  container.clientWidth = 304;
  resize();
  const stale = pending;
  receive({ state: buttons[0].state, credential: "fixture" });
  assert.equal(pending, undefined);
  stale();
  controller.abort();
  assert.equal(buttons.length, 2);
  assert.equal(exchanges, 1);
  assert.equal(disconnects, 1);
});

test("Chrome 91 without randomUUID renders distinct Google buttons and routes a credential once", async () => {
  const buttons = [], calls = [];
  let receive, hashed;
  const google = { accounts: { id: {
    initialize(config) { receive = config.callback; hashed = config.nonce; },
    renderButton(_, config) { buttons.push(config.state); },
  } } };
  const { renderGoogleIdentityButton } = appModuleLoader({
    globals: {
      crypto: { getRandomValues: crypto.getRandomValues.bind(crypto), subtle: crypto.subtle },
      TextEncoder, window: { google },
    },
  })("src/lib/google-identity.ts");
  for (const name of ["home", "notes"]) {
    await renderGoogleIdentityButton({
      clientId: "test.apps.googleusercontent.com", locale: "ko",
      container: { isConnected: true, clientWidth: 288, replaceChildren() {} },
      signal: new AbortController().signal,
      onCredential(token, nonce) {
        assert.equal(createHash("sha256").update(nonce).digest("hex"), hashed);
        assert.ok(!buttons.includes(nonce));
        calls.push([name, token]);
      },
      onUnavailable() { calls.push([name, "unavailable"]); },
    });
  }
  assert.equal(buttons.length, 2);
  assert.notEqual(buttons[0], buttons[1]);
  for (const state of buttons) {
    assert.match(state, /^[a-f0-9]{32}$/);
    assert.notEqual(state, hashed);
  }
  receive({ state: buttons[1], credential: "fixture" });
  receive({ state: buttons[0], credential: "repeat" });
  assert.deepEqual(calls, [["home", "unavailable"], ["notes", "fixture"]]);
});

test("Google gets a SHA-256 nonce and Supabase gets its unique raw value", async () => {
  const a = await createGoogleNonce();
  const b = await createGoogleNonce();
  assert.match(a.raw, /^[a-f0-9]{64}$/);
  assert.equal(a.hashed, createHash("sha256").update(a.raw).digest("hex"));
  assert.notEqual(a.raw, b.raw);
  assert.notEqual(a.hashed, b.hashed);
});

test("single credential delivery targets the initiating surface and retires duplicate attempts", () => {
  const session = createGoogleIdentitySession("raw");
  const calls = [];
  const handler = name => ({
    credential: (token, nonce) => calls.push([name, token, nonce]),
    unavailable: () => calls.push([name, "unavailable"]),
  });
  session.register("home", handler("home"));
  session.register("notes", handler("notes"));
  session.receive({ state: "notes", credential: "signed-google-token" });
  session.receive({ state: "home", credential: "repeat" });
  assert.deepEqual(calls, [["home", "unavailable"], ["notes", "signed-google-token", "raw"]]);
  assert.equal(session.register("later", handler("later")), null);
  assert.deepEqual(calls.at(-1), ["later", "unavailable"]);
});

test("unknown or missing state, empty credential, or unmounted button never exchanges a token", () => {
  for (const response of [{ state: "unknown", credential: "token" }, { credential: "token" },
    { state: "active" }, { state: "old", credential: "token" }]) {
    const calls = [];
    const session = createGoogleIdentitySession("raw");
    const old = session.register("old", { credential: () => calls.push("old"), unavailable: () => {} });
    old();
    session.register("active", { credential: () => calls.push("active"), unavailable: () => calls.push("fallback") });
    session.receive(response);
    assert.deepEqual(calls, ["fallback"]);
  }
});

test("Google exchange refreshes the server layout for note fragments and preserves safe return paths", async () => {
  for (const [current, returnTo, expected, move] of [
    ["/prayer#notes", "/prayer#notes", ["reload"]],
    ["/prayer#notes", "/prayer#notes", ["reload"], "/prayer#prayer-program"],
    ["/bulletin#notes", "/bulletin?date=2026-12-27#notes", ["reload"], "/bulletin#sharing"],
    ["/prayer#notes", "/prayer#notes", ["reload"], "/links"],
    ["/prayer#notes", "/prayer#notes", ["reload"], "unmount"],
    ["/prayer#notes", "/prayer#notes", ["reload"], "logout-before"],
    ["/prayer#notes", "/prayer#notes", ["reload"], "logout-during"],
    ["/prayer#prayer-program", "/prayer#notes", ["reload"], "closed"],
    ["/bulletin?date=2026-12-27#notes", "/bulletin?date=2026-12-27#notes", ["reload"]],
    ["/bulletin#notes", "/bulletin?date=2026-12-27#notes", ["replace:/bulletin?date=2026-12-27#notes"]],
    ["/#sign-in", "https://example.invalid/", ["replace:/"]],
  ]) {
    const calls = [];
    const state = { bulletinNote: "2026-12-27" };
    const location = new URL(current, "https://local.test");
    location.reload = () => calls.push("reload");
    location.replace = path => calls.push("replace:" + path);
    let receive, cleanup;
    const document = { cookie: "" };
    let exchanges = 0;
    const { GoogleSignIn } = appModuleLoader({
      globals: {
        process: { env: { NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID: "test.apps.googleusercontent.com" } },
        document, AbortController,
        window: {
          location,
          history: { state, replaceState(data, _, path) { assert.equal(data, state); calls.push("state:" + path); } },
        },
      },
      mocks: {
        react: {
          useEffect: run => { cleanup = run() ?? cleanup; }, useId: () => "id", useState: value => [value, () => {}],
          useRef: value => ({ current: value ?? { closest: () => ({ open: move !== "closed" }) } }),
        },
        "@/lib/auth-tab-sync": { notifyAuthChange: event => calls.push(event) },
        "@/components/language-provider": { useLanguage: () => ({ t: key => key, locale: "ko" }) },
        "@/lib/google-identity": {
          isGoogleWebClientId,
          renderGoogleIdentityButton: async options => { receive = options.onCredential; },
        },
        "@/lib/supabase/browser": { createClient: () => ({ auth: {
          signInWithIdToken: async () => { exchanges++; return { data: { session: {} } }; },
        } }) },
      },
    })("src/components/google-sign-in.tsx");
    GoogleSignIn({ returnTo });
    if (move === "logout-before") document.cookie = "newavely-auth-generation=" + "a".repeat(32);
    receive("fixture", "nonce");
    if (move === "logout-during") document.cookie = "newavely-auth-generation=" + "a".repeat(32);
    if (move === "unmount") cleanup();
    if (move?.startsWith("/")) location.href = new URL(move, location).href;
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(exchanges, move === "logout-before" ? 0 : 1);
    assert.deepEqual(calls, move?.startsWith("logout-") ? expected : ["SIGNED_IN", ...expected], current);
  }
});

test("uses the same Supabase cookie client and safe destination for both Google sign-in flows", () => {
  const panel = readFileSync(new URL("../src/components/google-sign-in.tsx", import.meta.url), "utf8");
  const gis = readFileSync(new URL("../src/lib/google-identity.ts", import.meta.url), "utf8");
  assert.match(panel, /createClient\(\)\.auth\.signInWithIdToken\(/);
  assert.match(panel, /provider: "google", token, nonce/);
  assert.match(panel, /!data\.session/);
  assert.match(panel, /const destination = spaceReturnPath\(returnTo\)/);
  assert.match(panel, /createClient\(\)\.auth\.signInWithOAuth\(/);
  assert.match(panel, /NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID/);
  assert.match(gis, /https:\/\/accounts\.google\.com\/gsi\/client/);
  assert.match(gis, /auto_select: false/);
  assert.match(gis, /button_auto_select: false/);
  assert.doesNotMatch(gis, /\.prompt\(|localStorage|console\./);
});
