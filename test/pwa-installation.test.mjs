import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const manifest = JSON.parse(read("src/app/manifest.webmanifest").toString());
const appleIcon = { src: "/pwa/newavely-v2-apple-180.png", sizes: "180x180", type: "image/png" };

test("install metadata uses the current origin and launches the existing home", () => {
  assert.equal(manifest.id, "/");
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.background_color, "#faf9f6");
  assert.equal(manifest.theme_color, manifest.background_color);
  assert.equal(manifest.prefer_related_applications, false);
  assert.deepEqual(manifest.related_applications, [
    { platform: "webapp", url: "/manifest.webmanifest", id: "https://newavely.com/" },
  ]);
  assert.equal(manifest.name, "Newavely");
  assert.equal(manifest.short_name, "Newavely");
  assert.deepEqual(manifest.icons.map(({ src, sizes, purpose }) => [src, sizes, purpose]), [
    ["/pwa/newavely-v2-192.png", "192x192", "any"],
    ["/pwa/newavely-v2-512.png", "512x512", "any"],
    ["/pwa/newavely-v2-maskable-512.png", "512x512", "maskable"],
  ]);
});

test("each install icon exists as a correctly sized opaque PNG", () => {
  for (const icon of [...manifest.icons, appleIcon]) {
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
  assert.match(layout, /\n  title: "Newavely",/);
  assert.match(layout, /applicationName: "Newavely"/);
  assert.ok(layout.includes(`apple: { url: "${appleIcon.src}", sizes: "${appleIcon.sizes}", type: "${appleIcon.type}" }`));
  assert.match(layout, /appleWebApp: \{ capable: true, title: "Newavely"/);
  assert.match(layout, /viewportFit: "cover"/);
  assert.doesNotMatch(layout, /maximumScale|userScalable|serviceWorker\.register/);
  assert.match(layout, /getRenderNavigation\(\)/);
});

test("manifest and PNGs skip only unauthenticated static metadata work; private paths still match", () => {
  const middleware = read("middleware.ts").toString();
  const matcherLiteral = middleware.match(/matcher:\s*\[\s*("[^"\n]+")/)[1];
  const matcher = new RegExp(`^${JSON.parse(matcherLiteral)}$`);
  for (const path of ["/manifest.webmanifest", ...manifest.icons.map(icon => icon.src), appleIcon.src]) {
    assert.equal(matcher.test(path), false, path);
  }
  for (const path of ["/attendance", "/space", "/members", "/api/member-notes", "/manifest.webmanifest/private", "/manifestXwebmanifest"]) {
    assert.equal(matcher.test(path), true, path);
  }
  assert.match(middleware, /return updateSession\(request\)/);
});

test("home screen installation guide shows the actual branded icon to both home audiences", () => {
  const navigation = read("src/components/member-space/navigation.tsx").toString();
  const home = read("src/components/community-home.tsx").toString();
  const styles = read("src/app/member-space.css").toString();
  const i18n = read("src/lib/i18n.ts").toString();
  assert.match(navigation, /<details className="home-screen-install-guide"/);
  assert.match(navigation, /src="\/pwa\/newavely-v2-192\.png"[^>]+unoptimized/);
  assert.match(navigation, /iPhone · Safari/);
  assert.match(navigation, /Android · Chrome/);
  const guest = navigation.split("export function GuestCover")[1];
  // The optional guide remains visible when eligible, but guest bulletin and login come first.
  assert.match(navigation, /watchInstallGuide\(setVisible\)/);
  assert.match(navigation, /if \(!visible\) return null/);
  assert.match(guest, /\{edition\}[\s\S]*?<Login viewer="guest" path="\/" \/>[\s\S]*?<HomeScreenInstallGuide \/>/);
  assert.equal(guest.match(/<HomeScreenInstallGuide \/>/g)?.length, 1);
  assert.match(home, /<\/Link>\s*<HomeScreenInstallGuide \/>\s*\{edition && announcements/);
  assert.match(styles, /@media \(display-mode: standalone\)[\s\S]*?\.home-screen-install-guide \{ display: none; \}/);
  for (const key of ["pwaIconAlt", "pwaInstallTitle", "pwaInstallSubtitle", "pwaIosShare", "pwaIosAdd", "pwaAndroidMenu", "pwaAndroidAdd", "pwaBrowserNote", "pwaAlreadyInstalled"]) {
    assert.equal(i18n.split(key + ":").length - 1, 2, key);
    assert.ok(navigation.includes('t("' + key + '")'), key);
  }
});

test("browser favicon has rounded transparent corners without replacing the install icons", () => {
  const layout = read("src/app/layout.tsx").toString();
  const favicon = read("public/pwa/favicon.svg").toString();
  assert.match(layout, /icon: \{ url: "\/pwa\/favicon\.svg", sizes: "any", type: "image\/svg\+xml" \}/);
  assert.match(favicon, /<rect width="192" height="192" rx="42"\/>/);
  assert.match(favicon, /clip-path="url\(#rounded\)"/);
  const embedded = favicon.match(/href="data:image\/png;base64,([A-Za-z0-9+/=]+)"/)[1];
  assert.deepEqual(Buffer.from(embedded, "base64"), read("public/pwa/icon-192.png"));
});

function installFixture({ standalone = false, ios = false, lookup, blocked = false } = {}) {
  const values = new Map();
  const media = Object.assign(new EventTarget(), { matches: standalone });
  const window = Object.assign(new EventTarget(), {
    matchMedia: query => query === "(display-mode: standalone)" ? media : { matches: false },
    localStorage: {
      getItem: key => values.get(key),
      setItem: (key, value) => values.set(key, value),
      removeItem: key => values.delete(key),
    },
  });
  if (blocked) Object.defineProperty(window, "localStorage", { get() { throw Error("blocked"); } });
  const api = appModuleLoader({globals: {window, navigator: {standalone: ios, getInstalledRelatedApps: lookup},
    location: {origin: "https://newavely.com"}}})("src/lib/pwa-install.ts");
  const stop = api.trackHomeInstall();
  const changes = [];
  const mount = () => api.watchInstallGuide(visible => changes.push(visible));
  return {window, values, changes, mount, stop, confirm: api.confirmHomeInstall};
}

const settled = () => new Promise(resolve => setImmediate(resolve));

test("install guide hides in app windows and for the matching installed web app only", async () => {
  for (const [options, visible] of [
    [{standalone:true}, false], [{ios:true}, false],
    [{lookup:async()=>[{platform:"webapp",url:"/manifest.webmanifest"}]}, false],
    [{lookup:async()=>[{platform:"webapp",id:"https://newavely.com/"}]}, false],
    [{lookup:async()=>[{platform:"play",id:"other"},{platform:"webapp",url:"https://elsewhere.example/manifest.webmanifest"}]}, true],
    [{lookup:async()=>[]}, true], [{lookup:async()=>{throw Error("unsupported");}}, true],
    [{}, true],
  ]) {
    const f = installFixture(options);
    const unmount = f.mount();
    await settled();
    assert.deepEqual(f.changes,[visible]);
    unmount();
    f.stop();
  }
});

test("install beats a late lookup, stays hidden on navigation and resets if installable again", async () => {
  let release;
  const pending = new Promise(resolve=>{release=resolve;});
  const f = installFixture({lookup:()=>pending});
  const unmount = f.mount();
  f.window.dispatchEvent(new Event("appinstalled"));
  release([]);
  await settled();
  assert.deepEqual(f.changes,[false]);
  unmount();
  const stop = f.mount();
  assert.equal(f.changes.at(-1),false);
  f.window.dispatchEvent(new Event("beforeinstallprompt"));
  await settled();
  assert.equal(f.changes.at(-1),true);
  assert.equal(f.values.size,0);
  stop();
  f.stop();
});

test("a manual confirmation hides the guide even with storage disabled and cleans up on leave", async () => {
  for (const blocked of [true,false]) {
    const f = installFixture({blocked});
    const unmount = f.mount();
    await settled();
    f.confirm();
    assert.deepEqual(f.changes,[true,false]);
    assert.equal(f.values.size,blocked ? 0 : 1);
    unmount();
    f.window.dispatchEvent(new Event("pageshow"));
    f.window.dispatchEvent(new Event("beforeinstallprompt"));
    await settled();
    assert.deepEqual(f.changes,[true,false]);
    f.stop();
  }
});
