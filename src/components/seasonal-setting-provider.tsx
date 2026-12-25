"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { startVisibleRead } from "@/lib/visible-read";
import { defaultSeasonalSetting, parseSeasonalSetting, type SeasonalSetting } from "@/lib/seasonal-setting";
import { parsePersonalSeasonalPreference, seasonalPersonalStorageKey, type SeasonalPreference } from "@/lib/seasonal-theme";

const SeasonalSettingContext = createContext<{ setting: SeasonalSetting; update: (next: SeasonalSetting) => void; personal: "on" | "off" | null; personalReady: boolean; preference: SeasonalPreference; updatePersonal: (next: "on" | "off" | null) => void }>({
  setting: defaultSeasonalSetting,
  update: () => {},
  personal: null,
  personalReady: false,
  preference: defaultSeasonalSetting.preference,
  updatePersonal: () => {},
});

export function SeasonalSettingProvider({ initial, children }: { initial: SeasonalSetting; children: ReactNode }) {
  const [setting, setSetting] = useState(initial);
  const [personal, setPersonal] = useState<"on" | "off" | null>(null);
  const [personalReady, setPersonalReady] = useState(false);
  function updatePersonal(next: "on" | "off" | null) {
    setPersonal(next);
    try {
      if (next) window.localStorage.setItem(seasonalPersonalStorageKey, next);
      else window.localStorage.removeItem(seasonalPersonalStorageKey);
    } catch { /* The choice still works for this page when storage is unavailable. */ }
  }
  useEffect(() => {
    function sync() {
      try { setPersonal(parsePersonalSeasonalPreference(window.localStorage.getItem(seasonalPersonalStorageKey))); } catch {}
      finally { setPersonalReady(true); }
    }
    function onStorage(event: StorageEvent) {
      if (event.key === seasonalPersonalStorageKey || event.key === null) sync();
    }
    sync();
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  if (initial.ready && initial.version > setting.version) setSetting(initial);
  function update(next: SeasonalSetting) {
    setSetting(current => next.ready && next.version >= current.version ? next : current);
  }
  useEffect(() => startVisibleRead({
    delay: initial.ready ? 300_000 : 10_000,
    interval: 300_000,
    timeout: 10_000,
    async read(signal) {
      // This endpoint only serves the global, anonymous setting.
      const response = await fetch("/api/seasonal-setting", { cache: "no-store", credentials: "omit", signal });
      const next = response.ok && parseSeasonalSetting(await response.json());
      if (!next) throw new Error("Seasonal setting unavailable");
      return next;
    },
    receive: next => setSetting(current => next.version >= current.version ? next : current),
  }), [initial.ready]);
  return <SeasonalSettingContext.Provider value={{ setting, update, personal, personalReady, preference: personal ?? setting.preference, updatePersonal }}>{children}</SeasonalSettingContext.Provider>;
}

export function useSeasonalSetting() { return useContext(SeasonalSettingContext); }
