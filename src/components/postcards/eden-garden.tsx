import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { GiftWeek, Seed } from "@/lib/daily-postcard";
import { Decorations } from "./garden-rewards";
import styles from "./daily-postcard.module.css";

const planting = [
  [42, 48, "tree"], [20, 56, "flower"], [135, 43, "pine"], [103, 54, "flower"],
  [118, 49, "tree"], [59, 55, "flower"], [12, 42, "pine"], [151, 55, "flower"],
] as const;

function Plant({ index }: { index: number }) {
  const [x, y, kind] = planting[index];
  const blossom = index === 4;
  return <g transform={`translate(${x} ${y})`}>
    <g className={styles.plant} data-plant={index}>
      <ellipse cy="1" rx={kind === "flower" ? 6 : 12} ry="2" fill="#467e50" opacity=".52" />
      {kind === "flower" ? <>
        <path d="M-1 0v-13h2V0M-1-2h-4v-2h-2v-2h5v2h1M1-6h2v-2h4v3H5v1H1" fill="#326440" />
        <path d="M-2-17h4v3h3v4H2v3h-4v-3h-3v-4h3Z" fill={["#fff5d2","#ffac42","#fb7d65","#e9cdff"][(index-1)/2]} />
        <rect x="-2" y="-14" width="4" height="4" fill="#a95132" />
      </> : <>
        <path d="M-2 0v-17h4V0Z" fill="#73482e" />
        <path d="M-1 0v-12h1V0Z" fill="#c68853" />
        {kind === "pine" ? <>
          <path fill="#246356" d="M-2-26h4v4h2v4h2v3H4v2h3v4h2v4H-9v-4h2v-4h3v-2h-2v-3h2v-4h2Z" />
          <path fill="#50965a" d="M-2-26h3v9h-3v3h2v6h-7v-4h3v-4h-2v-2h2v-4h2Z" />
        </> : <>
          <path fill={blossom ? "#bf6677" : "#367447"} d="M-6-32H6v2h5v4h3v7h2v6h-3v4H7v2H-8v-2h-5v-4h-3v-9h3v-6h7Z" />
          <path fill={blossom ? "#fbaab0" : "#73a94c"} d="M-6-32H6v2h5v5h-2v5H5v4H0v-2h-4v4h-8v-3h-4v-5h3v-6h7Z" />
          <path fill={blossom ? "#ffdbcd" : "#b2cf60"} d="M-6-32H4v3h-6v3h-5v4h-6v-6h7Z" />
          <path fill={blossom ? "#fff3ea" : "#ff9e43"} d="M-9-22h3v3h-3zm12-4h3v3H3zm5 10h3v3H8zm-11 1h3v3h-3Z" />
        </>}
      </>}
    </g>
  </g>;
}

export function EdenGarden({ count, opened, seed, arriving }: { count: number; opened: number; seed: Seed | null; arriving?: GiftWeek }) {
  const { t } = useLanguage();
  const latest = Math.floor(Math.max(0, count - 1) / planting.length);
  const [view, setView] = useState<number>();
  const page = Math.min(view ?? latest, latest);
  const size = Math.min(planting.length, count - page * planting.length);
  return <div className={styles.eden}>
    {latest > 0 && <div>
      <strong>{t("edenTitle")} {page + 1}</strong>
        <button type="button" aria-label={t("edenPrev")} disabled={!page} onClick={() => setView(page - 1)}><ChevronLeft size={18} /></button>
        <button type="button" aria-label={t("edenNext")} disabled={page === latest} onClick={() => setView(page + 1)}><ChevronRight size={18} /></button>
    </div>}
    <svg viewBox={opened ? "0 0 160 94" : "0 0 160 60"} data-decorated={!!opened} shapeRendering="crispEdges" aria-hidden="true">
      <rect width="160" height="60" fill="#bce0df" />
      <circle cx="99" cy="15" r="9" fill="#ffdf93" />
      <path fill="#fff7de" d="M6 11h6V8h8v2h5v3H6zm53 5h7v-3h8v2h5v3H59zm67-9h6V4h11v3h7v3h-24z" />
      <path fill="#82b4ab" d="M0 25 18 14 46 31 70 20 93 32 124 16 142 27 160 17v24H0Z" />
      <path fill="#509088" d="M0 19 22 31 39 23 77 35 113 28 128 32 160 22v20H0Z" />
      <path fill="#8fbc64" d="M0 31h28v2h22v2h66v-2h23v-2h21v29H0Z" />
      <path fill="#bed66d" d="M0 37h30v3h38v3h44v-4h29v-2h19v19H0Z" />
      <path fill="#fcdf9d" d="M77 35h10v3h8v5H81v3h-7v2h19v4h8v8H65v-4h8v-3H60v-7h6v-3h10v-2h8v-3h-7Z" />
      <path fill="#56afb6" d="M80 35h5v3h8v4H78v3h-8v4h20v4h6v7H70v-3h9v-5H63v-5h5v-3h9v-2h9v-3h-6Z" />
      <path fill="#defff0" d="M72 45h5v1h-5zm9 10h9v1h-9zm5-15h5v1h-5z" />
      <path fill="#669c50" d="M0 42h8v3h7v6h14v2h8v2h12v5H0zm160 2h-10v4h-12v4h-13v3h-11v5h46Z" />
      <path fill="#fff4bc" d="M6 49h2v2H6zm21 7h2v2h-2zm27-14h2v2h-2zm54 0h2v2h-2zm28 13h2v2h-2zm16-14h2v2h-2Z" />
      {planting.slice(0, size).map((_, index) => <Plant key={page + "-" + index} index={index} />)}
      {opened > 0 && seed && <>
        <path fill="#8bb956" d="M0 60h160v34H0z"/>
        <path fill="#bada75" d="M0 67h24v-3h29v2h57v-2h32v4h18v25H0Z"/>
        <path fill="#e7cc83" d="M65 60h36v4h-6v4H65zM0 81h43v3h18v-3h43v3h25v-4h31v5h-29v3H99v-3H64v3H40v-3H0Z"/>
        <path fill="#4f8654" d="M0 87h12v3h17v2h19v2H0zm160 0h-8v2h-16v3h-31v2h55Z"/>
        <path fill="#fff5b2" d="M3 86h2v2H3zm20 3h2v2h-2zm9-17h2v2h-2zm20 1h2v2h-2zm41 17h2v2h-2zm32-19h2v2h-2zm14 16h2v2h-2Z"/>
        <Decorations opened={opened} seed={seed} arriving={arriving} />
      </>}
    </svg>
  </div>;
}
