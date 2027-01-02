import { afterGreeting, introduce, birthdayLines, closingStart, closingWelcome, closingFinish, closingPrayerWords, defaultGreeting, spokenFormatting, finish, isOpeningCue, prayerCue, spokenLine, stand, transition, welcome } from "../../agent/newavely-worship-host/scripts/reading";
export { welcome };
import { z } from "zod";
import { announcementRosters, normalizeRoster, pendingRoster, rosterKeys } from "./worship-rosters";
export { normalizeRoster } from "./worship-rosters";
import type { Notice } from "./worship-materials";

const line = z.string().max(500).regex(/^[^\r\n]*$/);
export const hostSchema = z.object({
  title:line, passage:line, greeting:line, birthdays:line, guests:line, graduates:line,
  range:line, readers:line, closing:z.boolean(), prayer:z.boolean(),
  instructions:line, source:line, adsSource:line.optional(), manual:z.literal(true).optional(),
}).strict();
export type Host = z.infer<typeof hostSchema>;
export type Scope = "start" | "end" | "all";
export const divider = "[예배 후 광고]";
const legacyStand = "이제 다 함께 자리에서 일어나셔서 하나님을 찬양하며 나아가겠습니다.";
export function hostFields(day:string, sermon?:{title:string;passage:string} | null): Host {
  return {title:sermon?.title ?? "",passage:sermon?.passage ?? "",greeting:"",birthdays:"",guests:"",
    graduates:"",range:"",readers:"",closing:Number(day.slice(-2))<=7,prayer:false,instructions:"",source:""};
}

function names(value:string) {
  const list=normalizeRoster(value).split(", ").map(name=>name.trim().replace(/(?:\s*(?:형제|자매))?님$|(?:\s+(?:형제|자매))$/,"")).filter(Boolean);
  return list.length ? list.join(", ")+" 형제자매님들입니다." : "";
}

function closingItems(host:Host):Notice[] {
  const result:Notice[]=[];
  const add=(title:string,...lines:string[])=>result.push({phase:"end",title,body:lines.filter(Boolean).join("\n")});
  const birthday=names(host.birthdays), guests=names(host.guests), graduates=names(host.graduates), readers=names(host.readers);
  if (birthday) add("생일 축하",...birthdayLines(birthday));
  if (guests) add("새가족 환영","뉴웨이브에 새로 등록하신 분들을 환영하겠습니다.",guests,
    "뉴웨이브에서 함께 예배드리게 되어 반갑습니다. 따뜻한 환영의 박수 부탁드립니다!");
  if (graduates) add("새가족 수료","새가족 과정을 수료하신 분들을 소개하겠습니다.",graduates,
    "수료를 진심으로 축하드립니다. 축하와 환영의 박수 부탁드립니다!");
  if (host.range.trim() || readers) add("성경 통독",host.range.trim() && "이번 달 성경 통독 범위는 "+host.range.trim()+"입니다.",
    readers && "지난달 통독을 마치신 분들을 축하하겠습니다.",readers,readers && "말씀과 함께하신 분들께 격려의 박수 부탁드립니다!");
  return result;
}

function closingWords(host:Host) {
  return [closingFinish, host.prayer && closingPrayerWords,host.prayer && prayerCue].filter(Boolean).join("\n");
}

function legacyTopic(host:Host) {
  const theme=host.title+" "+host.passage;
  return /빛|마태복음\s*5:1[46]/.test(theme)?"함께 세상의 빛으로 살아요"
    : /평안|평강/.test(theme)?"주님의 평안이 함께하시길 바라요"
    : /사랑|요한복음\s*13:34/.test(theme)?"주님의 사랑으로 서로 사랑해요"
    : /감사/.test(theme)?"함께 예배드릴 수 있어 감사합니다"
    : /소망/.test(theme)?"주님 안에서 함께 소망을 품어요"
    : "오늘 ‘"+host.title.trim()+"’의 은혜를 함께 나눠요";
}

// Match the book and the actual verse span, including common Korean abbreviations.
// Leave ambiguous references to the title or the MC's own wording.
function passageGreeting(passage:string) {
  const match=/^([가-힣]+)(\d{1,3})(?:장|:)(\d{1,3})절?(?:[-~–—](\d{1,3})절?)?$/.exec(
    passage.normalize("NFKC").replace(/\s/g,""));
  if (!match) return;
  const [,book,chapter,first,last=first]=match;
  const includes=(books:string[],ch:number,verse:number)=>
    books.includes(book) && Number(chapter)===ch && Number(first)<=verse && Number(last)>=verse;
  if (includes(["고린도후서","고후"],5,18) || includes(["고린도후서","고후"],5,20))
    return "우리 먼저 다가가 화해의 손을 내밀어요";
  if (includes(["빌립보서","빌"],4,6)) return "걱정되는 일도 함께 주님께 기도해요";
  if (includes(["데살로니가전서","살전"],5,17)) return "이번 주도 서로를 위해 기도해요";
  if (includes(["야고보서","약"],5,16)) return "오늘 제가 함께 기도할게요";
  if (includes(["마태복음","마"],5,14) || includes(["마태복음","마"],5,16))
    return "우리의 작은 섬김으로 세상을 밝혀요";
  if (includes(["마태복음","마"],11,28)) return "무거운 짐을 주님께 맡기고 함께 쉬어요";
  if (includes(["요한복음","요"],13,34)) return "예수님이 사랑하신 것처럼 서로 사랑해요";
  if (includes(["요한복음","요"],14,27)) return "주님의 평안이 오늘도 함께하시길 바라요";
  if (includes(["로마서","롬"],12,15)) return "기쁜 날에도 슬픈 날에도 함께할게요";
  if (includes(["에베소서","엡"],4,32)) return "주님이 우리를 용서하신 것처럼 서로 용서해요";
}

export const sermonGreetingPlaceholder = "[확인 필요: 말씀 제목·본문에 맞춘 회중 인사말]";
export function hasSermon(host?:Pick<Host,"title"|"passage"> | null) {
  return !!host?.title?.trim() && !!host.passage?.trim() && !incomplete.test(host.title+host.passage);
}

export function greetingTopic(host:Host) {
  if (host.greeting.trim()) return host.greeting.trim();
  if (!hasSermon(host)) return defaultGreeting;
  if (/순종/.test(host.title)) return "기쁨으로 주님께 순종합시다";
  if (/새해|신년/.test(host.title)) return "새해에도 주님과 함께 걸어가요!";
  const passage=passageGreeting(host.passage);
  if (passage) return passage;
  if (/화목|화해/.test(host.title)) return "우리 먼저 다가가 화해의 손을 내밀어요";
  if (/기도|간구/.test(host.title)) return "이번 주도 서로를 위해 기도해요";
  if (/용서/.test(host.title)) return "주님이 우리를 용서하신 것처럼 서로 용서해요";
  if (/섬김|섬기/.test(host.title)) return "이번 주에 서로의 짐을 나눠 져요";
  return legacyTopic(host);
}

function invitation(topic:string) {
  return topic ? "우리 양옆과 앞뒤에 계신 성도님들과 '"+topic+"'라고 인사 나누시겠습니다." : "";
}

export function greeting(host:Host) {
  return invitation(greetingTopic(host));
}

function greetingLine(host:Host) {
  return greeting(host);
}

function matchesGreeting(block:string,host:Host,legacy:boolean) {
  const line=block?.endsWith(afterGreeting) ? block.slice(0,-afterGreeting.length) : block;
  return line===greetingLine(host) || (!hasSermon(host) && line===sermonGreetingPlaceholder) || (legacy && !host.greeting.trim() && !!host.title.trim() &&
    !!host.passage.trim() && line===invitation(legacyTopic(host)));
}

// Patch just the generated invitation. Do not reformat hand-edited notices or closing cues.
export function updateGreeting(text:string,before:Host,after:Host) {
  if (!text.startsWith("할렐루야!")) return text;
  const blocks=text.split("\n\n");
  const hello=greetingLine(after);
  const next=hello && (blocks[1]?.endsWith(afterGreeting) || isItem(blocks[1] ?? "")) ? hello+afterGreeting : hello;
  if (blocks[1] && matchesGreeting(blocks[1],before,text.includes(legacyStand))) {
    if (next) blocks[1]=next;
    else blocks.splice(1,1);
  } else if (next && blocks[0]===welcome && (isItem(blocks[1] ?? "") ||
      blocks[1]===finish+"\n"+stand || blocks[1]===finish+"\n"+legacyStand)) {
    blocks.splice(1,0,next);
  } else return text;
  return blocks.join("\n\n");
}

function cleanBody(row:Notice) {
  const lines=row.body.trim().split(/\r?\n/).map(spokenLine).filter(Boolean);
  const body=lines.filter(s=>!(/일대일|1:1|선교사/.test(row.title) && /^(?:(?:(?:동반자|양육자)\s*(?:과정\s*)?)?수료자|명단|.{1,8}순\s*[:：])/.test(s)
    && !/\d+시|신청|마감|\d+원/.test(s))).join("\n");
  if (/^(?:[가-힣]{2,5}, )*[가-힣]{2,5} 형제자매님들입니다\.$/.test(body)) {
    const intro=/수료/.test(row.title)?"수료하신 분들을 축하하겠습니다.":/완독|통독/.test(row.title)?"성경 통독을 마치신 분들을 축하하겠습니다.":"새가족분들을 환영하겠습니다.";
    return intro+"\n"+body+"\n축하와 환영의 박수 부탁드립니다!";
  }
  if (!body) return "";
  if (/^강사(?:는|로는) /m.test(body)) {
    const intro=/^(?:주제는 |‘|강사(?:는|로는) |일시는 |장소는 )/.test(body)
      ? row.title.replace(/\s*안내$/,"")+" 소식을 전해 드립니다.\n" : "";
    // Leave the full street address on screen as a cue, outside the spoken sentence.
    return intro+body.replace(/^장소는 (.+?) \((\d+ [^()\n]+, [A-Z]{2} \d{5})\)입니다\.$/gm,"장소는 $1입니다.\n[주소: $2]");
  }
  return introduce(row.title,row.body)+body;
}

// Closing rituals replace the corresponding sheet row. Keep logistical details.
function rosterKey(title:string) {
  const key=title.replace(/\s/g,"");
  if (/^(?:이달의|이번달|지난달|[0-9]+월)?생일(?:자|축하|자축하)?$/.test(key)) return "birthdays";
  if (/^새가족(?:등록|환영|환영및수료|등록및수료)$/.test(key)) return "guests";
  if (/^새가족(?:과정)?수료자?$/.test(key)) return "graduates";
  if (/^(?:[0-9]+월)?(?:뉴웨이브)?(?:성경)?(?:통독(?:완료자|완독자|범위|안내)?|완독자?)$/.test(key)) return "reading";
}

function endItems(rows:Notice[],host:Host) {
  const remaining=closingItems(host);
  const used=new Set<string>();
  const result:Notice[]=[];
  for (const row of rows) {
    const key=rosterKey(row.title);
    const body=row.body;
    if (!key) {result.push(row);continue;}
    const previous=result.at(-1);
    if (key==="reading" && used.has(key) && previous?.title==="성경 통독" &&
        /통독 범위는/.test(body) && previous.body.includes("형제자매님들입니다.")) {
      previous.body=body+"\n"+previous.body;
      continue;
    }
    if (body===pendingRoster) {
      result.push(row);
      used.add(key);
      continue;
    }
    const index=remaining.findIndex(item=>rosterKey(item.title)===key);
    const ritual=index>=0 ? remaining.splice(index,1)[0] : undefined;
    // The sheet can contain a reading plan or welcome instructions without
    // a roster. Never substitute a stale manual range or invent attendees.
    if (!ritual && body && key!=="birthdays" && !/교적부\s*참고|명단\s*참고/.test(body)) {
      result.push(row);
      continue;
    }
    if (!ritual && !used.has(key)) {
      result.push({...row,body:"[확인 필요: "+row.title+"]"});
      continue;
    }
    if (ritual && key==="reading" && body) {
      result.push({...ritual,body:body+"\n"+ritual.body});
      used.add(key);
      continue;
    }
    if (ritual) result.push(key==="reading" && /완독|완료/.test(row.title) ?
      {...ritual,title:row.title,body:ritual.body.replace("지난달 통독을 마치신 분들을",row.title.replace(/(?:뉴웨이브\s*)?(?:성경\s*)?(?:완독자?|통독\s*완료자?)$/,"성경 통독을 마치신 분들을"))} : ritual);
    used.add(key);
    const details=body.split("\n").filter(line=>/\d|https?:|장소|신청|마감|대상|웰컴팀|순모임|통독/.test(line) &&
      !(key==="reading" && host.range && line.includes(host.range))).join("\n");
    if (details) result.push({...row,title:row.title.endsWith("안내") ? row.title : row.title+" 안내",body:details});
  }
  const priority=(row:Notice)=>["birthdays","guests","graduates","reading"].indexOf(rosterKey(row.title) ?? "");
  for (const item of remaining) {
    const i=result.findIndex(row=>priority(row)<0 || priority(row)>priority(item));
    result.splice(i<0?result.length:i,0,item);
  }
  return result;
}

function numbered(list:Notice[]) {
  return list.map(({title,body},i)=>{
    return (i+1)+". "+title+"\n"+transition(i+1,list.length)+(body.replace(/^(먼저|다음으로|이어서|마지막으로),\s*/, "") || "[확인 필요: "+title+"]");
  });
}

export function splitScript(text:string) {
  const parts=text.split("\n\n").filter(Boolean);
  const boundary=parts.indexOf(divider);
  return {start:boundary===-1?parts:parts.slice(0,boundary),end:boundary===-1?[]:parts.slice(boundary+1)};
}
export function combine(start:string[],end:string[]) {
  return [...start,...(end.length?[divider,...end]:[])].join("\n\n");
}

export function createScript(rows:Notice[],host:Host,scope:Scope="all",previous="") {
  return composeScript(announcementRosters(rows,true).notices,host,scope,previous);
}

// Only an explicit, standalone direction authorizes the final cue. A prayer
// meeting, support request or a mention of a pastor is not a service order.
function isPrayerCue(row: Notice) {
  return row.phase==="end" && /^(?:목사님\s*기도|마무리\s*기도)$/.test(row.title.trim()) &&
    /^(?:\[목사님 기도\]|목사님 기도|목사님께서 기도해 주시겠습니다\.?)?$/.test(row.body.trim()) &&
    /목사님/.test(row.title+row.body);
}

function monthlyPrayer(rows:Notice[],host:Host,roster:Pick<Host,"birthdays"|"guests"|"graduates">) {
  return host.closing && (rows.some(isPrayerCue) || !!(roster.birthdays || roster.guests || roster.graduates));
}

export function draftFromAnnouncements(rows:Notice[], host:Host, scope:Scope, previous:string, confirmed:boolean, includeSavedDraftRoster=false) {
  // Approval still gates publishing. Authorized editors can rehearse from the
  // saved managed draft; a merely live, unapproved sheet keeps the old redaction.
  const useRoster=confirmed || includeSavedDraftRoster;
  const {notices,roster}=announcementRosters(rows,useRoster);
  // A partial opening refresh must not alter the closing text or its metadata.
  const fields=scope==="start" ? host : {...host,range:"",prayer:useRoster && monthlyPrayer(rows,host,roster),...(host.closing ? roster :
    {birthdays:"",guests:"",graduates:"",readers:""})};
  const text=composeScript(useRoster ? notices : notices.filter(row=>!isPrayerCue(row)),fields,scope,previous);
  const canRetain=scope==="all" && !!previous && !scriptIssue(fields,previous,rows);
  return {text,host:fields,canRetain};
}

export function matchesAnnouncementRoster(host:Host,rows:Notice[]) {
  const {roster}=announcementRosters(rows,true);
  if (host.range || host.prayer!==monthlyPrayer(rows,host,roster)) return false;
  if (!host.closing) return true;
  return rosterKeys.every(key=>host[key]===roster[key]);
}

function composeScript(rows:Notice[],host:Host,scope:Scope,previous:string) {
  const old=splitScript(previous);
  const source=(phase:Notice["phase"])=>rows.filter(r=>r.phase===phase).map(r=>({...r,body:cleanBody(r)}));
  const opening=source("start");
  if (!opening.length) return "";
  const openingNotices=opening.filter(({title,body})=>!isOpeningCue(title,body));
  const hello=greetingLine(host);
  const start=scope==="end"?old.start:[welcome,hello && openingNotices.length ? hello+afterGreeting : hello,...numbered(openingNotices),finish+"\n"+stand].filter(Boolean);
  const endRows=endItems(source("end").filter(row=>!host.prayer || !isPrayerCue(row)),host);
  const end=scope==="start"?old.end:host.closing && (endRows.length || host.prayer)
    ? [closingStart+"\n"+closingWelcome,...numbered(endRows),closingWords(host)] : [];
  return combine(start,end);
}

// Compare explicit Korean date ranges and clock times without changing the
// spoken script. Never rewrite a link, stage direction or unlabelled number.
function comparableSchedule(text:string) {
  return text.split(/(https?:\/\/\S+|www\.\S+|\[[^\]\n]*\])/gi).map((part,i)=>i%2 ? part : part
    .replace(/(?<!\d)(0?[1-9]|1[0-2])월[ \t]*(0?[1-9]|[12]\d|3[01])(?:일?[ \t]*[-~–—～][ \t]*|일[ \t]*부터[ \t]*)(?:(0?[1-9]|1[0-2])월[ \t]*)?(0?[1-9]|[12]\d|3[01])일(?:[ \t]*까지)?/g,
      (_,month,start,endMonth,end)=>Number(month)+"월 "+Number(start)+"일~"+Number(endMonth || month)+"월 "+Number(end)+"일")
    .replace(/(오전|오후|저녁|아침|새벽)[ \t]*(0?[1-9]|1[0-2])(?::([0-5]\d)(?![\d:])|시(?:[ \t]*(?:([0-5]?\d)분|(반)(?=에|부터|까지|[ \t.,!?]|$)))?)/g,
      (_,period,hour,clock,minutes,half)=>period+" "+Number(hour)+"시 "+Number(clock ?? minutes ?? (half?30:0))+"분")
  ).join("");
}

// Dates, times, amounts, URLs and cues are not paraphrasable.
function facts(text:string) {
  return (text.replace(/(이번|다음)\s*주/g,"$1 주").match(/https?:\/\/[^\s\]]+|\[[^\]\n]*\]|(?:오전|오후|오늘|내일|모레|이번 주|다음 주)|\d+(?:[.,:/~-]\d+)*(?:월|일~|일|시|분|원|층|호|명|까지)?/g) ?? []).join("|");
}
export function sameFacts(a:string,b:string) {
  const detail=/^(?:주제|강사|장소|대상|신청(?: 방법| 마감)?|마감|일시|시간|회비|(?:현장\s*)?참가비)(?:\s*[:：]|[은는] )|^강사로는 | 주제로 .+ 강해가 진행됩니다/;
  const roster=/형제자매님들입니다|통독 범위는| 님(?:이 새가족 과정을 수료하셨습니다|이 뉴웨이브에 새로 등록하셨습니다|을 소개합니다)/;
  const news=/님의 (?:전출 소식을|결혼을)|님께 따뜻한 인사를/;
  const keyLines=(s:string)=>s.split("\n").map(l=>l.replace(/^(먼저|마지막으로|다음으로|이어서), /,""))
    .filter(l=>detail.test(l) || roster.test(l) || news.test(l)).join("\n");
  const left=comparableSchedule(spokenFormatting(a)), right=comparableSchedule(spokenFormatting(b));
  return facts(left)===facts(right) && keyLines(left)===keyLines(right);
}
export const incomplete = /(?:\{\{|\}\}|___|TBD|TODO|확인 필요|미정|\[(?:입력|이름|날짜|설교|명단|미확인)|<[^>]+>)/i;
export function isItem(block:string) { return /^\d+\. [^\n]+\n/.test(block); }
export function numberItem(block:string,index:number,count:number) {
  return block.replace(/^\d+\. /,index+". ")
    .replace(/^([^\n]+\n)(먼저|마지막으로|다음으로|이어서), /,(_,heading)=>heading+transition(index,count));
}
export function numberItems(blocks:string[]) {
  const count=blocks.filter(isItem).length;
  let n=0;
  return blocks.map(block=>isItem(block)?numberItem(block,++n,count):block);
}

export function reorder(blocks:string[],i:number,offset:number) {
  const next=[...blocks];
  const j=i+offset;
  if (!isItem(next[i]) || !isItem(next[j])) return blocks;
  [next[i],next[j]]=[next[j],next[i]];
  return numberItems(next);
}

export type ScriptPosition = { phase:"start"|"end"; number:number };

// Only the standalone opening roster has a flexible spoken ending. Match
// every name against the approved list, in order, before comparing other facts.
function matchOpeningRoster(original:string, edited:string) {
  const stripLead=(line:string)=>line.replace(/^(먼저|마지막으로|다음으로|이어서), /,"").trim();
  const rosters=original.split("\n").map(stripLead).filter(line=>line.endsWith(" 형제자매님들입니다."));
  if (!rosters.length) return edited;
  let seen=0;
  const lines=edited.split("\n").map(line=>{
    const parts=/^(.+?)(?:\s*형제자매님들|님들?)입니다[.!]?$/.exec(stripLead(line));
    if (!parts) return line;
    const expected=rosters[seen++];
    if (!expected) return line;
    const names=expected.slice(0,-" 형제자매님들입니다.".length).split(", ");
    const spoken=normalizeRoster(parts[1]).split(", ");
    if (names.length!==spoken.length ||
        names.some((name,i)=>spoken[i]!==name && spoken[i]!==name+"님")) return null;
    return expected;
  });
  return seen===rosters.length && !lines.includes(null) ? lines.join("\n") : null;
}

// Manual revisions are reviewed by the host, not matched to generated wording.
// The publication RPC requires the opening greeting on every published script.
function manualScriptIssue(text:string) {
  if (!text.trim() || text.length>30000) return "wwScriptLimit";
  if (!text.startsWith("할렐루야!")) return "mcOpeningRequired";
  if (!text.slice("할렐루야!".length).trim() || text.includes("[확인 필요")) return "mcManualIncomplete";
}

export function publicationIssue(host:Host,text:string,rows?:Notice[],locate?:(position:ScriptPosition)=>void) {
  if (host.source.startsWith("draft:")) return "mcWaitReapproval";
  if (host.manual) return manualScriptIssue(text);
  if (rows && !matchesAnnouncementRoster(host,rows)) return "mcNames";
  return scriptIssue(host,text,rows,locate);
}

export function scriptIssue(host:Host,text:string,rows?:Notice[],locate?:(position:ScriptPosition)=>void) {
  return validateScript(host,text,rows,locate,false);
}

// Only draft generation may retain the exact missing-sermon invitation.
// Other incomplete fields, source facts, ordering and publication still fail.
export function scriptDraftIssue(host:Host,text:string,rows?:Notice[]) {
  return validateScript(host,text,rows,undefined,!hasSermon(host));
}

function validateScript(host:Host,text:string,rows:Notice[] | undefined,locate:((position:ScriptPosition)=>void) | undefined,missingSermon:boolean) {
  if (!missingSermon && !hasSermon(host) && text.includes(sermonGreetingPlaceholder)) return "mcMissing";
  const checkText=(value:string)=>missingSermon ? value.replace(sermonGreetingPlaceholder,"") : value;
  if (!text.trim() || text.length>30000 || incomplete.test(checkText(text)) || !text.startsWith("할렐루야!") ||
      text.split(divider).length>2 || !(text.includes(stand) || text.includes(legacyStand))) return "mcInvalid";
  const actual=splitScript(text);
  const oldEnding=actual.start.at(-1)?.endsWith(legacyStand) ?? false;
  if (!matchesGreeting(actual.start[1],host,oldEnding) || (!oldEnding && !actual.start.at(-1)?.endsWith(stand))) return "mcGreeting";
  if (actual.start[0].includes("[목사님 기도]") || text.includes("\r")) return "mcInvalid";
  if (!actual.start.at(-1)?.includes(finish)) return "mcInvalid";
  if ((text.match(/\[목사님 기도\]/g)?.length ?? 0)!==Number(host.closing && host.prayer) ||
      (text.includes("[목사님 기도]") && !text.endsWith("[목사님 기도]"))) return "mcPrayer";
  if (!host.closing && actual.end.length) return "mcInvalid";
  // Fixed words are not interchangeable with fact-equivalent paraphrases.
  // Retained old drafts must be regenerated or explicitly edited before publication.
  if (actual.end.length && (actual.end[0]!==closingStart+"\n"+closingWelcome ||
      actual.end.at(-1)!==closingWords(host))) return "mcInvalid";
  for (const ritual of host.closing?closingItems(host):[]) {
    if (!actual.end.some(b=>b.endsWith(ritual.body) || (ritual.title==="성경 통독" &&
      b.replace(/\d{1,2}월\s*성경 통독을 마치신 분들을/,"지난달 통독을 마치신 분들을").endsWith(ritual.body)))) return "mcNames";
  }
  if (host.closing && names(host.birthdays) && (text.split("[축복 찬양]").length!==2 ||
      actual.end.some(b=>b.includes("[축복 찬양]") && /박수|곡명/.test(b)))) return "mcNames";
  if (!rows) return;
  const expected=splitScript(createScript(rows,host));
  if (!expected.start.length || incomplete.test(checkText(combine(expected.start,expected.end)))) return "wwScriptError";
  for (const phase of ["start","end"] as const) {
    if (expected[phase].length!==actual[phase].length) return "mcOrder";
    const pool=expected[phase].filter(isItem);
    for (const [i,block] of actual[phase].entries()) {
      // The exact invitation above already includes the manually supplied or legacy topic.
      if (phase==="start" && i===1) continue;
      if (!isItem(expected[phase][i])) {
        if (isItem(block) || !sameFacts(expected[phase][i],block) || (phase==="end" && i===0 && block!==expected[phase][i])) return "mcInvalid";
        continue;
      }
      const [heading,...lines]=block.split("\n");
      const title=heading.replace(/^\d+\. /,"");
      const index=pool.findIndex(b=>b.split("\n")[0].replace(/^\d+\. /,"")===title);
      const number=actual[phase].slice(0,i+1).filter(isItem).length;
      if (index<0 || !heading.startsWith(number+". ")) {
        locate?.({phase,number});
        return "mcOrder";
      }
      const body=pool.splice(index,1)[0].split("\n").slice(1).join("\n");
      const spoken=lines.join("\n");
      const comparable=phase==="start" ? matchOpeningRoster(body,spoken) : spoken;
      if (comparable===null || !sameFacts(body,comparable) || !lines.join("").replace(/^(먼저|마지막으로|다음으로|이어서), /,"").trim()) {
        locate?.({phase,number});
        return comparable===null ? "mcNames" : "mcFacts";
      }
    }
  }
}
