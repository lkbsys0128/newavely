"use client";

import { newUuid } from "@/lib/browser-compat";
import { PageShare } from "@/components/prayer-share";

import { ArrowDown, ArrowUp, Check, ChevronDown, Copy, ExternalLink, Music2, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import type { Task } from "@/lib/weekly-worship";
import {
  copyResponseSong, emptyResponseSong, emptyWorshipSong, isResponseSong, responseTitleLimit, retainSegues, withoutSegue, worshipMusicLink,
  worshipSongLimit, worshipSongTitle, worshipTitleLimit, type WorshipMusicPlan, type WorshipSong,
} from "@/lib/worship-music";
import { splitWorshipFlow, worshipPartTone } from "@/lib/worship-song-flow";
import { worshipHref } from "@/lib/worship-workspaces";
import { worshipMusicText } from "@/lib/worship-music-text";
import { SongSequence, TrackTitle } from "./worship-sequence";
import sequence from "./worship-sequence.module.css";
import { readWorshipMusicPlan, saveWorshipMusicPlan } from "./music-actions";
import { WorshipFlowEditor } from "./worship-flow-editor";
import { artistIndex, changeSongTitle, resolveArtists, type ArtistIndex, type ArtistIntent, type SongRow as Row } from "@/lib/worship-artist-choices";
import { readWorshipSongArtists } from "./song-archive/actions";
import { WorshipArchivePicker } from "./worship-archive-picker";
import { MusicReview } from "./worship-music-review";
import { TrackLink } from "../praise/track-link";
import { PraiseShare } from "../praise/share";
import { MusicPresence } from "./worship-music-presence";
import css from "./worship-music.module.css";

const fields = {
  key: [12, "worshipMusicKey"],
  scoreUrl: [2000, "worshipMusicScore"], referenceUrl: [2000, "worshipMusicReference"],
} as const;
const detailFields = ["scoreUrl", "referenceUrl"] as const;
const previewArtists = [
  { songKey: "주안에서", artist: "뉴웨이브", day: "2026-12-27" },
  { songKey: "함께걷는길", artist: "뉴웨이브", day: "2026-12-20" },
  { songKey: "함께걷는길", artist: "새벽 찬양팀", day: "2026-12-06" },
];
const toRows = (songs: WorshipSong[]): Row[] => songs.map((song, index) => ({ id: "saved-" + index, song }));
type Props = {
  hideArchive?: boolean;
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

function SongTitleField({ index, title, onChange }: { index: number; title: string; onChange: (title: string) => void }) {
  const { t } = useLanguage();
  const name = worshipSongTitle(title);
  const prefix = title.slice(0, title.length - name.length);
  return <label className={prefix ? css.responseTitle : undefined}>
    {index + 1}. {t(prefix ? "worshipMusicPostSermon" : "worshipMusicSong")}
    <input required pattern=".*\S.*" value={name} maxLength={worshipTitleLimit - prefix.length}
      autoFocus={!!prefix && !name} placeholder={prefix ? t("worshipMusicSong") : undefined}
      onChange={event => onChange(prefix + event.target.value)} />
  </label>;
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

export function WorshipMusicEditor({ initial, previous, preview, onChange, onSaved, hideArchive }: Props) {
  const { locale, t } = useLanguage();
  const [plan, setPlan] = useState(initial);
  const [draftRows, setRows] = useState(() => toRows(initial.songs));
  const [artists, setArtists] = useState<ArtistIndex | null>();
  const [lookingUp, setLookingUp] = useState(false);
  const request = useRef<symbol | null>(null);
  const rows = draftRows.map(row => resolveArtists(row, hideArchive ? undefined : artists ?? undefined));

  async function lookupArtists() {
    if (hideArchive || artists !== undefined || request.current) return;
    const token = Symbol();
    request.current = token;
    setLookingUp(true);
    try {
      const result = preview ? previewArtists : await readWorshipSongArtists();
      if (request.current === token) setArtists(result ? artistIndex(result) : null);
    } catch {
      if (request.current === token) setArtists(null);
    } finally {
      if (request.current === token) {
        request.current = null;
        setLookingUp(false);
      }
    }
  }

  function titleChanged(id: string, title: string) {
    if (worshipSongTitle(title).trim()) void lookupArtists();
    setRows(current => current.map(row => row.id === id ? changeSongTitle(row, title) : row));
    onChange(true, true);
  }

  function linkChanged(id: string, listen: WorshipSong["listen"], intent: ArtistIntent) {
    if (intent === "artist") void lookupArtists();
    setRows(current => current.map(row => row.id === id ? { ...row, intent, song: { ...row.song, listen } } : row));
    onChange(true, true);
  }
  const [responseNotice, setResponseNotice] = useState("");
  const response = rows.filter(row => isResponseSong(row.song)).slice(-1)[0];
  const candidates = rows.flatMap(({ id, song }, index) =>
    song.title.trim() && !isResponseSong(song) ? [{ id, song, index }] : []);
  const full = !response && rows.length >= worshipSongLimit;
  const [memo, setMemo] = useState(initial.memo);
  const [editing, setEditing] = useState(false);
  const detail = useRef<HTMLElement>(null);
  const [selected, setSelected] = useState(0);
  const [part, setPart] = useState(0);
  const [rehearsal, setRehearsal] = useState(false);
  const [openPart, setOpenPart] = useState<{ songId: string; partId: string }>();
  const [notice, setNotice] = useState<MessageKey>();
  const [bulletinNotice, setBulletinNotice] = useState<MessageKey>();
  const [error, setError] = useState<MessageKey>();
  const [pending, start] = useTransition();
  const [latest, setLatest] = useState<WorshipMusicPlan>();
  const heading = useRef<HTMLHeadingElement>(null);

  function load(next: WorshipMusicPlan, keepEditing = false) {
    request.current = null;
    setLookingUp(false);
    setArtists(undefined);
    setPlan(next);
    setRows(toRows(next.songs));
    setSelected(0);
    setPart(0);
    setRehearsal(false);
    setResponseNotice("");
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
    const id = newUuid();
    setRows(current => {
      if (current.length >= worshipSongLimit) return current;
      const next = [...current];
      const last = next[next.length - 1];
      next.splice(last && isResponseSong(last.song) ? next.length - 1 : next.length, 0, { id, song });
      return retainSegues(current, next);
    });
    onChange(true, true);
  }

  function chooseResponse(id: string) {
    const source = candidates.find(row => row.id === id);
    if ((!source && id !== "new-response") || full) return;
    const song = source ? copyResponseSong(source.song) : emptyResponseSong();
    if (!song) {
      setResponseNotice(t("worshipResponseLong").replace("{count}", String(responseTitleLimit)));
      return;
    }
    if (response && !window.confirm(t(source ? "worshipResponseReplace" : "worshipResponseReplaceNew")
      .replace("{title}", () => worshipSongTitle(response.song.title) || t("worshipMusicUntitled")))) return;
    const next = { id: newUuid(), song };
    setRows(current => retainSegues(current, [...current.filter(row => row.id !== response?.id), next]));
    if (response && openPart?.songId === response.id) setOpenPart(undefined);
    setResponseNotice(source ? t("worshipResponseCopied").replace("{title}", () => worshipSongTitle(song.title)) : "");
    onChange(true, true);
  }

  function move(index: number, direction: -1 | 1) {
    setResponseNotice("");
    setRows(current => {
      const next = [...current];
      const target = index + direction;
      [next[index], next[target]] = [next[target], next[index]];
      return retainSegues(current, next);
    });
    onChange(true, true);
  }

  async function compareLatest() {
    const current = await readWorshipMusicPlan(plan.day);
    if ("error" in current) setError(current.error);
    else if (!current.plan.editable) setError("wwLocked");
    else setLatest(current.plan);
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
          if (result.error === "worshipMusicChanged") await compareLatest();
          else setError(result.error);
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

  function revealSong() {
    requestAnimationFrame(() => {
      const section = detail.current;
      if (!section) return;
      section.focus({preventScroll: true});
      section.scrollIntoView({block: "nearest"});
    });
  }

  function selectSong(index: number) {
    setSelected(index);
    setPart(0);
    revealSong();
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
          <h2 id="worship-music-heading" ref={heading} tabIndex={-1}>{t("worshipMusicTitle")}</h2><time className={css.count} dateTime={plan.day}>{plan.day.replaceAll("-", ".")}</time>
          <span className={css.count}>{t(songCount === 1 ? "worshipMusicSongCountOne" : "worshipMusicSongCount").replace("{count}", String(songCount))}</span>
          {!editing && <span className={css.status} data-state={state}>
            {plan.ready && <Check size={14} aria-hidden />}
            {t(plan.ready ? "wwSetlistConfirmed" : plan.version > 0 ? "wwSetlistDraft" : "wwSetlistMissing")}
          </span>}
        </div>
        {!editing && (plan.ready && !preview ? <PageShare disabled={pending} title={t("worshipMusicTitle")} description={t("shareInternal")} text={worshipMusicText(plan,locale)} buildLink={origin=>new URL(worshipHref({team:"music",task:"music"},plan.day),origin).href} /> : <CopySetlist day={plan.day} songs={plan.songs} memo={plan.memo} disabled={pending} />)}
      </div>
      {!editing && <div className={css.headerActions}>
        {plan.songs.length > 0 && <button type="button" className={`secondary-button ${css.textButton}`} aria-pressed={rehearsal}
          onClick={() => { setRehearsal(!rehearsal); setPart(0); if (!rehearsal) revealSong(); }}>{t(rehearsal ? "worshipMusicSetlistView" : "worshipMusicRehearsal")}</button>}
        {plan.editable && <button type="button" disabled={pending} className={`primary-button ${css.textButton} ${css.confirmButton}`} onClick={() => {
          setEditing(true); setNotice(undefined); setBulletinNotice(undefined); onChange(true, false);
        }}><Pencil size={15} aria-hidden />{t(plan.ready ? "worshipMusicReopen" : "worshipMusicEdit")}</button>}
      </div>}
    </header>
    {!editing && plan.editable && plan.version > 0 && <PraiseShare key={plan.day + "/" + plan.version} plan={plan} sample={preview} />}
    {editing && !preview && <MusicPresence day={plan.day} />}
    {plan.editable && !hideArchive && !editing && <p className={css.archiveHint}>{t("worshipSongArchiveEditHint")}</p>}
    {notice && <p role="status" className={css.feedback}>{preview && notice === "worshipMusicConfirmed"
      ? locale === "ko" ? "미리보기에서만 확정했어요. 실제로 공개되지 않아요." : "Preview only. Nothing was published."
      : t(notice)}</p>}
    {bulletinNotice && <p role="status" className={css.feedback}>{t(bulletinNotice)}</p>}
    {error && <div className={css.feedback} role="alert">{t(error)}</div>}
    {latest ? <MusicReview base={plan} mine={{ songs: rows.map(row => row.song), memo }} latest={latest}
      onBack={() => { setLatest(undefined); heading.current?.focus(); }}
      onApply={content => {
        setLatest(undefined);
        setPlan(latest);
        setRows(toRows(content.songs));
        setMemo(content.memo);
        setResponseNotice("");
        setOpenPart(undefined);
        if (latest.task) onSaved(latest.task);
        onChange(true, true);
        setNotice("worshipMusicApplied");
        heading.current?.focus();
      }} /> : editing ? <form className={css.form} onChangeCapture={() => setResponseNotice("")} onSubmit={event => {
      event.preventDefault();
      const button = (event.nativeEvent as SubmitEvent).submitter;
      if (!lookingUp) save(button instanceof HTMLButtonElement && button.value === "ready");
    }}>
      <fieldset disabled={pending} className={css.fieldset}>
        <div className={css.responsePicker}>
          <div className={css.responseControl}>
            <Music2 size={19} aria-hidden />
            <select size={1} value="" aria-label={t("worshipMusicPostSermon")} disabled={full}
              onChange={event => chooseResponse(event.target.value)}>
              <option value="" disabled>{t(response ? "worshipResponseChange" : "worshipResponsePick")}</option>
              <option value="new-response">{t("worshipResponseNew")}</option>
              {candidates.map(({ id, song, index }) => <option key={id} value={id}>
                {index + 1}. {song.title.trim()}{song.key.trim() && ` (${song.key.trim()})`}
              </option>)}
            </select>
            <ChevronDown size={18} aria-hidden />
          </div>
          {response && <strong className={css.responseCurrent}>{worshipSongTitle(response.song.title) || t("worshipMusicUntitled")}</strong>}
          <span role="status" className={css.responseNotice}>{full ? t("worshipSongArchiveLimit") : responseNotice}</span>
        </div>
        {!hideArchive && artists === null && <p role="status" className={css.feedback}>{locale === "ko"
          ? "가수 정보를 불러오지 못했어요. 가수를 직접 입력할 수 있어요."
          : "Artist suggestions are unavailable. You can still enter an artist."}</p>}
        {!hideArchive && <WorshipArchivePicker preview={preview} canAdd={rows.length < worshipSongLimit} onPick={appendSong} />}
        <ol className={css.songs}>
          {rows.map(({ id, song, choices, suggestion }, index) => <li key={id}>
            <div className={css.songHeader}>
              <SongTitleField index={index} title={song.title} onChange={title => titleChanged(id, title)} />
              <div className={css.controls}>
                {([[-1, ArrowUp, "worshipMusicUp"], [1, ArrowDown, "worshipMusicDown"]] as const).map(([direction, Icon, label]) =>
                  <button key={direction} className="secondary-button action-icon" type="button"
                    disabled={index + direction < 0 || index + direction >= rows.length}
                    aria-label={t(label)} title={t(label)} onClick={() => move(index, direction)}><Icon size={15} aria-hidden /></button>)}
                <button type="button" className="secondary-button action-icon" aria-label={t("worshipMusicRemove")} title={t("worshipMusicRemove")}
                  onClick={() => {
                    setRows(current => retainSegues(current, current.filter(row => row.id !== id)));
                    setResponseNotice("");
                    if (openPart?.songId === id) setOpenPart(undefined);
                    onChange(true, true);
                  }}><Trash2 size={15} aria-hidden /></button>
              </div>
            </div>
            <label className={css.keyField}>{t("worshipMusicKey")}<input value={song.key} maxLength={fields.key[0]} onChange={event => update(id, "key", event.target.value)} /></label>
            <TrackLink song={song} choices={choices} suggestion={suggestion}
              onChange={(value,intent) => linkChanged(id, value, intent)} />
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
                  <input aria-describedby={field === "referenceUrl" && !song.listen ? "reference-note-" + id : undefined}
                    type={field.endsWith("Url") ? "url" : "text"} value={song[field]} maxLength={fields[field][0]}
                    onChange={event => update(id, field, event.target.value)} />
                </label>)}
              </div>
              {!song.listen && <small id={"reference-note-" + id}>{t("praiseAutoHint")}</small>}
            </details>
            {index < rows.length - 1 && <button type="button" role="switch" aria-checked={!!song.segue}
              aria-label={t("worshipSeguePair").replace("{from}", String(index + 1)).replace("{to}", String(index + 2))}
              className={css.segueSwitch} onClick={() => {
                setRows(current => current.map(row => row.id === id ? {
                  ...row, song: row.song.segue ? withoutSegue(row.song) : { ...row.song, segue: true },
                } : row));
                onChange(true, true);
              }}>
              <ArrowDown size={16} aria-hidden />{t("worshipSegue")}<span aria-hidden />
            </button>}
          </li>)}
        </ol>
        <div className={css.addSongs}>
          <button type="button" className={`secondary-button ${css.textButton}`} disabled={rows.length >= worshipSongLimit} onClick={() => appendSong(emptyWorshipSong())}><Plus size={15} aria-hidden />{t("worshipMusicAdd")}</button>
        </div>
        <label>{t("worshipMusicMemo")}<textarea rows={2} value={memo} maxLength={1000} onChange={event => {
          setMemo(event.target.value); onChange(true, true);
        }} /></label>
        <CopySetlist day={plan.day} songs={rows.map(row => row.song)} memo={memo} disabled={pending} />
        <p className={css.feedback}>{t("praiseConfirmHint")}</p>
        <div className={css.actions}>
          <button type="button" className={`secondary-button ${css.textButton}`} onClick={() => {
            if (JSON.stringify(rows.map(row => row.song)) === JSON.stringify(plan.songs) && memo === plan.memo
              || window.confirm(t("wwDiscard"))) { load(plan); setError(undefined); setNotice(undefined); }
          }}>{t("worshipMusicCancel")}</button>
          <button type="submit" value="draft" disabled={lookingUp} className={`secondary-button ${css.textButton}`}><Save size={15} aria-hidden />{t("worshipMusicSaveDraft")}</button>
          <button type="submit" value="ready" className={`primary-button ${css.textButton} ${css.confirmButton}`} disabled={!rows.length || lookingUp}><Check size={15} aria-hidden />{t("worshipMusicConfirm")}</button>
        </div>
      </fieldset>
    </form> : <>
      {selectedSong ? <div className={css.repertoire}>
        <ol className={`${css.songs} ${css.readSongs}`} aria-label={t("worshipMusicTitle")}>
          {plan.songs.map((song, index) => <li key={index} className={song.segue && index + 1 < plan.songs.length ? css.linkedSong : undefined}>
            <button type="button" aria-pressed={selected === index} onClick={() => selectSong(index)}
              className={css.pickSong}>
              <TrackTitle title={song.title} index={index} songKey={song.key} />
            </button>
            {song.segue && index + 1 < plan.songs.length && <div className={css.segue}><ArrowDown size={16} aria-hidden />{t("worshipSegue")}</div>}
          </li>)}
        </ol>
        <section ref={detail} tabIndex={-1} aria-label={t("worshipMusicDetails")} className={css.details}>
          <TrackTitle title={selectedSong.title} index={selected} songKey={selectedSong.key} />
          {parts.length > 0 ? <SongSequence parts={parts} /> : <p className={css.feedback}>{t("worshipMusicNoFlow")}</p>}
          {rehearsal && parts.length > 0 && <div className={css.rehearsal}>
            <small aria-live="polite">{part + 1} / {parts.length}</small>
            <h3>{currentPart}</h3>
            {currentLyrics ? <p className={css.lyric}>{currentLyrics}</p> : <p>{t("worshipMusicExportNoLyrics")}</p>}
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
