"use client";

import { trackUrl } from "@/lib/praise-playlist";
import { ListEmptyState } from "@/components/list-empty-state";
import { useMemo, useRef, useState, useTransition } from "react";
import { ArrowUpRight, ChevronDown, Plus, Search } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import { archiveSongParts, archiveSongSearchKey, songFromArchive } from "@/lib/worship-archive-setlist";
import type { WorshipSong } from "@/lib/worship-music";
import { worshipArchiveDoc, worshipArchiveFileLimit, type WorshipArchive, type WorshipArchiveVersion } from "@/lib/worship-song-archive";
import { importWorshipSongArchive, readWorshipSongArchive } from "./song-archive/actions";
import styles from "./worship-archive-picker.module.css";

const pageSize = 8;
const previewArchive: WorshipArchive = { canImport: false, versions: [
  { songKey: "주안에서", title: "주 안에서", day: "2026-12-27", musicalKey: "D", flow: "Intro (4)|Verse 1|Chorus ×2", sourceTab: "t.demo", track: {title:"주 안에서",videoId:"",artist:"뉴웨이브"} },
  { songKey: "주안에서", title: "주 안에서", day: "2026-12-13", musicalKey: "E", flow: "Verse 1 → Interlude → Bridge → Chorus", sourceTab: null, track: {title:"주 안에서",videoId:"Preview0000"} },
  { songKey: "우리의발걸음", title: "우리의 발걸음", day: "2026-12-20", musicalKey: "G", flow: "Intro (4)|Verse|Chorus", sourceTab: "t.demo" },
] };

export function WorshipArchivePicker({ preview, canAdd, onPick }: {
  preview?: boolean; canAdd: boolean; onPick: (song: WorshipSong) => void;
}) {
  const { t, locale } = useLanguage();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [archive, setArchive] = useState<WorshipArchive>();
  const [error, setError] = useState<MessageKey>();
  const [status, setStatus] = useState<MessageKey>();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const [pending, start] = useTransition();
  const songs = useMemo(() => {
    const grouped = new Map<string, WorshipArchiveVersion[]>();
    for (const version of archive?.versions ?? []) {
      const versions = grouped.get(version.songKey) ?? [];
      versions.push(version);
      grouped.set(version.songKey, versions);
    }
    return [...grouped];
  }, [archive]);
  const search = archiveSongSearchKey(query);
  const visible = songs.filter(([key]) => archiveSongSearchKey(key).includes(search));
  const format = new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", { dateStyle: "medium", timeZone: "UTC" });

  async function load() {
    setError(undefined);
    try {
      const result = preview ? previewArchive : await readWorshipSongArchive();
      if ("versions" in result) setArchive(result);
      else setError("forbidden" in result ? "wwForbidden" : "worshipSongArchiveUnavailable");
    } catch {
      setError("worshipSongArchiveUnavailable");
    }
  }

  return <div className={styles.picker}>
    <button type="button" ref={trigger} className={`secondary-button ${styles.trigger}`} aria-expanded={open} disabled={pending}
      onClick={() => {
        setOpen(!open);
        setStatus(undefined);
        if (!open) start(load);
      }}><Search size={16} aria-hidden />{t("worshipSongArchiveFind")}</button>
    {status && <p className={styles.message} role="status">{t(status)}</p>}
    {open && <div className={styles.results}>
      {pending && <p role="status" className={styles.message}>{t("worshipSongArchiveLoading")}</p>}
      {error && <p role="alert" className={styles.message}>{t(error)}</p>}
      {archive && <>
        {songs.length > 0 && <label className={styles.search}>
          <Search size={17} aria-hidden />
          <input type="search" value={query} placeholder={t("worshipSongArchiveSearch")} aria-label={t("worshipSongArchiveSearch")}
            onKeyDown={event => { if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault(); }}
            onChange={event => { setQuery(event.target.value); setLimit(pageSize); setSelected(""); }} />
        </label>}
        {!visible.length && songs.length > 0 && <ListEmptyState inline message={t("worshipSongArchiveNoResults")} />}
        {!canAdd && <p className={styles.message} role="status">{t("worshipSongArchiveLimit")}</p>}
        {!songs.length && <p className={styles.message} role="status">{t("worshipSongArchiveEmpty")}</p>}
        {visible.length > 0 && <ul className={styles.songs}>
          {visible.slice(0, limit).map(([songKey, versions]) => <li key={songKey}>
            <button type="button" className={styles.song} aria-expanded={songKey === selected}
              onClick={() => setSelected(songKey === selected ? "" : songKey)}>
              <strong>{versions[0].title}</strong>
              <span>{t(versions.length === 1 ? "worshipSongArchiveVersionOne" : "worshipSongArchiveVersionCount").replace("{count}", String(versions.length))}</span>
              <ChevronDown size={16} aria-hidden />
            </button>
            {songKey === selected && <ol className={styles.versions}>
              {versions.map(version => {
                const parts = archiveSongParts(version);
                const song = songFromArchive(version);
                return <li key={JSON.stringify([version.day, version.musicalKey, version.flow])}>
                  <div className={styles.versionHeading}>
                    <time dateTime={version.day}>{format.format(new Date(version.day + "T00:00:00Z"))}</time>
                    {version.musicalKey && <span>{t("worshipMusicKey")} {version.musicalKey}</span>}
                    {!preview && version.sourceTab && <a className={styles.source} href={worshipArchiveDoc + "?tab=" + encodeURIComponent(version.sourceTab)}
                      target="_blank" rel="noopener noreferrer" aria-label={t("worshipSongArchiveSource")}><ArrowUpRight size={15} aria-hidden /></a>}
                    <button type="button" className={styles.pick} disabled={!song || !canAdd} onClick={() => {
                      if (!song || !canAdd) return;
                      onPick(song);
                      setOpen(false);
                      setSelected("");
                      setStatus("worshipSongArchivePicked");
                      trigger.current?.focus();
                    }}><Plus size={15} aria-hidden />{t("worshipSongArchivePick")}</button>
                  </div>
                  {version.track && <div className={styles.listening}>
                    <a href={preview ? undefined : trackUrl(version.track)} aria-disabled={preview || undefined} target="_blank" rel="noopener noreferrer">
                      {version.track.videoId ? "YouTube" : [version.track.artist, locale === "ko" ? "YouTube 검색" : "YouTube search"].filter(Boolean).join(" · ")} ↗
                    </a>
                    <a href={(preview ? "/worship/preview/praise" : "/praise") + "?date=" + version.day} target="_blank" rel="noopener noreferrer">
                      {locale === "ko" ? "주일 플레이리스트" : "Sunday playlist"} ↗
                    </a>
                  </div>}
                  {parts.length ? <ol className={styles.parts} aria-label={t("worshipMusicFlow")}>
                    {parts.map((part, index) => <li key={index}>{part}</li>)}
                  </ol> : <p className={styles.message}>{t("worshipSongArchiveFlowMissing")}</p>}
                  {!song && <p className={styles.message}>{t("worshipSongArchiveTooLong")}</p>}
                </li>;
              })}
            </ol>}
          </li>)}
        </ul>}
        {visible.length > limit && <button type="button" className={`secondary-button ${styles.more}`}
          onClick={() => setLimit(value => value + pageSize)}>{t("worshipSongArchiveMore")}</button>}
        {archive.canImport && <ArchiveImport onImported={load} />}
      </>}
    </div>}
  </div>;
}

function ArchiveImport({ onImported }: { onImported: () => Promise<void> }) {
  const { t } = useLanguage();
  const [file, setFile] = useState<File>();
  const [text, setText] = useState("");
  const [status, setStatus] = useState<{ error: MessageKey } | { added: number }>();
  const [pending, start] = useTransition();

  function save() {
    const form = new FormData();
    if (text.trim()) form.set("archiveText", text);
    else if (file) form.set("archive", file);
    else return;
    setStatus(undefined);
    start(async () => {
      try {
        const result = await importWorshipSongArchive(form);
        setStatus(result);
        if ("added" in result) await onImported();
      } catch {
        setStatus({ error: "worshipSongArchiveSaveError" });
      }
    });
  }

  return <details className={styles.import}>
    <summary>{t("worshipSongArchiveImportTitle")}</summary>
    <div className={styles.importFields}>
      <p className={styles.message}>{t("worshipSongArchiveImportHelp")}</p>
      <label>{t("worshipSongArchiveFile")}<input type="file" accept=".json,application/json" disabled={pending}
        onChange={event => { setFile(event.target.files?.[0]); setText(""); setStatus(undefined); }} /></label>
      <label>{t("worshipSongArchivePaste")}<textarea value={text} rows={2} maxLength={worshipArchiveFileLimit} disabled={pending}
        onChange={event => { setText(event.target.value); setStatus(undefined); }} /></label>
      <button type="button" className={`primary-button ${styles.trigger}`} disabled={pending || (!file && !text.trim())}
        onClick={save}>{t(pending ? "worshipSongArchiveSaving" : "worshipSongArchiveSave")}</button>
      {status && <p role={"error" in status ? "alert" : "status"} className={styles.message}>
        {"error" in status ? t(status.error) : t("worshipSongArchiveSaved").replace("{count}", String(status.added))}
      </p>}
    </div>
  </details>;
}
