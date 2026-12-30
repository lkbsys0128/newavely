import {names,pages,sourceId,modified} from "./pages.ts";
export function sunday(d:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return false;
 const dt=new Date(d+"T00:00:00Z");
 return dt.getUTCDay()===0&&dt.toISOString().slice(0,10)===d
}

function compact(s:string){return s.replace(/[\s·!()]/g,"").replace(/^뉴웨이브/,"").toLowerCase()}

export function recommend(label:string,text:string){
 const t=compact(label),many=/[·,、]|외\s*\d/.test(text);
 if(/새가족/.test(t)){
  if(t.includes("수료"))return many?48:9;
  if(t.includes("만찬"))return /장소|홀|시까지/.test(text)?49:26;
  if(/환영|소개/.test(t)||!/(장소|만남|웰컴|예배 후)/.test(text)&&many)return many?8:47;
  return 2
 }
 if(/생일/.test(t))return text.split(/[·,、]/).length>4?39:14;
 if(/예배환영|환영인사/.test(t))return 1;
 if(/송구영신|예배/.test(t))return /추수감사/.test(t)?45:27;
 if(/순배정|순모임/.test(t))return 3;
 if(/^mt|수련회/.test(t))return 5;
 if(/수요기도/.test(t))return 41;
 if(/월간기도|월례기도/.test(t))return 11;
 if(/완독/.test(t))return 19;
 if(/통독/.test(t))return 10;
 if(/공동의회/.test(t))return 33;
 if(/whiteelephant/.test(t))return 51;
 if(/감사|인사|간식/.test(t))return 16;
 if(/친교|모임|나눔/.test(t))return 40;
 return 0;
}

type Row={phase:"start"|"end"|"other";title:string;body:string;url:string};
export function prepare(rows:Row[],choices?:number[]){
 if(!Array.isArray(rows)||rows.length>50)throw Error("SOURCE");
 const src=rows.map((r,i)=>({...r,idx:i})).filter(r=>r.phase!=="other");
 if(src.some((r,i)=>!["start","end"].includes(r.phase)||(r.phase==="start"&&src[i-1]?.phase==="end")))throw Error("SOURCE");
 if(!src.length||src.length>16||choices&&choices.length!==src.length)throw Error("LIMIT");
 const used=new Set<number>(),alt:Record<number,number>={2:43,14:39,39:14,26:49,49:26};
 return src.map((r,i)=>{
  const label=r.title.trim(),text=r.body.trim();
  const candidate=recommend(label,text);
  const n=choices?choices[i]:used.has(candidate)?alt[candidate]||0:candidate;
  const flagged=!label||!text||label.length>55||text.length>240||r.url!==""||/https?:|교적부 참고|이번\s*주\s*없음|개인적|내부용|구두 전용|QR|[0-9]{3}[- ]\d{3,4}-\d{4}/i.test(label+text);
  if(choices&&(flagged||!Number.isInteger(n)||!names[n]||used.has(n)))throw Error("REVIEW");
  const templateNumber=used.has(n)?0:n;
  used.add(n);
  return {number:i+1,sheetRow:r.idx+1,phase:r.phase,label,text,templateNumber,pageId:pages[templateNumber],flagged};
 });
}
export function build(date:string,revision:number,version:string,rows:Row[],choices:number[]){
 return {date,revision,version,kind:"ads",sourceId,sourceModified:modified,rows:prepare(rows,choices)};
}
