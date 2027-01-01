import type { AnnouncementRow } from "./announcements";

export function isBirthdayTitle(title: string, day: string) {
  const match = /^(?:(\d{1,2})월|이달의|이번달(?:의)?)?(?:뉴웨이브)?생일자?(?:축하)?$/.exec(
    title.normalize("NFKC").replace(/\s/g, ""),
  );
  return !!match && (!match[1] || Number(match[1]) === Number(day.slice(5, 7)));
}

export function withBirthdayNames(row: AnnouncementRow, day: string, names: readonly string[]): AnnouncementRow {
  const line = "생일자: " + names.join(", ");
  const title = row.title.trim() || Number(day.slice(5, 7)) + "월 생일 축하";
  // Replace the labelled list in place. Recognize older name-only ads only
  // when the entire body is a list, so other lines of copy survive a refresh.
  const roster = /^\s*(?:[-•·]\s*)?(?:생일\s*자(?:\s*명단)?|명단|이름|대상자)\s*[:：]/;
  const bare = /^[가-힣]{2,5}(?:\s*[,，·ㆍ•、]\s*[가-힣]{2,5})+$/;
  const body = row.body.trim();
  if (!body || bare.test(body) || /^[(（][가-힣]{2,5}(?:\s*[,，·ㆍ•、]\s*[가-힣]{2,5})*[)）]$/.test(body)) {
    return { ...row, title, body: line };
  }
  const lines = body.split(/\r?\n/);
  const first = lines.findIndex(value => roster.test(value));
  return {
    ...row, title,
    body: first < 0 ? body + "\n" + line : lines.flatMap((value, index) =>
      index === first ? [line] : roster.test(value) ? [] : [value]).join("\n"),
  };
}
