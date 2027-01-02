import "server-only";

import type { getRequestAuth } from "./supabase/request-auth";
import { shiftWeek } from "./weekly-worship";
import type { prepareScript } from "./worship-script-ai";

type Client = Awaited<ReturnType<typeof getRequestAuth>>["supabase"];
type Plan = ReturnType<typeof prepareScript>;
const historyWeeks=12;
const categories={
  welcome:/새\s*가족|첫\s*방문/,
  wedding:/결혼|혼인/,
  farewell:/전출|송별/,
  event:/사경회|세미나|수련회|집회|특강|강의|캠프|모임|MT|행사/i,
  registration:/신청|참가|등록|모집/,
};
type Category=keyof typeof categories | "notice";
const category=(title:string):Category=>
  (Object.keys(categories) as (keyof typeof categories)[]).find(key=>categories[key].test(title)) ?? "notice";
type Sample={kind:Category; speech:string};

// Only fixed choices leave this module. No source titles, substrings, numbers,
// embeddings, author identifiers or previous instructions enter a prompt.
function inspectPublished(text:string) {
  const samples:Sample[]=[];
  for (const block of text.replace(/\r\n/g,"\n").split(/\n(?=[ \t]*\d{1,3}[.)]\s)/)) {
    const item=/^\s*\d{1,3}[.)][ \t]+([^\n]+)\n([\s\S]+)/.exec(block);
    if (!item) continue;
    const speech=item[2].split(/\n\s*\n/)[0].split("\n")
      .filter(line=>!/^(\s*\[|https?:|www\.)|형제자매님들입니다/.test(line)).join("\n").trim();
    if (speech && /[가-힣]/.test(speech)) samples.push({kind:category(item[1]),speech});
  }
  if (!samples.length) return;
  const greeting=/['‘“]([^'’”\n]{1,120})['’”]\s*(?:이?라고|하며)\s*인사/.exec(text)?.[1];
  return {samples,greeting};
}

type WeekStyle=NonNullable<ReturnType<typeof inspectPublished>>;
// Give each Sunday one vote per choice. A tie favors the latest publication.
function vote<T extends string>(weeks:WeekStyle[],choose:(week:WeekStyle)=>T|undefined):T|undefined {
  const counts=new Map<T,number>();
  for (const week of weeks) {
    const choice=choose(week);
    if (choice) counts.set(choice,(counts.get(choice) ?? 0)+1);
  }
  return [...counts].sort((a,b)=>b[1]-a[1])[0]?.[0];
}

function styleFor(weeks:WeekStyle[],kind?:Category) {
  const speech=({samples}:WeekStyle)=>samples.filter(s=>!kind || s.kind===kind).map(s=>s.speech).join("\n");
  const tone=vote(weeks,w=>{
    const s=speech(w);
    const gentle=s.match(/(?:해요|세요|게요|이에요|예요)[.!?]/g)?.length ?? 0;
    const formal=s.match(/(?:니다|시오)[.!?]/g)?.length ?? 0;
    if (gentle || formal) return gentle>=formal ? "부드러운 해요체" : "단정한 합니다체";
  });
  const length=vote(weeks,w=>{
    const sentences=speech(w).split(/[.!?\n]+/).map(s=>s.trim()).filter(Boolean);
    if (sentences.length) return sentences.join("").length/sentences.length<36 ? "짧은 문장으로 호흡을 나누기" : "관련 정보를 한 문장으로 연결하기";
  });
  const invitation=vote(weeks,w=>{
    const s=speech(w);
    if (/함께.{0,30}(?:소망|바라|좋겠|기대)/.test(s)) return "함께하고 싶은 마음을 담은 권면";
    if (/(?:참석|신청|등록|참여).{0,25}(?:주세요|바랍니다|부탁)/.test(s)) return "간결한 참여 요청";
  });
  const intro=vote(weeks,w=>{
    const s=speech(w);
    if (/소식을 전해 드립니다|소식을 전해드립니다/.test(s)) return "소식을 전해 드립니다";
    if (/안내드립니다|안내해 드립니다/.test(s)) return "안내해 드립니다";
    if (/안내입니다/.test(s)) return "안내입니다";
  });
  return {tone,length,invitation,intro};
}

export function personalizeScript(plan:Plan,published:string[]) {
  const weeks=published.slice(0,historyWeeks).map(inspectPublished).filter((w):w is WeekStyle=>!!w);
  if (!weeks.length) return 0;
  const general=styleFor(weeks);
  const directions:string[]=[];
  if (plan.sermonReady) {
    const greeting=vote(weeks,({greeting})=>greeting && /(?:해요|아요|어요|세요)[.!?]?$/.test(greeting)
      ? "해요체" : greeting && /(?:시다|니다)[.!?]?$/.test(greeting) ? "격식체" : undefined);
    if (greeting) directions.push("회중 인사는 "+greeting);
  }
  const kinds=new Set(plan.input.items.map(item=>category(item.title)));
  const styles=new Map<Category,ReturnType<typeof styleFor>>();
  function categoryStyle(kind:Category) {
    const cached=styles.get(kind);
    if (cached) return cached;
    const value=styleFor(weeks,kind);
    styles.set(kind,value);
    return value;
  }
  for (const kind of kinds) {
    const local=categoryStyle(kind);
    const ids=plan.input.items.filter(item=>category(item.title)===kind).map(item=>item.id);
    const choices=[local.tone ?? general.tone,local.length ?? general.length,
      local.intro && "도입은 ‘"+local.intro+"’ 선호",local.invitation && "참여 안내가 있을 때 "+local.invitation];
    directions.push("[id "+ids.join(", ")+"] "+choices.filter(Boolean).join(", "));
  }
  if (directions.length) plan.input.style=directions.join("\n");

  // Protected local copy never goes to the provider. Change only optional
  // template phrases, keeping source facts, names, stage cues and ritual lines.
  let adapted=false;
  const blocks=plan.base.text.split("\n\n");
  for (const [i,block] of blocks.entries()) {
    const title=/^\d+\. (.+)\n/.exec(block)?.[1];
    if (!title) continue;
    const kind=category(title);
    const style=categoryStyle(kind);
    let next=block;
    if (kind==="event" && style.intro && block.includes("\n강사")) {
      const label=title.replace(/\s*안내$/,"");
      next=next.replace(label+" 소식을 전해 드립니다.\n",()=>label+" "+style.intro+".\n");
    }
    if (kind==="welcome" && style.tone==="단정한 합니다체")
      next=next.replace(/\n따뜻한 박수로 축하하고 환영해 주세요!$/,"\n따뜻한 축하와 환영의 박수 부탁드립니다!");
    if ((kind==="wedding" || kind==="farewell") && style.tone==="단정한 합니다체")
      next=next.replace(/함께 기도해 주세요\.$/,"함께 기도해 주시기 바랍니다.");
    if (block!==next) {blocks[i]=next;adapted=true;}
  }
  if (adapted) plan.base.text=blocks.join("\n\n");
  return directions.length || adapted ? weeks.length : 0;
}

// The caller already checked current-week editing rights and claimed quota.
// Read only on a user-requested generation, once for both AI attempts. Use the
// signed-in viewer's publication gate, with no version history or shared cache.
export async function applyPublishedStyle(client:Client,day:string,plan:Plan) {
  const published:string[]=[];
  const signal=AbortSignal.timeout(3500);
  try {
    for (let offset=1;offset<=historyWeeks && !signal.aborted;offset+=3) {
      const batch=await Promise.all([0,1,2].map(async n=>{
        const sunday=shiftWeek(day,-offset-n);
        const query=client.rpc("worship_week",{p_day:sunday});
        const {data,error}=await query.abortSignal(signal);
        if (error || data?.day!==sunday) return;
        const text=data.tasks?.script?.published;
        return typeof text==="string" && text.length<=30000 ? text : "";
      }));
      if (batch.some(s=>s===undefined)) break;
      for (const script of batch) if (script) published.push(script);
    }
  } catch {
    // A missing archive must not block the current service.
  }
  return personalizeScript(plan,published);
}
