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
