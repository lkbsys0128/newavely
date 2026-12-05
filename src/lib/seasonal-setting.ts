import { type SeasonalPreference } from "./seasonal-theme";

export type SeasonalSetting = { preference: SeasonalPreference; version: number; ready: boolean };
export const defaultSeasonalSetting: SeasonalSetting = { preference: "auto", version: 0, ready: false };

export function parseSeasonalSetting(value: unknown): SeasonalSetting | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string, unknown>;
  if (!["auto", "on", "off"].includes(String(data.preference)) ||
      !Number.isSafeInteger(data.version) || Number(data.version) < 1) return null;
  return { preference: data.preference as SeasonalPreference, version: Number(data.version), ready: true };
}
