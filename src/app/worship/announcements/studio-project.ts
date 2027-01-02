import { validArtId } from "../../../lib/poster-art-id";
import { validFrame } from "./free-layout";
import { needsReview, themes, type Slide } from "./slide-design";
import { compositions, type Composition } from "./slide-variants";

export function projectFile(day: string, revision: number, slides: Slide[], large: boolean) {
  return JSON.stringify({ format: "newave-posters-v1", day, revision, large,
    slides: slides.map(({ title, body, theme, artId, composition, photo, frame, finished, typography }) =>
      ({ title, body, theme, artId, composition: composition ?? "print", photo, frame, finished, typography })) });
}

// A project file isn't proof of authorization. Use the live ordered rows for all
// links, phases and permission checks and always require review after import.
export function readProject(raw: string, day: string, revision: number, drafts: Slide[], working = false) {
  const input = JSON.parse(raw);
  if (input?.format !== "newave-posters-v1" || input.day !== day || input.revision !== revision ||
    typeof input.large !== "boolean" || !Array.isArray(input.slides) || input.slides.length !== drafts.length)
    throw Error("edition");
  const slides = drafts.map((seed, i) => {
    const row = input.slides[i];
    if (!row || typeof row.title !== "string" || (!working && !row.finished && !row.frame && !row.title.trim()) || row.title.length > 120 ||
      typeof row.body !== "string" || (!working && !row.finished && !row.body.trim() && !(row.frame && row.title.trim())) ||
      row.body.length > (working || row.frame || row.finished ? 10000 : 600) ||
      (row.artId !== undefined && (!validArtId(row.artId) || row.photo !== undefined)) ||
      (row.typography !== undefined && row.typography !== "bulletin") ||
      (row.frame !== undefined && !validFrame(row.frame)) ||
      (row.finished !== undefined && (typeof row.finished !== "string" || row.finished.length > 11500000 ||
        !/^data:image\/png;base64,iVBORw0KGgoAAAANSUhEUgAAB4AAAAQ4[a-zA-Z0-9+/]+=*$/.test(row.finished))) ||
      typeof row.theme !== "string" || !Object.hasOwn(themes, row.theme) || !compositions.includes(row.composition) ||
      (row.photo !== undefined && (typeof row.photo !== "string" || row.photo.length > 3000000 ||
        !/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(row.photo) || row.composition === "print"))) throw Error("project");
    return { ...seed, title: row.title, body: row.body, theme: row.theme, typography: row.typography, artId: row.artId, photo: row.photo, frame:row.frame, finished:row.finished,
      composition: row.composition as Composition, review: true, checked: false };
  });
  return { slides, large: input.large as boolean };
}

export function changeSlide(slide: Slide, patch: Partial<Slide>, seed: Slide): Slide {
  const next = { ...slide, checked: false, ...patch };
  return { ...next, review: !!patch.review || next.title !== seed.title || next.body !== seed.body || seed.review || !!next.frame || !!next.finished || !!next.photo || !!next.url || next.theme === "flowers" ||
    needsReview(next.title, next.body) };
}
