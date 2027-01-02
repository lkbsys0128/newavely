"use client";

import { useUnsavedDraftGuard } from "./use-unsaved-draft-guard";

import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { ArrowLeft, PencilLine, Plus, Save, Check, Trash2 } from "lucide-react";
import { CollectionHeading } from "./collection-heading";
import { SermonLibrary, type LibrarySermon } from "./sermon-library";
import { useLanguage } from "./language-provider";
import { PrayerBiblePicker } from "./prayer-bible-picker";
import { getSermon, saveSermon, type SermonSummary } from "@/app/sermons/actions";
import { emptySermon, type Sermon, type SermonInput } from "@/lib/sermons";
import { worshipHref } from "@/lib/worship-workspaces";
import type { MessageKey } from "@/lib/i18n";
import styles from "./sermon-workflow.module.css";
import { EditableForm } from "./editable-form";
import { PageViews, PageView } from "./page-views";
import { EditorSectionNav } from "./editor-section-nav";
import { TabTransition } from "./tab-transition";
import { SermonPdfImport } from "./sermon-pdf-import";
import { archiveOriginals, type Revision } from "@/lib/sermon-originals";
import type { PdfMode } from "@/lib/sermon-pdf";
import { AttachOriginals } from "./sermon-downloads";
import { SermonPairForm } from "./sermon-pair-form";
import { submitSermonPair } from "@/app/sermons/submit";
import { EditorFeedback } from "./editor-feedback";

export function SermonManager({ initial, today, loadError = false, pdfLoadError = false, worshipDate, initialSermon }: {
  initial: LibrarySermon[]; pdfLoadError?: boolean; today: string; loadError?: boolean; worshipDate?: string; initialSermon?: Sermon | null;
}) {
  const { t, locale } = useLanguage();
  const selectedDate = worshipDate ?? today;
  const [list, setList] = useState(initial), [query, setQuery] = useState(worshipDate ?? "");
  const [selected, setSelected] = useState<Sermon | null>(initialSermon ?? null);
  const [data, setData] = useState(() => initialSermon?.data ?? emptySermon(selectedDate));
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<MessageKey | null>(null);
  const [pending, startTransition] = useTransition();
  const [saving, setSaving] = useState(false);
  const [section, setSection] = useState("basics");
  const [importSession, setImportSession] = useState(0);
  const [uploadPair, setUploadPair] = useState(!initialSermon);
  const submitting = useRef(false);
  useUnsavedDraftGuard(dirty || pending, t("sermonDiscard"));
  function remember(item: SermonSummary) {
    setList(old => {
      const previous = old.find(row => row.id === item.id && row.version === item.version);
      return [{ ...item, originals: previous ? previous.originals : [] }, ...old.filter(row => row.id !== item.id)];
    });
  }
  function markStored(revision: Revision, kind: PdfMode) {
    setList(old => old.map(item => item.id === revision.id && item.version === revision.version
      ? { ...item, originals: [...new Set([...(item.originals ?? []), kind])] }
      : item));
  }
  function change<K extends keyof SermonInput>(key: K, value: SermonInput[K]) { setData(old => ({ ...old, [key]: value })); setDirty(true); }
  function save(state: "draft" | "ready") { setSaving(true); setMessage(null); startTransition(async () => {
    try {
    const result = await saveSermon({ id: selected?.id ?? null, version: selected?.version ?? 0, state, data });
    if (result.sermon) { const sermon = result.sermon; setSelected(sermon); setData(sermon.data); setDirty(false); setMessage(result.syncDeferred ? "worshipSyncSourceSaved" : "sermonSaved");
      remember({ id: sermon.id, version: sermon.version, state: sermon.state, updated_at: sermon.updated_at,
        date: sermon.data.date, title: sermon.data.title, preacher: sermon.data.preacher });
    } else setMessage(result.error ?? "sermonSaveFailed");
    } catch { setMessage("uiSaveUnconfirmed"); }
    finally { setSaving(false); }
  }); }
  function showEditor() {
    window.location.hash = "sermon-editor";
  }
  function begin() {
    if (dirty && !confirm(t("sermonDiscard"))) return;
    setImportSession(old => old + 1);
    setSelected(null);
    setUploadPair(true);
    setData(emptySermon(selectedDate));
    setDirty(false);
    setMessage(null);
    setSection("basics");
    showEditor();
  }
  function open(id: string) {
    if (dirty && selected?.id === id) return showEditor();
    if (dirty && !confirm(t("sermonDiscard"))) return;
    startTransition(async () => {
      try {
        const result = await getSermon(id);
        if (!result.sermon) return setMessage("sermonLoadFailed");
        setSelected(result.sermon);
        setUploadPair(false);
        setData(result.sermon.data);
        setDirty(false);
        setMessage(null);
        setSection("basics");
        showEditor();
      } catch { setMessage("sermonLoadFailed"); }
    });
  }
  return <div className={`${styles.workspace} editor-workspace`} data-editor-active="true" lang={locale} data-pwa-managed data-pwa-blocked={dirty || pending}>
    {worshipDate && <Link href={worshipHref({ task: "sermon" }, worshipDate)} prefetch={false} className={styles.back}>
      <ArrowLeft size={16} aria-hidden />{t("wwStatus")}
    </Link>}
    <PageViews defaultView={initialSermon ? "sermon-editor" : "sermon-library"} views={[
      { id: "sermon-library", label: "sermonRecent" },
      { id: "sermon-editor", label: "viewSermonEditor", navigation: false },
    ]}>
    <PageView view="sermon-library" activeOnly>
      <div id="sermon-library">
        <CollectionHeading eyebrow="WORSHIP" title={t("sermons")}>
          <button type="button" className={styles.create} disabled={pending} onClick={begin}>
            <Plus size={17} aria-hidden />{t("sermonNew")}
          </button>
        </CollectionHeading>
        {message ? <p role="status">{t(message)}</p> : loadError && !list.length && <p role="alert">{t("sermonLoadFailed")}</p>}
        {dirty && <button type="button" className={styles.resume} disabled={pending} onClick={showEditor}>
          <PencilLine size={16} aria-hidden />{t("sermonResume")}{data.title && " · " + data.title}
        </button>}
        <SermonLibrary list={list} query={query} onQuery={setQuery} onOpen={open}
          pending={pending} selectedId={selected?.id} pdfLoadError={pdfLoadError} loadError={loadError && !list.length} />
      </div>
    </PageView>
    <PageView view="sermon-editor">
    <header id="sermon-editor" className="editor-toolbar">
      <h1>{t(selected ? "viewSermonEditor" : "sermonNew")}<TitleHelp /></h1>
      <a href="#sermon-library" className={styles.back}><ArrowLeft size={16} aria-hidden />{t("sermonList")}</a>
    </header>
    <EditorFeedback pending={saving} message={message ? t(message) : ""} tone={message === "sermonSaved" || message === "worshipSyncSourceSaved" || message === "pairDone" ? "success" : message ? "error" : "info"} />
    {uploadPair ? <SermonPairForm key={importSession} initial={data} pending={pending}
      onDirty={() => { setDirty(true); setMessage(null); }}
      manual={value => { setData(value); setUploadPair(false); }}
      submit={(pair, originals, report) => {
        if (submitting.current) return;
        submitting.current = true;
        startTransition(async () => {
          try {
            const result = await submitSermonPair(pair);
            const saved = result.saved;
            if (saved) remember(saved);
            if (result.error) return report(result.error, Boolean(saved));
            if (saved && (originals.manuscript || originals.group)) {
              try { await archiveOriginals(saved, originals, kind => markStored(saved, kind)); }
              catch { return report("pdfArchiveFailed", true); }
            }
            setDirty(false);
            setMessage("pairDone");
            setImportSession(old => old + 1);
            window.location.hash = "sermon-library";
          } catch { report("pairUnknown", false); }
          finally { submitting.current = false; }
        });
      }} /> : <>
    {selected?.state === "ready" && !dirty && <AttachOriginals key={selected.id + ":" + selected.version} sermon={selected} disabled={pending} onStored={kind => markStored(selected, kind)} />}
    <p className="editor-notice" lang={locale}>{t("sermonEditorNotice")}</p>
    <EditableForm key={selected?.id ?? "new"} initiallyEditing={!selected} busy={pending} className="management-form" onInvalidCapture={event => {
      const field = event.target as HTMLInputElement;
      const targetSection = field.closest<HTMLElement>("[data-sermon-section]")?.dataset.sermonSection;
      if (targetSection) { setSection(targetSection); requestAnimationFrame(() => field.focus()); }
    }} onSubmit={event => { event.preventDefault(); save("draft"); }}>
      <fieldset className={styles.fields} disabled={pending}>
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
        <section className={styles.section} hidden={section !== "basics"} data-sermon-section="basics">{selected && <h2>{data.title}</h2>}<div className={styles.columns}>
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
        <div className="editor-save-bar p2-sermon-save"><button className="secondary-button" type="submit"><Save size={17} />{t("sermonSaveDraft")}</button><button className="primary-button" type="button" onClick={() => save("ready")}><Check size={17} />{t("sermonMarkReady")}</button></div>
      </fieldset>
    </EditableForm>
    </>}
    </PageView>
    </PageViews>
  </div>;
}
