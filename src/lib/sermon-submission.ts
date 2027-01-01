import { z } from "zod";
import { parseSermonPdf, pdfDate } from "./sermon-pdf";
import { sermonInputSchema, sermonReady } from "./sermons";

const document = z.object({
  filename: z.string().max(500),
  text: z.string().min(1).max(60000),
}).strict();
const pair = z.object({
  manuscript: document, group: document,
  date: sermonInputSchema.shape.date, preacher: sermonInputSchema.shape.preacher,
}).strict();
export type SermonPair = z.infer<typeof pair>;

// Run on both sides of the preview. Never accept client-built bulletin rows.
export function reviewSermonPair(input: unknown) {
  const parsed = pair.safeParse(input);
  if (!parsed.success) return { error: "sermonIncomplete" } as const;
  const { date, preacher, manuscript, group } = parsed.data;
  if (new Date(date + "T12:00:00Z").getUTCDay() !== 0) return { error: "pairSunday" } as const;
  const dates = [manuscript, group].map(file => pdfDate(file.filename));
  if (dates.some(value => value && value !== date)) return { error: "pdfWrongDate" } as const;
  let problem: "pairManuscriptFormat" | "pairGroupFormat" = "pairManuscriptFormat";
  try {
    const source = parseSermonPdf(manuscript.text, "manuscript");
    problem = "pairGroupFormat";
    const guide = parseSermonPdf(group.text, "group");
    if (source.mode !== "manuscript" || guide.mode !== "group") return { error: "pdfFormat" } as const;
    const compact = (value: string) => value.normalize("NFC").replace(/\s/g, "");
    if (!guide.title || !guide.passage) return { error: "pairGroupHeader" } as const;
    if (guide.passage !== source.passage || compact(guide.title) !== compact(source.title)) {
      return { error: "pairMismatch" } as const;
    }
    if (!guide.discussion.introduction || !guide.discussion.applications) return { error: "pairGroupSections" } as const;
    const { title, passage, bibleUrl } = source;
    const data = sermonInputSchema.parse({ date, preacher, title, passage, bibleUrl,
      manuscript: source.manuscript, ...guide.discussion });
    if (!sermonReady(data)) return { error: "sermonIncomplete" } as const;
    return { data, checkDate: dates.includes("") } as const;
  } catch { return { error: problem } as const; }
}
