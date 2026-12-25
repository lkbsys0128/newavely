export const textSizeCookie = "newavely-text-size";

export type TextSize = "small" | "default" | "large";

export function parseTextSize(value: string | undefined): TextSize {
  return value === "small" || value === "large" ? value : "default";
}
