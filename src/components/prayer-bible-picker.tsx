"use client";

import { ListEmptyState } from "@/components/list-empty-state";
import { ExternalLink, X } from "lucide-react";
import { useState } from "react";
import { bibleBooks, buildBibleLink, parseBibleLink, searchBibleBooks } from "@/lib/bible-links";
import { useLanguage } from "./language-provider";

type Props = { sourceUrl?: string; disabled: boolean; label: string; onSelect: (url: string) => void };

export function PrayerBiblePicker({ sourceUrl, disabled, label, onSelect }: Props) {
  const { t } = useLanguage();
  const selected = parseBibleLink(sourceUrl);
  const [query, setQuery] = useState("");
  const matches = searchBibleBooks(query);
  const selectedOutsideResults = selected && !matches.some(({ book }) => book === selected.book);
  return <div className="prayer-bible-picker">
    <label className="prayer-bible-search"><span>{t("sermonBibleSearch")}</span><input type="search" aria-label={`${label} ${t("sermonBibleSearch")}`}
      placeholder={t("sermonBibleSearch")} value={query} disabled={disabled} autoComplete="off"
      onChange={(event) => setQuery(event.target.value)} /></label>
    {query && !matches.length && <ListEmptyState inline message={t("sermonNoResults")} />}
    <div className="prayer-bible-fields">
      <label><span>{t("sermonBibleBook")}</span><select aria-label={`${label} ${t("sermonBibleBook")}`} disabled={disabled} value={selected?.book ?? ""}
        onChange={(event) => { onSelect(event.target.value ? buildBibleLink(Number(event.target.value), 1) : ""); setQuery(""); }}>
        <option value="">{t("sermonBibleNone")}</option>
        {selectedOutsideResults ? <option value={selected.book}>{bibleBooks[selected.book - 1][0]}</option> : null}
        {matches.map(({ name, book }) => <option key={book} value={book}>{name}</option>)}
      </select></label>
      <label><span>{t("sermonBibleChapter")}</span><select aria-label={`${label} ${t("sermonBibleChapter")}`} disabled={disabled || !selected} value={selected?.chapter ?? ""}
        onChange={(event) => selected && onSelect(buildBibleLink(selected.book, Number(event.target.value)))}>
        {!selected ? <option value="">-</option> : Array.from({ length: bibleBooks[selected.book - 1][1] }, (_, index) =>
          <option key={index + 1} value={index + 1}>{index + 1}</option>)}
      </select></label>
    </div>
    {selected ? <div className="prayer-attached-source"><a href={sourceUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} />{selected.label} · {t("sermonBibleView")}</a>
      <button type="button" className="prayer-icon-button" title={t("sermonBibleRemove")} aria-label={`${label} ${t("sermonBibleRemove")}`} disabled={disabled} onClick={() => { onSelect(""); setQuery(""); }}><X size={15} /></button>
    </div> : null}
  </div>;
}
