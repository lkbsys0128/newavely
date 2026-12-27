import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";
import { loadTsModule } from "./load-ts-module.mjs";

const require = createRequire(import.meta.url);
const config = loadTsModule("../src/lib/role-lab-config.ts");
const token = loadTsModule("../src/lib/role-lab-token.ts");
const ownerId = "00000000-0000-4000-8000-000000000001";
const fixtureId = "00000000-0000-4000-8000-000000000002";
const groupId = "00000000-0000-4000-8000-000000000003";
const project = "abcdefghijklmnopqrst";
const secret = "test-only-controller-secret-32-characters";
const identity = { id: "member-a", role: "member", authUserId: fixtureId, email: "role-lab-member-a@example.invalid", groupId, groupLabel: "A" };
const env = { ROLE_LAB_ENABLED: "true", VERCEL_ENV: "preview", ROLE_LAB_PROJECT_REF: project, ROLE_LAB_SIGNING_SECRET: secret,
  NEXT_PUBLIC_SUPABASE_URL: `https://${project}.supabase.co`, ROLE_LAB_IDENTITIES_JSON: JSON.stringify([identity]) };

function moduleWithMocks(path, mocks, environment = env) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loadedModule = { exports: {} };
  vm.runInNewContext(compiled, { module: loadedModule, exports: loadedModule.exports, process: { env: environment },
    require: name => Object.hasOwn(mocks, name) ? mocks[name] : require(name) });
  return loadedModule.exports;
}

test("role lab defaults off and rejects production, mismatched projects and invalid identities", () => {
  assert.equal(config.readRoleLabConfig({}), null);
  assert.equal(config.readRoleLabConfig(env).identities.length, 1);
  for (const change of [
    { VERCEL_ENV: "production" }, { ROLE_LAB_PROJECT_REF: "pyunaujrwxyymjdqcjtx", NEXT_PUBLIC_SUPABASE_URL: "https://pyunaujrwxyymjdqcjtx.supabase.co" },
    { NEXT_PUBLIC_SUPABASE_URL: "https://another-project.supabase.co" }, { ROLE_LAB_SIGNING_SECRET: "short" },
    { ROLE_LAB_IDENTITIES_JSON: JSON.stringify([{ ...identity, email: "real@example.com" }]) },
    { ROLE_LAB_IDENTITIES_JSON: JSON.stringify([identity, identity]) },
    { ROLE_LAB_IDENTITIES_JSON: JSON.stringify([{ ...identity, id: "guest" }]) },
  ]) assert.throws(() => config.readRoleLabConfig({ ...env, ...change }));
  assert.equal(config.roleLabBlocksExternalEffects(env), true);
  assert.equal(config.roleLabBlocksExternalEffects({}), false);
  assert.equal(config.roleLabBlocksExternalEffects({ ...env, ROLE_LAB_ALLOW_EXTERNAL_EFFECTS: "true" }), false);
  assert.equal(config.parseRoleLabMember({ id: ownerId, role: "owner", private_note: "not a projection" }), null);
});

test("role lab launch URL only permits a configured HTTPS preview without query secrets", () => {
  assert.equal(config.roleLabLaunchUrl({ ROLE_LAB_URL: "https://newavely-test.vercel.app" }), "https://newavely-test.vercel.app/role-lab");
  for (const url of ["javascript:alert(1)", "https://evil.example", "https://a.vercel.app?token=secret", "https://a.vercel.app.evil.example", "https://user:pass@a.vercel.app"]) {
    assert.equal(config.roleLabLaunchUrl({ ROLE_LAB_URL: url }), null);
  }
});

test("controller cookies are signed, project-bound and expire after one hour", () => {
  const signed = token.signRoleLabController(ownerId, project, secret, 1000);
  assert.equal(token.verifyRoleLabController(signed, project, secret, 1001).owner, ownerId);
  assert.equal(token.verifyRoleLabController(signed, project, secret, 3601000), null);
  assert.equal(token.verifyRoleLabController(signed, "other", secret, 1001), null);
  assert.equal(token.verifyRoleLabController(signed, project, "other", 1001), null);
  assert.equal(token.verifyRoleLabController(`${signed}.extra`, project, secret, 1001), null);
  assert.equal(token.verifyRoleLabController(undefined, project, secret), null);
});

function serverFixture() {
  let owner = { id: ownerId, auth_user_id: ownerId, role: "owner", status: "active", group_id: null, custom_fields: { role_lab: false } };
  let cookie = token.signRoleLabController(ownerId, project, secret);
  let error = null;
  const admin = { rpc: () => ({ maybeSingle: async () => ({ data: owner, error }) }) };
  const server = moduleWithMocks("../src/lib/role-lab-server.ts", {
    "server-only": {}, "next/headers": { cookies: async () => ({ get: () => ({ value: cookie }) }) },
    "./supabase/service-role": { createServiceRoleClient: () => admin },
    "./role-lab-config": config, "./role-lab-token": token,
    "./registration-access": { isRegisteredMember: value => ["active", "care"].includes(value.status) },
  });
  return { server, setOwner: value => { owner = value; }, setCookie: value => { cookie = value; }, setError: value => { error = value; } };
}

test("controller authorization rechecks the original owner and rejects disabled or synthetic owners", async () => {
  const f = serverFixture();
  assert.ok(await f.server.getRoleLabController());
  for (const change of [{ role: "member" }, { status: "inactive" }, { custom_fields: { role_lab: true } }]) {
    f.setOwner({ id: ownerId, auth_user_id: ownerId, role: "owner", status: "active", group_id: null, custom_fields: { role_lab: false }, ...change });
    assert.equal(await f.server.getRoleLabController(), null);
  }
  f.setOwner(null); assert.equal(await f.server.getRoleLabController(), null);
  f.setCookie("invalid"); assert.equal(await f.server.getRoleLabController(), null);
});

test("only server-marked allowlisted fixtures with matching role and group can be selected", () => {
  const { server } = serverFixture();
  const user = { id: fixtureId, email: identity.email, app_metadata: { newavely_role_lab: true } };
  const member = { auth_user_id: fixtureId, role: "member", status: "active", group_id: groupId, custom_fields: { role_lab: true } };
  assert.equal(server.validRoleLabFixture(identity, user, member), true);
  for (const change of [{ role: "owner" }, { status: "inactive" }, { group_id: null }, { custom_fields: {} }]) {
    assert.equal(server.validRoleLabFixture(identity, user, { ...member, ...change }), false);
  }
  assert.equal(server.validRoleLabFixture(identity, { ...user, app_metadata: {} }, member), false);
  assert.equal(server.validRoleLabFixture(identity, { ...user, id: ownerId }, member), false);
  assert.equal(server.validRoleLabFixture({ ...identity, role: "pending" }, user, { ...member, status: "new" }), true);
});

function actionsFixture() {
  const calls = [];
  const state = { ownerRole: "owner", ownerStatus: "active", synthetic: false, authorized: true, valid: true, auditError: false, linkId: fixtureId, verifiedId: fixtureId };
  const fixture = { id: fixtureId, auth_user_id: fixtureId, role: "member", status: "active", group_id: groupId, custom_fields: { role_lab: true } };
  const admin = { auth: { admin: {
    getUserById: async () => ({ data: { user: fixture }, error: null }),
    generateLink: async () => { calls.push("generate"); return { data: { user: { id: state.linkId }, properties: { hashed_token: "test-token" } }, error: null }; },
  } }, rpc: () => ({ maybeSingle: async () => ({ data: fixture, error: null }) }) };
  const supabase = { auth: {
    getUser: async () => ({ data: { user: { id: ownerId, app_metadata: { newavely_role_lab: state.synthetic } } }, error: null }),
    verifyOtp: async () => { calls.push("verify"); return { data: { user: { id: state.verifiedId } }, error: null }; },
    signOut: async options => { calls.push(`signout:${options.scope}`); return { error: null }; },
  }, rpc: async () => { calls.push("audit"); return { error: state.auditError ? {} : null }; } };
  const actions = moduleWithMocks("../src/app/role-lab/actions.ts", {
    "next/headers": { cookies: async () => ({ set: (_key, _value, options) => { calls.push("cookie"); assert.equal(options.httpOnly, true); assert.equal(options.sameSite, "strict"); }, delete: () => calls.push("clear") }) },
    "next/navigation": { redirect: url => { calls.push(`redirect:${url}`); throw new Error("redirect"); } },
    "next/cache": { revalidatePath: () => calls.push("revalidate") },
    "@/lib/supabase/server": { createClient: async () => supabase },
    "@/lib/supabase/current-member-row": { readCurrentMemberRow: async () => ({ data: { id: ownerId, role: state.ownerRole, status: state.ownerStatus } }) },
    "@/lib/registration-access": { isRegisteredMember: value => ["active", "care"].includes(value.status) },
    "@/lib/role-lab-config": config, "@/lib/role-lab-token": token,
    "@/lib/role-lab-server": {
      getRoleLabController: async () => state.authorized ? { config: { identities: [identity] }, admin } : null,
      validRoleLabFixture: () => state.valid,
      auditRoleLab: async () => { calls.push("audit"); if (state.auditError) throw new Error("audit"); },
    },
  });
  return { actions, calls, state };
}

test("only a registered real owner can start, and audit failure prevents issuing a controller", async () => {
  for (const change of [{ ownerRole: "admin" }, { ownerStatus: "new" }, { synthetic: true }, { auditError: true }]) {
    const f = actionsFixture(); Object.assign(f.state, change);
    await assert.rejects(f.actions.beginRoleLab()); assert.ok(!f.calls.includes("cookie"));
  }
  const f = actionsFixture(); await assert.rejects(f.actions.beginRoleLab(), /redirect/);
  assert.deepEqual(f.calls, ["audit", "cookie", "redirect:/role-lab"]);
});

test("switching uses the real fixture session, audits first, and never mutates roles", async () => {
  const f = actionsFixture();
  assert.equal((await f.actions.switchRoleLab("member-a")).ok, true);
  assert.deepEqual(f.calls, ["audit", "generate", "verify", "revalidate"]);
  for (const change of [{ authorized: false }, { valid: false }, { auditError: true }]) {
    const blocked = actionsFixture(); Object.assign(blocked.state, change);
    assert.equal((await blocked.actions.switchRoleLab("member-a")).ok, false);
    assert.ok(!blocked.calls.includes("generate"));
  }
  const unknown = actionsFixture(); assert.equal((await unknown.actions.switchRoleLab(ownerId)).ok, false); assert.deepEqual(unknown.calls, []);
});

test("unexpected auth identity is not accepted and guest/exit only sign out the local test session", async () => {
  const wrongLink = actionsFixture(); wrongLink.state.linkId = ownerId;
  assert.equal((await wrongLink.actions.switchRoleLab("member-a")).ok, false); assert.ok(!wrongLink.calls.includes("verify"));
  const wrongSession = actionsFixture(); wrongSession.state.verifiedId = ownerId;
  assert.equal((await wrongSession.actions.switchRoleLab("member-a")).ok, false); assert.ok(wrongSession.calls.includes("signout:local"));
  const guest = actionsFixture(); assert.equal((await guest.actions.switchRoleLab("guest")).ok, true);
  assert.deepEqual(guest.calls, ["audit", "signout:local", "revalidate"]);
  const exit = actionsFixture(); exit.state.auditError = true;
  await assert.rejects(exit.actions.exitRoleLab(), /redirect/);
  assert.deepEqual(exit.calls, ["audit", "signout:local", "clear", "redirect:https://newavely.com/permissions"]);
});

test("role switching discards cached owner views, has bilingual controls, and guards external effects", () => {
  const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  assert.match(read("src/components/role-lab-bar.tsx"), /window\.location\.assign\("\/"\)/);
  const { roleLabKo, roleLabEn } = loadTsModule("../src/lib/role-lab-messages.ts");
  assert.deepEqual(Object.keys(roleLabKo), Object.keys(roleLabEn));
  for (const path of ["src/lib/google-sheets.ts", "src/lib/bulletin-generation-server.ts", "src/lib/prayer-agent-server.ts", "src/lib/prayer-source-search.ts"]) {
    assert.match(read(path), /roleLabBlocksExternalEffects\((?:process\.)?env\)/);
  }
  assert.match(read("src/components/bulletin-calendar.tsx"), /data-tab-swipe/);
  assert.match(read("src/components/calendar-workspace.tsx"), /data-tab-swipe/);
  for (const path of ["src/lib/supabase/server.ts", "src/lib/supabase/service-role.ts"]) {
    assert.match(read(path), /readRoleLabConfig\(process.env\)/);
  }
});

test("mobile role controls wrap without splitting the switch button or visible label", () => {
  const component = readFileSync(new URL("../src/components/role-lab-bar.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/components/role-lab.module.css", import.meta.url), "utf8");
  assert.match(component, /className=\{styles\.hiddenLabel\} htmlFor="role-lab-identity"/);
  assert.match(css, /\.hiddenLabel\s*\{[^}]*clip-path: inset\(50%\)/);
  assert.match(css, /\.controls button\s*\{[^}]*flex-shrink: 0;[^}]*white-space: nowrap/);
  assert.match(css, /\.controls\s*\{ flex: 1 1 180px/);
  assert.match(component, /className=\{styles\.returnForm\}/);
  assert.match(css, /:global\(body\[data-role-lab="true"\] \.sidebar\) \{ top: var\(--role-lab-height, 80px\); height: auto; \}/);
  assert.doesNotMatch(css, /height: calc\(100dvh/);
});
