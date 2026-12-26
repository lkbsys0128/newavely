export const worshipFlowLimit = 300;
export const worshipPartLyricsLimit = 48;
export const worshipPartLyricsTextLimit = 2000;

export type WorshipPartLyrics = { label: string; text: string };

export const worshipFlowPresets = [
  "Intro", "Verse", "Verse 1", "Verse 2", "Verse 3", "Pre-Chorus",
  "Chorus", "Chorus 1", "Bridge", "Interlude", "Instrumental", "Tag", "Outro", "Ending",
] as const;

export function splitWorshipFlow(flow: string) {
  return flow.split(/→|->|[\r\n]/).map(part => part.trim()).filter(Boolean);
}

export function joinWorshipFlow(parts: readonly string[]) {
  const spaced = parts.join(" → ");
  if (spaced.length <= worshipFlowLimit) return spaced;
  // Compact separators let an existing arrangement near the limit stay editable.
  const compact = parts.join("→");
  return compact.length <= worshipFlowLimit ? compact : null;
}

export function splitWorshipFlowLabel(label: string) {
  const number = /^(.*\S)([ \t]+)([0-9]+)$/.exec(label);
  return number ? { group: number[1], separator: number[2], number: number[3] }
    : { group: label, separator: " ", number: "" };
}

export function withWorshipFlowNumber(label: string, number: string) {
  if (!/^[0-9]*$/.test(number)) return null;
  const { group, separator } = splitWorshipFlowLabel(label);
  return number ? group + separator + number : group;
}
