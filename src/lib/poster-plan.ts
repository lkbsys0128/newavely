import { validArtId } from "./poster-art-id";
import { isEdition } from "../app/worship/announcements/slide-series";
import type { BulletinRow } from "./bulletin-content";
import type { Theme } from "../app/worship/announcements/slide-design";
import type { Composition } from "../app/worship/announcements/slide-variants";

export type PosterPlan = { day: string; revision: number; theme: Theme; artId?: number; composition: Composition; background?: string };
export type PosterSelection = { id: string; index: number; theme: Theme; artId?: number; composition: Composition; background?: string };

export function validPlan(value: unknown): value is PosterPlan {
  if (!value || typeof value !== "object") return false;
  const p = value as PosterPlan;
  return typeof p.day === "string" && /^20\d\d-\d\d-\d\d$/.test(p.day) && Number.isSafeInteger(p.revision) && p.revision > 0 &&
    typeof p.theme === "string" && (isEdition(p.theme) ||
      ["sky","desk","flowers","night","trip","group","letter","notice"].includes(p.theme)) &&
    (p.artId === undefined || (validArtId(p.artId) && p.background === undefined)) &&
    ["print","arch","paper"].includes(p.composition) &&
    (p.background === undefined || (p.composition !== "print" && typeof p.background === "string" &&
      /^\/api\/bulletin-image\?path=[0-9a-f-]{36}\.jpg$/.test(p.background)));
}

export function customPoster(row: BulletinRow) {
  return !!row.image && validPlan(row.poster) && row.poster.background === row.image;
}

// Match by unique original title on both sides. Never copy a slide's internal
// title, body, link, audience or QR into a bulletin.
export function posterPairs(titles: string[], rows: BulletinRow[]) {
  const key = (s: string) => {
    const value = s.normalize("NFKC").replace(/\s/g, "").toLowerCase();
    // Same canonical spelling as screenSlide. Do not use substring matching.
    return value === "뉴웨이브mt" ? "mt" : value;
  };
  const names = titles.map(key);
  return rows.flatMap(row => {
    const name = key(row.title);
    const index = names.indexOf(name);
    if (!name || index < 0 || names.lastIndexOf(name) !== index ||
      rows.filter(other => key(other.title) === name).length !== 1 || (row.image && !customPoster(row))) return [];
    return [{ row, index }];
  });
}

export function applyPosters(day: string, revision: number, titles: string[], rows: BulletinRow[], selected: PosterSelection[]) {
  const pairs = posterPairs(titles, rows);
  if (!selected.length || selected.length > 50 || new Set(selected.map(s => s.id)).size !== selected.length) throw Error("selection");
  const plans = new Map<string, PosterPlan>();
  for (const { id, index, theme, artId, composition, background } of selected) {
    const plan = { day, revision, theme, artId, composition, background };
    if (!validPlan(plan) || !pairs.some(p => p.row.id === id && p.index === index)) throw Error("mismatch");
    plans.set(id, plan);
  }
  return rows.map(row => {
    const poster = plans.get(row.id);
    return poster ? { ...row, image: poster.background ?? "", poster } : row;
  });
}
