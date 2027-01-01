"use client";

import { actionNotice } from "@/lib/interface-messages";

import { useRef, useState, useTransition } from "react";
import { Download, Save, Trash2, Plus, RefreshCw } from "lucide-react";
import { listPrayerTemplates, savePrayerTemplate, deletePrayerTemplate } from "@/app/prayer/template-actions";
import { serializePrayerEntry, type PrayerEntry } from "@/lib/prayer-meetings";
import type { PrayerTemplate } from "@/lib/prayer-templates";
import { EditOptions } from "./action-tools";
import { useLanguage } from "./language-provider";

export function PrayerTemplateControls({ entries, disabled, dirty, onLoad }: {
  entries: PrayerEntry[]; disabled: boolean; dirty: boolean; onLoad: (entries: PrayerEntry[]) => void;
}) {
  const { t } = useLanguage();
  const [templates, setTemplates] = useState<PrayerTemplate[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [name, setName] = useState("");
  const [clearContents, setClearContents] = useState(true);
  const [clearPrayerNames, setClearPrayerNames] = useState(true);
  const [message, setMessage] = useState("");
  const requested = useRef(false);
  const [loading, setLoading] = useState(false);
  const [pending, startTransition] = useTransition();
  const selected = templates.find((template) => template.id === selectedId);
  const busy = disabled || pending || loading;
  async function loadTemplates() {
    requested.current = true;
    setLoading(true);
    try {
      const result = await listPrayerTemplates();
      setTemplates(result.templates);
      setMessage(result.message);
    } catch {
      // A lost connection can reject the action before its server-side error handler runs.
      setMessage(t("noticeConnectionRetry"));
    } finally {
      setLoading(false);
    }
  }
  function save(replace: boolean) {
    if (replace && (!selected || !window.confirm(t("uiReplaceTemplate").replace("{name}", () => String(selected.name))))) return;
    startTransition(async () => {
      const result = await savePrayerTemplate({ id: replace ? selected?.id : null, version: replace ? selected?.version : 0, name, entries: entries.map(serializePrayerEntry), clearContents, clearPrayerNames });
      setMessage(result.message);
      if (result.template) {
        const saved = result.template;
        setTemplates((current) => [...current.filter((item) => item.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name)));
        setSelectedId(saved.id); setName(saved.name);
      }
    });
  }
  return <details className="prayer-template-controls" onToggle={event => {
    if (event.currentTarget.open && !requested.current) void loadTemplates();
  }}>
    <summary>{t("uiTemplate")}</summary>
    <div className="prayer-template-fields">
      <label>{t("uiSavedTemplates")}<select value={selectedId} disabled={busy} onChange={(event) => {
        const id = event.target.value; setSelectedId(id); setName(templates.find((item) => item.id === id)?.name ?? ""); setMessage("");
      }}><option value="">{loading ? t("uiLoadingTemplates") : t("uiSelectTemplate")}</option>{templates.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <div className="prayer-template-buttons">
        <button type="button" className="secondary-button" disabled={busy || !selected} onClick={() => {
          if (!selected || (dirty && !window.confirm(t("uiLoadTemplate")))) return;
          onLoad(selected.entries); setMessage(t("uiLoaded"));
        }}><Download size={16} />{t("uiLoad")}</button>
        <EditOptions disabled={busy || !selected}>
        <button type="button" disabled={busy || !selected || !name.trim()} onClick={() => save(true)}><Save size={16} />{t("editTemplateReplace")}</button>
        <button type="button" className="danger-text-button" disabled={busy || !selected} onClick={() => {
          if (!selected || !window.confirm(t("uiDeleteTemplate").replace("{name}", () => String(selected.name)))) return;
          startTransition(async () => {
            const result = await deletePrayerTemplate({ id: selected.id, version: selected.version }); setMessage(result.message);
            if (result.ok) { setTemplates((current) => current.filter((item) => item.id !== selected.id)); setSelectedId(""); setName(""); }
          });
        }}><Trash2 size={16} />{t("editDeleteLabel")}</button>
        </EditOptions>
        <button type="button" className="secondary-button" disabled={busy} title={t("uiRefresh")} aria-label={t("uiRefresh")} onClick={loadTemplates}><RefreshCw size={16} /></button>
      </div>
      <label>{t("uiTemplateName")}<input value={name} maxLength={80} disabled={busy} onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} /></label>
      <div className="prayer-template-buttons">
        <button type="button" className="secondary-button" disabled={busy || !name.trim()} onClick={() => save(false)}><Plus size={16} />{t("uiSaveTemplate")}</button>
      </div>
    </div>
    <div className="prayer-template-options">
      <label className="prayer-template-reset"><input type="checkbox" checked={clearContents} disabled={busy} onChange={(event) => setClearContents(event.target.checked)} /><span>{t("uiClearSongs")}</span></label>
      <label className="prayer-template-reset"><input type="checkbox" checked={clearPrayerNames} disabled={busy} onChange={(event) => setClearPrayerNames(event.target.checked)} /><span>{t("uiClearPrayer")}</span></label>
    </div>
    {message ? <p className="prayer-message" role="status">{actionNotice(message, t)}</p> : null}
  </details>;
}
