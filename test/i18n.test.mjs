import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTsModule } from "./load-ts-module.mjs";
const { messages, parseLocale, translate, navMessageKeys } = loadTsModule("../src/lib/i18n.ts");
const { navItemMessageKey } = loadTsModule("../src/lib/navigation-labels.ts");

test("Korean and English dictionaries have matching nonempty messages", () => {
  assert.deepEqual(Object.keys(messages.ko).sort(), Object.keys(messages.en).sort());
  for (const locale of ["ko", "en"]) for (const key of Object.keys(messages.ko)) {
    assert.ok(translate(locale, key).trim());
  }
  assert.equal(parseLocale("en"), "en");
  for (const invalid of [null, undefined, "EN", "fr", ""]) assert.equal(parseLocale(invalid), "ko");
});

test("every navigation route has bilingual labels without changing role filtering", () => {
  const { getVisibleNavItems, getHomeShortcuts } = loadTsModule("../src/lib/navigation.ts");
  const { individualKeys } = loadTsModule("../src/lib/permission-center.ts");
  for (const role of [null, "member", "assistant", "welcome", "staff", "leader", "admin", "owner"]) {
    for (const grants of [[], individualKeys]) {
      const items = getVisibleNavItems(role, grants, true);
      for (const item of items) {
        const key = navItemMessageKey(item);
        assert.ok(key, item.href);
        assert.ok(messages.ko[key] && messages.en[key], item.href);
      }
      for (const attendance of [null, { canCheck: true, canManageExtraCounts: false }, { canCheck: false, canManageExtraCounts: true }]) {
        for (const shortcut of getHomeShortcuts(role, items, attendance).items) {
          assert.ok(messages.ko[shortcut.messageKey] && messages.en[shortcut.messageKey], shortcut.href);
          const item = items.find(item => item.href === shortcut.destination);
          assert.ok(item);
          if (shortcut.href === shortcut.destination) assert.equal(shortcut.messageKey, navItemMessageKey(item), shortcut.href);
        }
      }
    }
  }
});

test("language selection is server initialized and accessible", () => {
  const layout = readFileSync(new URL("../src/app/layout.tsx", import.meta.url), "utf8");
  const provider = readFileSync(new URL("../src/components/language-provider.tsx", import.meta.url), "utf8");
  assert.match(layout, /cookies\(\)[\s\S]*cookieStore\.get\(localeCookie\)/);
  assert.match(layout, /LanguageProvider initialLocale=\{locale\}/);
  assert.match(provider, /aria-pressed=\{locale === value\}/);
  assert.match(provider, /SameSite=Lax/);
  assert.match(provider, /removeEventListener\("storage"/);
});

test("English interface labels preserve all placeholders and keep Hangul in content only", () => {
  const { interfaceKo, interfaceEn, actionNotice } = loadTsModule("../src/lib/interface-messages.ts");
  const { memberCategory } = loadTsModule("../src/lib/member-interface.ts");
  const placeholders = value => (value.match(/\{\w+\}/g) ?? []).sort();
  for (const [key, value] of Object.entries(interfaceEn)) {
    assert.doesNotMatch(value, /[가-힣]/, key);
    assert.deepEqual(placeholders(value), placeholders(interfaceKo[key]), key);
    assert.equal(translate("en", key), value);
    assert.equal(translate("ko", key), interfaceKo[key]);
  }
  const english = key => translate("en", key);
  assert.equal(memberCategory("찬양팀", english), "Worship team");
  assert.equal(memberCategory("예시 사역팀", english), "예시 사역팀");
  assert.equal(actionNotice("교적 연결 요청을 승인했습니다.", english), "Link request approved.");
  assert.equal(actionNotice("김예시 · 메모", english), "김예시 · 메모");
});

test("route labels keep the public link and worship names consistent while retaining role-specific overrides", () => {
  const { getVisibleNavItems, getHomeShortcuts } = loadTsModule("../src/lib/navigation.ts");
  for (const locale of ["ko", "en"]) {
    assert.equal(translate(locale, navMessageKeys["/links"]), translate(locale, "homeLinks"));
    assert.equal(translate(locale, navMessageKeys["/worship"]), translate(locale, "wwOverview"));
    assert.equal(translate(locale, navMessageKeys["/"]), translate(locale, "mxHome"));
    assert.equal(translate(locale, navMessageKeys["/bulletin"]), translate(locale, "mxBulletin"));
  }
  const member = getVisibleNavItems("member", [], true);
  const admin = getVisibleNavItems("admin", [], true);
  assert.equal(navItemMessageKey(member.find(item => item.href === "/permissions")), "navMyPermissions");
  assert.equal(navItemMessageKey(admin.find(item => item.href === "/permissions")), "navPermissionsManage");
  assert.equal(getHomeShortcuts("member", member).items.find(item => item.destination === "/links").messageKey, "navImportantLinks");
  assert.equal(navItemMessageKey({ href: "/unknown" }), undefined);
});
