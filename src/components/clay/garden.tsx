import { useRef, useState, type PointerEvent } from "react";
import { ContactRound } from "lucide-react";
import { ProfilePreview } from "./profile-preview";
import type { Edit, Spot } from "@/lib/clay-room";
import { Figure, GiftFrame, nameOf } from "./art";
import { crossesEdge, depth, footprints, nearby, place } from "./placement";
import css from "./room.module.css";

// At the narrowest card width the portrait overlaps the left 32% and
// bottom 18% of the cover. Keep every piece visible, even at that edge.
function nearPortrait([id, , x, y]: Spot) {
  const { width, height } = footprints[id];
  return x - width / 2 < 320 && y + height / 2 > 820;
}

function Pieces({ shown, selected }: { shown: Spot[]; selected?: number | null }) {
  return <>
    {shown.map(([id,,x,y,flip])=><span key={id} data-piece={selected===undefined ? undefined : id}
      data-selected={selected===id} style={{
        left:x/10+"%",top:y/10+"%",width:footprints[id].width/10+"%",
        height:footprints[id].height/10+"%",transform:"translate(-50%, -50%) scaleX("+(flip?-1:1)+")",
      }}><Figure id={id} placed /></span>)}
  </>;
}

export function Garden({ en, memberId, card, setCard, owned, layout, update, saved, selected, select, zone, changeZone, changed, disabled, canRestore, restores, apply, reveal }: {
  memberId?: string; card: boolean; setCard: (open: boolean) => void;
  en: boolean; owned: number[]; layout: Spot[]; saved: Spot[]; update: (v: Spot[]) => void;
  selected: number | null; select: (id: number | null) => void;
  zone: number; changeZone: (z: number) => void; changed: boolean; disabled: boolean;
  canRestore: boolean; restores: number; apply: (op:Edit) => void; reveal: (id:number) => void;
}) {
  const t = (ko: string, english: string) => en ? english : ko;
  const name = (id: number) => nameOf(id,en);
  const lawn = useRef<HTMLDivElement>(null);
  const cardButton = useRef<HTMLButtonElement>(null);
  const [page, turn] = useState(0);
  const [drag, show] = useState<Spot | null>(null);
  const gesture = useRef<{pointer: number; id:number; dx:number; dy:number; flip:boolean} | null>(null);
  const zones = en ? ["Shepherd’s hill","Field of promise","Royal garden","Sea of Galilee","Our village"] :
    ["목자의 언덕","약속의 들판","왕의 정원","갈릴리 호숫가","우리의 마을"];
  // Reproject older edge placements without rewriting any stored coordinates.
  const projected = layout.map(spot => place(...spot));
  const current = projected.find(p=>p[0]===selected);
  function commit(p: Spot) {
    if (disabled || !owned.includes(p[0])) return;
    update([...layout.filter(s=>s[0]!==p[0]),p]);
  }
  function point(e: PointerEvent<HTMLDivElement>, rect=lawn.current!.getBoundingClientRect()) {
    return [(e.clientX-rect.left)*1000/rect.width,(e.clientY-rect.top)*1000/rect.height];
  }
  function start(e: PointerEvent<HTMLDivElement>) {
    if (disabled || !e.isPrimary || e.button!==0 || gesture.current) return;
    const target = (e.target as HTMLElement).closest<HTMLElement>("[data-piece]");
    const rect = lawn.current!.getBoundingClientRect();
    const [x,y]=point(e,rect);
    const at = target ? shown.find(p=>p[0]===Number(target.dataset.piece)) :
      selected===null && e.pointerType==="touch" ? nearby(shown,x,y,rect) : undefined;
    const id = at?.[0] ?? selected;
    if (id===null) return;
    const flip = at?.[4] ?? current?.[4] ?? false;
    gesture.current={pointer:e.pointerId,id,dx:at?x-at[2]:0,dy:at?y-at[3]:0,flip};
    e.currentTarget.setPointerCapture(e.pointerId);
    select(id); show(at??place(id,zone,x,y,flip));
  }
  function move(e:PointerEvent<HTMLDivElement>, end=false) {
    const g=gesture.current;
    if (!g || g.pointer!==e.pointerId) return;
    const [x,y]=point(e);
    const next=place(g.id,zone,x-g.dx,y-g.dy,g.flip);
    if (end) {
      gesture.current=null;show(null);
      if (!projected.some(p=>p[0]===g.id&&p[1]===zone&&p[2]===next[2]&&p[3]===next[3])) commit(next);
    } else show(next);
  }
  const shown = (drag ? [...projected.filter(p=>p[0]!==drag[0]),drag] : projected)
    .filter(p=>p[1]===zone).sort((a,b)=>depth(a)-depth(b));
  function dismiss() {
    setCard(false);
    requestAnimationFrame(() => cardButton.current?.focus({preventScroll:true}));
  }
  return <div className={css.workbench}>
    <div className={css.tools}>
      <label className={css.scene}>{t("구역","Area")}
        <select value={zone} onChange={e=>changeZone(Number(e.target.value))}>
          {zones.map((s,n)=><option value={n} key={n}>{n+1} · {s}</option>)}
        </select>
      </label>
      <button ref={cardButton} type="button" aria-expanded={card} onClick={()=>setCard(!card)}>
        <ContactRound size={18} aria-hidden />{t("프로필 카드","Profile card")}
      </button>
    </div>
    {card && <ProfilePreview memberId={memberId} dismiss={dismiss}>
      <div className={css.lawn} data-zone={zone} data-overhang={shown.some(crossesEdge)}>
        <div className={css.coverScene} role="img" data-inset={shown.some(nearPortrait)}
          aria-label={[zones[zone], ...shown.map(p=>name(p[0]))].join(", ")}>
          <Pieces shown={shown} />
        </div>
      </div>
    </ProfilePreview>}
    <div className={css.editArea}>
      <div className={css.playfield} data-active={selected!==null}
        onPointerDown={start} onPointerMove={e=>move(e)} onPointerUp={e=>move(e,true)}
        onLostPointerCapture={()=>{gesture.current=null;show(null);}}>
        <div ref={lawn} className={css.lawn} data-zone={zone} role="group" aria-label={zones[zone]}>
          <Pieces shown={shown} selected={selected} />
        </div>
      </div>
      {selected!==null && <div className={css.editor}>
        <strong>{name(selected)}</strong>
        <small>{t("누르거나 끌어서 잔디 테두리에 걸쳐 놓을 수 있어요.","Tap or drag to place. Gifts can hang over the grass edge.")}</small>
        <div className={css.filters}>
          {[[0,-1,"↑","위","Up"],[-1,0,"←","왼쪽","Left"],[1,0,"→","오른쪽","Right"],[0,1,"↓","아래","Down"]].map(([dx,dy,s,ko,english])=>
            <button key={s} type="button" disabled={disabled} aria-label={String(en?english:ko)}
              onClick={()=>commit(place(selected,zone,(current?.[2]??500)+Number(dx)*20,(current?.[3]??500)+Number(dy)*20,current?.[4]??false))}>{s}</button>)}
          {current && <>
            <button type="button" disabled={disabled} onClick={()=>commit([selected,current[1],current[2],current[3],!current[4]])}>{t("반전","Flip")}</button>
            <button type="button" disabled={disabled} onClick={()=>{update(layout.filter(p=>p[0]!==selected));select(null);}}>{t("보관","Put away")}</button></>}
          <button type="button" onClick={()=>select(null)}>{t("완료","Done")}</button>
        </div>
      </div>}
      <div className={css.line}>
        <strong>{t("보관함","Inventory")} · {owned.length} / 150</strong>
        <button type="button" className={css.primary} disabled={!changed||disabled} onClick={()=>apply({action:"save",layout})}>{t("배치 저장","Save layout")}</button>
      </div>
      {changed && <div className={css.line}>
        <small>{t("저장 전이에요. 나가기 전에 저장해 주세요.","Unsaved layout. Save before leaving.")}</small>
        <button type="button" disabled={disabled} onClick={()=>{update(saved);select(null);}}>{t("변경 취소","Discard edits")}</button>
      </div>}
      {!owned.length && <button type="button" onClick={()=>reveal(5)}>{t("첫 선물 고르기","Choose your first gift")}</button>}
      <div className={css.grid}>{owned.slice().reverse().slice(page*12,page*12+12).map(id=>{
        const pos=layout.find(p=>p[0]===id);
        return <button type="button" key={id} aria-pressed={selected===id} onClick={()=>{select(id);if(pos)changeZone(pos[1]);}}>
          <GiftFrame id={id} />{name(id)}{pos&&<small>{t("구역 ","Zone ")}{pos[1]+1}</small>}
        </button>;
      })}</div>
      {owned.length>12 && <div className={css.pager}>
        <button type="button" disabled={!page} onClick={()=>turn(page-1)}>{t("이전","Prev")}</button>
        {page+1} / {Math.ceil(owned.length/12)}
        <button type="button" disabled={(page+1)*12>=owned.length} onClick={()=>turn(page+1)}>{t("다음","Next")}</button>
      </div>}
      <details className={css.demo}>
        <summary>{t("획득 기록과 배치 복원","Collection history and restore")}</summary>
        <small>{t("보관함은 획득 기록에서 다시 불러와요. 배치를 복원해도 선물은 남아요.","Items stay in your collection when you restore a layout.")}</small>
        <button type="button" disabled={!canRestore||disabled||changed} onClick={()=>apply({action:"restore"})}>{t("이전 배치 복원","Restore previous layout")} · {restores}</button>
        <ol>{owned.map(i=><li key={i}>{name(i)}</li>)}</ol>
      </details>
    </div>
  </div>;
}
