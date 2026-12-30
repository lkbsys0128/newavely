import test from "node:test";
import assert from "node:assert/strict";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

function fixture() {
  const document = Object.assign(new EventTarget(), { hidden: false, documentElement: { dataset: {} } });
  const window = new EventTarget();
  const navigator = { onLine: true };
  let calls = 0, cleanup;
  const ref = { current: null };
  const load = appModuleLoader({ globals: { document, window, navigator }, mocks: {
    react: { useEffect: effect => { cleanup?.(); cleanup = effect(); }, useRef: () => ref },
    "next/navigation": { useRouter: () => ({ refresh: () => calls++ }) },
  } });
  const { useHomeDayRefresh } = load("src/components/use-home-day-refresh.ts");
  return { document, navigator, window, count: () => calls, unmount: () => cleanup?.(),
    useSnapshot(server, today) {
      document.documentElement.dataset.seattleDate = today;
      useHomeDayRefresh(server, today);
    } };
}

test("member home refreshes server data once per Seattle rollover, including New Year", () => {
  const f = fixture();
  f.useSnapshot("2026-12-31", "2026-12-31");
  assert.equal(f.count(), 0);
  f.useSnapshot("2026-12-31", "2027-01-01");
  f.useSnapshot("2026-12-31", "2027-01-01");
  f.document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(f.count(), 1);
  f.useSnapshot("2027-01-01", "2027-01-01");
  f.useSnapshot("2027-01-01", "2027-01-02");
  assert.equal(f.count(), 2);
});

test("hidden and offline tabs wait for the latest day, and release listeners on navigation", () => {
  const f = fixture();
  f.document.hidden = true;
  f.useSnapshot("2026-12-30", "2026-12-31");
  f.document.documentElement.dataset.seattleDate = "2027-01-01";
  f.document.hidden = false;
  f.document.dispatchEvent(new Event("visibilitychange"));
  f.navigator.onLine = false;
  f.useSnapshot("2026-12-30", "2027-01-01");
  assert.equal(f.count(), 0);
  f.navigator.onLine = true;
  f.window.dispatchEvent(new Event("online"));
  assert.equal(f.count(), 1);
  f.document.hidden = true;
  f.useSnapshot("2027-01-01", "2027-01-02");
  f.unmount();
  f.document.hidden = false;
  f.document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(f.count(), 1);
});
