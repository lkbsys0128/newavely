"use client";

import { Eye, History, Save, Undo2 } from "lucide-react";
import { useState, useTransition, type FormEvent } from "react";
import { useLanguage } from "@/components/language-provider";
import { formatClockTime } from "@/lib/clock-time";
import {
  cueFocusKey, worshipCueFocus, worshipCuePeople, worshipCues,
  type CueSettings, type CueSources, type CueView, type CueViews,
} from "@/lib/worship-cue";
import { carryIntoDraft, type CarryOption } from "@/lib/cue-carryover";
import { CueCarryDialog } from "./cue-carry-dialog";
import { saveCueSettings } from "./actions";
import { CueAssigneeOptions } from "./cue-assignee-options";
import { CueDraftPreview } from "./cue-draft-preview";
import css from "./cue.module.css";

const labels = { primary:"cueFocusPrimary", preparation:"cueFocusPreparation", none:"cueViewNone" } as const;
const errors = { invalid:"cueViewInvalid", conflict:"cueEditConflict", denied:"cueEditDenied", failed:"wwError" } as const;

export function CueViewEditor({ source, settings, myNames, initialFocus, preview, onCancel, onSave, onDirty }: {
  source: CueSources; settings: CueSettings; myNames: string[]; initialFocus?: string; preview: boolean;
  onCancel: () => void; onSave: (settings: CueSettings, selected: string) => void; onDirty: () => void;
}) {
  const { t, locale } = useLanguage();
  const [selected, setSelected] = useState(initialFocus || "role:host");
  const [views, setViews] = useState<CueViews>(settings.edits.views ?? {});
  const [guides, setGuides] = useState(settings.edits.guides ?? {});
  const [changed, setChanged] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);
  const [show, setShow] = useState(false);
  const [error, setError] = useState<keyof typeof errors>();
  const [pending, start] = useTransition();
  const cues = worshipCues(source);
  const base = worshipCueFocus(cues, selected, myNames)!;
  const key = base.viewKey;
  const lead = key.startsWith("lead:") ? cues.find(cue => cue.id === key.slice(5)) : undefined;
  const roleGuide = !lead ? base.guides[0] : undefined;
  const guide = roleGuide ? guides[roleGuide] : views[key]?.guide;
  const marks = views[key]?.marks ?? {};
  const fallback = base.guides.map(id => (lead && guides[id]) || t(id)).join("\n");
  const edits = {
    ...settings.edits,
    guides: Object.fromEntries(Object.entries(guides).filter(([, text]) => text.trim())),
    views: Object.fromEntries(Object.entries(views).flatMap(([id, view]) => {
      const guide = view.guide?.trim();
      return guide || Object.keys(view.marks ?? {}).length ? [[id, { marks: view.marks, guide: guide || undefined }]] : [];
    })),
  };

  function dirty() {
    setChanged(prev => new Set(prev).add(key));
    onDirty();
  }
  function update(view: CueView) {
    const next = { ...views };
    if (view.guide || Object.keys(view.marks ?? {}).length) next[key] = view;
    else delete next[key];
    setViews(next);
    dirty();
  }
  function editGuide(value: string) {
    if (!roleGuide) return update({ ...views[key], guide: value || undefined });
    const next = { ...guides };
    if (value) next[roleGuide] = value;
    else delete next[roleGuide];
    setGuides(next);
    dirty();
  }
  function reset() {
    if (roleGuide) editGuide("");
    update({});
  }

  function importViews(options: CarryOption[]) {
    if (!options.length) return;
    const next = carryIntoDraft({views, guides}, options);
    setViews(next.views);
    setGuides(next.guides);
    setChanged(prev => new Set([...prev, ...options.map(option => option.key)]));
    if (!options.some(option => option.key === key)) setSelected(options[0].value);
    setError(undefined);
    onDirty();
    setImporting(false);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || !changed.size) return;
    setError(undefined);
    start(async () => {
      try {
        const result = preview ? { ...settings, edits, version: settings.version + 1 }
          : await saveCueSettings({ day: source.day, version: settings.version, edits });
        if (typeof result === "string") setError(result);
        else onSave(result, selected);
      } catch { setError("failed"); }
    });
  }

  return <>
    <form className={css.editor} onSubmit={submit} aria-labelledby="cue-view-title" data-editor-active="true">
      <div className={css.editHeading}>
        <h2 id="cue-view-title">{t("cueViewEdit")}</h2>
        <button type="button" className={css.previewButton} disabled={pending} aria-haspopup="dialog"
          onClick={() => setShow(true)}><Eye size={16} aria-hidden />{t("cuePreview")}</button>
      </div>
      <p>{t("cueViewHint")}</p>
      <fieldset disabled={pending}>
        <div className={css.viewChoice}>
          <label>{t("cueFocus")}
            <select value={selected} onChange={event => setSelected(event.target.value)}>
              <CueAssigneeOptions people={worshipCuePeople(cues)} myNames={myNames} />
            </select>
          </label>
          <button type="button" className={css.previewButton} aria-haspopup="dialog"
            onClick={() => setImporting(true)}><History size={16} aria-hidden />{t("cueCarry")}</button>
          <button className={css.previewButton} type="button" disabled={!guide && !Object.keys(marks).length}
            onClick={reset}><Undo2 size={15} aria-hidden />{t("cueViewReset")}</button>
        </div>
        {lead && <p className={css.viewNote}>{t("cueViewLead").replace("{title}", lead.label || t(lead.title))}</p>}
        <label className={css.viewGuide}>{t("cueFocusGuide")}
          <textarea rows={3} maxLength={500} value={guide ?? ""} placeholder={fallback || t("cueViewGuide")}
            onChange={event => editGuide(event.target.value)} />
        </label>
        {cues.map(cue => {
          const id = cueFocusKey(cue);
          const auto = base.primary.has(id) ? "primary" : base.preparation.has(id) ? "preparation" : "none";
          return <label className={css.viewRow} key={cue.id} data-mark={marks[cue.id] ?? auto}>
            <span><time>{formatClockTime(cue.start, locale, "cue")}</time>{cue.label || t(cue.title)}</span>
            <select value={marks[cue.id] ?? ""} onChange={event => {
              const value = event.target.value;
              const next = { ...marks };
              if (value === "primary" || value === "preparation" || value === "none") next[cue.id] = value;
              else delete next[cue.id];
              update({ ...views[key], marks: next });
            }}>
              <option value="">{t("cueViewAuto")} · {t(labels[auto])}</option>
              {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
            </select>
          </label>;
        })}
        {error && <p role="alert">{t(errors[error])}</p>}
        {Array.from(changed).some(id => id !== key) && <p className={css.viewNote}>{t("cueViewChanged")}</p>}
        <div className={css.editActions}>
          <button type="button" className="secondary-button" onClick={onCancel}>{t("worshipMusicCancel")}</button>
          <button type="submit" className="primary-button" disabled={!changed.size}>
            <Save size={16} aria-hidden />{t(pending ? "cueEditSaving" : "cueViewSave")}
          </button>
        </div>
      </fieldset>
    </form>
    {importing && <CueCarryDialog day={source.day} preview={preview} cues={cues} myNames={myNames}
      current={{views, guides}} active={key} onApply={importViews} onClose={() => setImporting(false)} />}
    {show && <CueDraftPreview source={{ ...source, cueSettings: { ...settings, edits } }} myNames={myNames}
      cues={cues} start={{ value:selected, guides: edits.guides }} onClose={() => setShow(false)} />}
  </>;
}
