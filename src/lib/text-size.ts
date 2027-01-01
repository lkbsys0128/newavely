export const textSizeCookie = "newavely-text-size";

export const textSizeOptions = ["small", "default", "large", "larger", "largest"] as const;
export type TextSize = typeof textSizeOptions[number];

export function parseTextSize(value: string | undefined): TextSize {
  return textSizeOptions.find(size => size === value) ?? "default";
}
