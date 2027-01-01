import test from "node:test";
import assert from "node:assert/strict";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

function sample(env) {
  return appModuleLoader({
    mocks: {
      "next/navigation": { notFound: () => { throw new Error("Not found"); } },
      "./week-preview": { WeekPreview: () => null },
    },
    globals: { process: { env } },
  })("src/app/week-preview/page.tsx");
}

test("the isolated example is unavailable in production, including direct links", async () => {
  for (const VERCEL_ENV of [undefined, "production"]) {
    const page = sample({ NODE_ENV: "production", VERCEL_ENV });
    assert.equal(page.metadata.robots.index, false);
    await assert.rejects(page.default({ searchParams: Promise.resolve({ view: "prayer" }) }), /Not found/);
    await assert.rejects(page.default({ searchParams: Promise.resolve({ day: "thu" }) }), /Not found/);
  }
});

test("preview links select a weekday from the fixture, falling back to application day", async () => {
  const page = sample({ NODE_ENV: "production", VERCEL_ENV: "preview" });
  for (const [day, index] of [["tue", 2], ["thu", 4], ["sun", 0], ["sat", 6], ["unknown", 4], [["sun"], 4], [undefined, 4]]) {
    const output = await page.default({ searchParams: Promise.resolve({ day }) });
    assert.equal(output.props.initialDay, index);
    assert.equal(output.props.prayerDemo, false);
  }
});

test("only an explicit prayer preview opens the group fixture", async () => {
  const page = sample({ NODE_ENV: "production", VERCEL_ENV: "preview" });
  for (const view of ["prayer", ["prayer"], "unknown"]) {
    const output = await page.default({ searchParams: Promise.resolve({ day: "mon", view }) });
    assert.equal(output.props.initialDay, 1);
    assert.equal(output.props.prayerDemo, view === "prayer");
  }
});
