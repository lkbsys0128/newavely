"use client";
import { useLanguage } from "@/components/language-provider";

import { useRef, useState } from "react";
import { ExternalLink, Search, X, Link2 } from "lucide-react";
import { searchPrayerSources } from "@/app/prayer/search-actions";
import { safeSourceUrl, type PrayerSourceResult } from "@/lib/prayer-source-search";

type Props = { sourceUrl?: string; disabled: boolean; label: string; onSelect: (url: string, songTitle?: string) => void };

export function PrayerSourcePicker({ sourceUrl, disabled, label, onSelect }: Props) {
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PrayerSourceResult[]>([]);
  const [searchedTitle, setSearchedTitle] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const requestId = useRef(0);
  async function search() {
    const id = ++requestId.current;
    const songTitle = query.trim();
    setLoading(true); setMessage(""); setResults([]);
    try {
      const result = await searchPrayerSources(songTitle);
      if (id !== requestId.current) return;
      setResults(result.results);
      setSearchedTitle(songTitle);
      setMessage(result.error ?? (result.results.length ? "" : t("uiNoSources")));
    } catch { if (id === requestId.current) setMessage(t("uiSearchError")); }
    finally { if (id === requestId.current) setLoading(false); }
  }
  return <div className="prayer-source-picker">
    <div className="prayer-source-query"><label>{t("uiLyrics")}<input aria-label={t("uiSearchLyrics").replace("{label}", () => String(label))} value={query} maxLength={120} placeholder={t("uiSong")} disabled={disabled}
      onChange={(event) => { ++requestId.current; setQuery(event.target.value); setResults([]); setMessage(""); setLoading(false); }}
      onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); if (!loading && query.trim().length >= 2) void search(); } }} /></label>
      <button className="prayer-icon-button" type="button" title={t("uiSourceSearch")} aria-label={t("uiRunSearch").replace("{label}", () => String(label))} disabled={disabled || loading || query.trim().length < 2} onClick={() => void search()}><Search size={18} /></button></div>
    {loading ? <p className="meta" role="status">{t("uiSearching")}</p> : null}
    {message ? <p className="meta" role="status">{message}</p> : null}
    {results.length ? <ul className="prayer-source-results" aria-label={t("uiResults").replace("{label}", () => String(label))}>{results.map((result) => <li key={result.url}>
      <button type="button" disabled={disabled} onClick={() => { onSelect(result.url, searchedTitle); setResults([]); setMessage(t("uiAttached")); }}><Link2 size={16} /><span>{result.title}<small>{result.domain}</small></span></button>
      <a href={result.url} target="_blank" rel="noopener noreferrer" aria-label={t("uiPreview").replace("{title}", () => String(result.title))} title={t("uiPreviewTab")}><ExternalLink size={16} /></a>
    </li>)}</ul> : null}
    {sourceUrl && safeSourceUrl(sourceUrl) ? <div className="prayer-attached-source"><a href={sourceUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} />{t("uiLyricSource")} {new URL(sourceUrl).hostname}</a>
      <button className="prayer-icon-button" type="button" aria-label={t("uiRemoveSource").replace("{label}", () => String(label))} title={t("uiRemoveLink")} disabled={disabled} onClick={() => onSelect("")}><X size={16} /></button></div> : null}
  </div>;
}
