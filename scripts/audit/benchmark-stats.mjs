import { execFileSync } from "node:child_process";
import { appModuleLoader } from "../../test/helpers/load-app-module.mjs";
import { makeSyntheticFixture, scenarios } from "./synthetic-fixtures.mjs";

const build = appModuleLoader()("src/lib/app-page-data.ts").buildGlobalAppStats;
const results = [];
for (const [memberCount, recordCount] of scenarios) {
  const { members, groups, events } = makeSyntheticFixture(memberCount, recordCount);
  for (const page of ["dashboard", "attendance", "profile"]) {
    const run = () => build(members, groups, events, events[0].id, undefined, [], page);
    for (let i = 0; i < 5; i++) run();
    const samples = [];
    for (let i = 0; i < 30; i++) { const start = performance.now(); run(); samples.push(performance.now() - start); }
    samples.sort((a, b) => a - b);
    const percentile = p => Number(samples[Math.ceil(p * samples.length) - 1].toFixed(3));
    results.push({ page, members: memberCount, records: recordCount, events: events.length, samples: 30, p50Ms: percentile(.5), p75Ms: percentile(.75), minMs: samples[0], maxMs: samples.at(-1) });
  }
}
console.log(JSON.stringify({ commit: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(), node: process.version, environment: "local CPU only; synthetic fixtures; 5 warmups; no Supabase, auth, network or rendering; no p95/p99 claims", results }, null, 2));
