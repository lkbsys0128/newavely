import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const manifest = JSON.parse(read("src/app/manifest.webmanifest").toString());

test("install metadata uses the current origin and launches the existing home", () => {
  assert.equal(manifest.id, "/");
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.prefer_related_applications, false);
  assert.ok(manifest.name.includes("Newavely"));
  assert.equal(manifest.short_name, "뉴웨이블리");
  assert.deepEqual(manifest.icons.map(({ sizes, purpose }) => [sizes, purpose]), [
    ["192x192", "any"], ["512x512", "any"], ["512x512", "maskable"],
  ]);
});

test("each install icon exists as a correctly sized opaque PNG", () => {
  for (const icon of [...manifest.icons, { src: "/pwa/apple-touch-icon.png", sizes: "180x180", type: "image/png" }]) {
    assert.match(icon.src, /^\/pwa\/[a-z0-9-]+\.png$/);
    assert.equal(icon.type, "image/png");
    const png = read(`public${icon.src}`);
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.equal(png.subarray(12, 16).toString(), "IHDR");
    const [width, height] = icon.sizes.split("x").map(Number);
    assert.equal(png.readUInt32BE(16), width);
    assert.equal(png.readUInt32BE(20), height);
    assert.equal(png[25], 2, "RGB without transparency");
  }
});

test("root metadata supports iOS without changing viewport zoom or auth", () => {
  const layout = read("src/app/layout.tsx").toString();
  assert.match(layout, /apple: \{ url: "\/pwa\/apple-touch-icon\.png"/);
  assert.match(layout, /appleWebApp: \{ capable: true, title: "Newavely"/);
  assert.match(layout, /viewportFit: "cover"/);
  assert.doesNotMatch(layout, /maximumScale|userScalable|serviceWorker\.register/);
  assert.match(layout, /getRenderNavigation\(\)/);
});

test("manifest and PNGs skip only unauthenticated static metadata work; private paths still match", () => {
  const middleware = read("middleware.ts").toString();
  const matcherLiteral = middleware.match(/matcher:\s*\[\s*("[^"\n]+")/)[1];
  const matcher = new RegExp(`^${JSON.parse(matcherLiteral)}$`);
  for (const path of ["/manifest.webmanifest", "/pwa/icon-192.png", "/pwa/apple-touch-icon.png"]) {
    assert.equal(matcher.test(path), false, path);
  }
  for (const path of ["/attendance", "/space", "/members", "/api/member-notes", "/manifest.webmanifest/private", "/manifestXwebmanifest"]) {
    assert.equal(matcher.test(path), true, path);
  }
  assert.match(middleware, /return updateSession\(request\)/);
});
