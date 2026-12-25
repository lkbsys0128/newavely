import { safeBulletinUrl, type BulletinRow } from "./bulletin-content";
import type { GoogleSheetCell } from "./google-sheets";
import { bulletinCalendarRowKey, deduplicateCalendarRows } from "./bulletin-calendar";

export const announcementSpreadsheetId = "1jxrv_b2DzmjZaXuXz5Lif8f9b226pwplnYpvhZLJgr8";
export const announcementSourceUrl = `https://docs.google.com/spreadsheets/d/${announcementSpreadsheetId}/edit#gid=0`;
export type AnnouncementSection = { name: string; rows: BulletinRow[] };
export type AnnouncementImport = { sections: AnnouncementSection[]; warnings: string[] };

function announcementColumns(values: string[]) {
  const normalized = values.map(value => value.replace(/\s/g, ""));
  const title = normalized.indexOf("제목");
  const body = normalized.indexOf("세부내용");
  return title >= 0 && body >= 0 ? { title, body, link: normalized.indexOf("링크") } : undefined;
}

export function allAnnouncementRows(result: AnnouncementImport) {
  return result.sections.flatMap(section => section.rows);
}

function linkTargets(cell?: GoogleSheetCell) {
  const text = cell?.text.trim() ?? "";
  return [...new Set([...(cell?.links ?? []), ...(/^https?:\/\/\S+$/.test(text) ? [text] : [])])];
}

// Compare the actual hyperlink, not its display label (e.g. RSVP). Never send archive rows to the editor.
export function checkAnnouncementLinks(result: AnnouncementImport, archive: GoogleSheetCell[][]) {
  const columns = announcementColumns(archive[0]?.map(cell => cell.text) ?? []);
  if (!columns || columns.link < 0) throw new Error("archive-columns");
  const key = (title: string) => title.normalize("NFKC").replace(/\s/g, "").toLowerCase();
  const history = new Map<string, Set<string>>();
  for (const cells of archive.slice(1)) {
    const title = cells[columns.title]?.text.trim();
    if (!title) continue;
    for (const url of linkTargets(cells[columns.link])) {
      const titles = history.get(url) ?? new Set<string>();
      titles.add(key(title));
      history.set(url, titles);
    }
  }
  for (const row of allAnnouncementRows(result)) {
    const titles = history.get(row.url);
    if (!titles || titles.has(key(row.title))) continue;
    row.url = "";
    result.warnings.push(`${row.title}: 지난 광고에서 다른 제목으로만 사용된 링크를 제외했습니다. / Link omitted: previously used only for other notices.`);
  }
}

export function announcementCalendarRows(rows: BulletinRow[]) {
  // Preserve the sheet's wording: never invent dates from relative phrases.
  const date = /(?:\b(?:20\d{2}[-/.])?(?:0?[1-9]|1[0-2])[-/.](?:0?[1-9]|[12]\d|3[01])\b|(?:[1-9]|1[0-2])\s*월\s*(?:[1-9]|[12]\d|3[01])\s*일|매주\s*[월화수목금토일](?:요일)?)/;
  return rows.filter(row => date.test(`${row.title}\n${row.body}`)).map(row => ({ ...row, id: `calendar-${row.id}`, standing: false }));
}

export function mergeAnnouncementCalendar(existing: BulletinRow[], incoming: BulletinRow[]) {
  const incomingKeys = new Set(incoming.map(bulletinCalendarRowKey));
  const incomingIds = new Set(incoming.map(row => row.id));
  const rows = deduplicateCalendarRows([
    ...existing.filter(row => !row.schedule?.sourceId && !row.id.startsWith("calendar-sheet-") && !incomingIds.has(row.id) && !incomingKeys.has(bulletinCalendarRowKey(row))),
    ...incoming,
  ]);
  if (rows.length > 50) throw new Error("calendar-limit");
  return rows;
}

export function parseAnnouncementCells(cells: GoogleSheetCell[][]): AnnouncementImport {
  const sections: AnnouncementSection[] = [];
  const warnings: string[] = [];
  let section: AnnouncementSection | undefined;
  let columns: { title: number; body: number; link: number } | undefined;
  for (const [index, cellsRow] of cells.entries()) {
    const values = cellsRow.map(cell => cell.text.trim());
    if (!values.some(Boolean)) continue;
    if (values.some(value => /^#(REF!|N\/A|VALUE!|ERROR!|DIV\/0!|NAME\?)/.test(value))) throw new Error(`${index + 1}행에 시트 수식 오류가 있습니다.`);
    const header = announcementColumns(values);
    if (header) {
      columns = header;
      continue;
    }
    // Section names are free text; the following table header identifies the boundary.
    const nextRow = cells.slice(index + 1).find(row => row.some(cell => cell.text.trim()));
    if (values.filter(Boolean).length === 1 && nextRow && announcementColumns(nextRow.map(cell => cell.text.trim()))) {
      section = { name: values.find(Boolean)!, rows: [] };
      sections.push(section); columns = undefined; continue;
    }
    if (!section || !columns) throw new Error(`${index + 1}행의 광고 구역 또는 열 제목을 확인해주세요.`);
    const title = values[columns.title] ?? "";
    const body = values[columns.body] ?? "";
    if (!title) throw new Error(`${index + 1}행의 광고 제목이 비어 있습니다.`);
    if (title.length > 120 || body.length > 10000) throw new Error(`${index + 1}행의 광고 내용이 너무 깁니다.`);
    const linkCell = cellsRow[columns.link];
    const candidates = linkTargets(linkCell);
    const safeLinks = candidates.filter(link => safeBulletinUrl(link) && link.length <= 2000);
    if ((linkCell?.text.trim() && !safeLinks.length) || candidates.length > safeLinks.length) warnings.push(`${index + 1}행: 링크를 확인하지 못해 제외했습니다.`);
    if (safeLinks.length > 1) warnings.push(`${index + 1}행: 링크가 여러 개여서 제외했습니다. / Multiple links omitted.`);
    section.rows.push({ id: `sheet-0-row-${index + 1}`, title, body, person: "", url: candidates.length === 1 ? safeLinks[0] ?? "" : "", image: "", standing: false });
    if (section.rows.length > 50) throw new Error("광고는 구역당 50개까지 가져올 수 있습니다.");
  }
  if (!sections.length || !sections.some(item => item.rows.length)) throw new Error("가져올 광고가 없습니다. 원본 시트를 확인해주세요.");
  if (allAnnouncementRows({ sections, warnings }).length > 50) throw new Error("전체 광고가 50개를 초과합니다. 원본 시트의 광고를 정리한 뒤 다시 시도해주세요. 기존 광고는 변경되지 않았습니다.");
  return { sections, warnings };
}
