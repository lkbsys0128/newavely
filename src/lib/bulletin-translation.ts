import type { BulletinRow } from "./bulletin-content";
import { validReflectionNotes, type ReflectionNote } from "./bulletin-reflection";

export type TranslatedText = { source: string; value: string };
export type BulletinEnglish = Partial<Record<"title" | "body" | "person" | "linkLabel", TranslatedText>> & {
  reflectionNotes?: { source: string; value: ReflectionNote[] };
};
export type BulletinLinkEnglish = { url: string; title?: TranslatedText; description?: TranslatedText };

export function validTranslatedText(value: unknown, max: number): value is TranslatedText {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as TranslatedText;
  return typeof item.source === "string" && item.source.length <= max && typeof item.value === "string" && item.value.length <= max;
}

export function validBulletinEnglish(value: unknown): value is BulletinEnglish {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const en = value as BulletinEnglish;
  return (["title", "body", "person", "linkLabel"] as const).every(key => en[key] === undefined || validTranslatedText(en[key], key === "body" ? 10000 : key === "linkLabel" ? 80 : 120))
    && (en.reflectionNotes === undefined || (en.reflectionNotes && typeof en.reflectionNotes.source === "string" && en.reflectionNotes.source.length <= 100000 && validReflectionNotes(en.reflectionNotes.value)));
}

export function translatedText(source: string, english: TranslatedText | undefined, locale: "ko" | "en") {
  return locale === "en" && english?.source === source && typeof english.value === "string" && english.value.trim() ? english.value : source;
}

const worshipTitleSpacingVariants = [
  ["경배와찬양", "경배와 찬양"],
  ["성경봉독", "성경 봉독"],
  ["결단찬양", "결단 찬양"],
];

export function bulletinTitleSourceMatches(source: string, translatedSource: string) {
  return source === translatedSource || worshipTitleSpacingVariants.some(variants => variants.includes(source) && variants.includes(translatedSource));
}

export function translatedBulletinTitle(source: string, english: TranslatedText | undefined, locale: "ko" | "en") {
  const current = english && bulletinTitleSourceMatches(source, english.source) ? { ...english, source } : english;
  return translatedText(source, current, locale);
}

function matchesReflectionSource(snapshot: string, current: ReflectionNote[]) {
  // JSONB may reorder object keys. Paragraph order and the exact text still matter.
  let original: unknown;
  try { original = JSON.parse(snapshot); } catch { return false; }
  return validReflectionNotes(original) && original.length === current.length
    && original.every(({ text, note }, i) => text === current[i].text && note === current[i].note);
}

export function translatedBulletinRow(row: BulletinRow, locale: "ko" | "en"): BulletinRow {
  if (locale === "ko" || !validBulletinEnglish(row.en)) return row;
  const en = row.en;
  const body = translatedText(row.body, en.body, locale);
  return { ...row,
    title: translatedBulletinTitle(row.title, en.title, locale), body,
    person: translatedText(row.person, en.person, locale),
    linkLabel: translatedText(row.linkLabel ?? "", en.linkLabel, locale),
    reflectionNotes: body !== row.body
      ? en.reflectionNotes && matchesReflectionSource(en.reflectionNotes.source, row.reflectionNotes ?? []) ? en.reflectionNotes.value : []
      : row.reflectionNotes,
  };
}
