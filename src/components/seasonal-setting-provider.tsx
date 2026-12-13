"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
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
  useEffect(() => {
    let disposed = false;
    let controller: AbortController | null = null;
    async function refresh() {
      if (document.hidden || controller) return;
      controller = new AbortController();
      const timeout = window.setTimeout(() => controller?.abort(), 10_000);
      try {
        const response = await fetch("/api/seasonal-setting", { cache: "no-store", signal: controller.signal });
        if (!response.ok) return;
        const next = parseSeasonalSetting(await response.json());
        if (!disposed && next) setSetting(current => next.version >= current.version ? next : current);
      } catch { /* Keep the last confirmed setting during a temporary outage. */ }
      finally { window.clearTimeout(timeout); controller = null; }
    }
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return <SeasonalSettingContext.Provider value={{ setting, update, personal, personalReady, preference: personal ?? setting.preference, updatePersonal }}>{children}</SeasonalSettingContext.Provider>;
}

export function useSeasonalSetting() { return useContext(SeasonalSettingContext); }
