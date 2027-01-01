"use client";

import { useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { uploadBulletinAsset } from "@/app/bulletin/actions";
import type { PosterSelection } from "@/lib/poster-plan";
import type { Slide } from "./slide-design";
import { readPosterTargets, stagePosterDesigns } from "./poster-action";
import { PosterPreview } from "./poster-preview";
import css from "./slide-output.module.css";
import ui from "./announcement-ui.module.css";

type Batch = NonNullable<Awaited<ReturnType<typeof readPosterTargets>>>;
type Target = Batch["targets"][number];

function Candidate({ target, slide, checked, toggle }: {
  target: Target; slide: Slide; checked: boolean; toggle: () => void;
}) {
  const { locale, t } = useLanguage();
  const [fits, setFits] = useState(false);
  const restricted = !!slide.finished || (!!slide.photo && target.personal);
  const ko = locale === "ko";
  if (slide.frame?.cover && !slide.finished) return <div className={css.candidate}><span>{target.title}</span><small>{t("layerStage")}</small></div>;
  return <label className={css.candidate}>
    {!slide.finished && <PosterPreview resolution="light" slide={{ ...slide, frame:undefined, url: "", title: target.title, body: target.body, photo: restricted ? undefined : slide.photo }} onFit={setFits} />}
    <span><input type="checkbox" checked={checked} disabled={!fits || restricted} onChange={toggle} /> {target.title}</span>
    {slide.finished ? <small>{ko ? "완성 PNG는 예배용입니다. 주보에는 별도로 올려 주세요." : "Finished PNGs are for projection. Upload separately in the bulletin."}</small> : restricted && <small>{ko ? "개인 인사에는 기본 배경을 선택하세요." : "Choose built-in artwork for personal greetings."}</small>}
    {slide.photo && !restricted && <small>{ko ? "업로드한 배경 전체가 게시됩니다." : "Publishing includes the entire uploaded background."}</small>}
    <small>{target.body}</small>
  </label>;
}

export function PosterStage({ day, revision, slides, busy, onBusy: setBusy, disabled }: {
  day: string; revision: number; slides: Slide[]; busy: boolean; onBusy: (busy: boolean) => void; disabled: boolean;
}) {
  const ko = useLanguage().locale === "ko";
  const [batch, setBatch] = useState<Batch | null>(null);
  const [ids, setIds] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);
  async function review() {
    setBusy(true); setMessage("");
    const result = await readPosterTargets(day, revision).catch(() => null);
    if (!result?.targets.length) setMessage(ko ? "주보 관리자 권한, 같은 날짜의 주보 초안과 일치하는 광고 제목을 확인하세요." : "Check manager access, the same Sunday's bulletin and matching titles.");
    else setBatch(result);
    setBusy(false);
  }
  async function stage() {
    if (!batch || !ids.length || busy) return;
    setBusy(true); setMessage("");
    const selected: PosterSelection[] = [];
    try {
      for (const { id, index } of batch.targets.filter(target => ids.includes(target.id))) {
        const slide = slides[index];
        let background: string | undefined;
        if (slide.finished || slide.frame?.cover) throw Error("finished");
        if (slide.photo) {
          const form = new FormData();
          const blob = await (await fetch(slide.photo)).blob();
          form.set("image", blob, "background.jpg");
          const upload = await uploadBulletinAsset(form);
          if (!upload.url) throw Error("upload");
          background = upload.url;
        }
        selected.push({ id, index, theme: slide.theme, artId:slide.artId, composition: slide.composition ?? "print", background });
      }
      if (!await stagePosterDesigns(day, revision, batch.version, selected)) throw Error("stale");
      setDone(true);
      setMessage(ko ? selected.length + "건을 주보 초안에 저장했어요. 주보에서 검수 후 게시하세요."
        : selected.length + " designs saved to the draft. Review and publish in the bulletin.");
    } catch {
      setMessage(ko ? "저장하지 못했어요. 주보와 확정 광고를 다시 확인하세요." : "Could not save. Check the bulletin and approval again.");
      setIds([]); setBatch(null);
    } finally { setBusy(false); }
  }
  return <div className={css.handoff}>
    <strong>{ko ? "주보 포스터" : "Bulletin posters"}</strong>
    <p>{ko ? "주보 원문에는 기본 디자인만 적용합니다. 자유 배치·완성 PNG는 예배용입니다. 중복 제목과 직접 올린 이미지는 건너뜁니다." :
      "Only template designs transfer. Free layouts and PNGs stay in the projection deck. Duplicate titles and manually supplied images are skipped."}</p>
    {!batch && <button className={ui.compactAction} type="button" disabled={busy || disabled} onClick={review}>{ko ? "주보 대조하기 · 관리자" : "Compare bulletin · Admin"}</button>}
    {batch && !done && <fieldset disabled={busy || disabled} className={css.compare}>
      <legend>{ko ? "주보에 사용할 시안을 선택하세요" : "Select designs for the bulletin"} · {batch.targets.length} / {slides.length}</legend>
      {batch.targets.map(target => <Candidate key={target.id} target={target} slide={slides[target.index]} checked={ids.includes(target.id)}
        toggle={() => setIds(prev => prev.includes(target.id) ? prev.filter(id => id !== target.id) : [...prev, target.id])} />)}
      <button type="button" className={ui.action} onClick={stage} disabled={!ids.length}>
        {ko ? "주보 초안에 적용" : "Apply to bulletin draft"} · {ids.length}
      </button>
    </fieldset>}
    <span role="status">{busy ? (ko ? "확인 중…" : "Checking…") : message}</span>
    {done && <a href={"/bulletin?date=" + day + "#news"}>{ko ? "주보 열기" : "Open bulletin"}</a>}
  </div>;
}
