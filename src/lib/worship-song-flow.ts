export const worshipFlowLimit = 300;
export const worshipPartLyricsLimit = 48;
export const worshipPartLyricsTextLimit = 2000;

export type WorshipPartLyrics = { label: string; text: string };

export const worshipFlowPresets = [
  "Intro", "Verse", "Verse 1", "Verse 2", "Verse 3", "Pre-Chorus",
  "Chorus", "Chorus 1", "Bridge", "Interlude", "Instrumental", "Tag", "Outro", "Ending", "Hold", "KEY UP", "Bis",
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

// A group number ("Chorus 2") identifies lyrics. Parentheses count measures.
export function worshipMeasures(label: string) {
  const match = /^(Intro|Interlude|Instrumental|Outro|Ending|Hold)\s*\(([1-9]\d{0,2})\)$/i.exec(label);
  if (match) return { name: match[1], bars: match[2] };
  return /^(Intro|Interlude|Instrumental|Outro|Ending|Hold)$/i.test(label) ? { name: label, bars: "" } : null;
}

const abbreviations: Record<string, string> = {
  V: "Verse", PC: "Pre-Chorus", C: "Chorus", B: "Bridge",
};

export function expandWorshipFlow(input: string) {
  if (!input.trim() || input.length > 1200) return null;
  const parts: string[] = [];
  const unknown: string[] = [];
  const chunks = input.normalize("NFKC").replace(/pre[ -]?chorus/gi, "PreChorus")
    .split(/\s*(?:->|→|[-–—\n])\s*/);
  for (const raw of chunks) {
    const chunk = raw.trim();
    if (!chunk) return null;
    const measure = /^(Intro|Inter(?:lude)?|Instrumental|Outro|Ending|Hold)\s*\(\s*([1-9]\d{0,2})\s*(?:마디|bars?)?\s*\)$/i.exec(chunk);
    const hold = /^\(?\s*([1-9]\d{0,2})\s*(?:마디|bars?)\s*hold\s*\)?$/i.exec(chunk);
    const section = /^(V|PC|C|B|Verse|PreChorus|Chorus|Bridge)\s*(\d+)?$/i.exec(chunk);
    const preset = (value: string) => worshipFlowPresets.find(p => p.replace("-", "").toLowerCase() === value.toLowerCase());
    if (measure) parts.push((preset(measure[1]) ?? "Interlude") + " (" + measure[2] + ")");
    else if (hold) parts.push("Hold (" + hold[1] + ")");
    else if (/^\(?key\s*up\)?$/i.test(chunk)) parts.push("KEY UP");
    else if (section) parts.push((abbreviations[section[1].toUpperCase()] ?? preset(section[1])) + (section[2] ? " " + section[2] : ""));
    else if (/^inter$/i.test(chunk)) parts.push("Interlude");
    else if (preset(chunk)) parts.push(preset(chunk)!);
    else if (/^(?:[VCB]|PC)\d*(?:\s*(?:[VCB]|PC)\d*)+$/i.test(chunk)) {
      for (const match of chunk.toUpperCase().matchAll(/(PC|[VCB])(\d*)/g)) {
        parts.push(abbreviations[match[1]] + (match[2] ? " " + match[2] : ""));
      }
    } else {
      unknown.push(chunk);
      parts.push(chunk);
    }
  }
  const flow = joinWorshipFlow(parts);
  return flow ? { flow, unknown } : null;
}

// Display only. Keep the stored flow and lyric keys intact.
export function worshipPartTone(label: string) {
  const name = label.replace(/\s*\d+$/, "");
  if (/^(v|verse|벌스)$/i.test(name)) return "verse";
  if (/^(pc|pre[ -]?chorus|프리코러스)$/i.test(name)) return "pre";
  if (/^(c|chorus|후렴|코러스)$/i.test(name)) return "chorus";
  if (/^(b|bridge|tag|bis|브릿지|브리지)$/i.test(name)) return "bridge";
  if (/^(key\s*up|전조)$/i.test(label) || worshipMeasures(label)?.name.toLowerCase() === "hold") return "cue";
  return "neutral";
}

export function groupWorshipParts(labels: readonly string[]) {
  const parts: { label: string; count: number }[] = [];
  for (const label of labels) {
    const last = parts.at(-1);
    const tone = worshipPartTone(label);
    if (last?.label === label && tone !== "neutral" && tone !== "cue") last.count++;
    else parts.push({ label, count: 1 });
  }
  return parts;
}
