import type { AnnouncementRow, AnnouncementTemplate, ArchivedAnnouncement } from "./announcements";

export type AnnouncementArchive = { candidates: ArchivedAnnouncement[]; omitted: number };
export type TemplateChoice =
  | { key: string; source: "saved"; row: AnnouncementRow; template: AnnouncementTemplate }
  | { key: string; source: "archive"; row: AnnouncementRow; original: ArchivedAnnouncement };

// The saved results are already filtered by the RPC. Filter the permitted archive
// snapshot locally, without rereading Google Sheets for each search.
export function mergeAnnouncementTemplates(
  templates: readonly AnnouncementTemplate[], archive: AnnouncementArchive | undefined, query: string,
): TemplateChoice[] {
  const term = query.trim().toLowerCase();
  const choices: TemplateChoice[] = templates.map(template => ({
    key: "saved:" + template.id, source: "saved", row: template.row_data, template,
  }));
  for (const original of archive?.candidates ?? []) {
    const row = original.draft;
    if (term && !row.title.toLowerCase().includes(term) && !row.category.toLowerCase().includes(term)) continue;
    // A sheet row can move or change: only hide a previously imported item when
    // its provenance and actual text match. Preserve revised historical items.
    if (templates.some(({ archive_row, row_data }) => archive_row === original.row &&
      row_data.title === row.title && row_data.body === row.body && row_data.category === row.category)) continue;
    choices.push({ key: "archive:" + original.row, source: "archive", row, original });
  }
  return choices;
}
