export function reflectionParts(text: string) {
  const parts: { text: string; answer: boolean }[] = [];
  const pattern = /‘([^’\n]+)’|'([^'\n]+)'/g;
  let end = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index! > end) parts.push({ text: text.slice(end, match.index), answer: false });
    parts.push({ text: match[1] ?? match[2], answer: true });
    end = match.index! + match[0].length;
  }
  if (end < text.length) parts.push({ text: text.slice(end), answer: false });
  return parts;
}

export type ReflectionNote = { text: string; note: string };

export function reflectionParagraphs(text: string) {
  return text.split(/\n\s*\n|\n(?=\s*\d+[.)]\s)/).map(part => part.trim()).filter(Boolean);
}
export function validReflectionNotes(value: unknown): value is ReflectionNote[] {
  return Array.isArray(value) && value.length <= 50 && value.every(item =>
    item && typeof item.text === "string" && item.text.length > 0 && item.text.length <= 10000
    && typeof item.note === "string" && item.note.length <= 10000)
    && new Set(value.map(item => item.text)).size === value.length;
}
