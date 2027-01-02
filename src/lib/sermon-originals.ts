import type { PdfMode } from "./sermon-pdf";
import type { WorshipTeam } from "./worship-workspaces";

export type Revision = { id: string; version: number };
export type OriginalFiles = Partial<Record<PdfMode, File>>;
export type SermonPdfRow = Revision & { day: string; title: string; preacher: string; kind: PdfMode };

export function teamPdfKinds(teams: readonly WorshipTeam[]) {
  const kinds: PdfMode[] = [];
  if (teams.includes("service")) kinds.push("manuscript");
  if (teams.includes("groups")) kinds.push("group");
  return kinds;
}

export const originalPath = (sermon: Revision, kind: PdfMode) =>
  sermon.id + "/" + sermon.version + "/" + kind + ".pdf";

async function bucket() {
  const { createClient } = await import("./supabase/browser");
  return createClient().storage.from("sermon-originals");
}

export async function downloadOriginal(sermon: Revision, kind: PdfMode, date: string) {
  const { data, error } = await (await bucket()).download(originalPath(sermon, kind));
  if (error || !data || await data.slice(0, 5).text() !== "%PDF-") throw new Error("pdfDownloadFailed");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(data);
  link.download = date + (kind === "group" ? "_순장나눔자료.pdf" : "_설교원고.pdf");
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

// Upload directly to the private bucket. Files can exceed the server action body limit.
// Never overwrite an original. A retry after a partial upload must match byte-for-byte.
export async function archiveOriginals(sermon: Revision, files: OriginalFiles, onStored?: (kind: PdfMode) => void) {
  for (const kind of ["manuscript", "group"] as const) {
    const file = files[kind];
    if (!file) continue;
    const storage = await bucket();
    const path = originalPath(sermon, kind);
    const { error } = await storage.upload(path, file, { contentType: "application/pdf", cacheControl: "0", upsert: false });
    if (error) {
      const { data } = await storage.download(path);
      if (!data || file.size !== data.size) throw error;
      const existing = new Uint8Array(await data.arrayBuffer());
      if (!new Uint8Array(await file.arrayBuffer()).every((byte, i) => byte === existing[i])) throw error;
    }
    onStored?.(kind);
  }
}

export async function existingOriginals(sermon: Revision) {
  const { data, error } = await (await bucket()).list(sermon.id + "/" + sermon.version);
  if (error) throw error;
  return (["manuscript", "group"] as const).filter(kind => data.some(item => item.name === kind + ".pdf"));
}
