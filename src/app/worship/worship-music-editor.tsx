"use client";

import { ArrowDown, ArrowUp, Check, Copy, ExternalLink, Pencil, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import type { Task } from "@/lib/weekly-worship";
import { emptyWorshipSong, worshipMusicLink, worshipSongLimit, type WorshipMusicPlan, type WorshipSong } from "@/lib/worship-music";
import { splitWorshipFlow, worshipPartTone } from "@/lib/worship-song-flow";
import { worshipMusicText } from "@/lib/worship-music-text";
import { SongSequence, TrackTitle } from "./worship-sequence";
import sequence from "./worship-sequence.module.css";
import { MusicImportReview } from "./worship-music-import";
import { parseMusicDocument, type MusicImport } from "@/lib/worship-music-import";
import { importMusicDocument, readWorshipMusicPlan, saveWorshipMusicPlan } from "./music-actions";
import { WorshipFlowEditor } from "./worship-flow-editor";
import { WorshipArchivePicker } from "./worship-archive-picker";
import css from "./worship-music.module.css";

// Synthetic fixture only. Preview never contacts Google or saves a plan.
const example = `인도: 예시 인도자
| 송폼 |
1. 예시 곡 A
Intro (4) - V1 V1 - PC - CC - Inter (8) - (KEY UP) - C
2. 예시 곡 B
Intro (8) - VV - (1마디 hold) - PC - C - BBBB - C2 - Bis
3. 설교 후 찬양: 예시 곡 A
Intro (4) - V1 - PC - C
| 가사 |
예시 곡 A

Intro
Verse 1
첫 번째 예시
Pre-Chorus
연결 예시
Chorus
후렴 예시

예시 곡 B

Intro
Verse
본문 예시
Pre-Chorus
연결 예시
Chorus
후렴 예시
Bridge
브리지 예시
Chorus 2
두 번째 후렴 예시
Bis
끝부분 예시`;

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
  original?: string;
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

export function WorshipMusicEditor({ initial, previous, original, preview, onChange, onSaved }: Props) {
  const { locale, t } = useLanguage();
  const [plan, setPlan] = useState(initial);
  const [rows, setRows] = useState(() => toRows(initial.songs));
  const [memo, setMemo] = useState(initial.memo);
  const [editing, setEditing] = useState(false);
  const [openPart, setOpenPart] = useState<{ songId: string; partId: string }>();
  const [notice, setNotice] = useState<MessageKey>();
  const [bulletinNotice, setBulletinNotice] = useState<MessageKey>();
  const [error, setError] = useState<MessageKey>();
  const [source, setSource] = useState<MusicImport>();
  const [pending, start] = useTransition();

  function load(next: WorshipMusicPlan, keepEditing = false) {
    setPlan(next);
    setRows(toRows(next.songs));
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

  function sync() {
    setError(undefined);
    setNotice(undefined);
    setBulletinNotice(undefined);
    start(async () => {
      try {
        const result = preview ? parseMusicDocument(example)! : await importMusicDocument(plan.day, plan.version);
        if ("error" in result) setError(result.error);
        else setSource(result);
      } catch { setError("musicDocUnavailable"); }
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
        {!editing && !source && <CopySetlist day={plan.day} songs={plan.songs} memo={plan.memo} disabled={pending} />}
      </div>
      {plan.editable && !editing && !source && <div className={css.headerActions}>
        <button type="button" className={`secondary-button ${css.textButton}`} disabled={pending} onClick={sync}>
          <RefreshCw size={15} aria-hidden/>{t(pending ? "musicDocLoading" : "musicDocSync")}
        </button>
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
    {source ? <MusicImportReview existing={plan.songs} memo={plan.memo} source={source} cancel={()=>setSource(undefined)}
      apply={(songs, notes)=>{
        setMemo(notes);
        setSource(undefined);
        setNotice("musicDocApplied");
        setRows(toRows(songs));
        setEditing(true);
        onChange(true,true);
      }}/> : editing ? <form className={css.form} onSubmit={event => {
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
      {plan.songs.length ? <ol className={`${css.songs} ${css.readSongs}`}>{plan.songs.map((song, index) => <li key={index}>
        <TrackTitle title={song.title} index={index} songKey={song.key} />
        <div className={css.songBody}>
          {song.flow && <SongSequence parts={splitWorshipFlow(song.flow)}/>}
          <WorshipSongLyrics song={song} />
          {(worshipMusicLink(song.scoreUrl) || worshipMusicLink(song.referenceUrl)) && <div className={css.links}>
            {(["scoreUrl", "referenceUrl"] as const).flatMap(field => {
              const url = worshipMusicLink(song[field]);
              return url ? [<a key={field} href={url} target="_blank" rel="noopener noreferrer">{t(fields[field][1])}<ExternalLink size={13} aria-hidden /></a>] : [];
            })}
          </div>}
        </div>
      </li>)}</ol> : <p className={css.feedback}>{t("worshipMusicEmpty")}</p>}
      {plan.memo && <div className={css.memo}><strong>{t("worshipMusicMemo")}</strong><p>{plan.memo}</p></div>}
      {previous?.note && <div className={css.memo}><strong>{t("wwNote")}</strong><p>{previous.note}</p></div>}
    </>}
    {original && <div className={css.links}>
      <a href={original} target="_blank" rel="noopener noreferrer">{t("worshipMusicOriginal")}<ExternalLink size={13} aria-hidden /></a>
    </div>}
  </section>;
}
