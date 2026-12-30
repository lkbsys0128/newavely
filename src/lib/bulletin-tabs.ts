const tabs = new Map([
  ["예배 순서", "#worship"],
  ["광고", "#news"],
  ["말씀노트", "#sharing"],
  ["캘린더", "#calendar"],
  ["섬기는 사람들", "#info"],
]);

export function bulletinTabFromHash(hash: string) {
  if (hash === "#notes") return "말씀노트";
  for (const [title, fragment] of tabs) if (fragment === hash) return title;
  return "";
}

export function bulletinTabHash(title: string, currentHash: string) {
  // The notes dialog owns its history entry. Keep unrelated editor anchors intact.
  if (currentHash === "#notes" || (currentHash && !bulletinTabFromHash(currentHash))) return;
  return tabs.get(title);
}
