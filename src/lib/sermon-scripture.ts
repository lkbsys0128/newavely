import { bibleBooks, parseBibleLink } from "./bible-links";
import { normalizePassage } from "./sermon-pdf";

// The names follow bibleBooks, which uses the same canonical order as the picker.
const englishBooks = [
  "Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy", "Joshua", "Judges", "Ruth",
  "1 Samuel", "2 Samuel", "1 Kings", "2 Kings", "1 Chronicles", "2 Chronicles", "Ezra", "Nehemiah",
  "Esther", "Job", "Psalms", "Proverbs", "Ecclesiastes", "Song of Songs", "Isaiah", "Jeremiah",
  "Lamentations", "Ezekiel", "Daniel", "Hosea", "Joel", "Amos", "Obadiah", "Jonah", "Micah",
  "Nahum", "Habakkuk", "Zephaniah", "Haggai", "Zechariah", "Malachi", "Matthew", "Mark", "Luke",
  "John", "Acts", "Romans", "1 Corinthians", "2 Corinthians", "Galatians", "Ephesians", "Philippians",
  "Colossians", "1 Thessalonians", "2 Thessalonians", "1 Timothy", "2 Timothy", "Titus", "Philemon",
  "Hebrews", "James", "1 Peter", "2 Peter", "1 John", "2 John", "3 John", "Jude", "Revelation",
] as const;

export function sermonNivReference(passage: string, bibleUrl?: string) {
  const normalized = normalizePassage(passage);
  const match = /^(.+?)\s+([1-9]\d{0,2})(?::([1-9]\d{0,2})(?:\s*[-–~〜]\s*([1-9]\d{0,2}))?)?$/.exec(normalized?.passage ?? passage.trim());
  if (!match) return null;
  const [, name, chapter, first, last] = match;
  const bookIndex = normalized
    ? bibleBooks.findIndex(([book]) => book === name)
    : englishBooks.findIndex(book => book.toLowerCase() === name.toLowerCase());
  if (bookIndex < 0 || Number(chapter) > bibleBooks[bookIndex][1] || (last && Number(last) < Number(first))) return null;
  const selected = parseBibleLink(bibleUrl);
  if (selected && (selected.book !== bookIndex + 1 || selected.chapter !== Number(chapter))) return null;
  const reference = `${englishBooks[bookIndex]} ${chapter}${first ? `:${first}` : ""}${last ? `–${last}` : ""}`;
  const url = new URL("https://www.biblegateway.com/passage/");
  url.searchParams.set("search", reference.replace("–", "-"));
  url.searchParams.set("version", "NIV");
  return { reference, href: url.href };
}
