"use client";
import { useLanguage } from "@/components/language-provider";

import { isTemporaryScoreLink, temporaryScoreMessage } from "@/lib/prayer-image-link";
import { useState } from "react";
import { ExternalLink, Link2, Search, X } from "lucide-react";
import { PrayerSourcePicker } from "./prayer-source-picker";
import { PrayerBiblePicker } from "./prayer-bible-picker";
import { safePrayerSourceUrl } from "@/lib/prayer-source-search";
import { parseBibleLink } from "@/lib/bible-links";

type Props = {
  url?: string; text?: string; bible: boolean; label: string; disabled: boolean;
  onChange: (url: string, text: string, songTitle?: string) => void;
  displayMode?: "image" | "external";
  onDisplayModeChange?: (mode: "auto" | "image" | "external") => void;
};

export function PrayerLinkEditor({ url = "", text = "", bible, label, disabled, onChange, displayMode, onDisplayModeChange }: Props) {
  const { t } = useLanguage();
  const [mode, setMode] = useState<"search" | "manual">(text || (url && !parseBibleLink(url)) ? "manual" : "search");
  const [draftText, setDraftText] = useState(text);
  const temporary = isTemporaryScoreLink(url, displayMode);
  const validUrl = !temporary && safePrayerSourceUrl(url);
  return <div className="prayer-link-editor">
    <div className="prayer-link-modes" role="group" aria-label={t("uiLinkMethod").replace("{label}", () => String(label))}>
      <button type="button" aria-pressed={mode === "search"} disabled={disabled} onClick={() => setMode("search")}><Search size={15} />{t("uiSearch")}</button>
      <button type="button" aria-pressed={mode === "manual"} disabled={disabled} onClick={() => { if (url) setDraftText(text); setMode("manual"); }}><Link2 size={15} />{t("uiManual")}</button>
    </div>
    {mode === "search" ? bible
      ? <PrayerBiblePicker sourceUrl={url} label={label} disabled={disabled} onSelect={(value) => onChange(value, "")} />
      : <PrayerSourcePicker sourceUrl={url} label={label} disabled={disabled} onSelect={(value, songTitle) => onChange(value, "", songTitle)} />
      : <div className="prayer-manual-link">
        <label><span>{t("uiDisplayText")}</span><input aria-label={t("uiLinkText").replace("{label}", () => String(label))} value={draftText} maxLength={120} placeholder={t("uiExampleLink")} disabled={disabled}
          onChange={(event) => { setDraftText(event.target.value); onChange(url, event.target.value); }} /></label>
        <label><span>{t("uiUrl")}</span><input aria-label={t("uiLinkAddress").replace("{label}", () => String(label))} type="url" value={url} maxLength={2000} placeholder="https://" disabled={disabled}
          onChange={(event) => onChange(event.target.value.trim(), draftText)} aria-invalid={Boolean(url && !validUrl)} /></label>
        {url && !validUrl ? <p role="status" className="prayer-link-error">{temporary ? temporaryScoreMessage : t("uiInvalidLink")}</p> : null}
        {validUrl ? <div className="prayer-attached-source"><a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} />{draftText.trim() || t("uiViewLink")}</a>
          <button type="button" className="prayer-icon-button" disabled={disabled} title={t("uiRemoveLink")} aria-label={t("uiRemoveNamedLink").replace("{label}", () => String(label))} onClick={() => { setDraftText(""); onChange("", ""); }}><X size={16} /></button></div> : null}
      </div>}
    {validUrl && onDisplayModeChange ? <div className="prayer-manual-link"><label><span>{t("uiOpenMode")}</span>
      <select aria-label={t("uiOpenWith").replace("{label}", () => String(label))} disabled={disabled} value={displayMode ?? "auto"}
        onChange={(event) => onDisplayModeChange(event.target.value as "auto" | "image" | "external")}>
        <option value="auto">{t("uiAuto")}</option><option value="image">{t("uiViewer")}</option><option value="external">{t("uiExternal")}</option>
      </select></label></div> : null}
  </div>;
}
