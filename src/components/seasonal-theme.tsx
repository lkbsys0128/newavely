"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/components/language-provider";
import { Sparkles } from "lucide-react";
import { parseSeasonalPreference, resolveSeasonalTheme, seasonalConfig } from "@/lib/seasonal-theme";

export function SeasonalTheme({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  const [enabled, setEnabled] = useState(false);
  const [paused, setPaused] = useState(false);
  const preview = process.env.NODE_ENV === "development" && pathname === "/design-preview/seasonal";
  const intensity = preview || (!signedIn && pathname === "/") ? "full" : "quiet";

  useEffect(() => {
    let preference = parseSeasonalPreference(null);
    try { preference = parseSeasonalPreference(localStorage.getItem(seasonalConfig.storageKey)); } catch {}
    function sync() {
      const season = resolveSeasonalTheme(new Date(), preference);
      document.documentElement.dataset.season = season;
      setEnabled(season === "christmas");
      setPaused(document.hidden);
    }
    function change(event: Event) {
      if (event instanceof CustomEvent) preference = parseSeasonalPreference(event.detail);
      else try { preference = parseSeasonalPreference(localStorage.getItem(seasonalConfig.storageKey)); } catch {}
      sync();
    }
    sync();
    window.addEventListener("storage", change);
    window.addEventListener("seasonal-theme-change", change);
    document.addEventListener("visibilitychange", sync);
    // Recheck the LA month while a page remains open across midnight.
    const timer = window.setInterval(sync, 60_000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("storage", change);
      window.removeEventListener("seasonal-theme-change", change);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  if (!enabled) return null;
  return <ChristmasScene intensity={intensity} paused={paused} />;
}

export function ChristmasScene({ intensity = "full", paused = false }: { intensity?: "full" | "quiet"; paused?: boolean }) {
  const asset = (name: string, className: string, width: number, height: number) => (
    // Native SVG images retain their integer pixel grid and need no image optimizer.
    // eslint-disable-next-line @next/next/no-img-element
    <img className={className} src={`/seasonal/christmas/${name}.svg`} alt="" width={width} height={height} draggable={false} />
  );
  return <><div className="christmas-scene" data-intensity={intensity} data-paused={paused} aria-hidden="true">
    <div className="christmas-sky" />
    <div className="christmas-mountains" />
    {asset("village", "christmas-village", 240, 64)}
    <div className="christmas-ground" />
    <div className="christmas-trees christmas-trees-left">{asset("trees", "christmas-sprite", 80, 96)}{asset("tree-lights", "christmas-tree-lights", 80, 96)}</div>
    <div className="christmas-trees christmas-trees-right">{asset("trees", "christmas-sprite", 80, 96)}{asset("tree-lights", "christmas-tree-lights", 80, 96)}</div>
    {asset("star", "christmas-star", 32, 40)}
  </div>
  <div className="christmas-scene christmas-foreground" data-intensity={intensity} data-paused={paused} aria-hidden="true">
    {asset("snowman", "christmas-snowman", 64, 64)}
    {asset("nativity", "christmas-nativity", 96, 80)}
    {asset("lantern", "christmas-lantern", 16, 24)}
  </div>
    <div className="christmas-snow" data-intensity={intensity} data-paused={paused} aria-hidden="true">{Array.from({ length: 24 }, (_, index) => <i key={index} style={{
      "--snow-x": `${(index * 37 + 9) % 100}%`, "--snow-size": `${index % 3 === 0 ? 4 : 2}px`,
      "--snow-duration": `${20 + index % 15}s`, "--snow-delay": `${-(index * 7 % 35)}s`,
      "--snow-drift": `${index % 2 ? 24 : -24}px`,
    } as CSSProperties} />)}</div>
  </>;
}

export function SeasonalThemeControl({ compact = false }: { compact?: boolean }) {
  const { t, locale } = useLanguage();
  const [preference, setPreference] = useState("auto");
  useEffect(() => {
    function sync() {
      try { setPreference(parseSeasonalPreference(localStorage.getItem(seasonalConfig.storageKey))); } catch {}
    }
    sync();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  const selectedLabel = t(preference === "on" ? "seasonalOn" : preference === "off" ? "seasonalOff" : "seasonalAuto");
  const description = `${t("seasonal")}: ${selectedLabel}`;
  return <label lang={locale} className={compact ? "nav-tool nav-tool-seasonal" : "seasonal-theme-control"}
    title={compact ? description : undefined} data-tooltip={compact ? description : undefined}>
    {compact ? <><Sparkles size={18} aria-hidden="true" /><span className="nav-tool-status" data-enabled={preference !== "off"} aria-hidden="true" /></> : <span>{t("seasonal")}</span>}
    <select aria-label={t("seasonal")} value={preference} onChange={event => {
    const next = parseSeasonalPreference(event.target.value);
    setPreference(next);
    try { localStorage.setItem(seasonalConfig.storageKey, next); } catch {}
    document.documentElement.dataset.season = resolveSeasonalTheme(new Date(), next);
    window.dispatchEvent(new CustomEvent("seasonal-theme-change", { detail: next }));
  }}><option value="auto">{t("seasonalAuto")}</option><option value="on">{t("seasonalOn")}</option><option value="off">{t("seasonalOff")}</option></select></label>;
}
