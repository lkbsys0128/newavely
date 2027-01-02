import { z } from "zod";
import { isSunday } from "./weekly-worship";

export const worshipArchiveFileLimit = 500_000;
export const worshipArchiveDoc = "https://docs.google.com/document/d/1XRkspYWkzw57ZzSTFKpck4GnU3K_N5mUxDgZGjjhu-0/edit";

const label = /^(Half )?(Intro|Verse|Pre-Chorus|Chorus|Bridge|Interlude|Instrumental|Tag|Outro|Ending|Hold|KEY UP|Bis)( [1-9][0-9]?)?( \([1-9][0-9]{0,2}\))?( ×[1-9][0-9]?)?$/;
const version = z.object({
  title: z.string().trim().min(1).max(120).refine(value => !/[\p{Cc}]/u.test(value)),
  day: z.string().refine(isSunday),
  musicalKey: z.string().max(24).regex(/^([A-G][#b]?m?( → [A-G][#b]?m?)*)?$/),
  flow: z.string().max(720).refine(value => value === "" || value.split("|").every(part => label.test(part))),
  sourceTab: z.string().regex(/^t\.[a-zA-Z0-9_-]{1,64}$/),
}).strict();

export const worshipArchiveImport = z.object({
  versions: z.array(version).min(1).max(500),
}).strict();

export type WorshipArchiveVersion = Omit<z.infer<typeof version>, "sourceTab"> & { track?: import("./praise-playlist").PraiseTrack | null; songKey: string; sourceTab: string | null };
export type WorshipArchive = { versions: WorshipArchiveVersion[]; canImport: boolean };
