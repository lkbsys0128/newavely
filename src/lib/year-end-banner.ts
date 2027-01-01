// A short-lived greeting. The app's Seattle date refresh hides it without polling.
export function isYearEndBannerDate(today: string): boolean {
  return /^2027-01-0[1-7]$/.test(today);
}
