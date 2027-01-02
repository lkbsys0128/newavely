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

// A combined list is one announcement, not two numbered rituals. Only an
// explicit suffix conveys a status. Unmarked names receive a welcome only.
function mixedWelcome(row:Notice, includeNames:boolean) {
  if (row.phase!=="end" || !/^새가족등록[/／·]수료$/.test(row.title.replace(/\s/g,""))) return;
  const raw=row.body.trim().replace(/^[-•▪▶]\s*/,"").replace(/^명단\s*[:：]\s*/,"");
  const marked=/[(（]\s*(?:수료|등록)/.test(raw);
  const missing={body:pendingRoster,names:[]};
  if (!marked) {
    // Keep ordinary instructions and existing source wording when no status is given.
    const names=parseNames(raw);
    if (!names) return;
    return includeNames ? {body:row.body,names} : missing;
  }
  if (!includeNames || raw.length>500) return missing;
  const entries=raw.split(/[,，·ㆍ、]/);
  if (entries.length>100) return missing;
  const names=new Set<string>();
  const groups:{status:string; people:string[]}[]=[];
  for (const entry of entries) {
    const match=/^([가-힣]{2,5}(?:\s*님)?)\s*(?:\(\s*(수료|등록)\s*\)|（\s*(수료|등록)\s*）)?$/.exec(entry.trim());
    const name=match && parseNames(match[1])?.[0];
    if (!match || !name || names.has(name) || /^(등록|수료)$/.test(name)) return missing;
    const status=match[2] ?? match[3] ?? "";
    names.add(name);
    if (groups.at(-1)?.status!==status) groups.push({status,people:[]});
    groups.at(-1)!.people.push(name+" 님");
  }
  const lines=groups.map(({status,people})=>people.join(", ")+(status==="수료"
    ? "이 새가족 과정을 수료하셨습니다." : status==="등록"
    ? "이 뉴웨이브에 새로 등록하셨습니다." : "을 소개합니다."));
  return {body:["새가족 소식을 전해 드립니다.",...lines,"따뜻한 박수로 축하하고 환영해 주세요!"].join("\n"),names:[...names]};
}

// Personal news may be given entirely in the heading. Speak only names and
// roles supplied by the editor; retain separate venue, date and cue lines.
function personalNews(row:Notice,includeNames:boolean) {
  if (row.phase!=="end") return;
  const heading=/^(전출|축\s*결혼|결혼\s*축하)(?:\s*안내)?(?:\s*[:：–-]\s*(.+))?$/.exec(row.title.trim());
  if (!heading) return;
  const lines=row.body.trim().split(/\r?\n/).map(s=>s.trim().replace(/^[-•▪▶]\s*/,"")).filter(Boolean);
  const subject=heading[2] || lines[0];
  if (!subject || (!heading[2] && heading[1]==="전출" && !/형제|자매|님$/.test(subject))) return;
  const farewell=heading[1]==="전출";
  const parts=farewell?[subject]:subject.split(/\s*[,，·&]\s*|(?<=형제|자매|님)[와과]\s+/);
  if (parts.length!==(farewell?1:2)) return;
  const people:string[]=[];
  const names:string[]=[];
  for (const part of parts) {
    const match=/^([가-힣]{2,5}?)\s*(형제|자매)?(?:님)?$/.exec(part);
    const name=match?.[1];
    if (!name || !parseNames(name) || names.includes(name) || /^(?:인사|전출|결혼|축하|예배|예배후인사|추후|안내|확인)$/.test(name)) return;
    names.push(name);
    people.push(name+" "+(match[2] ?? "")+"님");
  }
  if (!includeNames) return {title:heading[1],body:pendingRoster,names:[]};
  if (lines[0]===subject) lines.shift();
  const intro=farewell ? people[0]+"의 전출 소식을 전해 드립니다."
    : people.join("과 ")+"의 결혼을 진심으로 축하드립니다!";
  const details=lines.map(line=>farewell && /^(예배 후 )?인사$/.test(line)
    ? (line==="인사"?"":"예배 후 ")+people[0]+"께 따뜻한 인사를 건네 주세요." : line);
  const closing=farewell ? "새로운 곳에서도 주님과 동행하시도록 함께 기도해 주세요."
    : "두 분이 믿음 안에서 아름다운 가정을 이루도록 함께 기도해 주세요.";
  return {title:row.title,body:[intro,...details,closing].join("\n"),names};
}

// Parse this week's verified snapshot only. Names in opening announcements stay
// in their original paragraph. Only closing lists populate the closing rituals.
export function announcementRosters(rows: readonly Notice[], includeNames: boolean) {
  const names: Record<RosterKey,Set<string>> = {
    birthdays:new Set(), guests:new Set(), graduates:new Set(), readers:new Set(),
  };
  const invalid = new Set<RosterKey>();
  const slots = new Map<RosterKey,Notice>();
  const privateNames:string[]=[];
  const notices = rows.flatMap(row => {
    if (row.phase==="other") return row;
    const news=personalNews(row,includeNames);
    if (news) {
      privateNames.push(...news.names);
      return {...row,title:news.title,body:news.body};
    }
    const mixed=mixedWelcome(row,includeNames);
    if (mixed) {
      privateNames.push(...mixed.names);
      return {...row,body:mixed.body};
    }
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
  return {notices,roster,privateNames};
}
