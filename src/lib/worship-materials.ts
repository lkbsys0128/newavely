import type { AnnouncementImport } from "./bulletin-announcements";
import type { Step, Week } from "./weekly-worship";
import { isNativeWorshipMusic } from "./worship-music";
import { hostFields } from "./worship-mc";

export type Notice = { phase: "start" | "end" | "other"; title: string; body: string };
export type Materials = {
  tab?: string;
  folder?: string;
  sermonZip?: string;
  adsZip?: string;
  digest?: string;
  count?: number;
  docsError?: boolean;
  driveError?: boolean;
  sheetError?: boolean;
  sheetPending?: boolean;
  managedAds?: boolean;
  sheetId?: number;
  sheetIssue?: "wrong_week" | "ambiguous_link" | "no_opening" | "layout";
};

export function sheetErrorLabel(issue?:Materials["sheetIssue"]) {
  switch (issue) {
    case "wrong_week": return "wwWrongWeek";
    case "ambiguous_link": return "wwSheetLink";
    case "no_opening": return "wwNoOpening";
    case "layout": return "wwSheetFormat";
    default: return "wwUnavailable";
  }
}

export function firstSunday(day: string) { return hostFields(day).closing; }

export function matchesSunday(title: string, day: string) {
  const [year, month, date] = day.split("-");
  const m = "0?" + Number(month), d = "0?" + Number(date);
  const sep = "[ ./_-]+";
  const label = title.normalize().trim().replace(/^주일\s*/, "").replace(/[년월]/g,"/");
  const yearAtEnd = new RegExp("^"+m+sep+d+"(?:\\s*[./_-]\\s*(\\d{4}|\\d{2})|\\s+(\\d{4}))(?=$|[^0-9])").exec(label);
  if (yearAtEnd) {
    const statedYear = yearAtEnd[1] ?? yearAtEnd[2];
    return statedYear === year || statedYear === year.slice(2);
  }
  const pattern = "(?:(?:"+year+"|"+year.slice(2)+")"+sep+")?"+m+sep+d+"|(?:"+year+"|"+year.slice(2)+")?"+month+date+"|"+month+date+year;
  return new RegExp("^(?:"+pattern+")(?=$|[^0-9])").test(label);
}

// Only strip known labels before a service date. Never scan arbitrary titles for
// a date: archive names and references to other services are not candidates.
export function matchesWorshipTitle(title: string, day: string) {
  const label = title.normalize("NFKC").trim()
    .replace(/^(?:[\s[\]()._·-]|뉴웨이브|newave|주일|예배|찬양|슬라이드|ppt|sunday|worship)+/i, "");
  return matchesSunday(label, day);
}

export function isSlideArchive(file:string) {
  return /\.(zip|7z|rar)$/i.test(file.normalize("NFKC").trim());
}

export function archiveMatches(file: string, kind:"sermon"|"ads") {
  const name=file.normalize("NFKC").trim();
  if (!isSlideArchive(name)) return false;
  return (kind==="sermon" ? /설\s*교|말\s*씀|sermon/i : /광\s*고|announcement/i).test(name);
}

export function scriptRows(sections: AnnouncementImport["sections"]): Notice[] {
  return sections.flatMap(section => {
    const name = section.name.normalize().replace(/\s/g,"").replace(/^에배/, "예배");
    const phase: Notice["phase"] = /^(예배시작|예배전)광고/.test(name) ? "start" : name.startsWith("예배후광고") ? "end" : "other";
    return section.rows.map(({ title,body,url }) => ({ phase, title, body:
      url && !body.includes(url) ? body+"\n[안내 링크: "+url+"]" : body }));
  });
}

export function needsReview(week: Week, key: Step) {
  const task = week.tasks[key];
  if (!task || task.state !== "done") return false;
  if (key === "sermon" && week.sermon === "ready") return false;
  if (key === "music" && isNativeWorshipMusic(task)) return false;
  if (task.basis !== week.basis?.[key]) return true;
  if (key==="ads" && week.materials?.sheetError) return true;
  return usesAds(key) && Boolean(week.materials?.digest) && !adsConfirmed(week);
}

export function usesAds(key: Step) {
  return key === "adSlides" || key === "bulletin" || key === "script";
}

export function canDraftFromSheet(week: Week) {
  const m=week.materials;
  return Boolean(week.editor && week.canImport && m?.digest && !m.sheetError && !m.sheetPending && week.basis?.script);
}

export function adsConfirmed(week: Week) {
  if (typeof week.advertisementsConfirmed === "boolean") return week.advertisementsConfirmed;
  const ads=week.tasks.ads;
  return Boolean(week.materials?.digest && !week.materials.sheetError &&
    ads?.state === "done" && ads.basis === week.materials.digest);
}

export function materialLabel(week: Week, key: Step) {
  const m=week.materials;
  if (key === "sermon") return week.sermon==="ready" ? "wwReady" : week.sermon ? "wwDraft" : "wwMissing";
  if (key === "bulletin") return week.bulletin==="published" ? "wwPublished" : week.bulletin ? "wwDraft" : "wwMissing";
  if (key === "script") return firstSunday(week.day) ? "wwBoth" : "wwOpening";
  if (key === "music" && isNativeWorshipMusic(week.tasks.music)) return "worshipMusicTitle";
  if (!m) return "wwUnchecked";
  if (key === "ads" && m.managedAds) return adsConfirmed(week) ? "wwApproved" : "adsPending";
  if (key === "ads" && m.sheetPending) return "wwAdsLater";
  if (key === "music") return m.docsError ? "wwUnavailable" : m.tab ? "wwTab" : "wwMissing";
  if (key === "ads") return m.sheetError ? "wwRetrySheet" : adsConfirmed(week) ? "wwApproved" : "wwSheet";
  return m.driveError ? "wwUnavailable" : (key==="sermonSlides" ? m.sermonZip : m.adsZip) ? "wwZip" : "wwMissing";
}

// A managed draft has no approved digest. The materials revision advances on
// every announcement save, including edits between two unapproved drafts.
export function scriptSource(week: Week) {
  const basis = week.basis?.script;
  if (!basis || adsConfirmed(week)) return basis;
  return `draft:${week.sourceRevision ?? 0}:${basis}`;
}

// Independent of sermon versions so greeting-only edits can verify the ads
// without asking the user to regenerate or paraphrase any announcement.
export function scriptAdsSource(week: Week) {
  const digest=week.materials?.digest;
  if (adsConfirmed(week)) return digest ? "approved:"+digest : undefined;
  return "draft:"+(week.sourceRevision ?? 0)+":"+(week.materials?.managedAds ? "managed" : digest ?? "");
}

export function canPrepareScript(week: Week) {
  if (!week.editor || !week.basis?.script || week.materials?.sheetPending) return false;
  if (week.materials?.managedAds && !adsConfirmed(week)) return (week.sourceRevision ?? 0) > 0;
  return canDraftFromSheet(week);
}
