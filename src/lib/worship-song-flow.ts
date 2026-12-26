export const worshipFlowLimit = 300;

export const worshipFlowPresets = [
  "Intro", "Verse", "Verse 1", "Verse 2", "Verse 3", "Pre-Chorus",
  "Chorus", "Bridge", "Interlude", "Instrumental", "Tag", "Outro", "Ending",
] as const;

export function splitWorshipFlow(flow: string) {
  return flow.split(/→|->|\r?\n/).map(part => part.trim()).filter(Boolean);
}

export function joinWorshipFlow(parts: readonly string[]) {
  const spaced = parts.join(" → ");
  if (spaced.length <= worshipFlowLimit) return spaced;
  // Compact separators let an existing arrangement near the limit stay editable.
  const compact = parts.join("→");
  return compact.length <= worshipFlowLimit ? compact : null;
}
