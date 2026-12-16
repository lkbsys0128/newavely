import { createPrayerModuleLoader } from "../../test/helpers/load-prayer-module.mjs";

// Use the app readers, but no Supabase, secret output, document contents or writes.
const { GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY, ROLE_LAB_ENABLED, ROLE_LAB_ALLOW_EXTERNAL_EFFECTS } = process.env;
const load = createPrayerModuleLoader({
  mocks: { "server-only": {} },
  env: { GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY, ROLE_LAB_ENABLED, ROLE_LAB_ALLOW_EXTERNAL_EFFECTS },
});
const { isSunday } = load("src/lib/weekly-worship.ts");
const { upcomingSunday } = load("src/lib/sermons.ts");
const { seattleDate } = load("src/lib/prayer-meetings.ts");
const { checkWorshipSources } = load("src/lib/worship-sources.ts");
const day = upcomingSunday(seattleDate());
if (process.env.VERCEL_ENV === "production" || ROLE_LAB_ENABLED === "true") {
  console.error("Worship source check is disabled for production and role lab.");
  process.exitCode = 1;
} else if (!GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() || !GOOGLE_PRIVATE_KEY?.trim()) {
  console.error("Missing Google service account configuration. No requests made.");
  process.exitCode = 1;
} else if (!isSunday(day)) {
  console.error("Invalid worship date.");
  process.exitCode = 1;
} else {
  const m = await checkWorshipSources(day);
  console.log(JSON.stringify({
    day,
    docs: m.docsError ? "unavailable" : m.tab ? "matched" : "no_matching_tab",
    drive: m.driveError ? "unavailable" : m.folder ? "matched" : "no_matching_folder",
    sermonArchive: Boolean(m.sermonZip), announcementArchive: Boolean(m.adsZip),
    sheet: m.sheetError ? m.sheetIssue ?? "unavailable" : "parsed",
  }));
  if (m.docsError || m.driveError || m.sheetError) process.exitCode = 1;
}
