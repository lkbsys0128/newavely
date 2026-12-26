"use client";

import { HealthInputHint } from "@/components/health-input-hint";

import { useState, useTransition } from "react";
import { Plus, Save, Check, Trash2 } from "lucide-react";
import { useLanguage } from "./language-provider";
import { PrayerBiblePicker } from "./prayer-bible-picker";
import { getSermon, saveSermon, type SermonSummary } from "@/app/sermons/actions";
import { emptySermon, type Sermon, type SermonInput } from "@/lib/sermons";
import type { MessageKey } from "@/lib/i18n";
import styles from "./sermon-workflow.module.css";
import { EditableForm } from "./editable-form";
import { PageViews, PageView } from "./page-views";
import { EditorSectionNav } from "./editor-section-nav";
import { TabTransition } from "./tab-transition";
import { SermonPdfImport } from "./sermon-pdf-import";

export function SermonManager({ initial, today, loadError = false }: { initial: SermonSummary[]; today: string; loadError?: boolean }) {
  const { t, locale } = useLanguage();
  const [list, setList] = useState(initial), [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Sermon | null>(null);
  const [data, setData] = useState(() => emptySermon(today));
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<MessageKey | null>(loadError ? "sermonLoadFailed" : null);
  const [pending, startTransition] = useTransition();
  const [section, setSection] = useState("basics");
  const [importSession, setImportSession] = useState(0);
  function change<K extends keyof SermonInput>(key: K, value: SermonInput[K]) { setData(old => ({ ...old, [key]: value })); setDirty(true); }
  function save(state: "draft" | "ready") { startTransition(async () => {
    try {
    const result = await saveSermon({ id: selected?.id ?? null, version: selected?.version ?? 0, state, data });
    if (result.sermon) { const sermon = result.sermon; setSelected(sermon); setData(sermon.data); setDirty(false); setMessage(result.syncDeferred ? "worshipSyncSourceSaved" : "sermonSaved");
      setList(old => [{ id: sermon.id, version: sermon.version, state: sermon.state, updated_at: sermon.updated_at, ...{ date: sermon.data.date, title: sermon.data.title, preacher: sermon.data.preacher } }, ...old.filter(item => item.id !== sermon.id)]);
    } else setMessage(result.error ?? "sermonSaveFailed");
    } catch { setMessage("sermonSaveFailed"); }
  }); }
  return <div className={`${styles.workspace} editor-workspace`} data-editor-active="true" lang={locale}>
    <header className="editor-toolbar"><h1>{t("sermons")}</h1><button type="button" className="secondary-button action-icon" aria-label={t("sermonNew")} title={t("sermonNew")} disabled={pending} onClick={() => {
      if (dirty && !confirm(t("sermonDiscard"))) return; setImportSession(old => old + 1); setSelected(null); setData(emptySermon(today)); setDirty(false); setMessage(null); setSection("basics"); window.location.hash = "sermon-editor";
    }}><Plus size={20} /></button></header>
    {message ? <p role="status">{t(message)}</p> : null}
    <PageViews defaultView="sermon-editor" views={[
      { id: "sermon-editor", label: "viewSermonEditor" },
      { id: "sermon-library", label: "sermonRecent" },
    ]}>
    <PageView view="sermon-library">
    <section className={styles.library} id="sermon-library">
      <label className={styles.field}>{t("sermonSearch")}<input type="search" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <div className={styles.libraryList}>{list.filter(item => `${item.date} ${item.title} ${item.preacher}`.toLowerCase().includes(query.toLowerCase())).map(item => <button type="button" key={item.id} aria-pressed={selected?.id === item.id} disabled={pending} onClick={() => {
        if (dirty && !confirm(t("sermonDiscard"))) return;
        startTransition(async () => { try { const result = await getSermon(item.id); if (result.sermon) { setSelected(result.sermon); setData(result.sermon.data); setDirty(false); setMessage(null); setSection("basics"); window.location.hash = "sermon-editor"; } else setMessage("sermonLoadFailed"); } catch { setMessage("sermonLoadFailed"); } });
      }}><time>{item.date}</time><strong>{item.title}</strong><span>{item.preacher} · {t(item.state === "ready" ? "sermonReady" : "sermonDraft")}</span></button>)}</div>
    </section>
    </PageView>
    <PageView view="sermon-editor">
    <p className="editor-notice" lang={locale}>{t("sermonEditorNotice")}</p>
    <EditableForm key={selected?.id ?? "new"} initiallyEditing={!selected} busy={pending} className="management-form" id="sermon-editor" onInvalidCapture={event => {
      const field = event.target as HTMLInputElement;
      const targetSection = field.closest<HTMLElement>("[data-sermon-section]")?.dataset.sermonSection;
      if (targetSection) { setSection(targetSection); requestAnimationFrame(() => field.focus()); }
    }} onSubmit={event => { event.preventDefault(); save("draft"); }}>
      <fieldset className={styles.fields} disabled={pending}>
        <HealthInputHint className="full-width" />
        <SermonPdfImport key={importSession + ":" + selected?.version} date={data.date} title={data.title} passage={data.passage}
          disabled={pending} onApply={(source, chosen) => {
            if (source.mode === "manuscript") {
              const { title, passage, bibleUrl, manuscript } = source;
              setData({ ...data, title, passage, bibleUrl, manuscript });
              setSection("basics");
            } else {
              for (const key of chosen) change(key, source.discussion[key]);
              setSection("sharing");
            }
            setDirty(true); setMessage(null);
            return true;
          }} />
        <EditorSectionNav label={t("editorSermonSections")} value={section} onChange={setSection} disabled={pending}
          sections={[{ id: "basics", label: t("editorBasicInfo") }, { id: "manuscript", label: t("sermonManuscript") }, { id: "sharing", label: t("bulletinDiscussionTab") }]} />
        <TabTransition active={section} ids={["basics", "manuscript", "sharing"]} onChange={setSection} disabled={pending} spaced>
        <section className={styles.section} hidden={section !== "basics"} data-sermon-section="basics"><h2>{selected ? data.title : t("sermonNew")}</h2><div className={styles.columns}>
          <label>{t("sermonDate")}<input type="date" required value={data.date} onChange={e => change("date", e.target.value)} /></label>
          <label>{t("sermonPreacher")}<input required maxLength={120} value={data.preacher} onChange={e => change("preacher", e.target.value)} /></label>
        </div><label>{t("sermonTitle")}<input required maxLength={120} value={data.title} onChange={e => change("title", e.target.value)} /></label>
          <label>{t("sermonPassage")}<input maxLength={200} value={data.passage} onChange={e => change("passage", e.target.value)} /></label>
          <PrayerBiblePicker label={t("sermonPassage")} sourceUrl={data.bibleUrl} disabled={pending} onSelect={url => change("bibleUrl", url)} />
        </section>
        <section className={styles.section} hidden={section !== "manuscript"} data-sermon-section="manuscript"><h2>{t("sermonManuscript")}</h2><label><span>{t("sermonManuscript")}</span><textarea rows={16} maxLength={60000} value={data.manuscript} onChange={e => change("manuscript", e.target.value)} /></label></section>
        <section className={styles.section} hidden={section !== "sharing"} data-sermon-section="sharing"><h2>{t("sermonSharing")}</h2><label>{t("sermonIntroduction")}<textarea rows={4} maxLength={6000} value={data.introduction} onChange={e => change("introduction", e.target.value)} /></label>
          {data.reflections.map((point, index) => <div className={styles.point} key={index}><div className="bulletin-heading"><h3>{t("sermonReflection")} {index + 1}</h3><button className="secondary-button action-icon" type="button" title={t("sermonDelete")} aria-label={`${t("sermonDelete")} ${index + 1}`} onClick={() => change("reflections", data.reflections.filter((_, i) => i !== index))}><Trash2 size={16} /></button></div>
            {(["text", "answer", "note"] as const).map(key => <label key={key}>{t(key === "text" ? "sermonPoint" : key === "answer" ? "sermonAnswer" : "sermonNote")}<textarea rows={key === "note" ? 4 : 2} maxLength={key === "note" ? 6000 : key === "answer" ? 200 : 1500} value={point[key]} onChange={e => change("reflections", data.reflections.map((row, i) => i === index ? { ...row, [key]: e.target.value } : row))} /></label>)}
          </div>)}
          <button className="secondary-button action-icon" type="button" disabled={data.reflections.length >= 12} aria-label={t("sermonAdd")} title={t("sermonAdd")} onClick={() => change("reflections", [...data.reflections, { text: "", answer: "", note: "" }])}><Plus size={18} /></button>
          <label>{t("sermonApplications")}<textarea rows={6} maxLength={6000} value={data.applications} onChange={e => change("applications", e.target.value)} /></label>
        </section>
        </TabTransition>
        <div className="editor-save-bar"><button className="secondary-button" type="submit"><Save size={17} />{t("sermonSaveDraft")}</button><button className="primary-button" type="button" onClick={() => save("ready")}><Check size={17} />{t("sermonMarkReady")}</button></div>
      </fieldset>
    </EditableForm>
    </PageView>
    </PageViews>
  </div>;
}
