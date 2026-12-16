import type { AnnouncementImport } from "./bulletin-announcements";
import type { Step, Week } from "./weekly-worship";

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
};

export function firstSunday(day: string) { return Number(day.slice(-2)) <= 7; }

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

export function archiveMatches(file: string, kind:"sermon"|"ads") {
  const name=file.normalize();
  if (!/\.(zip|7z|rar)$/i.test(name)) return false;
  return (kind==="sermon" ? /설교|말씀|sermon/i : /광고|announcement/i).test(name);
}

export function scriptRows(sections: AnnouncementImport["sections"]): Notice[] {
  return sections.flatMap(section => {
    const name = section.name.normalize().replace(/\s/g,"").replace(/^에배/, "예배");
    const phase: Notice["phase"] = /^(예배시작|예배전)광고/.test(name) ? "start" : name.startsWith("예배후광고") ? "end" : "other";
    return section.rows.map(({ title,body }) => ({ phase, title, body }));
  });
}

export function draftScript(day: string, rows: Notice[], locale: "ko" | "en") {
  const ko = locale === "ko";
  const start = rows.filter(r => r.phase === "start");
  if (!start.length) return "";
  const end = firstSunday(day) ? rows.filter(r => r.phase === "end") : [];
  const items = (list: Notice[]) => list.map(({title,body},i) =>
    (i+1)+". "+title+(body.trim() ? "\n"+body.trim() : "")).join("\n\n");
  return [
    [ko ? "[예배 시작광고]" : "[Opening announcements]",
      ko ? "뉴웨이브 주일예배에 오신 여러분을 환영합니다. 함께 나눌 소식입니다." : "Welcome to Newave Sunday worship. Here are our announcements.",
      items(start)].join("\n\n"),
    end.length ? [ko ? "[예배 후 광고]" : "[Closing announcements]",
      ko ? "예배를 마치며 몇 가지 소식을 더 전해드립니다." : "Before we go, a few more announcements.",
      items(end)].join("\n\n") : "",
  ].filter(Boolean).join("\n\n");
}


export function needsReview(week: Week, key: Step) {
  const task = week.tasks[key];
  if (!task || task.state !== "done") return false;
  if (task.basis !== week.basis?.[key]) return true;
  if (key==="ads" && week.materials?.sheetError) return true;
  return usesAds(key) && Boolean(week.materials?.digest) && !adsConfirmed(week);
}

export function usesAds(key: Step) {
  return key === "adSlides" || key === "bulletin" || key === "script";
}

export function adsConfirmed(week: Week) {
  const ads=week.tasks.ads;
  return Boolean(week.materials?.digest && !week.materials.sheetError &&
    ads?.state === "done" && ads.basis === week.materials.digest);
}

export function materialLabel(week: Week, key: Step) {
  const m=week.materials;
  if (key === "sermon") return week.sermon==="ready" ? "wwReady" : week.sermon ? "wwDraft" : "wwMissing";
  if (key === "bulletin") return week.bulletin==="published" ? "wwPublished" : week.bulletin ? "wwDraft" : "wwMissing";
  if (key === "script") return firstSunday(week.day) ? "wwBoth" : "wwOpening";
  if (!m) return "wwUnchecked";
  if (key === "music") return m.docsError ? "wwUnavailable" : m.tab ? "wwTab" : "wwMissing";
  if (key === "ads") return m.sheetError ? "wwUnavailable" : adsConfirmed(week) ? "wwApproved" : "wwSheet";
  return m.driveError ? "wwUnavailable" : (key==="sermonSlides" ? m.sermonZip : m.adsZip) ? "wwZip" : "wwMissing";
}
