import { cloneBulletinData } from "./browser-compat";
import { worshipSongTitle } from "./worship-music";
import { matchAnnouncement } from "./bulletin-announcement-priority";
import { emptyBulletinContent, isScriptureRow, isWorshipPraiseRow, newBulletinRow, withWorshipLabels, type BulletinContent, type BulletinRow } from "./bulletin-content";

type Fields = { body: string; title?: string; url?: string };
type SyncValue = Fields | null;
export type SermonSubmission = {
  output?: string; completed?: string;
  attempts: { at: number; state: "running" | "failed" | "done"; usage?: unknown[] }[];
};
type Entry = { rowId: string; base: SyncValue; dismissed?: SyncValue; submission?: SermonSubmission };
export type BulletinSyncHistory = Record<string, Entry>;
export type BulletinSyncChoice = "keep" | "replace";
export type BulletinSyncConflict = {
  key: string;
  kind: "sermon" | "scripture" | "announcement" | "music";
  current: SyncValue;
  source: SyncValue;
};
export type BulletinWorshipSources = {
  sermon?: { title: string; passage: string; url: string };
  musicTitles?: readonly string[];
  announcements?: { key: string; row: BulletinRow }[];
};

const same = (a: SyncValue, b: SyncValue) =>
  a === b || Boolean(a && b && a.body === b.body && a.title === b.title && a.url === b.url);

function worshipValue(row: BulletinRow | undefined, scripture: boolean): SyncValue {
  if (!row || (!row.body && (!scripture || !row.url))) return null;
  return scripture ? { body: row.body, url: row.url } : { body: row.body };
}

function adValue(row?: BulletinRow): SyncValue {
  return row ? { title: row.title, body: row.body } : null;
}

export function reconcileBulletinWorship(
  draft: BulletinContent | null,
  history: BulletinSyncHistory,
  sources: BulletinWorshipSources,
  choices: ReadonlyMap<string, BulletinSyncChoice> = new Map(),
) {
  const content = cloneBulletinData(draft ?? emptyBulletinContent());
  const entries = cloneBulletinData(history);
  const conflicts: BulletinSyncConflict[] = [];
  const worship = content.sections[0].rows;
  const ads = content.sections[1].rows;
  let updated = 0;
  let atCapacity = false;

  function reconcile(conflict: BulletinSyncConflict, rowId: string, write: () => boolean, needsReview = false) {
    const { key, kind, current, source } = conflict;
    const entry = entries[key] ?? { rowId, base: null };
    entry.rowId = rowId;
    if (same(current, source)) {
      if (source === null && kind === "announcement") delete entries[key];
      else entries[key] = { rowId, base: source };
    } else if (same(entry.base, source)) {
      entries[key] = entry; // A hand edit with no new source change.
    } else if (Object.hasOwn(entry, "dismissed") && same(entry.dismissed ?? null, source)) {
      entries[key] = entry;
    } else {
      const safe = !needsReview && same(current, entry.base);
      const choice = choices.get(key);
      if (choice === "keep") {
        entries[key] = { ...entry, dismissed: source };
      } else if (safe || choice === "replace") {
        if (!write()) {
          atCapacity = true;
          conflicts.push(conflict);
          return;
        }
        updated++;
        if (source === null) delete entries[key];
        else entries[key] = { rowId, base: source };
      } else {
        conflicts.push(conflict);
        entries[key] = entry;
      }
    }
  }

  if (sources.sermon) {
    for (const kind of ["sermon", "scripture"] as const) {
      const scripture = kind === "scripture";
      const matches = worship.filter(row => scripture ? isScriptureRow(row) : row.title === "말씀");
      const previous = entries[kind];
      const row = worship.find(item => item.id === previous?.rowId) ?? (matches.length === 1 ? matches[0] : undefined);
      if (!row && matches.length > 1 && !previous) continue;
      const rowId = row?.id ?? previous?.rowId ?? "worship-sync-" + kind;
      const source = scripture ? { body: sources.sermon.passage, url: sources.sermon.url } : { body: sources.sermon.title };
      reconcile({ key: kind, kind, current: worshipValue(row, scripture), source }, rowId, () => {
        if (row) {
          row.body = source.body;
          if (scripture) row.url = source.url ?? "";
        } else {
          if (worship.length >= 50) return false;
          const created = withWorshipLabels({ ...newBulletinRow(scripture ? "성경 봉독" : "말씀"),
            id: rowId, body: source.body, url: source.url ?? "" });
          const messageIndex = worship.findIndex(item => item.title === "말씀");
          if (scripture && messageIndex >= 0) worship.splice(messageIndex, 0, created);
          else worship.push(created);
        }
        return true;
      });
    }
  }

  if (sources.musicTitles && (sources.musicTitles.length || entries.music)) {
    const matches = worship.filter(isWorshipPraiseRow);
    const previous = entries.music;
    const row = matches.find(item => item.id === previous?.rowId) ?? (matches.length === 1 ? matches[0] : undefined);
    if (row || matches.length === 0) {
      const rowId = row?.id ?? previous?.rowId ?? "worship-sync-music";
      // The opening praise row must not include the separately labelled response.
      const body = sources.musicTitles.filter(title => worshipSongTitle(title) === title)
        .map(title => title.replace(/[\r\n]+/g, " ").trim()).filter(Boolean).join("\n");
      const source = body ? { body } : null;
      reconcile({ key: "music", kind: "music", current: worshipValue(row, false), source }, rowId, () => {
        if (row) row.body = body;
        else if (body) {
          if (worship.length >= 50 || worship.some(item => item.id === rowId)) return false;
          const praise = withWorshipLabels({ ...newBulletinRow("경배와 찬양"),
            id: rowId, body, person: "뉴웨이브 찬양팀", standing: true });
          const prayer = worship.findIndex(item => /기도/.test(item.title));
          worship.splice(prayer < 0 ? worship.length : prayer, 0, praise);
        }
        return true;
      });
    }
  }

  if (sources.announcements) {
    const all = sources.announcements.map(item => item.row);
    const claimed = new Set(Object.entries(entries).flatMap(([key, entry]) => key.startsWith("worship-ad-") ? [entry.rowId] : []));
    const incoming = new Map(sources.announcements.map(({ key, row }) => [key, row]));
    for (const key of new Set([...incoming.keys(), ...Object.keys(entries).filter(id => id.startsWith("worship-ad-"))])) {
      const previous = entries[key];
      const source = incoming.get(key);
      // Existing editor imports use spreadsheet row numbers, which move when
      // a row is inserted. Match by title instead and remember the draft row id.
      const tracked = previous && ads.find(item => item.id === previous.rowId);
      const match = source && !tracked ? matchAnnouncement(ads, all, source) : undefined;
      const row = tracked ?? (match && !claimed.has(match.id) ? match : undefined);
      const rowId = row?.id ?? previous?.rowId ?? key;
      claimed.add(rowId);
      // Existing links and ad metadata are bulletin edits. Require explicit
      // review before replacing linked wording or removing an enriched row.
      const needsReview = Boolean(row && (row.url || (!source &&
        (row.id !== key || row.image || row.person || row.standing || row.en || row.schedule ||
          row.linkLabel || row.announcementPriority || row.deadlineDate ||
          content.sections[3].rows.some(event => event.schedule?.sourceId === rowId || event.id === "calendar-" + rowId)))));
      reconcile({ key, kind: "announcement", current: adValue(row), source: adValue(source) }, rowId, () => {
        if (!source) {
          const index = row ? ads.indexOf(row) : -1;
          if (index >= 0) ads.splice(index, 1);
        } else if (row) {
          ads[ads.indexOf(row)] = { ...row, title: source.title, body: source.body };
        } else {
          if (ads.length >= 50 || ads.some(item => item.id === rowId)) return false;
          ads.push({ ...source, id: rowId });
        }
        return true;
      }, needsReview);
    }
  }

  return { content, entries, conflicts, updated, atCapacity };
}
