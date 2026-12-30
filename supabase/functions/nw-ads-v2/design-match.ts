// Preview catalog, pinned to the approved source. Sibling layouts from the same
// illustration family are available manually but never count as a new design.
const families: Record<number,number> = {43:2,47:8,48:9};
const family=(n:number)=>families[n]??n;
type Tone="festive"|"quiet"|"warm"|"formal";
type Topic={sample:string; pages:number[]; tone:Tone; tag:string};
const topics:Topic[]=[
  {sample:"예배 환영 환영 인사 Welcome to Newave",pages:[],tone:"warm",tag:"welcome"},
  {sample:"새가족 등록 환영 소개",pages:[8,2,16,3],tone:"warm",tag:"new"},
  {sample:"새가족 예배 후 안내 장소 모임 등록 공지",pages:[2,3,8,16],tone:"warm",tag:"new"},
  {sample:"새가족 수료 수료식 졸업 축하",pages:[9,16,3],tone:"festive",tag:"graduation"},
  {sample:"새가족 만찬 저녁 식사 초대",pages:[49,26],tone:"warm",tag:"meal"},
  {sample:"생일 생신 생일자 생일 축하",pages:[14,39],tone:"festive",tag:"birthday"},
  {sample:"간식 섬김 후원 개인 감사 인사 선물",pages:[16,7,3],tone:"warm",tag:"thanks"},
  {sample:"성경 통독 완독자 완독 축하 명단",pages:[19,10,16,3],tone:"festive",tag:"reading"},
  {sample:"성경 읽기 말씀 통독 참여 신청",pages:[10,3,41],tone:"quiet",tag:"reading"},
  {sample:"월간 월례 수요 새벽 특별 기도회 기도 모임",pages:[41,11,27,3],tone:"quiet",tag:"prayer"},
  {sample:"송구영신 신년 성탄 연합 가정 주일 예배 안내",pages:[27,41,3],tone:"quiet",tag:"service"},
  {sample:"추수감사절 추수 감사 예배",pages:[45,27,3],tone:"warm",tag:"thanksgiving"},
  {sample:"수련회 MT 엠티 여름 캠프 친교 행사 레크리에이션",pages:[5,40,3],tone:"festive",tag:"event"},
  {sample:"순 배정 순모임 친교 나눔 모임 안내",pages:[40,3,33],tone:"warm",tag:"groups"},
  {sample:"공동의회 회의 예배 변경 시간 장소 일정 공지 안내",pages:[33,3,27],tone:"formal",tag:"notice"},
  {sample:"화이트 엘리펀트 White Elephant 선물 교환",pages:[51,40,16],tone:"festive",tag:"gift"},
];
const layouts:Record<number,[Tone,number]>={
  2:["warm",150],3:["formal",240],5:["festive",90],7:["festive",65],8:["warm",95],
  9:["warm",140],10:["quiet",140],11:["quiet",110],14:["festive",110],16:["warm",150],
  19:["festive",160],26:["warm",90],27:["quiet",180],33:["formal",135],39:["festive",240],
  40:["festive",110],41:["quiet",190],45:["warm",110],49:["warm",190],51:["festive",130],
};
function compact(s:string){
  return s.normalize("NFC").toLowerCase().replace(/뉴웨이브|[^가-힣a-z0-9]/g,"");
}
function grams(s:string){
  const g=new Set<string>();
  for(let i=1;i<s.length;i++)g.add(s.slice(i-1,i+1));
  return g;
}
// Nearest labelled example by weighted character bigrams. A short title
// outweighs boilerplate in a long body. Don't invent a class for weak matches.
const samples=topics.map(t=>({...t,features:grams(compact(t.sample))}));
function classify(title:string,body:string){
  if(/예배환영|환영인사|welcometonewave/.test(title)&&!title.includes("새가족"))return;
  const a=grams(title),b=grams(body);
  const scores=samples.map(t=>{
    let score=0,anchors=0;
    for(const word of t.features){
      const weight=/공지|안내|모임|특별|축하|장소|시간/.test(word)?0.22:1;
      if(a.has(word)&&weight===1)anchors++;
      score+=weight*(a.has(word)?4:b.has(word)?1:0);
    }
    return {topic:t,score:anchors?score:0};
  });
  const best=scores.sort((x,y)=>y.score-x.score)[0];
  if(title.includes("새가족")&&!/수료|만찬|식사|저녁|졸업/.test(title))return samples[/등록|환영|소개/.test(title)?1:2];
  if(best.score>=3.5&&best.topic.tag!=="welcome")return best.topic;
}
export type Suggestion={page:number;tag:string;tone:Tone;length:number;seen:boolean};
export function rankDesigns(row:{label:string;text:string;templateNumber:number},recent:number[]){
  const title=compact(row.label);
  const topic=classify(title,compact(row.text));
  if(!topic)return [];
  const tone:Tone=/기도|묵상/.test(title)?"quiet":/축하|축제/.test(title)?"festive":topic.tone;
  const length=Array.from(row.text.trim()).length;
  const load=length+Math.max(0,row.text.split(/[·,、]/).length-4)*5+(row.text.split("\n").length-1)*10;
  const history=recent.map(family);
  return topic.pages.flatMap((page,index)=>{
    const [style,capacity]=layouts[page];
    if(family(row.templateNumber)===page||load>capacity)return [];
    // A previously used family is less desirable, especially a recent one.
    const used=history.indexOf(page);
    const score=30-index*4+(tone===style?6:0)-Math.abs(capacity-load)/24-
      (used<0?0:Math.max(6,17-used*2));
    return [{page,score,tag:topic.tag,tone,length,seen:used!==-1}];
  }).sort((a,b)=>b.score-a.score||a.page-b.page).map(({page,tag,tone,length,seen})=>({page,tag,tone,length,seen}));
}
export function nextDesign(ranked:Suggestion[],choices:number[],original:number){
  const used=new Set([...choices,original].map(family));
  return ranked.find(x=>!used.has(family(x.page)));
}
