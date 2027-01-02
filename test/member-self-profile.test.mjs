import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const empty = () => null;
const load = appModuleLoader({ mocks: {
  "@/app/actions": new Proxy({}, { get: () => empty }),
  "@/components/permission-center": { DeputyRoleControl: empty },
  "@/components/member-avatar": { ProfileAvatarEditor: empty, MemberAvatar: empty },
  "./member-avatar": { ProfileAvatarEditor: () => createElement("button", null, "avatar-editor") },
  "@/components/personal-attendance": { PersonalAttendance: empty },
  "@/components/member-last-attendance": { MemberLastAttendance: empty },
  "./tab-transition": { TabTransition: ({ children }) => children },
  "next/link": { __esModule: true, default: ({ children, href }) => createElement("a", { href }, children) },
} });
const { MemberDetailPageContent } = load("src/components/member-detail.tsx");

function profile(role, status = "active", personalProfile = true) {
  const member = { id:"me", authUserId:"account", role, status, name:"Example", displayName:"Example",
    groupName:"Group", email:"contact@example.org", customFields:{}, attendanceHistory:[], careFollowups:[] };
  return renderToStaticMarkup(createElement(MemberDetailPageContent, {
    personalProfile, backHref:null, showLinkRequest: status === "new", member, members:[member],
    user: { id:"account", role, email:"login@example.org" }, groups:[], customFieldDefinitions:[],
    withdrawalPanel:"withdrawal-control",
  }));
}

const { roles } = load("src/lib/rbac.ts");
for (const role of roles) {
  test(`registered ${role} sees the same three tabs and only authorized account links`, () => {
    for (const status of ["active", "care"]) {
      const html = profile(role, status);
      const tabs = [...html.matchAll(/<button [^>]*aria-pressed="(?:true|false)"[^>]*>.*?<span>([^<]+)<\/span>/g)].map(m => m[1]);
      assert.deepEqual(tabs, ["내 프로필", "한마디", "계정 설정"]);
      assert.match(html, /avatar-editor/);
      assert.equal(html.includes('href="/members/me"'), ["owner","admin","leader","staff"].includes(role));
      assert.match(html, /contact@example.org/);
      assert.match(html, /login@example.org/);
      assert.match(html, /withdrawal-control/);
      assert.doesNotMatch(html, /care-followups|attendance-history|name="(?:role|status|groupId)"/);
    }
  });
}

test("member detail, staff and onboarding keep their dedicated sections", () => {
  assert.match(profile("member", "active", false), /출석 기록/);
  assert.match(profile("staff", "active", false), /id="care-followups"/);
  assert.match(profile("admin", "active", false), /id="custom-field-definitions"/);
  assert.match(profile("member", "new"), /id="account-link"/);
});

test("personal edits preserve roster attributes; only explicit authorized edits can clear them", async () => {
  const id = "35529113-7887-4b79-9e98-f8271fb917ab";
  for (const role of roles) {
    const before = { id, role, group_id:null, status:"active",
      custom_fields:{ test_account:true, community_leader_role:"team_leader" } };
    let patch;
    const query = {
      select() { return query; }, eq() { return query; },
      update(values) { patch = values; return query; },
      single: async () => ({ data: before }),
    };
    const supabase = {
      auth:{ getUser: async () => ({ data:{user:{id:"auth"}} }) },
      from:() => query, rpc:async () => ({}),
    };
    const { updateMember } = appModuleLoader({ mocks: {
      "next/cache": { revalidatePath: empty },
      "@/lib/google-sheets": {}, "@/lib/new-family-sync": {},
      "@/lib/supabase/server": { createClient: async () => supabase },
      "@/lib/supabase/data": { getOrCreateCurrentMember: async () => before },
    } })("src/app/actions.ts");
    const form = new FormData();
    form.set("id", id);
    form.set("name", "Example");
    form.set("phone", "206-555-0100");
    async function save() {
      const result = await updateMember({}, form);
      assert.ok(result.ok, role + ": " + result.message);
      assert.equal(patch.role, role);
      assert.equal(patch.status, "active");
      return patch.custom_fields;
    }
    const saved = await save();
    assert.equal(saved.test_account, true);
    assert.equal(saved.community_leader_role, "team_leader");
    form.set("isTestAccount", "off");
    form.set("communityLeaderRole", "");
    const cleared = await save();
    assert.equal(cleared.test_account, ["owner","admin"].includes(role) ? undefined : true);
    assert.equal(cleared.community_leader_role, ["owner","admin","leader","staff"].includes(role) ? undefined : "team_leader");
    form.set("isTestAccount", "on");
    form.append("isTestAccount", "off");
    assert.equal((await save()).test_account, true);
    form.set("accountKind", "ministry");
    const team = await save();
    const admin = ["owner", "admin"].includes(role);
    assert.equal(team.test_account, admin ? undefined : true);
    assert.equal(team.ministry_account, admin ? true : undefined);
    before.custom_fields = { ministry_account: true };
    form.delete("accountKind");
    form.set("phone", "");
    assert.equal((await save()).ministry_account, true);
    form.set("accountKind", "member");
    form.set("phone", "206-555-0100");
    assert.equal((await save()).ministry_account, admin ? undefined : true);
  }
});
