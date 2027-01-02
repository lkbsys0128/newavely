"use client";

import { createContext, useContext, useId, useRef, useState, type ReactNode } from "react";
import { Library, Music2, X } from "lucide-react";
import { listPrayerSongs } from "@/app/prayer/archive-actions";
import { archiveKey, archivedSongs, type ArchivedSong } from "@/lib/prayer-song-archive";
import { prayerEntryLinks } from "@/lib/prayer-meetings";
import { ListEmptyState } from "./list-empty-state";
import { useLanguage } from "./language-provider";

type Target = { ai?: boolean; choose: (song: ArchivedSong) => void };
const OpenArchive = createContext<((target: Target) => void) | null>(null);

export function ArchiveButton({ ai, choose, disabled, label }: Target & { disabled: boolean; label: string }) {
  const open = useContext(OpenArchive);
  const { t } = useLanguage();
  if (!open) return null;
  return <button type="button" className={ai ? "prayer-icon-button" : "prayer-archive-open"}
    aria-haspopup="dialog" title={t("songArchive")} aria-label={label + " · " + t("songArchive")}
    disabled={disabled} onClick={() => open({ ai, choose })}>
    <Library size={17} aria-hidden />{!ai && t("songArchive")}
  </button>;
}

export function PrayerSongArchive({ children, load = listPrayerSongs }: { children: ReactNode; load?: typeof listPrayerSongs }) {
  const { t, locale } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const heading = useId();
  const [target, setTarget] = useState<Target | null>(null);
  const [query, setQuery] = useState("");
  const [songs, setSongs] = useState<ArchivedSong[]>([]);
  const [cursor, setCursor] = useState<string | null>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function more() {
    if (loading || cursor === null) return;
    setLoading(true);
    setFailed(false);
    try {
      const page = await load(cursor);
      if (!page) { setFailed(true); return; }
      setSongs(current => archivedSongs([...current, ...page.songs].map(({ date, entry }) =>
        ({ event_date: date, entries: [entry] }))));
      setCursor(page.next);
    } catch { setFailed(true); }
    finally { setLoading(false); }
  }

  function open(next: Target) {
    setTarget(next);
    setQuery("");
    dialog.current?.showModal();
    search.current?.focus();
    if (cursor === undefined) void more();
  }
  const term = archiveKey(query);
  const results = target ? songs.filter(({ entry, date }) =>
    (!target.ai || (entry.detail.length <= 120 && !/[\r\n]/.test(entry.detail))) &&
    (archiveKey(entry.detail).includes(term) || date.includes(term))) : [];
  return <OpenArchive.Provider value={open}>
    {children}
    <dialog ref={dialog} lang={locale} className="prayer-leader-picker prayer-archive" aria-labelledby={heading}
      onClose={() => setTarget(null)} onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}>
      <div>
        <header><strong id={heading}>{t("songArchive")}</strong>
          <button type="button" className="prayer-icon-button" aria-label={t("close")} onClick={() => dialog.current?.close()}><X size={18} /></button>
        </header>
        <input ref={search} type="search" value={query} autoComplete="off"
          placeholder={t("songArchiveSearch")} aria-label={t("songArchiveSearch")} onChange={e => setQuery(e.target.value)} />
        {target && <div className="prayer-leader-results" key={query}>
          {results.map((song, index) => {
            const links = prayerEntryLinks(song.entry);
            const labels = links.map(url => {
              const label = song.entry.sourceLabels?.[url];
              if (label === "가사") return t("prayerLyrics");
              if (label?.match(/^악보( \d+)?$/)) return label.replace("악보", t("prayerScore"));
              return label || new URL(url).hostname;
            });
            return <button type="button" key={index} onClick={() => {
              dialog.current?.close();
              target.choose(song);
            }}><Music2 size={17} aria-hidden /><span>{song.entry.detail}
              <small>{song.date} · {labels.join(" · ") || t("songArchiveTitleOnly")}</small></span>
            </button>;
          })}
          {!loading && !failed && !results.length && <ListEmptyState
            message={cursor !== null ? t("songArchiveEmpty") : term
              ? (locale === "ko" ? "보관함에 검색 조건과 일치하는 찬양이 없습니다." : "No archived songs match your search.")
              : (locale === "ko" ? "선택할 수 있는 보관 찬양이 없습니다." : "There are no archived songs available to select.")}
            action={term ? (locale === "ko" ? "검색어 지우기" : "Clear search") : undefined}
            onReset={() => { setQuery(""); search.current?.focus(); }} />}
          {failed && <p role="alert">{t("songArchiveFailed")}</p>}
          {loading ? <p role="status">{t("songArchiveLoading")}</p> : cursor !== null &&
            <button type="button" onClick={() => void more()}>{t(failed ? "songArchiveRetry" : "songArchiveOlder")}</button>}
        </div>}
      </div>
    </dialog>
  </OpenArchive.Provider>;
}
