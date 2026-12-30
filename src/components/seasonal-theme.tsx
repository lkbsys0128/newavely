"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/components/language-provider";
import { Globe, Sparkles } from "lucide-react";
import { isSeasonalThemeExcluded, parsePersonalSeasonalPreference, parseSeasonalPreference, readNewYearPreview, resolveSeasonalScene, resolveSeasonalTheme } from "@/lib/seasonal-theme";
import { useSeasonalSetting } from "@/components/seasonal-setting-provider";
import { saveSeasonalSetting } from "@/app/seasonal-actions";
import type { MessageKey } from "@/lib/i18n";
import type { SeasonalPreference } from "@/lib/seasonal-theme";

function useSeasonalControlValue(preference: SeasonalPreference) {
  const [automatic, setAutomatic] = useState<"on" | "off">("off");
  useEffect(() => {
    if (preference !== "auto") return;
    const sync = () => setAutomatic(resolveSeasonalTheme(new Date(), "auto") === "none" ? "off" : "on");
    sync();
    const timer = window.setInterval(sync, 60_000);
    return () => window.clearInterval(timer);
  }, [preference]);
  return preference === "auto" ? automatic : preference;
}

export function SeasonalTheme({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  const excluded = isSeasonalThemeExcluded(pathname);
  const { preference, personalReady } = useSeasonalSetting();
  const [enabled, setEnabled] = useState(false);
  const [paused, setPaused] = useState(false);
  const preview = process.env.NODE_ENV === "development" && pathname === "/design-preview/seasonal";
  const intensity = preview || (!signedIn && pathname === "/") ? "full" : "quiet";

  useEffect(() => {
    // Keep the bootstrap choice until the provider has read browser preferences.
    if (!personalReady) return;
    function sync() {
      const scene = resolveSeasonalScene(new Date(), excluded ? "off" : preference, readNewYearPreview());
      const { dataset } = document.documentElement;
      if (dataset.seattleDate !== scene.seattleDate) dataset.seattleDate = scene.seattleDate;
      if (dataset.season !== scene.season) dataset.season = scene.season;
      if (dataset.newYear !== scene.newYear) dataset.newYear = scene.newYear;
      if (dataset.holidayScheme !== scene.holidayScheme) dataset.holidayScheme = scene.holidayScheme;
      setEnabled(scene.season === "christmas");
      setPaused(document.hidden);
    }
    // Align with the Seattle minute boundary even when the app opened mid-minute.
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      sync();
      if (!document.hidden) timer = window.setTimeout(refresh, 60_000 - Date.now() % 60_000);
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, [preference, excluded, personalReady, pathname]);

  if (!personalReady || !enabled || excluded) return null;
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
  </div>
  <div className="christmas-scene christmas-foreground" data-intensity={intensity} data-paused={paused} aria-hidden="true">
    <div className="christmas-mountains" />
    <div className="christmas-village">
      <div className="christmas-ferry" />
    </div>
    <div className="christmas-ground" />
    <div className="christmas-trees christmas-trees-left" />
    <div className="christmas-trees christmas-trees-right" />
    {asset("star", "christmas-star", 32, 40)}
    {asset("snowman", "christmas-snowman", 64, 64)}
    {asset("nativity", "christmas-nativity", 96, 80)}
    {asset("lantern", "christmas-lantern", 16, 24)}
  </div>
    <div className="christmas-snow" data-intensity={intensity} data-paused={paused} aria-hidden="true">{Array.from({ length: 24 }, (_, index) => <i key={index} style={{
      "--snow-x": `${(index * 37 + 9) % 100}%`, "--snow-size": `${index % 3 === 0 ? 4 : 2}px`,
      "--snow-seconds": 20 + index % 15, "--snow-delay": `${-(index * 7 % 35)}s`,
      "--snow-drift": `${index % 2 ? 24 : -24}px`,
    } as CSSProperties} />)}</div>
  </>;
}

export function SeasonalThemeControl({ compact = false }: { compact?: boolean }) {
  const { t, locale } = useLanguage();
  const { setting, update } = useSeasonalSetting();
  const preference = setting.preference;
  const controlValue = useSeasonalControlValue(preference);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const selectedLabel = t(controlValue === "on" ? "seasonalOn" : "seasonalOff");
  const description = `${t("seasonalGlobal")}: ${selectedLabel}`;
  return <div className="seasonal-setting-control" lang={locale}><label className={compact ? "nav-tool nav-tool-seasonal" : "seasonal-theme-control"}
    title={compact ? description : undefined} data-tooltip={compact ? description : undefined}>
    {compact ? <Globe size={18} aria-hidden="true" /> : <span>{t("seasonal")}</span>}
    <select aria-label={t("seasonalGlobal")} disabled={saving || !setting.ready} aria-busy={saving} value={controlValue} onChange={async event => {
    const next = parseSeasonalPreference(event.target.value);
    setSaving(true);
    setError(null);
    try {
      const result = await saveSeasonalSetting(next, setting.version);
      if (result.setting) update(result.setting);
      else setError(result.error ?? "seasonalSaveError");
    } catch { setError("seasonalSaveError"); }
    finally { setSaving(false); }
  }}><option value="on">{t("seasonalOn")}</option><option value="off">{t("seasonalOff")}</option></select></label>
    {(error || !setting.ready) && <span className="seasonal-setting-error" role="alert">{t(error ?? "seasonalUnavailable")}</span>}
  </div>;
}

export function PersonalSeasonalControl({ compact = false }: { compact?: boolean }) {
  const { t, locale } = useLanguage();
  const { preference, updatePersonal } = useSeasonalSetting();
  const controlValue = useSeasonalControlValue(preference);
  const excluded = isSeasonalThemeExcluded(usePathname());
  const description = t(excluded ? "seasonalReaderDisabled" : "seasonalPersonal");
  return <label className={compact ? "nav-tool nav-tool-seasonal" : "seasonal-theme-control"} lang={locale} title={description} data-tooltip={description}
    data-enabled={!excluded && controlValue === "on"}>
    <Sparkles size={18} aria-hidden="true" />
    <select aria-label={t("seasonalPersonal")} disabled={excluded} value={excluded ? "off" : controlValue} onChange={event => updatePersonal(parsePersonalSeasonalPreference(event.target.value))}>
      <option value="on">{t("seasonalOn")}</option>
      <option value="off">{t("seasonalOff")}</option>
    </select>
  </label>;
}
