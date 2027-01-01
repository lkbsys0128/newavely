// Only catalogue numbers cross the project and bulletin boundaries. A missing
// number denotes an older, theme-driven template, not a missing asset.
export function validArtId(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 100;
}
