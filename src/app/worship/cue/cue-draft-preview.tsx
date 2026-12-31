import { ChevronDown, ChevronUp, Eye } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { EditorCloseButton } from "@/components/editor-close-button";
import { useLanguage } from "@/components/language-provider";
import { cueFocusKey, worshipCueFocus, worshipCuePeople, type CueEdits, type CueSources, type worshipCues } from "@/lib/worship-cue";
import { CueAssigneeOptions } from "./cue-assignee-options";
import { CueGuidance, CueTimeline } from "./cue-timeline";
import css from "./cue.module.css";

export type DraftView = { value: string; rowId?: string; guides: CueEdits["guides"] };

export function CueDraftPreview({ source, cues, start, myNames, onClose }: {
  myNames: string[];
  source: CueSources;
  cues: ReturnType<typeof worshipCues>;
  start: DraftView;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(start.value);
  const [target, setTarget] = useState(start.rowId);
  const selected = value.startsWith("person:") && myNames.includes(value.slice(7)) ? "mine" : value;
  const focus = worshipCueFocus(cues, selected, myNames, source.cueSettings?.edits.views);
  const matches = cues.filter(cue => focus?.primary.has(cueFocusKey(cue)));
  const index = Math.max(0, matches.findIndex(cue => cue.id === target));
  const active = matches[index];
  const activeId = active && "draft-" + cueFocusKey(active);

  useLayoutEffect(() => {
    const modal = dialog.current!;
    if (!modal.open) modal.showModal();
    // Scroll only this dialog. Keep the form, page offset and URL untouched.
    const pane = scroll.current!;
    const row = activeId ? document.getElementById(activeId) : null;
    const previous = row?.previousElementSibling;
    // Include the handoff above the cue only if it fits as a complete row.
    const topRow = previous instanceof HTMLElement && previous.offsetHeight <= pane.clientHeight * 0.45 ? previous : row;
    const columns = pane.getElementsByClassName(css.columns)[0];
    pane.scrollTop = topRow ? topRow.offsetTop - (columns?.clientHeight ?? 0) : 0;
  }, [activeId, value]);

  return <dialog ref={dialog} className={css.draftDialog} aria-labelledby="cue-draft-heading" onClose={onClose}
    onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
    <div className={css.draftPanel}>
      <div className={css.draftTop}>
        <h2 id="cue-draft-heading"><Eye size={19} aria-hidden />{t("cueDraftPreview")}</h2>
        <EditorCloseButton onClick={() => dialog.current?.close()} />
      </div>
      <div className={css.draftFilters}>
        <div className={css.draftLabel}>
          <label htmlFor="cue-draft-focus">{t("cueFocus")}</label>
          <span role="status">{focus && t("cuePreviewCount").replace("{count}", matches.length > 1 ? (index+1)+" / "+matches.length : String(matches.length))}</span>
        </div>
        <div className={css.draftControls}>
          <select id="cue-draft-focus" value={focus?.value ?? ""} onChange={event => {
            setValue(event.target.value);
            setTarget(undefined);
          }}>
            <option value="">{t("cueFocusAll")}</option>
            <CueAssigneeOptions people={worshipCuePeople(cues)} myNames={myNames} />
          </select>
          {matches.length > 1 && <>
            <button type="button" aria-label={t("cuePreviewPrev")} disabled={index === 0}
              onClick={() => setTarget(matches[index - 1].id)}><ChevronUp size={20} aria-hidden /></button>
            <button type="button" aria-label={t("cuePreviewNext")} disabled={index === matches.length - 1}
              onClick={() => setTarget(matches[index + 1].id)}><ChevronDown size={20} aria-hidden /></button>
          </>}
        </div>
        <CueGuidance focus={focus} guides={start.guides} />
      </div>
      <div className={css.draftScroll} ref={scroll} tabIndex={0} role="region" aria-label={t("cueRun")}>
        <CueTimeline data={source} cues={cues} focus={focus} draft />
      </div>
    </div>
  </dialog>;
}
