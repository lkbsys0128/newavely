import { closingStart, closingWelcome, closingFinish, closingPrayerWords, prayerCue, introduce, spokenFormatting } from "../../agent/newavely-worship-host/scripts/reading";
import { divider, draftFromAnnouncements, hostFields, hasSermon, incomplete, isItem, sameFacts, scriptDraftIssue, updateGreeting, type Host } from "./worship-mc";
import { announcementRosters } from "./worship-rosters";
import { polishCandidates, polishSources, privacyCheck, scheduleAndLinks } from "./worship-mc-polish";
import type { Notice } from "./worship-materials";

type Line = { id:string; phase:"start"|"end"; title:string; body:string; mode:"notice"|"welcome"|"visit" };
export type ScriptInput = { day:string; title:string; passage:string; style?:string; items:Line[] };
export type ScriptResponse = { greeting:string; items:{id:string;text:string;warnings:string[]}[]; warnings:string[] };

const prefix=/^(먼저|마지막으로|다음으로|이어서), /;
const privateLine=/형제자매님들입니다\.$/;
const invalid=/[\r<>[\]#*`]|\n\s*\n|^\s*(?:[-•●▶]|\d+\.\s|(?:먼저|이어서|마지막으로|다음으로|다음은)[, ])/m;
const logistics=/(?:저녁|새벽|아침|본당|예배실|(?:동쪽|서쪽|남쪽|북쪽|지하|지상|야외|실내)?\s*주차장|친교실|소예배실|체육관|교육관|비전홀|웰컴팀|목사님|팀장님|빌딩\s*\d+|참석\s*여부\s*등록|링크트리|온라인|오프라인|지난\s*주|다음\s*주|이번\s*주|오늘|마감|신청)/gi;

function preservesDetails(source:string,spoken:string) {
  const terms=(s:string)=>[...new Set((spokenFormatting(s).match(logistics)??[]).map(t=>t.replace(/\s/g,"").toLowerCase()))].sort().join("|");
  const schedule=(s:string)=>scheduleAndLinks(s).replace(/\s/g,"");
  return sameFacts(source,spoken) && terms(source)===terms(spoken) && schedule(source)===schedule(spoken);
}

// Every input line comes from the verified snapshot. Neither the caller's draft
// nor the private portions of the ceremonial sections are included in the request.
export function prepareScript(day:string,source:string,sermon:Pick<Host,"title"|"passage"> | null | undefined,rows:Notice[],confirmed=true,includeSavedDraftRoster=false) {
  const base=draftFromAnnouncements(rows,{...hostFields(day,sermon),source},"all","",confirmed,includeSavedDraftRoster);
  const {host,text}=base;
  const blocks=text.split("\n\n");
  const {notices,roster,privateNames}=announcementRosters(rows,true);
  const openingNames=notices.filter(row=>row.phase==="start").flatMap(row=>row.body.split("\n"))
    .filter(line=>privateLine.test(line)).map(line=>line.replace(privateLine,""));
  const protectedHost={...host,...roster,guests:[...openingNames,...privateNames,roster.guests].join(", ")};
  const candidates=polishCandidates(text,protectedHost);
  const items:Line[]=polishSources(text,protectedHost,rows,candidates.map(item=>item.id)).map(item=>{
    // The legacy template adds a canned introduction to bullet lists. It is
    // neither a fact nor part of the source the model should paraphrase.
    const row=rows.find(r=>r.phase===item.phase && r.title===item.title);
    const intro=row ? introduce(row.title,row.body) : "";
    return {...item,body:item.body.slice(intro.length),mode:"notice"};
  });
  // Pending text is less trusted than approved content. Keep all ceremonial
  // blocks, private links, internal notes and possible personal details local.
  const pendingPrivate = /비공개|내부\s*(?:용|메모|공유)|기밀|개별|개인|연락처|주소|기록|건강|상담|돌봄|심방|헌금자|기부자|계좌|송금|전화|https?:|www\.|@|\b(?:confidential|internal|private|address|phone|email)\b/i;
  if (!confirmed) {
    for (let i=items.length-1;i>=0;i--) {
      const row=items[i];
      if (pendingPrivate.test(row.title+"\n"+row.body)) items.splice(i,1);
    }
  }
  const introductions=new Map<string,string>();
  const opening=blocks.indexOf(divider);
  for (const [index,block] of blocks.entries()) {
    if (!confirmed) break;
    if (!isItem(block) || (opening>=0 && index>=opening)) continue;
    const [heading,...lines]=block.split("\n");
    const title=heading.replace(/^\d+\. /,"");
    const id=String(index);
    const matches=rows.filter(row=>row.phase==="start" && row.title===title);
    if(matches.length!==1) continue;
    // Only send generic facts for known welcome formats. Never forward
    // arbitrary strings from a private section, even with the names removed.
    const raw=matches[0].body.replace(/^[•●▪▶-]/gm,"").replace(/[\s.]/g,"");
    const nameLine=lines.at(-1);
    if (title==="새가족 환영" && /^지난주뉴웨이브에등록(?:해주신|하신|한)분들(?:이계십니다|을환영합니다)[（(][가-힣,，ㆍ·、]+[）)]$/.test(raw)
        && nameLine && privateLine.test(nameLine)) {
      items.push({id,phase:"start",title,mode:"welcome",body:"지난주 뉴웨이브에 등록한 분들을 소개합니다."});
      introductions.set(id,nameLine);
    }
    const gathering=/^오늘예배에처음오신분들과등록(?:해주신|하신)새가족분들은예배후뒤쪽웰컴팀표시(?:가있는)?장소로(?:와주시기바랍니다|와주세요)/;
    const meetings=/^처음오신분(?:은|들은)목사님과,?등록하신새가족분들은팀장님과새가족만남을(?:갖고돌아가시면감사하겠습니다|갖습니다)$/;
    if (title==="새가족 등록" && gathering.test(raw) && meetings.test(raw.replace(gathering,""))) {
      items.push({id,phase:"start",title,mode:"visit",body:"오늘 처음 오신 분과 등록한 새가족은 예배 후 뒤쪽 웰컴팀 표시가 있는 곳으로 모입니다. 처음 오신 분은 목사님과, 등록한 분은 팀장님과 만납니다."});
    }
  }
  items.sort((a,b)=>Number(a.id)-Number(b.id));
  const sermonReady=hasSermon(host);
  const input:ScriptInput={day,title:sermonReady?host.title:"",passage:sermonReady?host.passage:"",items};
  return {base,input,introductions,protectedHost,confirmed,sermonReady};
}

type Plan = ReturnType<typeof prepareScript>;
type Problem = "mcSourceMismatch" | "mcUnsafeLine" | "mcInvalidLine" | "mcUncertainLine" | "mcCopiedLine" | "mcRosterMissing" | "mcReviewOrder" | "mcReviewSpeech" | "mcReviewCue" | "mcReviewFarewell" | "mcReviewWedding";
export type Fallback = { index:number; reason:Problem };
type Review = { blocks:Map<number,string>; greeting?:string; issues:Fallback[] };

// A cheap second quality gate: no additional provider call or personal data.
export function spokenQuality(body:string) {
  const speech=body.split("\n").map(line=>line.trim()).filter(line=>line && !/^\[.+\]$|^https?:\/\/|^www\./i.test(line));
  if (!speech.length) return false;
  return speech.every(line=>{
    const plain=line.replace(/https?:\/\/\S+|www\.\S+/gi,"");
    return !/\p{Extended_Pictographic}|[\uFE0F\u200D]|^[-•●▶▪]|^\s*(?:주제|강사|일시|장소|대상|신청 방법|(?:현장\s*)?참가비)\s*[:：]/u.test(plain) &&
      !/(?:^[가-힣]{2,5}(?:\s*[,，·ㆍ、]\s*[가-힣]{2,5})+\s*$)/.test(plain.replace(prefix,"")) &&
      /(?:[.!?]|니다|세요|해요|예요|이에요|해주시길|바랍니다)\s*$/.test(plain.trim());
  });
}

export function finalQualityIssues(text:string):Fallback[] {
  const problems:Fallback[]=[];
  let number=0;
  const blocks=text.split("\n\n");
  const boundary=blocks.indexOf(divider);
  if (boundary>=0) {
    if (blocks[boundary+1]!==closingStart+"\n"+closingWelcome)
      problems.push({index:Math.min(boundary+1,blocks.length-1),reason:"mcReviewCue"});
    const end=blocks.at(-1);
    if (end!==closingFinish && end!==[closingFinish,closingPrayerWords,prayerCue].join("\n"))
      problems.push({index:blocks.length-1,reason:"mcReviewCue"});
  }
  for (const [index,block] of blocks.entries()) {
    if (block===divider) {number=0;continue;}
    if (!isItem(block)) continue;
    const [heading,...lines]=block.split("\n");
    const rosterAt=lines.findIndex(line=>privateLine.test(line));
    const incompleteRoster=rosterAt>=0 && (rosterAt===0 || !lines.slice(rosterAt+1).some(line=>/축하|환영|격려|축복/.test(line)));
    const body=lines.join("\n");
    const ordered=heading.startsWith(++number+". ") && prefix.test(lines[0] ?? "");
    let reason:Problem | undefined;
    if (body.includes("[확인 필요: 광고 명단]")) reason="mcRosterMissing";
    else if (!ordered) reason="mcReviewOrder";
    else if (incompleteRoster || !spokenQuality(body) || incomplete.test(body)) {
      reason=heading.includes("전출") ? "mcReviewFarewell" : heading.includes("결혼") ? "mcReviewWedding" : "mcReviewSpeech";
    }
    if (reason && !problems.some(problem=>problem.index===index)) problems.push({index,reason});
  }
  return problems.sort((a,b)=>a.index-b.index);
}

function checkLine(row:Line, spoken:string, privateSpeech:(text:string)=>boolean,overwrite:boolean):Problem | undefined {
  if (!spoken || spoken.length>1500 || invalid.test(spoken) || !/[가-힣]/.test(spoken) ||
      incomplete.test(spoken) || !spokenQuality(spokenFormatting(spoken))) return "mcInvalidLine";
  if (!overwrite && !preservesDetails(row.body,spoken)) return "mcSourceMismatch";
  if (row.mode==="notice") {
    if (privateSpeech(spoken)) return "mcUnsafeLine";
    if (!overwrite && spoken.replace(/\s/g,"")===row.body.replace(/\s/g,"")) return "mcCopiedLine";
  } else {
    // Roster names are reattached from the approved source, never generated.
    const generic=spoken.replace(/새\s*가족|목사님|팀장님|등록자/g,"");
    if (/@|https?:|\d|형제|자매|명단/.test(spoken) || privateSpeech(generic)) return "mcUnsafeLine";
    if (row.mode==="visit" && (!/예배\s*후/.test(spoken) || !/뒤쪽/.test(spoken) ||
        !/처음[^.\n]*?목사님/.test(spoken) || !/등록[^.\n]*?팀장님/.test(spoken))) return "mcSourceMismatch";
    if (row.mode==="welcome" && !/뉴웨이브.*등록/.test(spoken)) return "mcSourceMismatch";
  }
}

export function validGreetingTopic(greeting:string,title:string,privateSpeech:(text:string)=>boolean) {
  return !!greeting && greeting.length<=100 && /[가-힣]/.test(greeting) &&
    !/[\n"'“”‘’]|인사 나누|양옆|https?:|@|\d/.test(greeting) && !invalid.test(greeting) &&
    !incomplete.test(greeting) && !privateSpeech(greeting) && !(title.length>=6 && greeting.includes(title));
}

// Start a retry with the verified paragraphs only. A second response cannot
// replace a passing paragraph, even if it includes that paragraph's ID.
export function reviewScriptReply(plan:Plan,reply:ScriptResponse,previous?:Review,overwrite=false):Review {
  const {base,input,introductions}=plan;
  const original=base.text.split("\n\n");
  const protect=privacyCheck(plan.protectedHost);
  const privateSpeech=(s:string)=>protect(s.replace(/하나님|주님|예수님|성도님들?/g,""));
  const review:Review={blocks:new Map(previous?.blocks),greeting:plan.sermonReady?previous?.greeting:undefined,issues:[]};
  const greeting=reply.greeting.trim();
  if (plan.sermonReady && !review.greeting) {
    if (reply.warnings.length || !validGreetingTopic(greeting,input.title,privateSpeech)) {
      review.issues.push({index:1,reason:reply.warnings.length?"mcUncertainLine":"mcInvalidLine"});
    } else review.greeting=greeting;
  }
  for (const row of input.items) {
    const index=Number(row.id);
    if (review.blocks.has(index)) continue;
    const matches=reply.items.filter(item=>item.id===row.id);
    const spoken=matches[0]?.text.trim() ?? "";
    const reason=reply.warnings.length || matches[0]?.warnings.length ? "mcUncertainLine" :
      matches.length!==1 ? "mcInvalidLine" : checkLine(row,spoken,privateSpeech,overwrite);
    if (reason) {review.issues.push({index,reason});continue;}
    const [heading,...lines]=original[index].split("\n");
    const lead=prefix.exec(lines[0])?.[0];
    const names=introductions.get(row.id);
    const body=(lead ?? "")+spokenFormatting(spoken)+(names?"\n"+names+"\n따뜻한 환영의 박수 부탁드립니다!":"");
    if (!lead || (!overwrite && !sameFacts(lines.join("\n"),body))) {
      review.issues.push({index,reason:"mcSourceMismatch"});
      continue;
    }
    review.blocks.set(index,heading+"\n"+body);
  }
  return review;
}

export function assembleScript(plan:Plan,review:Review,rows:Notice[] | undefined) {
  const {base}=plan;
  const host={...base.host,greeting:plan.sermonReady ? review.greeting ?? base.host.greeting : ""};
  const blocks=base.text.split("\n\n");
  for (const [index,block] of review.blocks) blocks[index]=block;
  const text=updateGreeting(blocks.join("\n\n"),base.host,host);
  if (plan.confirmed ? scriptDraftIssue(host,text,rows) :
      (!text.startsWith("할렐루야!") || !text.trim() || text.length>30000 ||
       blocks.length!==base.text.split("\n\n").length)) return null;
  // Saved managed drafts may already contain exact source names for private
  // review; unapproved live sheets and invalid rosters retain placeholders.
  // Only the approved path can pass publication checks.
  const issues=[...review.issues];
  for (const issue of finalQualityIssues(text)) if (!issues.some(old=>old.index===issue.index)) issues.push(issue);
  return {text,host,canRetain:false,issues:issues.sort((a,b)=>a.index-b.index)};
}
