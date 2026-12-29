"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { ArrowLeft, ArrowUpRight, ChevronDown, Search } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import { worshipArchiveDoc, type WorshipArchive, type WorshipArchiveVersion } from "@/lib/worship-song-archive";
import { worshipTeamHomeHref } from "@/lib/worship-workspaces";
import { importWorshipSongArchive } from "./actions";
import styles from "./song-archive.module.css";

const pageSize = 30;

export function SongArchive({ archive, day }: { archive?: WorshipArchive; day?: string }) {
  const { t, locale } = useLanguage();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const [file, setFile] = useState<File>();
  const [status, setStatus] = useState<{ error: MessageKey } | { added: number }>();
  const [pending, startImport] = useTransition();
  const songs = useMemo(() => {
    const grouped = new Map<string, WorshipArchiveVersion[]>();
    for (const version of archive?.versions ?? []) {
      const versions = grouped.get(version.songKey) ?? [];
      versions.push(version);
      grouped.set(version.songKey, versions);
    }
    return [...grouped].sort(([, a], [, b]) => a[0].title.localeCompare(b[0].title, locale));
  }, [archive, locale]);
  const search = query.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
  const visibleSongs = songs.filter(([key]) => key.normalize("NFKC").includes(search));
  const formatter = new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", { dateStyle: "medium", timeZone: "UTC" });

  function save() {
    if (!file) return;
    const form = new FormData();
    form.set("archive", file);
    setStatus(undefined);
    startImport(async () => {
      try {
        setStatus(await importWorshipSongArchive(form));
      } catch {
        setStatus({ error: "worshipSongArchiveSaveError" });
      }
    });
  }

  return <section className={styles.archive} lang={locale}>
    <Link className={styles.back} href={day ? worshipTeamHomeHref("music", day) : "/worship/teams/music"} prefetch={false}>
      <ArrowLeft size={17} aria-hidden />{t("worshipSongArchiveBack")}
    </Link>
    <header className={styles.heading}>
      <h1>{t("worshipSongArchiveTitle")}</h1>
      <p>{t("worshipSongArchiveDescription")}</p>
    </header>
    {archive ? <>
      {songs.length > 0 && <label className={styles.search}>
        <Search size={18} aria-hidden />
        <input type="search" value={query} placeholder={t("worshipSongArchiveSearch")} aria-label={t("worshipSongArchiveSearch")}
          onChange={event => { setQuery(event.target.value); setLimit(pageSize); setSelected(""); }} />
      </label>}
      {visibleSongs.length > 0 ? <ul className={styles.songs}>
        {visibleSongs.slice(0, limit).map(([songKey, versions]) => {
          const open = songKey === selected;
          return <li key={songKey}>
            <button type="button" className={styles.song} aria-expanded={open} onClick={() => setSelected(open ? "" : songKey)}>
              <strong>{versions[0].title}</strong>
              <span>{t(versions.length === 1 ? "worshipSongArchiveVersionOne" : "worshipSongArchiveVersionCount").replace("{count}", String(versions.length))}</span>
              <ChevronDown size={18} aria-hidden />
            </button>
            {open && <ol className={styles.versions}>
              {versions.map(version => <li key={JSON.stringify([version.day, version.musicalKey, version.flow])}>
                <div className={styles.versionHeading}>
                  <time dateTime={version.day}>{formatter.format(new Date(version.day + "T00:00:00Z"))}</time>
                  {version.musicalKey && <span>{t("worshipMusicKey")} {version.musicalKey}</span>}
                  <a href={worshipArchiveDoc + "?tab=" + encodeURIComponent(version.sourceTab)} target="_blank" rel="noopener noreferrer">
                    {t("worshipSongArchiveSource")} <ArrowUpRight size={15} aria-hidden />
                  </a>
                </div>
                {version.flow ? <ol className={styles.parts} aria-label={t("worshipMusicFlow")}>
                  {version.flow.split("|").map((part, index) => <li key={index}>{part}</li>)}
                </ol> : <p className={styles.missing}>{t("worshipSongArchiveFlowMissing")}</p>}
              </li>)}
            </ol>}
          </li>;
        })}
      </ul> : <p className={styles.empty} role="status">{t(songs.length ? "worshipSongArchiveNoResults" : "worshipSongArchiveEmpty")}</p>}
      {visibleSongs.length > limit && <button type="button" className={styles.more}
        onClick={() => setLimit(value => value + pageSize)}>{t("worshipSongArchiveMore")}</button>}
      {archive.canImport && <details className={styles.import}>
        <summary>{t("worshipSongArchiveImportTitle")}</summary>
        <div className={styles.importFields}>
          <p>{t("worshipSongArchiveImportHelp")}</p>
          <label>{t("worshipSongArchiveImportTitle")}<input type="file" accept=".json,application/json" disabled={pending}
            onChange={event => { setFile(event.target.files?.[0]); setStatus(undefined); }} /></label>
          <button type="button" disabled={pending || !file} onClick={save}>{t(pending ? "worshipSongArchiveSaving" : "worshipSongArchiveSave")}</button>
          {status && <p role={"error" in status ? "alert" : "status"}>
            {"error" in status ? t(status.error) : t("worshipSongArchiveSaved").replace("{count}", String(status.added))}
          </p>}
        </div>
      </details>}
    </> : <p role="status">{t("worshipSongArchiveUnavailable")}</p>}
  </section>;
}
