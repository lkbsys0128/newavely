import { ArrowRight, History } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { EditorCloseButton } from "@/components/editor-close-button";
import { useLanguage } from "@/components/language-provider";
import { carryOptions, type CarryOption } from "@/lib/cue-carryover";
import { translate } from "@/lib/i18n";
import { shiftWeek } from "@/lib/weekly-worship";
import { worshipCueRoles, type CueEdits, type worshipCues } from "@/lib/worship-cue";
import { readPreviousCueViews } from "./actions";
import css from "./cue.module.css";

const labels = { primary:"cueFocusPrimary", preparation:"cueFocusPreparation", none:"cueViewNone" } as const;

export function CueCarryDialog({ day, preview, cues, myNames, current, active, onApply, onClose }: {
  day: string; preview: boolean; cues: ReturnType<typeof worshipCues>; myNames: string[];
  current: Pick<CueEdits,"guides" | "views">; active: string;
  onApply: (options: CarryOption[]) => void; onClose: () => void;
}) {
  const { t, locale } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const [result, setResult] = useState<CarryOption[] | "failed" | "denied">();
  const [selected, setSelected] = useState(new Set([active]));
  const request = useRef<ReturnType<typeof readPreviousCueViews> | null>(null);
  const format = new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US",
    {timeZone:"UTC", month:"short", day:"numeric"});

  useLayoutEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    let live = true;
    // The synthetic walkthrough never reads from Supabase.
    request.current ??= preview ? Promise.resolve({
      guides: { cueGuideMusic:translate(locale,"cueCarryDemoMusic"), cueGuidePrayer:translate(locale,"cueCarryDemoPrayer"),
        cueGuideHost:translate(locale,"cueCarryDemoHost") },
      views: {
        "role:music":{ marks:{ cueVideo:"preparation", cueWelcome:"primary" } },
        "role:prayer":{ marks:{ cueAnnouncements:"preparation" } },
        "role:host":{ marks:{ cuePraise:"preparation" } },
      },
    }) : readPreviousCueViews(day);
    request.current.then(previous => {
      if (!live) return;
      setResult(typeof previous === "string" ? previous : carryOptions(cues, myNames, current, previous));
    }).catch(() => { if (live) setResult("failed"); });
    return () => { live = false; };
  }, [day, cues, current, myNames, preview, locale]);

  const options = Array.isArray(result) ? result : [];
  const picked = options.filter(option => selected.has(option.key));
  const all = picked.length === options.length;
  const message = !result ? "cueCarryLoading" : result === "denied" ? "cueEditDenied"
    : result === "failed" ? "cueCarryFailed" : "cueCarryEmpty";

  function name(option: CarryOption) {
    const role = Object.values(worshipCueRoles).find(role => role.guide === option.roleGuide);
    if (role) return t(role.label);
    const anchor = cues.find(cue => cue.id === option.key.slice(5));
    const person = option.value === "mine" ? t("cueMine") : option.value.slice(7);
    return anchor ? person + " · " + (anchor.label || t(anchor.title)) : person;
  }

  return <dialog className={css.carryDialog} ref={dialog} aria-labelledby="carry-title" onClose={onClose}
    onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
    <div className={css.carryBody}>
      <div className={css.draftTop}>
        <h2 id="carry-title"><History size={19} aria-hidden />{t("cueCarry")}</h2>
        <EditorCloseButton onClick={() => dialog.current?.close()} />
      </div>
      <div className={css.carryScroll}>
        <div className={css.carryDates}>
          <time dateTime={shiftWeek(day,-1)}>{format.format(new Date(shiftWeek(day,-1)))}</time>
          <ArrowRight size={16} aria-hidden /><time dateTime={day}>{format.format(new Date(day))}</time>
        </div>
        {!options.length ? <p role="status">{t(message)}</p> : <>
          <p>{t("cueCarryHint")}</p>
          <div className={css.carryAll}>
            <span>{t("cueCarryCount").replace("{count}",String(picked.length))}</span>
            <button className={css.previewButton} type="button" onClick={() =>
              setSelected(new Set(all ? [] : options.map(option => option.key)))}>
              {t(all ? "cueCarryClear" : "cueCarryAll")}
            </button>
          </div>
          {options.map(option => <label className={css.carryItem} key={option.key}>
            <input type="checkbox" checked={selected.has(option.key)} aria-label={name(option)}
              onChange={() => {
                const next = new Set(selected);
                if (next.has(option.key)) next.delete(option.key);
                else next.add(option.key);
                setSelected(next);
              }} />
            <span>
              <strong>{name(option)}</strong>
              {option.guide && <span className={css.carryText}>{option.guide}</span>}
              {Object.entries(option.marks).map(([id, mark]) => {
                const cue = cues.find(cue => cue.id === id)!;
                return <span className={css.carryMark} key={id}>{cue.label || t(cue.title)} · {t(labels[mark])}</span>;
              })}
            </span>
          </label>)}
        </>}
      </div>
      {options.length > 0 && <div className={css.carryBottom}>
        <button className="primary-button" type="button" disabled={!picked.length} onClick={() => {
          dialog.current?.close();
          onApply(picked);
        }}>{t("cueCarryApply")}</button>
      </div>}
    </div>
  </dialog>;
}
