import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { publicPageFixture, publishedBulletin, draftBulletin, latestMeeting, meetingHistory } from "../../test/helpers/public-page-fixture.mjs";

// Synthetic waits only: no credentials, HTTP, browser, or database connections.
const { values } = parseArgs({ options: {
  baseline: { type: "string", default: "739af91790e0c0d02320ce9cab75a4c614cda36d" },
  output: { type: "string", default: "docs/performance/2026-12-08-public-page-scheduling.json" },
} });
const baselineCommit = values.baseline;
assert.match(baselineCommit, /^[a-f0-9]{40}$/i, "Use the full baseline commit SHA");
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const samples = 20, warmups = 3;
const timings = { member: 20, get_public_important_links: 25, get_public_bulletin: 30, get_bulletin_history: 20, history: 25, selected: 35 };
const results = {
  member: { data: { role: "admin", status: "active" }, error: null },
  get_public_important_links: { data: [], error: null },
  get_public_bulletin: { data: publishedBulletin, error: null },
  get_bulletin_history: { data: [draftBulletin], error: null },
  history: { data: meetingHistory, count: 2, error: null },
  selected: { data: latestMeeting, error: null },
};
const summarize = values => {
  const sorted = [...values].sort((a, b) => a - b);
  return { p50: sorted[9], p75: sorted[14], min: sorted[0], max: sorted.at(-1), samples: values };
};
const report = { baselineCommit, environment: "Actual server page functions with synthetic asynchronous waits; no live latency measurement",
  samples, warmups, timings, sourceHashes: {}, results: [] };
for (const [route, identity] of [["bulletin", "anonymous"], ["bulletin", "admin"], ["prayer", "admin"]]) {
  const path = resolve(`src/app/${route}/page.tsx`);
  const beforeSource = execFileSync("git", ["show", `${baselineCommit}:src/app/${route}/page.tsx`], { encoding: "utf8" });
  report.sourceHashes[route] = createHash("sha256").update(readFileSync(path)).digest("hex");
  const fixtures = Object.fromEntries(["before", "after"].map(version => [version, publicPageFixture({
    role: "admin", user: identity !== "anonymous",
    read: file => version === "before" && file === path ? beforeSource : readFileSync(file, "utf8"),
    overrides: Object.fromEntries(Object.entries(timings).map(([name, ms]) => [name, async () => { await delay(ms); return results[name]; }])),
  })]));
  const measured = { before: [], after: [] }, calls = {};
  let reference;
  for (let i = 0; i < samples + warmups; i++) {
    for (const version of i % 2 ? ["after", "before"] : ["before", "after"]) {
      const fixture = fixtures[version];
      fixture.calls.length = 0;
      const start = performance.now();
      const result = await fixture.render(route);
      const elapsed = performance.now() - start;
      assert.equal(result.error ?? "", "");
      const plain = structuredClone(route === "bulletin" && identity === "anonymous"
        ? (result.publicReader ?? { title: result.bulletin.title, date: result.bulletin.event_date,
          content: result.bulletin.content, englishSermon: false, memberSpace: false,
          links: result.links, linksError: result.linksError }) : result);
      // Compare rendered archive labels across both the full and compact formats.
      if (route === "bulletin" && identity !== "anonymous") plain.history = plain.history.map(item => ({
        event_date:item.event_date, published:item.published, title:item.draft_title || item.title,
        titleEn:item.titleEn ?? (item.draft_content || item.content)?.titleEn,
      }));
      if (reference) assert.deepEqual(plain, reference); else reference = plain;
      if (i >= warmups) measured[version].push(Math.round(elapsed * 100) / 100);
      calls[version] = fixture.calls.map(call => call.name).sort();
    }
  }
  assert.deepEqual(calls.before, calls.after);
  const result = { route, identity, before: summarize(measured.before), after: summarize(measured.after), calls };
  report.results.push(result);
  console.log(JSON.stringify({ route, identity, beforeMs: result.before.p50, afterMs: result.after.p50, calls: calls.after.length }));
}
writeFileSync(values.output, JSON.stringify(report, null, 2) + "\n");
