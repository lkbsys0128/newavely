import { coverFrame } from "./layer-cover";
import type { Slide } from "./slide-design";
import { readProject } from "./studio-project";
import { isSunday } from "../../../lib/weekly-worship";

// Imported files are untrusted. Never copy old text, links, dates, review
// state or the free-layout cover headline into a new announcement.
export function archiveDesigns(raw: string, expected?: {day:string; revision:number}) {
  const input = JSON.parse(raw);
  if (!input || !["newave-posters-v1","newave-posters-v2"].includes(input.format) ||
      typeof input.day !== "string" || !isSunday(input.day) || !Number.isSafeInteger(input.revision) ||
      input.revision < 1 || !Array.isArray(input.slides) || !input.slides.length || input.slides.length > 50 ||
      (expected && (input.day !== expected.day || input.revision !== expected.revision))) throw Error("archive");
  const seed: Slide = { title:"", body:"", theme:"notice", url:"", phase:"start", review:true, checked:false };
  const { slides } = readProject(JSON.stringify({ ...input, format:"newave-posters-v1" }),
    input.day, input.revision, input.slides.map(() => seed), true);
  return slides;
}

export function reuseDesign(current: Slide, source: Slide): Slide {
  if (source.finished) return { ...current, finished:source.finished, checked:false, review:true };
  const { theme, photo, composition, artId, typography, frame } = source;
  const cover = frame?.cover;
  return { ...current, theme, photo, composition, artId, typography, finished:undefined,
    frame: cover ? { ...frame!, cover:{ ...cover,
      text:current.frame?.cover?.text ?? coverFrame(cover.scene, !!current.url).cover.text } } : frame,
    checked:false, review:true };
}
