import test from "node:test";
import assert from "node:assert/strict";
import { appModuleLoader } from "./helpers/load-app-module.mjs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const env = { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "codex/k2-yearend-member-banner-preview", YEAR_END_PHOTO_PREVIEW_TOKEN: "a".repeat(64) };
const bytes = new Uint8Array(349536);
bytes.set(Buffer.from("RIFF0000WEBP"));
const photo = () => new Response(bytes, { headers: { "content-type": "image/webp", "content-length": String(bytes.length) } });

function fixture({ date = "2027-01-01", config = env, status = "active", user = { id: "test" }, authError, memberError, upstream = photo, site = "same-origin" } = {}) {
  let calls = 0;
  const load = appModuleLoader({
    mocks: {
      "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ user, supabase: {}, error: authError }) },
      "@/lib/supabase/current-member-row": { readCurrentMemberRow: async () => ({ data: status ? { status } : null, error: memberError }) },
      "@/lib/bulletin-calendar": { pacificCalendarToday: () => date },
    },
    globals: { process: { env: config }, fetch: async (url, options) => {
      calls++;
      assert.match(url, /^https:\/\/xghrctxjtjnnhnpqvzav\.supabase\.co\/functions\/v1\//);
      assert.equal(options.headers.Authorization, "Bearer " + env.YEAR_END_PHOTO_PREVIEW_TOKEN);
      assert.equal(options.cache, "no-store");
      assert.equal(options.redirect, "error");
      return upstream();
    } },
  });
  return { get: () => load("src/app/api/year-end-photo/route.ts").GET(new Request("https://preview.example/api/year-end-photo", { headers: { "sec-fetch-site": site } })), calls: () => calls };
}

test("date window and preview branch capability are exact and fail closed", () => {
  const load = appModuleLoader();
  const { isYearEndBannerDate } = load("src/lib/year-end-banner.ts");
  const { yearEndPhotoToken } = load("src/lib/year-end-photo-server.ts");
  for (const date of ["2027-01-01", "2027-01-07"]) assert.equal(isYearEndBannerDate(date), true);
  for (const date of ["2026-12-31", "2027-01-08", "2027-01-00", "2027-01-1", "2027-01-01Z"]) assert.equal(isYearEndBannerDate(date), false);
  assert.equal(yearEndPhotoToken(env), env.YEAR_END_PHOTO_PREVIEW_TOKEN);
  for (const config of [{ ...env, VERCEL_ENV: "production" }, { ...env, VERCEL_GIT_COMMIT_REF: "main" }, { ...env, ROLE_LAB_ENABLED: "true" }, { ...env, YEAR_END_PHOTO_PREVIEW_TOKEN: "invalid" }, {}]) assert.equal(yearEndPhotoToken(config), null);
});

test("unregistered, unauthenticated, expired, cross-site and disabled requests never fetch photo", async () => {
  for (const options of [{ user: null }, { authError: new Error("auth") }, { memberError: new Error("row") }, { status: null }, { status: "pending" }, { status: "inactive" }, { date: "2027-01-08" }, { site: "cross-site" }, { config: { ...env, VERCEL_ENV: "production" } }, { config: { ...env, ROLE_LAB_ENABLED: "true" } }]) {
    const f = fixture(options);
    const res = await f.get();
    assert.equal(res.status, 404);
    assert.equal(f.calls(), 0);
    assert.match(res.headers.get("cache-control"), /private, no-store/);
  }
});

test("active and care members may receive a private image only", async () => {
  for (const status of ["active", "care"]) {
    const f = fixture({ status });
    const res = await f.get();
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "image/webp");
    assert.match(res.headers.get("cache-control"), /private, no-store/);
    assert.equal(res.headers.get("cross-origin-resource-policy"), "same-origin");
    assert.equal((await res.arrayBuffer()).byteLength, bytes.length);
    assert.equal(f.calls(), 1);
  }
});

test("upstream errors, wrong image types, lengths and corrupt signatures fail closed", async () => {
  for (const upstream of [() => { throw Error("timeout"); }, () => new Response(null, { status: 401 }), () => new Response("bad"), () => new Response(new Uint8Array(bytes.length), { headers: { "content-type": "image/webp", "content-length": String(bytes.length) } }), () => new Response(bytes.slice(0, 20), { headers: { "content-type": "image/webp", "content-length": String(bytes.length) } })]) {
    const f = fixture({ upstream });
    const res = await f.get();
    assert.equal(res.status, 503);
    assert.equal(f.calls(), 1);
    assert.equal((await res.arrayBuffer()).byteLength, 0);
  }
});

test("banner uses only same-origin photo, Korean/English copy, and hides after date window", () => {
  for (const locale of ["ko", "en"]) {
    const load = appModuleLoader({ mocks: { "@/components/language-provider": { useLanguage: () => ({ locale }) } } });
    const { YearEndBanner } = load("src/components/year-end-banner.tsx");
    const render = (today, enabled) => renderToStaticMarkup(React.createElement(YearEndBanner, { today, enabled }));
    const html = render("2027-01-01", true);
    assert.match(html, /src="\/api\/year-end-photo"/);
    assert.match(html, /2026,/);
    assert.match(html, locale === "ko" ? /여기까지 주님의 은혜/ : /By the Lord/);
    assert.equal(render("2027-01-08", true), "");
    assert.equal(render("2027-01-01", false), "");
  }
});
