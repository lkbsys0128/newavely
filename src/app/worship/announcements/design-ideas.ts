import { getArt, type Cover } from "./art-catalog";
import { coverFrame, type Scene } from "./layer-cover";
import type { Slide, Theme } from "./slide-design";

export const moods = ["auto","bright","quiet","bold"] as const;
export type Mood = typeof moods[number];
export const options = ["A","B","C"] as const;

// Each visual family has its own quiet area and typography. Never borrow a
// date, address or call to action from the artwork sample or model output.
const recipes = {
  sky:     ["dove", "Welcome", 112, 132, "A"],
  desk:    ["hands", "Hello", 111, 108, "C"],
  flowers: ["bloom", "Welcome", 104, 116, "B"],
  night:   ["city", "Worship", 140, 136, "A"],
  group:   ["friends", "Together", 102, 114, "A"],
  trip:    ["lake", "GETAWAY", 113, 107, "A"],
  letter:  ["bow", "Thank you", 110, 134, "C"],
  notice:  ["city", "NEWAVE", 148, 138, "B"],
  dawn:    ["dove", "Prayer", 122, 132, "C"],
  scripture:["city", "The Word", 115, 129, "C"],
  recruit: ["friends", "JOIN US", 143, 126, "B"],
  mission: ["lake", "Mission", 121, 138, "B"],
  course:  ["hands", "NEWAVE", 137, 108, "C"],
  table:   ["friends", "Together", 114, 128, "A"],
  birthday:["bloom", "Celebrate", 119, 116, "A"],
  giving:  ["bow", "Giving", 112, 116, "C"],
} as const satisfies Record<Theme, readonly [Scene,string,number,number,typeof options[number]]>;

export type Plan = {
  scene: Scene;
  palette: "original" | "cobalt" | "butter" | "pine" | "rose";
  font: "poster" | "italic";
  size: number;
  overlap: number;
  graphic: number;
  editorial: number;
  pick: typeof options[number];
};

const colors = {
  cobalt:["#153ecd","#fff8e8"], butter:["#ffe889","#181822"],
  pine:["#e0eedc","#003e32"], rose:["#ffe4e7","#761535"],
} as const;

export function brief(slide: Slide, mood: Mood) {
  const {theme,phase,body,title,url} = slide;
  const [scene,,graphic,editorial] = recipes[theme];
  const copy=(title+" "+body).normalize("NFKC");
  // A syllable such as 시 in 시청 is not a time. Distinguish an invitation
  // to register from a greeting for people who have already registered.
  const hasTime=/(?:^|[^0-9])(?:[01]?\d|2[0-3])\s*(?:시(?!간)|:\s*[0-5]\d|[ap]\.?m\.?\b)|(?:^|\s|오전|오후|저녁|아침|새벽)(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|열한|열두)\s*시(?!간)|정오|자정|\b(?:noon|midnight)\b/i.test(copy);
  const signUp=/^새(?:가족|신자)등록$/.test(title.replace(/\s/g,"")) || /신청|RSVP|\b(?:register|registration|sign[ -]?up)\b|등록\s*(?:안내|신청|방법|마감|기간|부탁|링크|해\s*주(?:세|시)|하세요|바랍니다|접수)/i.test(copy);
  const scenes = [...new Set([scene, ...(
    ["flowers","birthday","letter","giving"].includes(theme) ? ["bow","bloom"] as const :
      ["night","sky","dawn","scripture"].includes(theme) ? ["dove","city"] as const :
        ["trip","mission","group"].includes(theme) ? ["friends","lake"] as const :
          ["hands","city"] as const)])];
  const art = (ids:number[]) => [...new Set(ids)].map(id=>{
    const a=getArt(id)!;
    return {id, name:a.name,face:a.face,color:a.color,anchor:"cover" in a ? (a as Cover).cover.anchor : "c"};
  });
  return {
    theme,phase,mood,qr:!!url,sceneOptions:scenes,
    titleLength:title.length,bodyLength:body.length,
    hasTime,signUp,
    graphicOptions:art([graphic, theme==="trip" ? 150 : theme==="group" ? 118 : 115, 112]),
    editorialOptions:art([editorial, 132, theme==="letter" ? 116 : 131]),
  };
}

export function studioPlan(theme:Theme, mood:Mood="auto"):Plan {
  const [scene,,,,pick] = recipes[theme];
  const variant = mood==="bold" ? "cobalt" : mood==="quiet" ? "pine" : mood==="bright" ? "butter" : "original";
  const {cover}=coverFrame(scene,false);
  return {scene, font:mood==="quiet" ? "italic" : mood==="bold" ? "poster" : cover.face==="italic"?"italic":"poster",
    palette:variant, size:mood==="quiet"?83:100, overlap:mood==="quiet"?20:42,
    graphic: recipes[theme][2], editorial: recipes[theme][3], pick:mood==="auto"?pick:mood==="quiet"?"C":mood==="bold"?"B":"A"};
}

export function accepts(briefing:ReturnType<typeof brief>,plan:Plan) {
  return briefing.sceneOptions.includes(plan.scene) && plan.graphic!==plan.editorial &&
    briefing.graphicOptions.some(a=>a.id===plan.graphic) && briefing.editorialOptions.some(a=>a.id===plan.editorial) &&
    (typeof plan.palette==="string" && (plan.palette==="original" || Object.hasOwn(colors,plan.palette))) && (plan.font==="italic"||plan.font==="poster") &&
    Number.isInteger(plan.size)&&plan.size>=75&&plan.size<=100&&Number.isInteger(plan.overlap)&&plan.overlap>=0&&plan.overlap<=65 &&
    options.includes(plan.pick);
}

export function designSet(slide:Slide, theme:Theme, plan:Plan):Slide[] {
  const base:Slide={...slide,checked:false,review:true,photo:undefined,finished:undefined,frame:undefined,composition:"print",artId:undefined,theme};
  const frame=coverFrame(plan.scene,!!slide.url);
  if(!slide.url && slide.title.replace(/\s/g,"").length>=7) frame.title.size=100;
  Object.assign(frame.cover,{text:recipes[theme][1],face:plan.font,size:plan.size,overlap:plan.overlap});
  if(plan.palette!=="original") [frame.cover.sky,frame.cover.color]=colors[plan.palette];
  return [{...base,frame}, ...[plan.graphic,plan.editorial].map(id=>({...base,artId:id,theme:getArt(id)!.theme}))];
}
export type DesignBrief = ReturnType<typeof brief>;
