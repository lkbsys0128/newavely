import "server-only";
import { createHash } from "node:crypto";
import { emptyBulletinContent, englishWorshipPerson, isScriptureRow, validBulletinContent, type BulletinContent } from "./bulletin-content";
import type { GenerationCandidate } from "./bulletin-generation";
import { reconcileBulletinWorship, type BulletinSyncHistory } from "./bulletin-worship-sync";
import { discussionTitles, mergeDiscussion } from "./sermon-pdf";
import type { Sermon, SermonInput } from "./sermons";

// JSONB can reorder object keys. Fingerprint only the fields owned by this import.
export function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value, (_, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item)).digest("hex");
}

function targets(content: BulletinContent) {
  const rows = content.sections[0].rows;
  const messages = rows.filter(row => row.title === "말씀");
  const passages = rows.filter(isScriptureRow);
  if (messages.length !== 1 || passages.length !== 1 ||
      content.sections.some(section => section.rows.some(row => row.title.trim().toLowerCase() === "english sermon"))) return;
  const discussion = content.sections[2].rows.filter(row =>
    Object.values(discussionTitles).includes(row.title.replace(/\s/g, "")));
  return { message: messages[0], passage: passages[0], discussion,
    english: content.englishSermon, source: content.sermonSource };
}

export function planSermonDraft(draft: BulletinContent | null, history: BulletinSyncHistory, data: SermonInput) {
  const previous = history.sermonPair?.submission;
  if (draft) {
    const old = targets(draft);
    if (!old) return;
    if (previous?.output) {
      if (digest(old) !== previous.output) return;
    } else if (old.english || old.source || old.message.en?.body || old.passage.en?.body ||
      old.discussion.some(row => row.body || row.reflectionNotes || row.en) ||
      (old.message.person && old.message.person !== "이사야 목사" && old.message.person !== data.preacher)) return;
  }
  const plan = reconcileBulletinWorship(draft ?? emptyBulletinContent(data.date), history, {
    sermon: { title: data.title, passage: data.passage, url: data.bibleUrl },
  });
  const fields = targets(plan.content);
  if (!fields || plan.conflicts.length || fields.message.body !== data.title ||
      fields.passage.body !== data.passage || fields.passage.url !== data.bibleUrl) return;
  const { message, passage } = fields;
  if (message.person !== data.preacher) {
    if (!previous?.output && message.en?.person && message.en.person.value !== englishWorshipPerson(message.person)) return;
    message.person = data.preacher;
    const value = englishWorshipPerson(data.preacher);
    message.en = { ...message.en, person: value ? { source: data.preacher, value } : undefined };
  }
  return {
    ...plan,
    apply(sermon: Sermon, translation: GenerationCandidate, sharing: GenerationCandidate) {
      if (!translation.englishSermon?.text.trim() || !translation.englishSermon.title.trim() ||
          !translation.scriptureEnglish || sharing.rows?.length !== 3 ||
          translation.warnings.length || sharing.warnings.length) throw new Error("invalid_output");
      const { content } = plan;
      message.en = { ...message.en, body: { source: data.title, value: translation.englishSermon.title } };
      passage.en = { ...passage.en, body: { source: data.passage, value: translation.scriptureEnglish } };
      content.englishSermon = translation.englishSermon;
      content.sections[2].rows = mergeDiscussion(content.sections[2].rows, sharing.rows);
      content.sermonSource = { id: sermon.id, version: sermon.version, date: data.date, title: data.title };
      if (!validBulletinContent(content)) throw new Error("invalid_output");
      return digest(targets(content));
    },
  };
}
