"use client";

import Link from "next/link";
import { ArrowDown, ArrowUp, Check, Copy, ExternalLink, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import type { Task } from "@/lib/weekly-worship";
import { emptyWorshipSong, worshipMusicLink, worshipSongLimit, type WorshipMusicPlan, type WorshipSong } from "@/lib/worship-music";
import { splitWorshipFlow, worshipPartTone } from "@/lib/worship-song-flow";
import { worshipMusicText } from "@/lib/worship-music-text";
import { cueHref, ministryTeamHref } from "@/lib/worship-workspaces";
import { SongSequence, TrackTitle } from "./worship-sequence";
import sequence from "./worship-sequence.module.css";
import { readWorshipMusicPlan, saveWorshipMusicPlan } from "./music-actions";
import { WorshipFlowEditor } from "./worship-flow-editor";
import { WorshipArchivePicker } from "./worship-archive-picker";
import css from "./worship-music.module.css";

const fields = {
  title: [120, "worshipMusicSong"], key: [12, "worshipMusicKey"],
  scoreUrl: [2000, "worshipMusicScore"], referenceUrl: [2000, "worshipMusicReference"],
} as const;
const detailFields = ["key", "scoreUrl", "referenceUrl"] as const;
type Row = { id: string; song: WorshipSong };
const toRows = (songs: WorshipSong[]): Row[] => songs.map((song, index) => ({ id: "saved-" + index, song }));
type Props = {
  initial: WorshipMusicPlan;
  previous?: Task;
  preview?: boolean;
  onChange: (editing: boolean, dirty: boolean) => void;
  onSaved: (task: Task) => void;
};

function WorshipSongLyrics({ song }: { song: WorshipSong }) {
  const { t } = useLanguage();
  if (!song.partLyrics?.length) return null;
  const lyrics = new Map(song.partLyrics.map(entry => [entry.label, entry.text]));
  const groups = [...new Set(splitWorshipFlow(song.flow))].filter(label => lyrics.get(label)?.trim());
  if (!groups.length) return null;
  return <details className={css.detail}>
    <summary className={css.lyricToggle}>{t("worshipMusicPartLyrics")} · {groups.length}</summary>
    <dl className={css.lyrics}>
      {groups.map(label => <div key={label}>
        <dt className={sequence.tone} data-tone={worshipPartTone(label)}>{label}</dt><dd>{lyrics.get(label)}</dd>
      </div>)}
    </dl>
  </details>;
}

function CopySetlist({ day, songs, memo, disabled }: Pick<WorshipMusicPlan, "day" | "songs" | "memo"> & { disabled: boolean }) {
  const { locale, t } = useLanguage();
  const [result, setResult] = useState<{ text: string; manual: boolean }>();
  useEffect(() => {
    if (!result || result.manual) return;
    const timer = window.setTimeout(() => setResult(undefined), 2500);
    return () => window.clearTimeout(timer);
  }, [result]);

  const text = worshipMusicText({ day, songs, memo }, locale);
  if (!text) return null;
  const current = result?.text === text ? result : undefined;
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult({ text, manual: false });
    } catch {
      setResult({ text, manual: true });
    }
  }

  return <div className={css.copy}>
    <button type="button" className={`secondary-button ${css.textButton}`} disabled={disabled} onClick={copy}>
      <Copy size={15} aria-hidden />{t("worshipMusicCopy")}
    </button>
    <span role="status">{current && t(current.manual ? "worshipMusicManualCopy" : "worshipMusicCopied")}</span>
    {current?.manual && <textarea readOnly rows={6} aria-label={t("worshipMusicTitle")}
      value={current.text} onFocus={event => event.currentTarget.select()} />}
  </div>;
}

export function WorshipMusicEditor({ initial, previous, preview, onChange, onSaved }: Props) {
  const { locale, t } = useLanguage();
  const [plan, setPlan] = useState(initial);
  const [rows, setRows] = useState(() => toRows(initial.songs));
  const [memo, setMemo] = useState(initial.memo);
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState(0);
  const [part, setPart] = useState(0);
  const [rehearsal, setRehearsal] = useState(false);
  const [openPart, setOpenPart] = useState<{ songId: string; partId: string }>();
  const [notice, setNotice] = useState<MessageKey>();
  const [bulletinNotice, setBulletinNotice] = useState<MessageKey>();
  const [error, setError] = useState<MessageKey>();
  const [pending, start] = useTransition();

  function load(next: WorshipMusicPlan, keepEditing = false) {
    setPlan(next);
    setRows(toRows(next.songs));
    setSelected(0);
    setPart(0);
    setRehearsal(false);
    setMemo(next.memo);
    setEditing(keepEditing && next.editable);
    setOpenPart(undefined);
    onChange(keepEditing && next.editable, false);
    if (next.task) onSaved(next.task);
  }

  function update<K extends keyof WorshipSong>(id: string, field: K, value: WorshipSong[K]) {
    setRows(current => current.map(row => row.id === id ? { ...row, song: { ...row.song, [field]: value } } : row));
    onChange(true, true);
  }

  function appendSong(song: WorshipSong) {
    if (rows.length >= worshipSongLimit) return;
    const id = crypto.randomUUID();
    setRows(current => current.length < worshipSongLimit ? [...current, { id, song }] : current);
    onChange(true, true);
  }

  function move(index: number, direction: -1 | 1) {
    setRows(current => {
      const next = [...current];
      const target = index + direction;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    onChange(true, true);
  }

  function save(ready: boolean) {
    setError(undefined);
    setNotice(undefined);
    setBulletinNotice(undefined);
    start(async () => {
      try {
        const songs = rows.map(row => row.song);
        let result: Awaited<ReturnType<typeof saveWorshipMusicPlan>>;
        if (preview) {
          const version = plan.version + 1;
          const task: Task = { state: ready ? "done" : "working", note: "", assignee: "",
            revision: version, basis: "native-music:" + version, who: null, at: new Date().toISOString() };
          result = { plan: { ...plan, songs, memo, ready, version, task } };
        } else {
          result = await saveWorshipMusicPlan({ day: plan.day, version: plan.version, songs, memo, ready });
        }
        if ("error" in result) {
          setError(result.error);
          return;
        }
        load(result.plan);
        setNotice(ready ? "worshipMusicConfirmed" : "worshipMusicSaved");
        setBulletinNotice(result.bulletinNotice);
      } catch {
        setError("worshipMusicError");
      }
    });
  }

  function refresh() {
    if (!window.confirm(t("wwDiscard"))) return;
    start(async () => {
      try {
        const result = await readWorshipMusicPlan(plan.day);
        if ("error" in result) setError(result.error);
        else { load(result.plan, true); setError(undefined); }
      } catch {
        setError("worshipMusicError");
      }
    });
  }

  function selectSong(index: number) {
    setSelected(index);
    setPart(0);
  }
  const selectedSong = plan.songs[selected];
  const parts = selectedSong ? splitWorshipFlow(selectedSong.flow) : [];
  const currentPart = parts[part];
  const currentLyrics = selectedSong?.partLyrics?.find(entry => entry.label === currentPart)?.text;
  const savedAt = plan.task?.at && Number.isFinite(Date.parse(plan.task.at))
    ? new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", {
      dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles",
    }).format(new Date(plan.task.at)) : null;
  const songCount = editing ? rows.length : plan.songs.length;
  const state = plan.ready ? "done" : plan.version > 0 ? "working" : "todo";
  return <section className={css.section} lang={locale} aria-busy={pending} aria-labelledby="worship-music-heading">
    <header className={css.header}>
      <div className={css.headerTitle}>
        <div className={css.titleGroup}>
          <h2 id="worship-music-heading">{t("worshipMusicTitle")}</h2>
          <span className={css.count}>{t(songCount === 1 ? "worshipMusicSongCountOne" : "worshipMusicSongCount").replace("{count}", String(songCount))}</span>
          {!editing && <span className={css.status} data-state={state}>
            {plan.ready && <Check size={14} aria-hidden />}
            {t(plan.ready ? "wwSetlistConfirmed" : plan.version > 0 ? "wwSetlistDraft" : "wwSetlistMissing")}
          </span>}
        </div>
        {!editing && <CopySetlist day={plan.day} songs={plan.songs} memo={plan.memo} disabled={pending} />}
      </div>
      {!editing && <div className={css.links}>
        {plan.songs.length > 0 && <button type="button" className={`secondary-button ${css.textButton}`} aria-pressed={rehearsal}
          onClick={() => { setRehearsal(!rehearsal); setPart(0); }}>{t(rehearsal ? "worshipMusicSetlistView" : "worshipMusicRehearsal")}</button>}
        {!preview && <><Link href={cueHref(plan.day)} prefetch={false}>{t("cueTitle")}</Link>
          <Link href={ministryTeamHref("music", plan.day)} prefetch={false}>{t("navTeamPages")}</Link></>}
      </div>}
      {plan.editable && !editing && <div className={css.headerActions}>
        <button type="button" disabled={pending} className={`primary-button ${css.textButton} ${css.confirmButton}`} onClick={() => {
          setEditing(true); setNotice(undefined); setBulletinNotice(undefined); onChange(true, false);
        }}><Pencil size={15} aria-hidden />{t(plan.ready ? "worshipMusicReopen" : "worshipMusicEdit")}</button></div>}
    </header>
    {notice && <p role="status" className={css.feedback}>{t(notice)}</p>}
    {bulletinNotice && <p role="status" className={css.feedback}>{t(bulletinNotice)}</p>}
    {error && <div className={css.feedback} role="alert">{t(error)}
      {error === "worshipMusicChanged" && <button type="button" className={`secondary-button ${css.textButton}`} disabled={pending}
        onClick={refresh}>{t("worshipMusicReload")}</button>}
    </div>}
    {editing ? <form className={css.form} onSubmit={event => {
      event.preventDefault();
      const button = (event.nativeEvent as SubmitEvent).submitter;
      save(button instanceof HTMLButtonElement && button.value === "ready");
    }}>
      <fieldset disabled={pending} className={css.fieldset}>
        <WorshipArchivePicker preview={preview} canAdd={rows.length < worshipSongLimit} onPick={appendSong} />
        <ol className={css.songs}>
          {rows.map(({ id, song }, index) => <li key={id}>
            <div className={css.songHeader}>
              <label>{index + 1}. {t("worshipMusicSong")}<input required value={song.title} maxLength={fields.title[0]}
                onChange={event => update(id, "title", event.target.value)} /></label>
              <div className={css.controls}>
                {([[-1, ArrowUp, "worshipMusicUp"], [1, ArrowDown, "worshipMusicDown"]] as const).map(([direction, Icon, label]) =>
                  <button key={direction} className="secondary-button action-icon" type="button"
                    disabled={index + direction < 0 || index + direction >= rows.length}
                    aria-label={t(label)} title={t(label)} onClick={() => move(index, direction)}><Icon size={15} aria-hidden /></button>)}
                <button type="button" className="secondary-button action-icon" aria-label={t("worshipMusicRemove")} title={t("worshipMusicRemove")}
                  onClick={() => {
                    setRows(current => current.filter(row => row.id !== id));
                    if (openPart?.songId === id) setOpenPart(undefined);
                    onChange(true, true);
                  }}><Trash2 size={15} aria-hidden /></button>
              </div>
            </div>
            <WorshipFlowEditor key={plan.version} value={song.flow} lyrics={song.partLyrics} disabled={pending}
              editingPartId={openPart?.songId === id ? openPart.partId : undefined}
              onPartChange={partId => setOpenPart(current => {
                if (partId) return { songId: id, partId };
                return current?.songId === id ? undefined : current;
              })}
              onChange={flow => update(id, "flow", flow)} onLyricsChange={lyrics => update(id, "partLyrics", lyrics)} />
            <details className={css.detail}>
              <summary>{t("worshipMusicDetails")}</summary>
              <div className={css.fields}>
                {detailFields.map(field => <label key={field}>{t(fields[field][1])}
                  <input type={field.endsWith("Url") ? "url" : "text"} value={song[field]} maxLength={fields[field][0]}
                    onChange={event => update(id, field, event.target.value)} />
                </label>)}
              </div>
            </details>
          </li>)}
        </ol>
        <button type="button" className={`secondary-button ${css.textButton}`} disabled={rows.length >= worshipSongLimit} onClick={() => appendSong(emptyWorshipSong())}><Plus size={15} aria-hidden />{t("worshipMusicAdd")}</button>
        <label>{t("worshipMusicMemo")}<textarea rows={2} value={memo} maxLength={1000} onChange={event => {
          setMemo(event.target.value); onChange(true, true);
        }} /></label>
        <CopySetlist day={plan.day} songs={rows.map(row => row.song)} memo={memo} disabled={pending} />
        <div className={css.actions}>
          <button type="button" className={`secondary-button ${css.textButton}`} onClick={() => {
            if (JSON.stringify(rows.map(row => row.song)) === JSON.stringify(plan.songs) && memo === plan.memo
              || window.confirm(t("wwDiscard"))) { load(plan); setError(undefined); setNotice(undefined); }
          }}>{t("worshipMusicCancel")}</button>
          <button type="submit" value="draft" className={`secondary-button ${css.textButton}`}><Save size={15} aria-hidden />{t("worshipMusicSaveDraft")}</button>
          <button type="submit" value="ready" className={`primary-button ${css.textButton} ${css.confirmButton}`} disabled={!rows.length}><Check size={15} aria-hidden />{t("worshipMusicConfirm")}</button>
        </div>
      </fieldset>
    </form> : <>
      {selectedSong ? <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 17rem), 1fr))", gap: 20, alignItems: "start" }}>
        <ol className={`${css.songs} ${css.readSongs}`} aria-label={t("worshipMusicTitle")}>
          {plan.songs.map((song, index) => <li key={index} style={{ paddingBlock: 4 }}>
            <button type="button" aria-pressed={selected === index} onClick={() => selectSong(index)}
              style={{ width: "100%", textAlign: "start", padding: "10px 8px", borderInlineStart: selected === index ? "3px solid var(--accent)" : "3px solid transparent", background: selected === index ? "var(--soft)" : undefined }}>
              <TrackTitle title={song.title} index={index} songKey={song.key} />
            </button>
          </li>)}
        </ol>
        <section aria-label={t("worshipMusicDetails")} style={{ borderBlockStart: "1px solid var(--line)", paddingBlock: 16, minWidth: 0 }}>
          <TrackTitle title={selectedSong.title} index={selected} songKey={selectedSong.key} />
          {parts.length > 0 ? <SongSequence parts={parts} /> : <p className={css.feedback}>{t("worshipMusicNoFlow")}</p>}
          {rehearsal && parts.length > 0 && <div style={{ marginBlock: 14, padding: 16, background: "var(--soft)", border: "1px solid var(--line)", borderRadius: "var(--radius-control)" }}>
            <small>{part + 1} / {parts.length}</small>
            <h3 style={{ marginBlock: 8 }}>{currentPart}</h3>
            {currentLyrics ? <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: "1.15rem", lineHeight: 1.7 }}>{currentLyrics}</p> : <p>{t("worshipMusicExportNoLyrics")}</p>}
            <div className={css.actions}>
              <button type="button" className={`secondary-button ${css.textButton}`} disabled={part === 0} onClick={() => setPart(part - 1)}>{t("worshipMusicPreviousPart")}</button>
              <button type="button" className={`primary-button ${css.textButton}`} disabled={part >= parts.length - 1} onClick={() => setPart(part + 1)}>{t("worshipMusicNextPart")}</button>
            </div>
          </div>}
          {!rehearsal && <WorshipSongLyrics song={selectedSong} />}
          {(worshipMusicLink(selectedSong.scoreUrl) || worshipMusicLink(selectedSong.referenceUrl)) && <div className={css.links}>
            {(["scoreUrl", "referenceUrl"] as const).flatMap(field => {
              const url = worshipMusicLink(selectedSong[field]);
              return url ? [<a key={field} href={url} target="_blank" rel="noopener noreferrer">{t(fields[field][1])}<ExternalLink size={13} aria-hidden /></a>] : [];
            })}
          </div>}
          <div className={css.actions} style={{ marginTop: 12 }}>
            <button type="button" className={`secondary-button ${css.textButton}`} disabled={selected === 0} onClick={() => selectSong(selected - 1)}>{t("worshipMusicPreviousSong")}</button>
            <button type="button" className={`secondary-button ${css.textButton}`} disabled={selected === plan.songs.length - 1} onClick={() => selectSong(selected + 1)}>{t("worshipMusicNextSong")}</button>
          </div>
        </section>
      </div> : <p className={css.feedback}>{t("worshipMusicEmpty")}</p>}
      {plan.version > 0 && <p className={css.feedback}><small>{t("worshipMusicVersion").replace("{version}", String(plan.version))}{savedAt && ` · ${t("worshipMusicLastSaved")}: ${savedAt}`}{plan.task?.who && ` · ${plan.task.who}`}</small></p>}
      {plan.memo && <div className={css.memo}><strong>{t("worshipMusicMemo")}</strong><p>{plan.memo}</p></div>}
      {previous?.note && <div className={css.memo}><strong>{t("wwNote")}</strong><p>{previous.note}</p></div>}
    </>}
  </section>;
}
