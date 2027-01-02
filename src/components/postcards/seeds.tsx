import { Check, Mail, Sparkles } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { seeds, type Seed } from "@/lib/daily-postcard";
import styles from "./daily-postcard.module.css";

export const seedNames = {
  apple: { ko: "사과나무", en: "Apple" },
  cherry: { ko: "벚나무", en: "Cherry" },
  star: { ko: "별빛나무", en: "Starlight" },
};

function SeedIcon({ seed }: { seed: Seed }) {
  return <svg viewBox="0 0 28 26" shapeRendering="crispEdges" aria-hidden>
    <ellipse cx="14" cy="24" rx="9" ry="1.5" fill="#694936" opacity=".18" />
    {seed === "apple" ? <>
      <path fill="#592f21" d="M13 10V3h-2V1h3v2h1v7Z"/>
      <path fill="#3a7540" d="M15 7V4h2V2h6v3h-2v2Z"/>
      <path fill="#a1c54c" d="M17 4V2h6v2Z"/>
      <path fill="#9b3932" d="M6 7h6v1h4V7h6v2h2v9h-2v3h-2v2h-5v-1h-2v1H8v-2H6v-3H4V9h2Z"/>
      <path fill="#ed5a41" d="M6 7h6v2h4V7h5v2h1v7h-2v3h-4v1h-6v-1H7v-3H5v-6h1Z"/>
      <path fill="#ffca84" d="M8 9h4v2h-2v3H7v-3h1Z"/>
    </> : seed === "cherry" ? <>
      <path fill="#54895b" d="M14 21h5v-3h6v3h-2v2h-9Z"/>
      <path fill="#d45e80" d="M10 2h3v2h2V2h3v3h2v2h5v3h-2v2h2v3h-4v2h1v4h-3v-2h-2v3h-3v-3h-2v3H8v-2H6v-4h2v-1H3v-3h2v-2H3V7h6V5h1Z"/>
      <path fill="#ff9fba" d="M10 2h3v2h2V2h3v7h3V7h4v3h-3v3h-4v2h3v4h-3v-2h-3v-2h-3v4H9v-1H7v-3h3v-2H6v-3H3V7h5v2h2Z"/>
      <path fill="#fff0db" d="M12 7h3v3h4v3h-4v3h-3v-3H9v-3h3Z"/>
      <path fill="#f2a633" d="M12 10h3v3h-3Z"/>
    </> : <>
      <path fill="#624886" d="M12 1h4v4h2v3h7v4h-2v2h-3v3h1v5h-4v-2h-2v-1h-3v2H9v1H6v-5h1v-3H4v-3H2V8h8V5h2Z"/>
      <path fill="#f9b948" d="M13 3h2v4h2v2h6v2h-3v2h-2v3h1v4h-2v-2h-2v-1h-3v1H9v2H8v-4h1v-3H7v-2H5V9h6V7h2Z"/>
      <path fill="#fff6a6" d="M13 4h2v8h-3v2h-2v-3H5V9h6V7h2Z"/>
      <path fill="#8064ae" d="M4 1h1v4H4ZM3 2h3v1H3Zm20 14h1v5h-1zm-2 2h5v1h-5Z"/>
    </>}
  </svg>;
}

export function SeedPicker({ choice, choose, busy = false, gallery = false }: {
  choice: Seed; choose: (seed: Seed) => void; busy?: boolean; gallery?: boolean;
}) {
  const { locale, t } = useLanguage();
  return <fieldset className={styles.seeds} disabled={busy}>
    <legend>{t(gallery ? "treePreview" : "pickSeed")}</legend>
    <div>{seeds.map(seed => <button type="button" key={seed} data-seed={seed} aria-pressed={choice === seed}
      onClick={() => choose(seed)}>
      <SeedIcon seed={seed} />
      <span>{seedNames[seed][locale]}</span>
      {choice === seed && <Check size={14} strokeWidth={3} aria-hidden />}
    </button>)}</div>
    {!gallery && <small>{t("seedHint")}</small>}
  </fieldset>;
}

// The clue for the next stage never includes its illustration or title.
const clues = [
  ["줄기 옆이 살짝 볼록해졌어요.", "There’s a tiny bump beside the stem."],
  ["햇살이 조금 더 높은 곳을 비춰요.", "Sunlight reaches a little higher."],
  ["잎사귀가 짝을 기다려요.", "A leaf is waiting for a friend."],
  ["풀밭에 작은 발자국이 찍혔어요.", "Tiny paw prints lead through the grass."],
  ["바람이 불어도 끄떡없겠어요.", "The wind is picking up."],
  ["한쪽으로 팔을 뻗으려나 봐요.", "One side is reaching out."],
  ["반대쪽에도 작은 점이 생겼어요.", "There’s a dot on the opposite side."],
  ["머리 위에서 사각사각 소리가 나요.", "Something rustles overhead."],
  ["알록달록한 날개가 스쳐 갔어요.", "Colourful wings fluttered by."],
  ["초록 물감이 한 방울 떨어졌어요.", "A drop of green paint landed nearby."],
  ["나무 아래가 조금 더 시원해져요.", "The ground below feels cooler."],
  ["구름 가까이 닿을 수 있을까요?", "Could it reach the clouds?"],
  ["잎 사이로 햇빛이 잘 안 보여요.", "Less light slips through the leaves."],
  ["어디선가 달콤한 향을 따라 왔어요.", "Someone followed a sweet scent."],
  ["가지 끝에 색이 살짝 비쳐요.", "A hint of colour peeks through."],
  ["혼자 피기엔 봄바람이 따뜻해요.", "Spring is too warm to bloom alone."],
  ["가지마다 작은 축제를 준비해요.", "Every branch is getting ready."],
  ["바람이 꽃향기를 싣고 와요.", "The breeze carries a sweet scent."],
  ["풀숲 사이로 귀 두 개가 보여요.", "Two ears peek through the grass."],
  ["나무 위 작은 점들이 늘어나요.", "More tiny dots appear overhead."],
  ["햇살에 색이 조금씩 달라져요.", "The light is changing the colours."],
  ["가지가 고개를 살짝 숙였어요.", "A branch is beginning to bow."],
  ["가지 위에 깃털 하나가 남았어요.", "A feather rests on a branch."],
  ["마지막 편지에 금빛 가루가 묻었어요.", "Gold dust coats the last letter."],
] as const;

const guests = [
  ["아기 토끼", "Baby rabbit"], ["나비", "Butterfly"], ["꿀벌", "Honeybee"],
  ["아기 사슴", "Fawn"], ["하얀 비둘기", "White dove"],
] as const;

export function NextClue({ current, seed }: { current: number; seed: Seed }) {
  const { locale, t } = useLanguage();
  const language = locale === "ko" ? 0 : 1;
  const visitor = guests[current / 5 - 1];
  const hint = seed === "star" && current === 18
    ? ["하늘에서 빛이 한 줄 흘러요.", "A streak of light crosses the sky."] : clues[current - 1];
  return <div className={styles.clue} data-next-clue>
    {visitor && <span><Sparkles size={16} aria-hidden />{t("treeVisitor").replace("{name}", visitor[language])}</span>}
    {hint && <span><Mail size={16} aria-hidden />{t("treeClue")} · {hint[language]}</span>}
  </div>;
}

export function Visitor({ stage }: { stage: number }) {
  if (!stage || stage % 5) return null;
  return <g data-visitor={stage} transform={stage === 5 ? "translate(74 46)" : stage === 10 ? "translate(123 20)" :
    stage === 15 ? "translate(70 28)" : stage === 20 ? "translate(133 46)" : "translate(69 19)"}>
    <g className={styles.visitor}>
      {stage === 5 ? <>
        <path fill="#96584a" d="M-8 0v-6h3v-2h3v-8h3v6h2v-5h3v10H5v5Z" />
        <path fill="#fff6de" d="M-7-1v-5h5v-2h1v-8h2v7h3v-6h1v10H3v4H1v-2h-2v2Z"/>
        <path fill="#482c33" d="M2-8h2v2H2Z"/><path fill="#ff9290" d="M0-13h1v4H0zm4 8h2v1H4Z"/>
      </> : stage === 10 ? <>
        <path fill="#53377c" d="M-8-6h4v2h2v3h4v-3h2v-2h4v6H6v4H3V3H1v2h-2V3h-3v1h-2V0h-2Z"/>
        <path fill="#da9aff" d="M-7-5h3v2h2v3h-3v-2h-2zm14 0H4v2H2v3h3v-2h2Z"/>
      </> : stage === 15 ? <>
        <path fill="#fff" d="M-4-3v-5h4v4h2v-3h3v5Z"/><path fill="#583a28" d="M-6-3h10v2h2v3H4v2h-9V2h-2V0h1Z"/>
        <path fill="#ffcc39" d="M-4-3h2v6h-2zm4 0h2v6H0Z"/>
      </> : stage === 20 ? <>
        <path fill="#764735" d="M-11-20h3v3h4v-3h3v4h-2v6h3v-2h7v2h3v3H8v7H5v-5h-6v5h-3v-8h-5v-2h-3v-4h3v-2h-2Z"/>
        <path fill="#d38a51" d="M-9-16h5v7h4v-2h6v2h1v3h-9v-2h-4v-3h-4v-3h1Z"/>
        <path fill="#392422" d="M-9-14h2v2h-2Z"/><path fill="#fff2d4" d="M0-10h2v2H0zm4 1h2v2H4z"/>
      </> : <>
        <path fill="#7186a7" d="M-10 1h4v-3h-1v-7h3v2h3v3h5v-2h4v6H7v3H3v2h-8V3h-5Z"/>
        <path fill="#fffef1" d="M-10 0h5v-3h-1v-6h2v3h3v3h6v-2h3v5H6v2H2v2h-6V2h-6Z"/>
        <path fill="#ee8825" d="M8-3h3v2H8Z"/><path fill="#423650" d="M6-4h1v2H6Z"/>
      </>}
    </g>
  </g>;
}
