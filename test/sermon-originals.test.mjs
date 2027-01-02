import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const { translate } = appModuleLoader()("src/lib/i18n.ts");
const { getVisibleNavItems } = appModuleLoader()("src/lib/navigation.ts");
const files = ["manuscript", "group"].map(kind => ({
  kind, id: "test", version: 1, day: "2027-01-03", title: "Sample", preacher: "Guest",
}));

test("team navigation and the direct sermon route grant only matching file metadata, without editor reads", async () => {
  for (const [teams, expected] of [[["service"], ["manuscript"]], [["groups"], ["group"]],
    [["groups","service"], ["manuscript","group"]], [["welcome","music","admin"], []], [[], []]]) {
    assert.equal(getVisibleNavItems("member", [], true, teams).some(x => x.href === "/sermons"), !!expected.length);
    let requests = 0;
    const page = appModuleLoader({ mocks: {
      "@/lib/supabase/request-auth": { getRequestAuth: () => ({ user: { id: "actor" }, supabase: {
        rpc(name) { assert.equal(name, "list_sermon_pdfs"); requests++; return { data: files }; },
      } }) },
      "@/lib/supabase/current-member-row": { getRenderMemberRow: () => ({ data: { role: "member", status: "active" } }) },
      "@/lib/supabase/individual-access": { renderAccess: () => [] },
      "@/lib/supabase/worship-team-access": { myWorshipAccess: () => ({ teams, shared: true }) },
      "next/navigation": { redirect: () => { throw new Error("redirect"); } },
      "@/components/sermon-manager": {}, "@/components/sermon-downloads": { SermonDownloads: "download-only" },
      "./actions": {},
    } })("src/app/sermons/page.tsx").default;
    const result = page({ searchParams: Promise.resolve({ date: "2027-01-03" }) });
    if (!expected.length) {
      await assert.rejects(result, /redirect/);
      assert.equal(requests, 0);
      continue;
    }
    const view = (await result).props.children;
    assert.equal(requests, 1);
    assert.equal(view.type, "download-only");
    assert.deepEqual(view.props.files.map(f => f.kind), expected);
    assert.equal(view.props.day, "2027-01-03");
    for (const locale of ["ko", "en"]) {
      const { SermonDownloads } = appModuleLoader({ mocks: {
        "./language-provider": { useLanguage: () => ({ locale, t: k => translate(locale, k) }) },
      } })("src/components/sermon-downloads.tsx");
      const $ = load(renderToStaticMarkup(createElement(SermonDownloads, { ...view.props, files })));
      assert.equal($("li h2").length, 1);
      assert.equal($("li button").length, expected.length);
      assert.equal($("input[type=file],textarea,form").length, 0);
    }
  }
});

test("retries accept only identical bytes at immutable revision paths", async () => {
  const file = new File(["%PDF-test"], "sample.pdf");
  const paths = [];
  let existing = file;
  const storage = {
    upload(path, sent, options) {
      assert.equal(options.upsert, false);
      assert.equal(sent, file);
      paths.push(path);
      return { error: new Error("duplicate") };
    },
    download: () => ({ data: existing }),
  };
  const { archiveOriginals } = appModuleLoader({ mocks: {
    "./supabase/browser": { createClient: () => ({ storage: { from: name => {
      assert.equal(name, "sermon-originals"); return storage;
    } } }) },
  } })("src/lib/sermon-originals.ts");
  const stored = [];
  await archiveOriginals(files[0], { manuscript: file, group: file }, kind => stored.push(kind));
  assert.deepEqual(stored, ["manuscript", "group"]);
  assert.deepEqual(paths, ["test/1/manuscript.pdf", "test/1/group.pdf"]);
  existing = new File(["%PDF-xxxx"], "sample.pdf");
  await assert.rejects(archiveOriginals(files[1], { group: file }, kind => stored.push(kind)), /duplicate/);
  assert.equal(stored.length, 2);
});

test("later attachments require the saved source content, role and date", () => {
  const { matchesSermonOriginal, parseSermonPdf } = appModuleLoader()("src/lib/sermon-pdf.ts");
  const manuscript = "제목: 새해\n본문: 마 2:1~12\n설교 원문";
  const guide = "새해 (마 2:1~12)\n도입: 소개\n1. 함께 걷습니다. 해설입니다.\n나눔 질문\n1. 언제인가요?";
  const data = { ...parseSermonPdf(manuscript, "manuscript"), date: "2027-01-03", ...parseSermonPdf(guide, "group").discussion };
  assert.ok(matchesSermonOriginal(data,"20270103.pdf",guide.replaceAll(" ", "\u0001"),"group"));
  assert.ok(matchesSermonOriginal(data,"20270103.pdf",manuscript,"manuscript"));
  assert.ok(matchesSermonOriginal(data,"20270103.pdf",guide,"group"));
  assert.equal(matchesSermonOriginal(data,"20270110.pdf",guide,"group"),false);
  assert.equal(matchesSermonOriginal(data,"20270103.pdf",guide.replace("해설","다른 내용"),"group"),false);
  assert.equal(matchesSermonOriginal(data,"20270103.pdf",manuscript + "변경","manuscript"),false);
});

test("editor library reads only ready PDF availability once and matches each current version", async () => {
  const sermons = [
    { id: "test", version: 1, state: "ready" },
    { id: "old", version: 2, state: "ready" },
    { id: "draft", version: 1, state: "draft" },
  ];
  let requests = 0, failed = false;
  const page = appModuleLoader({ mocks: {
    "@/lib/supabase/request-auth": { getRequestAuth: () => ({ user: { id: "writer" }, supabase: {
      rpc(name) {
        assert.equal(name, "list_sermon_pdfs"); requests++;
        return { select(fields) {
          assert.equal(fields, "id,version,kind");
          return { in(field, ids) {
            assert.equal(field, "id");
            assert.deepEqual(ids, ["test", "old"]);
            return failed ? { error: { message: "offline" } } :
              { data: [...files, { ...files[0], id: "old" }, { ...files[0], id: "draft" }] };
          } };
        } };
      },
    } }) },
    "@/lib/supabase/current-member-row": { getRenderMemberRow: () => ({ data: { role: "member", status: "active" } }) },
    "@/lib/supabase/individual-access": { renderAccess: () => ["sermons"] },
    "@/components/sermon-manager": { SermonManager: "editor" },
    "@/components/sermon-downloads": {},
    "./actions": { listSermons: async () => ({ sermons, error: false }) },
  } })("src/app/sermons/page.tsx").default;
  const render = async () => (await page({ searchParams: Promise.resolve({}) })).props.children.props;
  const view = await render();
  assert.equal(requests, 1);
  assert.deepEqual(view.initial[0].originals, ["manuscript", "group"]);
  assert.deepEqual(view.initial[1].originals, []);
  assert.equal(view.initial[2].originals, undefined);
  failed = true;
  const error = await render();
  assert.equal(error.pdfLoadError, true);
  assert.equal(error.initial[0].originals, undefined);
  sermons.splice(0, 2);
  await render();
  assert.equal(requests, 2);
});
