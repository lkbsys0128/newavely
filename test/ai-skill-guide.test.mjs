import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTsModule } from "./load-ts-module.mjs";

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const { aiSkillKo, aiSkillEn } = loadTsModule("../src/lib/ai-skill-messages.ts");

test("all skill guides provide input, process and review instructions in both languages", () => {
  assert.deepEqual(Object.keys(aiSkillKo).sort(), Object.keys(aiSkillEn).sort());
  for (const language of [aiSkillKo, aiSkillEn]) {
    for (const kind of ["Prayer", "Sermon", "Sharing", "Announcements", "Host"]) {
      for (const part of ["Title", "Input", "Process", "Review"]) assert.ok(language[`aiSkill${kind}${part}`]?.trim());
    }
    assert.match(language.aiSkillContact, /임주환/);
    assert.match(language.aiSkillPrivacy, /OpenAI/);
  }
  const i18n = read("src/lib/i18n.ts");
  assert.match(i18n, /\.\.\.aiSkillKo/);
  assert.match(i18n, /\.\.\.aiSkillEn/);
});

test("skill help is read-only, collapsed by default, keyboard accessible and preserves the editor", () => {
  const component = read("src/components/ai-skill-guide.tsx");
  assert.match(component, /lang=\{locale\}/);
  assert.match(component, /<p[^>]*>\{t\("aiSkillPrivacy"\)\}<\/p>\s*<details\b/);
  assert.match(component, /<summary/);
  assert.doesNotMatch(component, /<details[^>]*\bopen[=>\s]/);
  assert.match(component, /"\/feedback\?skill=host#feedback-create".*"\/feedback#feedback-create".*target="_blank" rel="noopener noreferrer"/);
  assert.doesNotMatch(component, /fetch\(|useEffect|@\/app\/|server-only|process\.env|readFile|dangerouslySetInnerHTML/);
  const css = read("src/components/ai-skill-guide.module.css");
  assert.match(css, /min-height: 44px/);
  assert.match(css, /focus-visible/);
  assert.match(css, /overflow-wrap: anywhere/);
});

test("guides are attached to every existing generation entry point", () => {
  assert.match(read("src/app/worship/script-writer.tsx"), /<AiSkillGuide kind="host"/);
  assert.match(read("src/components/prayer-generation-panel.tsx"), /<AiSkillGuide kind="prayer"/);
  assert.match(read("src/components/bulletin-announcement-sync.tsx"), /<AiSkillGuide kind="announcements"/);
  const sermons = read("src/components/bulletin-sermon-source.tsx");
  assert.match(sermons, /kind: "sermon"/);
  assert.match(sermons, /kind: "sharing"/);
  assert.match(sermons, /<AiSkillGuide kind=\{kind\}/);
});

test("guides distinguish public prayer saves from explicit bulletin publication", () => {
  assert.match(aiSkillKo.aiSkillPrayerReview, /최신 날짜.*공개/);
  assert.match(aiSkillKo.aiSkillPrayerReview, /덮어쓰지/);
  for (const kind of ["Sermon", "Sharing", "Announcements"]) assert.match(aiSkillKo[`aiSkill${kind}Review`], /게시/);
  assert.match(aiSkillKo.aiSkillAnnouncementsInput, /AI 기능이 아닙니다/);
});

test("host skill change requests go through the existing feedback composer", () => {
  const page=read("src/app/feedback/page.tsx");
  const form=read("src/components/feedback-workspace.tsx");
  assert.match(page,/hostSkillRequest=\{skill==="host"\}/);
  assert.match(form,/title:t\("aiSkillHostRequestSubject"\)/);
  assert.match(form,/createAdminFeedbackMessage/);
  assert.match(aiSkillKo.aiSkillHostReview,/광고 확정 후/);
});
