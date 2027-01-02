"use client";

import { MemberNames } from "@/components/member-name";
import { useEffect, useRef, useState, useTransition } from "react";
import { Check, HandHeart, PencilLine } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import { PrayerRotation } from "./prayer-rotation";
import { readPrepNext, readPrepPrayer, savePrepPrayer, type PrayerAssignment } from "./prayer-actions";
import css from "./prayer-assignment.module.css";

type Props = {
  day: string;
  basis: string;
  initial: PrayerAssignment | null;
  rosterPrayer?: string;
  publish: boolean;
  preview: boolean;
  onDirty: (dirty: boolean) => void;
  onSaved: (published: boolean) => void;
};

export function PrayerEditor({ day, basis, initial, rosterPrayer, publish, preview, onDirty, onSaved }: Props) {
  const { t } = useLanguage();
  const [current, setCurrent] = useState({ basis, assignment: initial });
  const [edit, setEdit] = useState<{ basis: string; name: string; publish: boolean }>();
  const [extra, setExtra] = useState<{ original: string; value: string }>();
  const [rotationDirty, setRotationDirty] = useState(false);
  const [notice, setNotice] = useState<MessageKey>();
  const [error, setError] = useState<MessageKey>();
  const [pending, run] = useTransition();
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const changed = current.basis !== basis;
  const assignment = current.assignment;
  const name = assignment?.name ?? "";
  const rotation = assignment?.rotation ?? "";
  const linked = rosterPrayer !== undefined;
  const shown = rosterPrayer ?? (name || rotation);
  const editableName = linked ? name : shown;

  const nextChanged = extra && extra.original !== extra.value.trim();
  const dirty = !!edit && (edit.name !== editableName || !!nextChanged || rotationDirty);
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);

  useEffect(() => {
    if (window.location.hash !== "#prayer-leader") return;
    const id = requestAnimationFrame(() => trigger.current?.click());
    return () => cancelAnimationFrame(id);
  }, []);

  // Follow the board's existing refresh only when its bulletin version changes.
  useEffect(() => {
    if (preview || !changed || edit) return;
    let active = true;
    void readPrepPrayer(day).catch(() => null).then(value => {
      if (active) setCurrent({ basis, assignment: value });
    });
    return () => { active = false; };
  }, [day, basis, changed, edit, preview]);

  function close() {
    if (rotationDirty && !window.confirm(t("wwDiscard"))) return;
    setEdit(undefined);
    setExtra(undefined);
    setRotationDirty(false);
    onDirty(false);
    setError(undefined);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  function open() {
    setNotice(undefined);
    setEdit({ basis, name: editableName, publish });
    requestAnimationFrame(() => input.current?.select());
  }

  function loadMore() {
    if (!edit || extra || pending) return;
    run(async () => {
      const value = preview ? "김예시" : await readPrepNext(day, edit.basis).catch(() => null);
      if (value === null) { setError("wwError"); return; }
      setExtra({ original: value, value });
    });
  }

  function save() {
    if (!edit || pending || changed || rotationDirty || (!nextChanged && edit.name.trim() === name)) return;
    const value = edit.name.trim();
    if (edit.publish && !preview && !window.confirm(t("prepPrayerConfirm"))) return;
    run(async () => {
      try {
        if (!preview) {
          const result = await savePrepPrayer({ day, name: value, basis: edit.basis, publish: edit.publish, next: nextChanged ? extra.value.trim() : undefined });
          if ("error" in result) { setError(result.error); return; }
        }
        setCurrent({ basis, assignment: { name: value, rotation } });
        setNotice(preview ? "dutyPreview" : edit.publish ? "prepPrayerPublished" : "prepPrayerSaved");
        close();
        onSaved(edit.publish);
      } catch { setError("wwError"); }
    });
  }

  return <section id="prayer-leader" className={css.prayer} aria-label={t("cuePrayer")}>
    {!edit && <div className={css.line}>
      <HandHeart size={19} aria-hidden /><strong>{t("cuePrayer")}</strong>
      {(linked || assignment) && <span>{shown ? <MemberNames names={shown} /> : t("dutyEmpty")}
        {linked ? <small> · {t("prepPrayerRoster")}</small> : !name && rotation && <small> · {t("bulletinRosterTitle")}</small>}
      </span>}
      {assignment ? <button type="button" className={css.action}
        aria-label={linked ? t("prepPrayerBulletin") : t("prepPrayerName") + " · " + t(shown ? "edit" : "prepPrayerAssign")}
        disabled={changed} onClick={open} ref={trigger}>
        <PencilLine size={16} aria-hidden />{t(linked ? "prepPrayerBulletin" : shown ? "edit" : "prepPrayerAssign")}
      </button> : <button type="button" className={css.action} disabled={pending}
        onClick={() => run(async () => {
          const value = await readPrepPrayer(day).catch(() => null);
          setCurrent({ basis, assignment: value });
        })}>{t("prepPrayerRetry")}</button>}
    </div>}
    {edit && <form className={css.form} onSubmit={e => { e.preventDefault(); save(); }}
      onKeyDown={e => { if (e.key === "Escape" && !pending) close(); }}>
      <label><strong><HandHeart size={19} aria-hidden />{t("prepPrayerName")}</strong>
        <input ref={input} value={edit.name} disabled={pending} maxLength={120} autoComplete="off"
          onChange={e => {
            setEdit({ ...edit, name: e.target.value });
            setError(undefined);
          }} />
      </label>
      <div className={css.controls}>
        <button type="button" className={css.action} disabled={pending} onClick={close}>{t("wwCancel")}</button>
        <button type="submit" className={css.save} disabled={pending || changed || rotationDirty || (!nextChanged && name === edit.name.trim())}>
          <Check size={16} aria-hidden />{t(pending ? "bulletinEditorSaving" : edit.publish ? "prepPrayerPublish" : "sermonSaveDraft")}
        </button>
      </div>
      {linked ? <small>{t("prepPrayerRosterHint")} <strong>{rosterPrayer || t("dutyEmpty")}</strong>
        {rosterPrayer && rosterPrayer !== edit.name.trim() && <button type="button" className={css.action} disabled={pending}
          onClick={() => setEdit({ ...edit, name: rosterPrayer })}>{t("prepPrayerUseRoster")}</button>}
      </small> : <small>{t(edit.publish ? "prepPrayerPublicHint" : "prepPrayerDraftHint")}</small>}
      {!linked && rotation && !edit.name.trim() && <small>{t("prepPrayerFallback")} {rotation}</small>}
      <details className={css.more} onToggle={e => { if (e.currentTarget.open) loadMore(); }}>
        <summary>{t(linked ? "prepPrayerNext" : "prayerMore")}</summary>
        {extra ? <>
          <label>{t("prepPrayerNext")}
            <input value={extra.value} disabled={pending} maxLength={120} autoComplete="off"
              onChange={event => setExtra({ ...extra, value: event.target.value })} />
          </label>
          {!linked && <PrayerRotation date={day} disabled={pending || changed} preview={preview} onDirty={setRotationDirty}
            onSaved={rotation => setCurrent({ basis, assignment: { name, rotation } })}
            onApply={(person, next) => {
              if (person) setEdit({ ...edit, name: person });
              setExtra({ ...extra, value: next });
            }} />}
        </> : !pending && <button type="button" className={css.action} onClick={loadMore}>{t("prepPrayerRetry")}</button>}
      </details>
      {rotationDirty && <small>{t("bulletinRosterDirty")}</small>}
      {changed ? <p role="alert">{t("wwConflict")}</p> : error && <p role="alert">{t(error)}</p>}
    </form>}
    {notice && <small role="status">{t(notice)}</small>}
  </section>;
}
