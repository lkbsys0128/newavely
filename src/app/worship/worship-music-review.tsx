"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { compareSetlists, type Side } from "@/lib/worship-music-merge";
import type { WorshipMusicPlan } from "@/lib/worship-music";
import css from "./worship-music.module.css";

type Content = Pick<WorshipMusicPlan, "songs" | "memo">;

export function MusicReview({ base, mine, latest, onApply, onBack }: {
  base: WorshipMusicPlan; mine: Content; latest: WorshipMusicPlan;
  onApply: (content: Content) => void; onBack: () => void;
}) {
  const { t } = useLanguage();
  const heading = useRef<HTMLHeadingElement>(null);
  const [review] = useState(() => compareSetlists(base, mine, latest, t("worshipSegue")));
  const [choices, setChoices] = useState(() => review.differences.map(diff => diff.preferred));
  const missing = choices.filter(choice => !choice).length;
  useEffect(() => { heading.current?.focus(); }, []);

  function choose(index: number, side: Side) {
    setChoices(current => current.map((value, i) => i === index ? side : value));
  }

  return <div className={css.review}>
    <h3 ref={heading} tabIndex={-1}>{t("worshipMusicChanged")}</h3>
    <p>{t(latest.ready ? "wwSetlistConfirmed" : "wwSetlistDraft")} · {latest.task?.who} · v{latest.version}</p>
    <p>{t(review.differences.length ? "worshipMusicCompare" : "worshipMusicIdentical")}</p>
    {review.differences.map((diff, i) => <fieldset key={i}>
      <legend>{diff.song && <>{diff.song} · </>}{t(diff.label)}
        {!diff.preferred && <strong> · {t(choices[i] ? "worshipMusicPicked" : "worshipMusicPick")}</strong>}
      </legend>
      <div className={css.options}>
        {(["latest", "mine"] as const).map(side => <label key={side} data-selected={choices[i] === side}>
          <input type="radio" name={"song-review-" + i} checked={choices[i] === side}
            onChange={() => choose(i, side)} />
          <strong>{t(side === "mine" ? "worshipMusicMine" : "worshipMusicLatest")}</strong>
          <span>{diff[side] || t(diff.label === "worshipSegue" ? "worshipSegueOff" : "worshipMusicBlank")}</span>
        </label>)}
      </div>
    </fieldset>)}
    <div className={css.actions}>
      <button type="button" className={`secondary-button ${css.textButton}`} onClick={onBack}>{t("worshipMusicBack")}</button>
      <button type="button" className={`primary-button ${css.textButton} ${css.confirmButton}`}
        disabled={missing > 0} onClick={() => {
          const result = review.resolve(choices);
          if (result) onApply(result);
        }}>{missing ? t("worshipMusicRemaining").replace("{count}", String(missing)) : t("worshipMusicApply")}</button>
    </div>
  </div>;
}
