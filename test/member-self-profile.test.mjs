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
  "./member-avatar": { ProfileAvatarEditor: empty },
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

test("registered members have only three personal tabs and keep their own login settings", () => {
  for (const status of ["active", "care"]) {
    const html = profile("member", status);
    const tabs = [...html.matchAll(/<button [^>]*aria-pressed="(?:true|false)"[^>]*>.*?<span>([^<]+)<\/span>/g)].map(m => m[1]);
    assert.deepEqual(tabs, ["내 프로필", "한마디", "계정 설정"]);
    assert.match(html, /contact@example.org/);
    assert.match(html, /login@example.org/);
    assert.match(html, /withdrawal-control/);
    assert.doesNotMatch(html, /care-followups|attendance-history|name="(?:role|status|groupId)"/);
  }
});

test("member detail, staff and onboarding keep their dedicated sections", () => {
  assert.match(profile("member", "active", false), /출석 기록/);
  assert.match(profile("staff"), /id="care-followups"/);
  assert.match(profile("admin"), /id="custom-field-definitions"/);
  assert.match(profile("member", "new"), /id="account-link"/);
});
