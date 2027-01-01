import type { Host } from "./worship-mc";
import type { Notice } from "./worship-materials";

// Keep the order and spelling used on the announcement sheet.
export function normalizeRoster(value:string) {
  return value.split(/[,，·ㆍ•、\t\r\n]+/).map(name=>name.trim()).filter(Boolean).join(", ");
}

export const rosterKeys = ["birthdays", "guests", "graduates", "readers"] as const;
export type RosterKey = typeof rosterKeys[number];
export type Roster = Pick<Host, RosterKey>;

function category(value: string): RosterKey | undefined {
  const label = value.normalize().replace(/\s/g, "").replace(/^(?:이달의|이번달|지난달|\d{1,2}월)/, "").replace(/^뉴웨이브/,"");
  if (/^생일(?:자|축하|자축하)?$/.test(label)) return "birthdays";
  if (/^(?:등록새가족|새가족(?:환영|등록|등록자)?)$/.test(label)) return "guests";
  if (/^새가족(?:과정)?수료자?$/.test(label)) return "graduates";
  if (/^(?:성경)?(?:통독(?:완료자?|완독자|자)|완독자?)$/.test(label)) return "readers";
}

function rosterLine(title: string, line: string) {
  if (!/생일|새\s*가족|통독|완독/.test(title) || /일대일|1:1|선교사/.test(title)) return;
  const rowCategory = category(title);
  // A separate parenthesized line follows the welcome sentence in the sheet.
  const group = /^\s*[(（]([^()（）]+)[)）]\s*$/.exec(line);
  if (group && rowCategory && (/[,，·ㆍ•、]/.test(group[1]) || /^[가-힣]{2,4}$/.test(group[1]))) return { key: rowCategory, raw: group[1] };
  const match = /^\s*(?:[-•·]\s*)?([^:：]{1,25})[:：]\s*(.*)$/.exec(line);
  if (!match) {
    // A comma-separated name-only cell under an unambiguous roster heading is
    // a roster, not a sentence. Never infer names from ordinary prose.
    const bare=line.replace(/^\s*[-•▪▶]\s*/,"").trim();
    if (rowCategory && /[,，·ㆍ•、]/.test(bare) && (parseNames(bare) || bare.split(/[,，·ㆍ•、]/).every(part=>part.trim().length<=16 && !/[.!?]|합니다|됩니다|주세요/.test(part)))) return {key:rowCategory,raw:bare};
    return;
  }
  const key = /^(?:명단|이름|대상자)$/.test(match[1].trim()) ? rowCategory : category(match[1]);
  if (key && (!rowCategory || rowCategory === key)) return { key, raw: match[2] };
}

function parseNames(raw: string) {
  const names = normalizeRoster(raw).split(",").map(s => s.trim().replace(/\s*(?:형제|자매)?님$|\s+(?:형제|자매)$/, ""));
  if (names.some(n => !/^[가-힣]{2,5}$/.test(n) || /^(?:미정|없음|확인필요|준비중|추후공지|해당없음|확인중|별도안내|별도공지|추후확정|추후안내|생일자|마이크|대표자|환영|공지|예배후|선물|박수|찬양|목사|축복|본당|새가족)$/.test(n))) return;
  return names;
}

export const pendingRoster = "[확인 필요: 광고 명단]";

// Parse this week's verified snapshot only. Names in opening announcements stay
// in their original paragraph. Only closing lists populate the closing rituals.
export function announcementRosters(rows: readonly Notice[], includeNames: boolean) {
  const names: Record<RosterKey,Set<string>> = {
    birthdays:new Set(), guests:new Set(), graduates:new Set(), readers:new Set(),
  };
  const invalid = new Set<RosterKey>();
  const slots = new Map<RosterKey,Notice>();
  const notices = rows.flatMap(row => {
    if (row.phase==="other") return row;
    const [title,...extra] = row.title.split(/\r?\n/);
    const opening=row.phase==="start";
    const keys=new Set<RosterKey>();
    // Some monthly reading lists are on a second line of the title cell.
    const lines = [...extra,...row.body.split(/\r?\n/)];
    const body:string[]=[];
    for (const line of lines) {
      const entry=rosterLine(title,line);
      if (!entry) { if (line.trim()) body.push(line); continue; }
      keys.add(entry.key);
      const list=includeNames ? parseNames(entry.raw) : undefined;
      if (opening) {
        body.push(list ? list.join(", ")+" 형제자매님들입니다." : pendingRoster);
      } else if (!list) invalid.add(entry.key);
      else for (const name of list) names[entry.key].add(name);
    }
    if (!keys.size) return row;
    const cleaned={...row,title:title.trim(),body:body.join("\n")};
    if (opening) return cleaned;
    // Keep each ritual at its source position, even in mixed announcements.
    // Separate logistics remain an ordinary notice at the same position.
    const parts:Notice[]=[];
    for (const key of keys) {
      if (slots.has(key)) continue;
      const title=key==="birthdays" ? "생일 축하" : key==="readers" ? (/^\d{1,2}월\s*(?:뉴웨이브\s*)?(?:성경\s*)?(?:완독자?|통독\s*완료자?)$/.test(row.title.split(/\r?\n/)[0].trim()) ? row.title.split(/\r?\n/)[0].trim() : "성경 통독") :
        key==="graduates" ? "새가족 수료" : "새가족 환영";
      const slot={...row,title,body:""};
      slots.set(key,slot);
      parts.push(slot);
    }
    if (cleaned.body) parts.push(cleaned);
    return parts;
  });
  const roster:Roster={birthdays:"",guests:"",graduates:"",readers:""};
  for (const key of rosterKeys) {
    const value=[...names[key]].join(", ");
    if (value.length>500 || names[key].size>100) invalid.add(key);
    if (!invalid.has(key)) roster[key]=value;
  }
  // Never silently truncate or partially accept a malformed list.
  for (const key of invalid) {
    const slot=slots.get(key);
    if (slot) slot.body=pendingRoster;
  }
  return {notices,roster};
}
