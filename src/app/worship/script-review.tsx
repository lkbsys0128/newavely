import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLanguage } from "@/components/language-provider";
import { applyScriptChanges, reviewScript } from "@/lib/worship-script-review";
import styles from "@/components/bulletin-sync-review.module.css";
import css from "./worship.module.css";

export function ScriptReview({ current, proposed, cancel, apply, canRetain, dialogHeader }: {
  current: string; proposed: string; cancel: () => void; apply: (script: string) => void; canRetain:boolean; dialogHeader?:ReactNode;
}) {
  const { t } = useLanguage();
  const heading = useRef<HTMLElement>(null);
  const inDialog=!!dialogHeader;
  useLayoutEffect(() => {
    if (!inDialog) {
      heading.current?.focus({preventScroll:true});
      heading.current?.scrollIntoView({block:"start",behavior:"instant"});
    }
  }, [inDialog]);
  const changes = useMemo(() => reviewScript(current, proposed), [current, proposed]);
  const [selected, setSelected] = useState<number[]>([]);
  const all = selected.length === changes.length;
  const next = applyScriptChanges(current, changes.filter((_, i) => selected.includes(i)));
  const invalid = next.length > 30000 || !next.trim();

  const content=<>
    {dialogHeader}
    <div className={styles.summary}>
      <strong ref={heading} tabIndex={-1} className={css.compareTitle} aria-live="polite">{t("wwCompare")} · {selected.length}/{changes.length}</strong>
      <button type="button" onClick={() => setSelected(all ? [] : changes.map((_, i) => i))}>
        {t(all ? "syncNone" : "syncAll")}
      </button>
    </div>
    <ul className={styles.list}>
      {changes.map(({ from, before, after }, i) => {
        const checked = selected.includes(i);
        return <li key={from+":"+before.length}>
          <label>
            <input type="checkbox" checked={checked} aria-describedby={"host-change-" + i}
              onChange={() => setSelected(checked ? selected.filter(id => id !== i) : [...selected, i])}/>
            <span>{t(!before.length ? "syncNew" : !after.length ? "wwOmit" : "syncEdited")}<span className={css.sr}> {i+1}</span></span>
          </label>
          <div id={"host-change-" + i} className={styles.field}>
            <div className={styles.values}>
              {before.length>0 && <p><small>{t("syncBefore")}</small>{before.join("\n\n")}</p>}
              {after.length>0 && <p><small>{t("syncAfter")}</small>{after.join("\n\n")}</p>}
            </div>
          </div>
        </li>;
      })}
    </ul>
    {invalid && <small role="alert">{t("wwScriptLimit")}</small>}
  </>;
  return <div className={styles.review+(dialogHeader ? " "+css.proposalComparison : "")} role="group" aria-label={t("wwCompare")}>
    {dialogHeader ? <div className={css.proposalScroll}>{content}</div> : content}
    <div className={dialogHeader ? css.proposalActions : css.reviewActions}>
      <button type="button" className={dialogHeader ? css.hostAction : undefined} onClick={cancel}>{t(canRetain?"wwCancel":"wwKeepScript")}</button>
      {canRetain && !selected.length ?
        <button type="button" className={css.save} onClick={()=>apply(current)}>{t("mcRetain")}</button> :
        <button type="button" className={css.save} onClick={() => apply(next)}
          disabled={invalid || !selected.length || next===current}>{t("syncSelected")}</button>}
    </div>
  </div>;
}
