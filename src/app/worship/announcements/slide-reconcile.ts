import { miriLink } from "./miri-link";
import type { Slide } from "./slide-design";
import { projectFile, readProject } from "./studio-project";

type Source = Pick<Slide, "phase" | "title">;
type RecordKey = Source & { customTitle: boolean; customBody: boolean };
type Edition = { original: Slide[]; drafts: Slide[] };
const key = (s: Source) => JSON.stringify([s.phase, s.title.trim().normalize()]);

function sourceKeys({original, drafts}: Edition, slides: Slide[]) {
  return original.map(({ phase, title }, i) => ({
    phase, title, customTitle: slides[i].title !== drafts[i].title, customBody: slides[i].body !== drafts[i].body,
  }));
}

// Announcement rows don't have stable IDs. Never attach a private photo or
// custom copy by position when an announcement moves or has an ambiguous name.
type Pending = { affected: number[]; conflicts: number[] };
function reconcile(keys: RecordKey[], slides: Slide[], next: Edition, old?: Edition, pending?: Pending) {
  const affected: number[] = [];
  const conflicts: number[] = [];
  const retained = new Set<number>();
  const merged = next.original.map((source, i) => {
    const seed = next.drafts[i];
    const matches = keys.flatMap((k,j) => key(k) === key(source) ? [j] : []);
    if (matches.length !== 1 || next.original.filter(s => key(s) === key(source)).length !== 1) {
      affected.push(i);
      return seed;
    }
    const j = matches[0], prior = slides[j], meta = keys[j];
    retained.add(j);
    const priorSource = old?.original[j];
    const unchanged = priorSource && priorSource.body === source.body &&
      priorSource.theme === source.theme && priorSource.url === source.url && priorSource.review === source.review;
    if (unchanged) {
      // Approval or a reorder can arrive before the last edits were checked.
      if (!prior.checked && pending?.affected.includes(j)) affected.push(i);
      if (!prior.checked && pending?.conflicts.includes(j)) conflicts.push(i);
      return { ...prior, phase: seed.phase, url: seed.url };
    }
    affected.push(i);
    if (meta.customTitle || meta.customBody) conflicts.push(i);
    return {
      ...seed, theme: prior.theme, artId: prior.artId, composition: prior.composition, photo: prior.photo,
      frame: prior.frame, finished: prior.finished, miri: prior.miri,
      title: meta.customTitle ? prior.title : seed.title, body: meta.customBody ? prior.body : seed.body,
      checked: false, review: true,
    };
  });
  return { slides: merged, affected, conflicts, unmatched: slides.length - retained.size };
}

export function updateSlides(old: Edition, slides: Slide[], next: Edition, pending?: Pending) {
  return reconcile(sourceKeys(old, slides), slides, next, old, pending);
}

// Store just the title and phase for matching. No source URLs, approval,
// original bodies or extra roster fields are added to the local file.
export function workingFile(day: string, revision: number, edition: Edition, slides: Slide[], large: boolean) {
  return JSON.stringify({ ...JSON.parse(projectFile(day, revision, slides, large)),
    format: "newave-posters-v2", links: slides.map(s => s.miri ?? ""), keys: sourceKeys(edition, slides) });
}

export function openWorkingFile(raw: string, day: string, revision: number, edition: Edition) {
  const input = JSON.parse(raw);
  if (input?.format !== "newave-posters-v2") {
    return { ...readProject(raw, day, revision, edition.drafts), unmatched: 0, conflicts: [] as number[] };
  }
  if (input.day !== day || !Number.isSafeInteger(input.revision) || input.revision < 1 || input.revision > revision ||
      !Array.isArray(input.keys) || !input.keys.length || input.keys.length > 50 ||
      !input.keys.every((k: RecordKey) => k && typeof k.title === "string" && k.title.length <= 120 &&
        (k.phase === "start" || k.phase === "end") && typeof k.customTitle === "boolean" && typeof k.customBody === "boolean"))
    throw Error("edition");
  const same = input.revision === revision;
  if (same && (input.keys.length !== edition.original.length ||
    input.keys.some((k: RecordKey, i: number) => key(k) !== key(edition.original[i])))) throw Error("edition");
  const seeds = same ? edition.drafts : input.keys.map(() => edition.drafts[0]);
  const checked = readProject(JSON.stringify({ ...input, format: "newave-posters-v1" }), day, input.revision, seeds, true);
  if (Array.isArray(input.links)) checked.slides.forEach((slide: Slide,i: number) => {
    const link = input.links[i];
    if (typeof link === "string" && link.length <= 2000) slide.miri = miriLink(link);
  });
  if (same) return { ...checked, unmatched: 0, conflicts: [] as number[] };
  const result = reconcile(input.keys, checked.slides, edition);
  if (result.unmatched === input.keys.length) throw Error("no-match");
  return { ...result, large: checked.large };
}
