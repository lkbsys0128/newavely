import { setImmediate } from "node:timers/promises";
import { appModuleLoader } from "./load-app-module.mjs";

// Drive actual client effects with a synthetic clock and no network.
export function simulateReads(t, respond = async () => ({ preference: "on", version: 1, items: [] })) {
  t.mock.timers.enable({ apis: ["Date", "setInterval", "setTimeout"], now: 1_000_000 });
  const window = Object.assign(new EventTarget(), { setInterval, clearInterval, setTimeout, clearTimeout });
  const document = Object.assign(new EventTarget(), { hidden: false, visibilityState: "visible" });
  const navigator = { onLine: true };
  const calls = [], updates = [], effects = [];
  const actor = { account: "account", member: "member" };
  const load = appModuleLoader({
    globals: {
      window, document, navigator, AbortController, setTimeout, clearTimeout,
      async fetch(url, init) {
        calls.push({ url, ...init, time: Date.now() });
        const data = await respond(init, calls.length);
        return { ok: true, json: async () => data };
      },
    },
    mocks: {
      react: {
        createContext: () => ({}),
        useState: value => [value, next => updates.push(typeof next === "function" ? next(value) : next)],
        useEffect: effect => effects.push(effect),
      },
      "react/jsx-runtime": { jsx: () => null },
      "../language-provider": { useLanguage: () => ({}) },
      "../google-sign-in": {}, "../wave-line": {}, "next/navigation": {}, "next/link": {}, "lucide-react": {},
    },
  });
  function mount(render) {
    render();
    return effects.pop()();
  }
  return {
    calls, updates, actor,
    season: () => mount(() => load("src/components/seasonal-setting-provider.tsx").SeasonalSettingProvider({
      initial: { preference: "on", version: 2, ready: true },
    })),
    badge: () => mount(() => load("src/components/member-space/navigation.tsx").OpenCheckIns({ actor })),
    privateRead: (op, poll, delay = 0, who = actor) => mount(() =>
      load("src/components/member-space/common.tsx").usePrivate(who, op, {}, poll, delay)),
    hide(hidden) {
      Object.assign(document, { hidden, visibilityState: hidden ? "hidden" : "visible" });
      document.dispatchEvent(new Event("visibilitychange"));
    },
    online(onLine) {
      navigator.onLine = onLine;
      window.dispatchEvent(new Event(onLine ? "online" : "offline"));
    },
    async advance(ms) {
      t.mock.timers.tick(0);
      await setImmediate();
      while (ms > 0) {
        const step = Math.min(ms, 1000);
        t.mock.timers.tick(step);
        await setImmediate();
        ms -= step;
      }
    },
  };
}
