const tabs = new Map([
  ["예배 순서", "#worship"],
  ["광고", "#news"],
  ["말씀노트", "#sharing"],
  ["캘린더", "#calendar"],
  ["섬기는 사람들", "#info"],
]);

export function bulletinTabFromHash(hash: string) {
  if (hash === "#notes" || hash === "#apply") return "말씀노트";
  if (hash === "#songs") return "예배 순서";
  if (hash.startsWith("#news?")) return "광고";
  for (const [title, fragment] of tabs) if (fragment === hash) return title;
  return "";
}

export function bulletinTabHash(title: string, currentHash: string) {
  // The notes dialog owns its history entry. Keep unrelated editor anchors intact.
  if (currentHash === "#notes" || (currentHash && !bulletinTabFromHash(currentHash))) return;
  return tabs.get(title);
}

// Keep the target in the fragment. A link never requests an editor's history
// or changes which bulletin the server is allowed to return.
type NewsTarget = { id: string; title: string };
export function announcementHash(day: string, row: NewsTarget) {
  const params = new URLSearchParams({ day, id: row.id });
  // Imported IDs refer to sheet positions, which may be reused after a reorder.
  if (row.id.startsWith("sheet-")) params.set("title", row.title);
  return "#news?" + params;
}

export function linkedAnnouncement(hash: string, day: string, rows: NewsTarget[]) {
  if (!hash.startsWith("#news?")) return;
  const params = new URLSearchParams(hash.slice(6));
  if (params.get("day") !== day || !params.get("id")) return;
  const found = rows.filter(row => row.id === params.get("id"));
  if (found.length !== 1) return;
  const row = found[0];
  if (row.id.startsWith("sheet-") && row.title !== params.get("title")) return;
  return row.id;
}
