"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { defaultSeasonalSetting, parseSeasonalSetting, type SeasonalSetting } from "@/lib/seasonal-setting";

const SeasonalSettingContext = createContext<{ setting: SeasonalSetting; update: (next: SeasonalSetting) => void }>({
  setting: defaultSeasonalSetting,
  update: () => {},
});

export function SeasonalSettingProvider({ initial, children }: { initial: SeasonalSetting; children: ReactNode }) {
  const [setting, setSetting] = useState(initial);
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
  return <SeasonalSettingContext.Provider value={{ setting, update }}>{children}</SeasonalSettingContext.Provider>;
}

export function useSeasonalSetting() { return useContext(SeasonalSettingContext); }
