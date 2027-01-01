import { accepts, brief, designSet, studioPlan, type Plan } from "./design-ideas";
import { themes, type Slide, type Theme } from "./slide-design";

export type Idea = Pick<Slide,"title"|"body"|"phase"|"theme"> & {plan:Plan};

export function proofRow(item:Idea) {
  if (!item || typeof item.title!=="string" || !item.title.trim() || item.title.length>120 ||
    typeof item.body!=="string" || !item.body.trim() || item.body.length>600 ||
    typeof item.theme!=="string" || !Object.hasOwn(themes,item.theme) ||
    !["start","end"].includes(item.phase)) throw Error("item");
  const {title,body,theme,phase}=item;
  // Older comparison files could select the red-disc artwork.
  const plan=item.plan?.editorial===139 ? {...item.plan,editorial:studioPlan(theme).editorial} : item.plan;
  const seed:Slide={title,body,phase,theme,url:"",checked:false,review:true};
  if(!plan || !accepts(brief(seed,"auto"),plan)) throw Error("plan");
  return {seed,plan,designs:designSet(seed,theme,plan)};
}
export function readProof(raw:string) {
  const data=JSON.parse(raw);
  if(data?.format!=="newave-ideas-1" || typeof data.day!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(data.day) ||
    !Array.isArray(data.items) || data.items.length<1 || data.items.length>12) throw Error("format");
  const revision=Number.isSafeInteger(data.revision) && data.revision>0 ? Number(data.revision) : 1;
  return {day:data.day as string,revision,rows:(data.items as Idea[]).map(proofRow)};
}
export function exampleProof(){
  const samples:[Theme,string,string][]=[
    ["sky","주일예배 환영","함께 예배드리는 모든 분을\n주님의 이름으로 환영합니다"],
    ["desk","새가족 등록 안내","처음 오신 분은 예배 후\n안내 데스크로 와 주세요"],
    ["flowers","반가워요!","새롭게 함께하게 된\n새가족을 환영해 주세요"],
    ["night","새해 첫 예배","1월 3일 주일 · 본당\n함께 기도하며 새해를 열어요"],
    ["group","새로운 순 배정","이번 주는 순별로 모여요\n다음 주일에 새 순을 발표합니다"],
    ["trip","겨울 수련회","1월 22일 금요일 저녁 7시\n새 순원과 함께 신청해 주세요"],
    ["letter","감사합니다","한 해 동안 함께해 주신\n모든 봉사자께 감사드립니다"],
  ];
  return {day:"2027-01-03",rows:samples.map(([theme,title,body])=>proofRow({
    theme,title,body,phase:theme==="letter"?"end":"start",plan:studioPlan(theme),
  }))};
}
