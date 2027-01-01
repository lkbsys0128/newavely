import { cloneBulletinData } from "./browser-compat";
import { validBulletinDate } from "./bulletin";
import { translatedBulletinRow } from "./bulletin-translation";
import { englishWorshipPerson, isNextPrayerRow, isPrayerRow, isScriptureRow, newBulletinRow, withWorshipLabels, type BulletinContent } from "./bulletin-content";

export type PrayerRoster = { start: string; names: string[]; version: number };
export type PrayerSlot = "current" | "next";

export function parsePrayerNames(value: string) {
  return value.split(/[,\r\n]/).map(name => name.trim()).filter(Boolean);
}

export function isSunday(date: string) {
  return validBulletinDate(date) && new Date(date).getUTCDay() === 0;
}

export function validPrayerRoster(roster: PrayerRoster) {
  return Number.isSafeInteger(roster?.version) && roster.version >= 0
    && typeof roster.start === "string" && isSunday(roster.start)
    && Array.isArray(roster.names) && roster.names.length <= 100
    && roster.names.every(name => typeof name === "string" && name.length > 0
      && name.length <= 120 && name.trim() === name && !/[,\p{Cc}]/u.test(name));
}

export function prayerDefaults(date: string, { start, names }: PrayerRoster): Partial<Record<PrayerSlot, string>> {
  if (!names.length || !isSunday(date) || !isSunday(start)) return {};
  // Both dates are Seattle calendar dates. UTC midnight avoids DST 23/25-hour days.
  const week = (Date.parse(date) - Date.parse(start)) / 604800000;
  return {
    current: week >= 0 ? names[week % names.length] : undefined,
    next: week >= -1 ? names[(week + 1) % names.length] : undefined,
  };
}

export function prayerRow(content: BulletinContent, slot: PrayerSlot) {
  const worship = content.sections[0];
  return slot === "current" ? worship.rows.find(isPrayerRow)
    : worship.rows.find(isNextPrayerRow) ?? (content.sections[4].visible ? content.sections[4].rows.find(isNextPrayerRow) : undefined);
}

export function prayerName(content: BulletinContent, slot: PrayerSlot) {
  const row = prayerRow(content, slot);
  return row?.person || (slot === "next" ? row?.body : "") || "";
}

// Mutates the editor's working copy only. Never attach the roster to bulletin JSON.
export function setPrayerName(content: BulletinContent, slot: PrayerSlot, name: string) {
  const row = prayerRow(content, slot);
  const rows = content.sections[0].rows;
  if (row) {
    if (slot === "next" && !name) {
      for (const section of [content.sections[0], content.sections[4]]) {
        if (section.visible) section.rows = section.rows.filter(item => !isNextPrayerRow(item));
      }
      return;
    }
    if (row.person === name) return;
    const legacyBody = slot === "next" && (!row.person || row.body === row.person);
    row.person = name;
    const value = englishWorshipPerson(name);
    if (value) row.en = { ...row.en, person: { source: name, value } };
    else if (row.en) delete row.en.person;
    if (legacyBody && row.body) {
      row.body = "";
      if (row.en) delete row.en.body;
    }
  } else if (name && rows.length < 50) {
    const entry = newBulletinRow(slot === "current" ? "기도" : "다음 주 기도");
    entry.person = name;
    const scripture = slot === "current" ? rows.findIndex(isScriptureRow) : -1;
    rows.splice(scripture < 0 ? rows.length : scripture, 0, withWorshipLabels(entry));
  }
}

export function applyPrayerRoster(content: BulletinContent, date: string, roster: PrayerRoster, previousDate?: string) {
  const next = cloneBulletinData(content);
  const defaults = prayerDefaults(date, roster);
  const previous = previousDate ? prayerDefaults(previousDate, roster) : {};
  for (const slot of ["current", "next"] as const) {
    if (defaults[slot]) setPrayerName(next, slot, defaults[slot]);
    else if (previous[slot] && previous[slot] === prayerName(next, slot)) setPrayerName(next, slot, "");
  }
  return next;
}

// Compare the displayed assignments, not unrelated order, notes or translated headings.
export function samePrayerListings(before: BulletinContent, after: BulletinContent) {
  const names = (content: BulletinContent, slot: PrayerSlot) => {
    const rows = slot === "current" ? content.sections[0].rows.filter(isPrayerRow)
      : [...content.sections[0].rows, ...content.sections[4].rows].filter(isNextPrayerRow);
    return rows.map(row => {
      const english = translatedBulletinRow(row, "en");
      return JSON.stringify([row.person, english.person, ...(slot === "next" ? [row.body, english.body] : [])]);
    });
  };
  return (["current", "next"] as const).every(slot => {
    const old = names(before, slot), next = names(after, slot);
    // A duplicated order may be repaired by keeping one of its existing entries.
    return (old.length === next.length || (old.length > 1 && next.length === 1))
      && next.every(name => {
        const i = old.indexOf(name);
        if (i < 0) return false;
        old.splice(i, 1);
        return true;
      });
  });
}
