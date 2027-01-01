import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { Seed } from "@/lib/daily-postcard";
import { NextClue, SeedPicker, seedNames, Visitor } from "./seeds";
import { GiftBoxes, type GiftCollection } from "./gift-boxes";
import styles from "./daily-postcard.module.css";

const stages = [
  ["씨앗", "Seed"],
  ["첫 새싹", "First sprout"], ["새 잎", "New leaf"], ["자라는 줄기", "Taller stem"], ["두 쌍의 잎", "Two pairs of leaves"], ["어린 묘목", "Sapling"],
  ["튼튼한 줄기", "Sturdy stem"], ["첫 가지", "First branch"], ["양옆으로 뻗은 가지", "Spreading branches"], ["여린 잎사귀", "Young foliage"], ["작은 나무", "Young tree"],
  ["짙어지는 초록", "Deeper green"], ["넓어지는 그늘", "Wider shade"], ["하늘을 향한 가지", "Reaching up"], ["풍성한 잎", "Full canopy"], ["첫 꽃봉오리", "First buds"],
  ["첫 꽃", "First blossom"], ["분홍 꽃송이", "Pink blossoms"], ["활짝 핀 나무", "In full bloom"], ["꽃잎이 날리는 날", "Falling petals"], ["첫 열매", "First fruit"],
  ["초록 열매", "Green fruit"], ["물드는 열매", "A touch of gold"], ["붉게 익은 열매", "Ripe fruit"], ["새가 찾아온 나무", "A bird visits"], ["풍성한 열매나무", "A tree full of fruit"],
] as const;

const later = {
  cherry: [
    ["분홍빛 꽃눈", "Pink buds"], ["첫 벚꽃", "First cherry blossom"], ["겹겹이 핀 꽃", "Layers of blooms"],
    ["봄빛 구름", "Spring clouds"], ["꽃잎 소나기", "Petal shower"], ["꽃그늘", "Blossom shade"],
    ["두 번째 꽃망울", "Fresh buds"], ["진분홍 꽃물결", "Deep pink waves"], ["늘어진 꽃가지", "Bowing boughs"],
    ["꽃 사이의 새", "Bird in bloom"], ["만개한 벚나무", "Cherry in full bloom"],
  ],
  star: [
    ["빛방울", "Drops of light"], ["첫 별", "First star"], ["쌍둥이별", "Twin stars"],
    ["작은 은하", "Little galaxy"], ["별똥별", "Shooting star"], ["달빛 그늘", "Moonlit shade"],
    ["별자리", "Constellation"], ["금빛 소원", "Golden wish"], ["별빛이 쏟아지는 밤", "Shower of stars"],
    ["밤하늘의 새", "Night bird"], ["은하수를 품은 나무", "A galaxy in the branches"],
  ],
} as const;

function Crown({ x, y, scale }: { x: number; y: number; scale: number }) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <path fill="var(--tree-shadow, #184f42)" d="M-6-10H5v2h4v3h3v8h-2v4H6v2H-6V7h-5V4h-2v-8h3v-4h4Z" />
    <path fill="var(--tree-leaf, #337849)" d="M-6-10H5v2h4v3h2v8H7v3H2v1h-6V5h-6V3h-2v-7h2v-4h4Z" />
    <path fill="var(--tree-lit, #6aa543)" d="M-6-10H5v2h3v4H6v2H3v3H0v-2h-4v4h-6V1h-2v-5h2v-4h4Z" />
    <path fill="var(--tree-lime, #b8d658)" d="M-6-10H3v2h-5v2h-4v2h-4v-4h4zm-3 8h3v2h-3zm10-3h3v2H1Z" />
  </g>;
}

const fruit = [[-4,-28],[12,-24],[-16,-25],[2,-39],[-10,-35],[17,-30],[3,-20],[-19,-20],[8,-32],[20,-21],[-1,-33],[-11,-22]];
function Branches({ stage, seed }: { stage: number; seed: Seed }) {
  const ripe = stage >= 23;
  const num = stage < 15 ? 0 : (seed === "apple"
    ? [4, 1, 5, 10, 7, 1, 5, 7, 9, 9, 12] : [3, 1, 4, 7, 6, 8, 9, 10, 11, 11, 12])[stage - 15];
  return <>
    <path fill="#663a29" d="M-5 0v-2h2v-13h-4v-3h-4v-3h-3v-5h4v4h4v3h4v-14h4v14h4v-4h4v-3h3v6h-3v2H7v3H3v12h2v3Z" />
    <path fill="#a86534" d="M-2-1v-15h-4v-3h3v1h2v-9h2v15H0v10Z" />
    {stage >= 10 && <Crown x={-12} y={-25} scale={stage >= 12 ? 1 : .74} />}
    {stage >= 11 && <Crown x={12} y={-24} scale={stage >= 12 ? 1 : .72} />}
    {stage >= 13 && <Crown x={10} y={-33} scale={.88} />}
    {stage >= 14 && <Crown x={-9} y={-33} scale={.92} />}
    <Crown x={0} y={stage >= 13 ? -36 : -31} scale={stage >= 12 ? 1 : .86} />
    <Crown x={0} y={-24} scale={.85} />
    {fruit.slice(0, num).map(([x, y], i) => <g key={i} transform={`translate(${x} ${y})`}>
      {stage === 15 ? <path fill="#ffca95" d="M-1-1h2v3h-2Z" /> : seed === "star" ?
        <path fill={i % 2 ? "#fff7be" : "#ffcd55"} d="M-1-4h2v3h2v2H1v3h-2V1h-2v-2h2Z" />
        : stage < 20 || seed === "cherry" ? <>
        <path fill={i % 2 ? "#ffdfef" : "#fff0cc"} d="M-1-3h2v2h2v2H1v2h-2V1h-2v-2h2Z" />
        <path fill="#ec7951" d="M-1-1h2v2h-2Z" />
      </> : <>
        <path fill={ripe ? "#c34226" : stage === 22 ? "#ef942a" : "#c5d947"} d="M-2-2h4v1h1v3H1v1h-3V2h-1v-3h1Z" />
        <path fill="#fff19b" d="M-2-1h2v2h-2Z" />
        <path fill="#204c35" d="M0-2v-2h1v2Z" />
      </>}
    </g>)}
    {stage === 19 && <path fill={seed === "star" ? "#ffec93" : "#ffb9b3"} d="M-25-17h3v2h-3zm8 8h2v2h-2zm40-5h3v2h-3zm6 8h2v2h-2zM5-16h2v2H5Z" />}
    {seed === "cherry" && stage >= 22 && <path fill="#fb9bbd" d="M-23-26h4v16h-2v-5h-2zm38 8h4v10h-2v-4h-2zm-24 0h4v9h-2v-4h-2Z" />}
    {seed === "star" && stage >= 22 && <path fill="#fff4b8" d="M-28-44h6v2h-4v5h4v2h-6v-2h-2v-5h2zm53 23h2v2h-2zm-44 12h2v2h-2Z" />}
    {stage >= 24 && <g transform="translate(19 -34)">
      <path fill="#403956" d="M-5 0v-4h3v-2h4v3h3v2h4v2H6v2h-9V1Z"/>
      <path fill="#ffb45e" d="M-5-2h4v2h3v2h-5V0h-2zm-3 0h3v2h-3z"/>
      <rect x="-2" y="-5" width="1" height="1" fill="white" />
    </g>}
    {stage === 25 && <path fill="#fff4b5" d="M-28-35h2v3h3v2h-3v3h-2v-3h-3v-2h3zm54 18h2v3h3v2h-3v3h-2v-3h-3v-2h3zM-8-8h2v2h-2zm22 4h2v2h-2Z" />}
  </>;
}

function Leaf({ x, y, left = false }: { x: number; y: number; left?: boolean }) {
  return <g transform={`translate(${x} ${y}) scale(${left ? -1 : 1} 1)`}>
    <path fill="var(--tree-shadow, #174a36)" d="M0 0v-5h3v-3h8v5H9v2H6v1Z" />
    <path fill="var(--tree-leaf, #559c3e)" d="M1-1v-3h3v-3h6v3H7v1H5v2Z" />
    <path fill="var(--tree-lime, #c4e961)" d="M4-7h6v2H5v1H2v-1h2Z" />
  </g>;
}

function GrowthTree({ stage, seed }: { stage: number; seed: Seed }) {
  const top = [0, 12, 15, 19, 21, 24, 26, 28, 30, 32][stage];
  return <g data-growth={stage} data-species={seed} data-flowering={stage >= 15}>
    <ellipse rx={stage < 6 ? 12 : 18} ry="2.5" fill="#4b6c32" opacity=".7" />
    {stage === 0 ? <path fill="#955424" d="M-4-2h2v-2h5v2H2v2h-6Z" /> : stage < 10 ? <g data-sprout={stage}>
      <rect x={stage < 6 ? -1 : -2} y={-top} width={stage < 6 ? 2 : 4} height={top} fill={stage < 6 ? "#205438" : "#754128"} />
      <Leaf x={0} y={-top+2} /><Leaf x={0} y={-top+6} left />
      {stage >= 2 && <Leaf x={0} y={-4} />}
      {stage >= 4 && <Leaf x={0} y={-8} left />}
      {stage >= 5 && <Leaf x={0} y={-13} />}
      {stage >= 7 && <><path fill="#754128" d="M-1-11h-5v-4h-4v-6h3v4h4v3h2Z" /><Leaf x={-8} y={-19} left /></>}
      {stage >= 8 && <><path fill="#754128" d="M1-14h4v-4h3v-5h3v7H8v4H1Z" /><Leaf x={9} y={-21} /></>}
      {stage >= 9 && <Crown x={0} y={-30} scale={.93} />}
    </g> : <Branches stage={stage} seed={seed} />}
  </g>;
}

export function Meadow({ stage, seed }: { stage: number; seed: Seed }) {
  return <span className={styles.meadow} data-sky={seed} aria-hidden="true">
    <svg viewBox="0 0 200 54" shapeRendering="crispEdges">
      {seed === "star" && <path fill="#fff5af" d="M39 4h1v5h-1zm-2 2h5v1h-5zm80 2h2v2h-2zm32 3h1v5h-1zm-2 2h5v1h-5zm-76-9h2v2h-2z"/>}
      {seed === "cherry" && <path fill="#f590ae" d="M45 8h3v2h-3zm12 12h2v2h-2zm62-16h3v2h-3zm14 8h2v2h-2zm21 6h3v2h-3z"/>}
      <Visitor stage={stage} />
      <g key={stage} transform="translate(100 49)">
        <g className={styles.plant}><GrowthTree stage={stage} seed={seed} /></g>
        {stage > 0 && <path className={styles.glints} fill="#fffde4" d="M-19-28h2v3h3v2h-3v3h-2v-3h-3v-2h3zm39 11h2v3h3v2h-3v3h-2v-3h-3v-2h3zm-6-21h1v2h2v1h-2v2h-1v-2h-2v-1h2Z" />}
      </g>
    </svg>
  </span>;
}

export function GrowthTimeline({ current, gallery = false, seed: planted = "apple", gifts }: { current: number; gallery?: boolean; seed?: Seed; gifts?: GiftCollection }) {
  const { locale, t } = useLanguage();
  const [choice, choose] = useState<Seed>("apple");
  const seed = gallery ? choice : planted;
  const max = gallery ? 25 : current;
  const [selected, select] = useState<number>();
  const slider = useRef<HTMLInputElement>(null);
  const stage = Math.min(selected ?? current, max);
  const min = current > 0 ? 1 : 0;
  const name = (n: number) => (n >= 15 && seed !== "apple" ? later[seed][n - 15] : stages[n])[locale === "ko" ? 0 : 1];
  const label = (n: number) => n === 0 ? t("treeStart") : t("treeWeek").replace("{n}", String(n));
  return <section className={styles.timeline} aria-label={t("treeTitle")}>
    {gallery && <SeedPicker choice={choice} choose={choose} gallery />}
    {!gallery && <div className={styles.treeLabel}>
      <strong>{seedNames[seed][locale]}</strong>
      <span>{current} / 25</span>
    </div>}
    <div className={styles.landscape} data-tree={seed} data-landscape>
      <div aria-live="polite">
        <span>{!gallery && stage !== current && t("treePreview") + " · "}{label(stage)}</span>
        <strong>{name(stage)}</strong>
      </div>
      <Meadow stage={stage} seed={seed} />
    </div>
    {max > min && <div className={styles.seek}>
      <button type="button" disabled={stage <= min} aria-label={t("treePrev")} onClick={() => select(stage - 1)}><ChevronLeft size={19} /></button>
      <input type="range" ref={slider} min={min} max={max} value={stage} data-growth-range
        aria-label={t("treeTitle")} aria-valuetext={label(stage) + " " + name(stage)}
        onChange={e => select(Number(e.currentTarget.value))} />
      <button type="button" disabled={stage === max} aria-label={t("treeNext")} onClick={() => select(stage + 1)}><ChevronRight size={19} /></button>
    </div>}
    {!gallery && stage === current && <NextClue current={current} seed={seed} />}
    {!gallery && stage !== current && <button type="button" className={styles.restore} onClick={() => select(undefined)}>{t("treeRestore")}</button>}
    <small>{t(gallery || current < 25 ? "treeHint" : "treeMature")}</small>
    {!gallery && gifts && <GiftBoxes current={current} seed={seed} {...gifts} />}
    {gallery && <div className={styles.album} data-tree-album>
      {stages.slice(1).map((_, i) => <button key={i} type="button" aria-pressed={stage === i + 1} onClick={() => {
        select(i + 1);
        slider.current?.focus({ preventScroll: true });
        slider.current?.scrollIntoView({ block: "center" });
      }}>
        <span>{label(i + 1)}</span><strong>{name(i + 1)}</strong>
        <svg aria-hidden="true" viewBox="-40 -53 80 58" shapeRendering="crispEdges"><GrowthTree stage={i + 1} seed={seed} /></svg>
      </button>)}
    </div>}
  </section>;
}
