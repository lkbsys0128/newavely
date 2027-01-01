import { getArt, type Cover } from "./art-catalog";
import { brief, designSet, options, studioPlan, type Plan } from "./design-ideas";
import type { Slide } from "./slide-design";

export type WeeklyInput = {seed:Slide; plan:Plan};
type Key = "scene" | "graphic" | "editorial";

// Keep a theme's signature artwork available for its own row. Shared fallback
// art is cheap to move, even if the model chose it for every announcement.
function distribute<K extends Key>(key:K, rows:WeeklyInput[], defaults:Plan[], allowed:Plan[K][][]) {
  const uses = new Map<Plan[K],number>();
  const assigned:Plan[K][]=[];
  const signatures = new Set(defaults.map(p=>p[key]));
  // Most constrained first, then prefer an exact match to the theme.
  const order=rows.map((r,i)=>({i,rank:allowed[i].length*2+Number(r.plan[key]!==defaults[i][key])}));
  for(const {i} of order.sort((a,b)=>a.rank-b.rank)) {
    const cost=(v:Plan[K]) =>
      (uses.get(v)??0)*24 + (assigned[i-1]===v || assigned[i+1]===v ? 12 : 0)
      + (v===rows[i].plan[key]?0:4) + (v===defaults[i][key]?0:signatures.has(v)?8:2);
    const best=allowed[i].reduce((a,b)=>cost(a)<=cost(b)?a:b);
    assigned[i]=best;
    uses.set(best,(uses.get(best)??0)+1);
  }
  return assigned;
}

function visual(s:Slide) {
  const art=getArt(s.artId);
  const cover=s.frame?.cover;
  return {id:cover?.scene??s.artId,face:s.frame?.title.face??art?.face,
    color:cover?.sky??(art && "cover" in art ? (art as Cover).cover.accent : art?.color),
    anchor:cover?"photo":art && "cover" in art ? (art as Cover).cover.anchor : "c"};
}

// Minimise the cost of the whole sequence, not just the next pair. Keep
// three paths per row, one for each ending, with back pointers for recovery.
export function weeklyDesign(rows:WeeklyInput[]) {
  const defaults=rows.map(r=>studioPlan(r.seed.theme));
  const cues=rows.map(r=>brief(r.seed,"auto"));
  const scene=distribute("scene",rows,defaults,cues.map(c=>c.sceneOptions));
  const graphic=distribute("graphic",rows,defaults,cues.map(c=>c.graphicOptions.map(a=>a.id)));
  const editorial=distribute("editorial",rows,defaults,cues.map(c=>c.editorialOptions.map(a=>a.id)));
  const plans:Plan[]=[];
  const paths:{score:number;parent:number}[][]=[];
  const result=rows.map(({seed,plan},i)=>{
    const next={...plan,scene:scene[i],graphic:graphic[i],editorial:editorial[i]};
    if(scene[i]!==plan.scene || (i && next.palette===plans[i-1].palette)) next.palette="original";
    if(i && next.font===plans[i-1].font) next.font=defaults[i].font;
    plans.push(next);
    return {seed,plan:next,designs:designSet(seed,seed.theme,next)};
  });
  const visuals=result.map(r=>r.designs.map(visual));
  for(const [i,row] of result.entries()){
    paths.push(options.map((letter,k)=>{
      const v=visuals[i][k];
      const closing=row.seed.phase==="end";
      const emphasis=closing || row.seed.theme==="night"?"C":cues[i].signUp && row.seed.theme!=="trip"?"C":
        cues[i].hasTime && row.seed.theme!=="trip"?"B":defaults[i].pick;
      const base=Number(letter===emphasis)*6+Number(letter===rows[i].plan.pick)*3+
        Number(letter===defaults[i].pick)*2;
      if(!i)return {score:base,parent:-1};
      return paths[i-1].map(({score},parent)=>{
        const prev=visuals[i-1][parent];
        const penalty=(parent===k?10:0)+(prev.id===v.id?30:0)+(prev.color===v.color?3:0)+
          (prev.face===v.face?2:0)+(prev.anchor===v.anchor?3:0);
        return {score:score+base-penalty,parent};
      }).reduce((a,b)=>a.score>=b.score?a:b);
    }));
  }
  if(!paths.length)return result;
  const last=paths[paths.length-1];
  let k=last.reduce((best,v,j)=>v.score>last[best].score?j:best,0);
  for(let i=paths.length-1;i>=0;i--){
    result[i].plan.pick=options[k];
    k=paths[i][k].parent;
  }
  return result;
}
