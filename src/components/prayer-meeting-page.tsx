"use client";

import { useUnsavedDraftGuard } from "./use-unsaved-draft-guard";

import { actionNotice } from "@/lib/interface-messages";


import { newUuid } from "@/lib/browser-compat";
import { TitleHelp } from "@/components/page-help-button";
import { PageViews, PageView } from "./page-views";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Plus, Pencil, Sparkles, RefreshCw, Save, X, ChevronLeft, ChevronRight } from "lucide-react";
import { prayerShareText } from "@/lib/content-share-text";
import { PrayerShare } from "@/components/prayer-share";
import { ActionOptions, EditOptions } from "@/components/action-tools";
import { PrayerMasthead, PrayerProgram, type SharingHandle } from "@/components/prayer-program";
import type { Viewer } from "@/lib/member-space";
import { BulletinNotes } from "./member-space/notes";
import { PrayerAttendanceDialog } from "./member-space/prayer-attendance";
import { useLanguage } from "@/components/language-provider";
import { PrayerTemplateControls } from "@/components/prayer-template-controls";
import { DndContext, closestCenter, PointerSensor, KeyboardSensor, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { PrayerEditRow } from "@/components/prayer-edit-row";
import { PrayerSongArchive } from "./prayer-song-archive";
import { toPrayerEditEntry, type PrayerEditEntry } from "@/lib/prayer-editor";
import { restoreRemovedRow } from "@/lib/editor-undo";
import { EditorFeedback } from "./editor-feedback";
import type { PrayerLeader } from "@/lib/prayer-leaders";
import { createPrayerGenerationDraft, mergePrayerRegenerationDraft, prayerRegenerationSongs } from "@/lib/prayer-generation-draft";
import { prayerDraftIssueText } from "@/lib/prayer-resource-issues";
import { savePrayerMeeting } from "@/app/prayer/actions";
import { AnnounceChange } from "./announce-change";
import { formatPrayerDate, serializePrayerEntry, type PrayerMeeting, type PrayerSummary } from "@/lib/prayer-meetings";

const PrayerGenerationPanel = dynamic(() => import("@/components/prayer-generation-panel").then((module) => module.PrayerGenerationPanel));

type Props = { shareLatest?: boolean; meeting: PrayerMeeting | null; history: PrayerSummary[]; canEdit: boolean; creating: boolean; today: string; page: number; count: number; error: string; generationEnabled?: boolean; editingRequested?: boolean; regenerating?: boolean; initialCreationMode?: "ai" | "manual" };

export function PrayerMeetingPage({ meeting, shareLatest = false, viewer, isAdmin = false, leaders = [], history, canEdit, creating, today, page, count, error, generationEnabled = false, editingRequested = false, regenerating = false, initialCreationMode }: Props & { leaders?: PrayerLeader[]; viewer?: Viewer; isAdmin?: boolean }) {
  const { t, locale } = useLanguage();
  const router = useRouter();
  const sharing = useRef<SharingHandle>(null);
  const [editing, setEditing] = useState(canEdit && (creating || (editingRequested && Boolean(meeting))));
  const [generationDraft, setGenerationDraft] = useState(false);
  const [draftIssues, setDraftIssues] = useState<string[]>([]);
  const [creationMode, setCreationMode] = useState<"ai" | "manual">(regenerating ? "ai" : initialCreationMode ?? (generationEnabled ? "ai" : "manual"));
  const [date, setDate] = useState(meeting?.event_date ?? today);
  const [entries, setEntries] = useState(() => (meeting?.entries ?? [{ title: "기도", detail: "" }, { title: "찬양", detail: "" }, { title: "묵상/나눔", detail: "" }])
    .map((entry, index) => toPrayerEditEntry(entry, `row-${index}`)));
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const [message, setMessage] = useState("");
  const [saveError, setSaveError] = useState(false);
  const [removed, setRemoved] = useState<{ row: PrayerEditEntry; index: number } | null>(null);
  const [undoMessage, setUndoMessage] = useState("");
  const [dirty, setDirty] = useState(false);
  const [pending, startTransition] = useTransition();
  const regeneration = regenerating && meeting ? {
    target: { id: meeting.id, version: meeting.version },
    ...prayerRegenerationSongs(meeting.entries),
  } : undefined;
  const replacement = generationDraft ? regeneration?.target : undefined;
  const editorActive = editing || creating || regenerating;
  useUnsavedDraftGuard(editorActive && (dirty || pending), t("uiLeave"));
  function cancel() {
    if (dirty && !window.confirm(t("uiDiscard"))) return;
    setDirty(false);
    setRemoved(null); setUndoMessage(""); setSaveError(false);
    setGenerationDraft(false);
    if (creating) router.push("/prayer");
    else if (regeneration) router.push(`/prayer?id=${encodeURIComponent(regeneration.target.id)}`);
    else {
      setEntries((meeting?.entries ?? []).map((entry, index) => toPrayerEditEntry(entry, `row-${index}`)));
      setDate(meeting?.event_date ?? today);
      setEditing(false);
      setMessage("");
    }
  }
  const commands = <div className="prayer-commands">
        {meeting && !editorActive && !error ? <PrayerShare text={shareLatest ? prayerShareText(meeting.event_date,meeting.entries,t("prayer")) : undefined} /> : null}
        {canEdit && !editorActive ? <>
          <ActionOptions label={t("newPrayer")} icon={<Plus size={20} aria-hidden="true" />}>
            {generationEnabled ? <Link href="/prayer?new=1&mode=ai"><Sparkles size={17} />{t("createAi")}</Link> : null}
            <Link href="/prayer?new=1&mode=manual"><Pencil size={17} />{t("createManual")}</Link>
          </ActionOptions>
          {meeting ? <EditOptions label={t("editOrder")}>
            <Link href={`/prayer?id=${encodeURIComponent(meeting.id)}&edit=1`}><Pencil size={17} aria-hidden="true" />{t("editContent")}</Link>
            {generationEnabled ? <Link href={`/prayer?id=${encodeURIComponent(meeting.id)}&regenerate=1`}><RefreshCw size={17} aria-hidden="true" />{t("prayerRegenerate")}</Link> : null}
            {isAdmin && meeting.event_date >= today && <AnnounceChange kind="prayer" date={meeting.event_date} version={meeting.version} report={setMessage} />}
          </EditOptions> : null}</> : null}
        {canEdit && editorActive ? <button type="button" className="secondary-button action-icon" aria-label={t("close")} title={t("close")} onClick={cancel} disabled={pending}><X size={20} /></button> : null}
      </div>;
  // The notes history entry points here so the title and help remain above the program.
  return <div id={editorActive ? undefined : "prayer-program"} className={editorActive ? "editor-workspace" : "prayer-reader"} data-pwa-blocked={editorActive || pending} data-editor-active={editorActive ? "true" : undefined}>
    {meeting && !editorActive ? <PrayerMasthead meeting={meeting} sharing={!!viewer}>{commands}</PrayerMasthead> :
      <header className={`prayer-heading${editorActive ? " editor-toolbar" : ""}`} lang={locale}>
        <h1>{t(regeneration ? (editing ? "prayerRegenerateReview" : "prayerRegenerate") : creating ? "newPrayer" : editing ? "editPrayer" : "prayer")}<TitleHelp /></h1>
        {commands}
      </header>}
    {error ? <p className="prayer-message" role="alert">{actionNotice(error, t)}</p> : null}
    {!editorActive && message && <p className="prayer-message" role="status" lang={locale}>{actionNotice(message, t)}</p>}
    {canEdit && creating ? <div className="editor-section-nav" role="group" aria-label={t("editorPrayerModes")}>
      <button type="button" aria-pressed={creationMode === "ai"} disabled={pending} onClick={() => setCreationMode("ai")}><Sparkles size={17} />{t("createAi")}</button>
      <button type="button" aria-pressed={creationMode === "manual"} disabled={pending} onClick={() => setCreationMode("manual")}><Pencil size={17} />{t("createManual")}</button>
    </div> : null}
    {canEdit && editorActive && <PrayerSongArchive>
    {canEdit && (creating || regeneration) ? <PrayerGenerationPanel today={regeneration && meeting ? meeting.event_date : today}
      generationEnabled={generationEnabled} open={creationMode === "ai" && (creating || !editing)}
      regeneration={regeneration} onEditDraft={(input) => {
      if (regeneration && (input.replacement?.id !== regeneration.target.id || input.replacement.version !== regeneration.target.version)) {
        setMessage(t("prayerRegenerateStale"));
        return;
      }
      if (dirty && !window.confirm(t("songArchiveReplaceDraft"))) return;
      const draft = createPrayerGenerationDraft({ eventDate: input.eventDate, beforeSongs: input.beforeSongs, afterSongs: input.afterSongs }, input.savedDraft);
      setDraftIssues(input.savedDraft?.issues.map((issue) => issue.message) ?? (regeneration ? ["research:save"] : []));
      setRemoved(null); setUndoMessage(""); setSaveError(false);
      setDate(draft.eventDate);
      setEntries((regeneration && meeting ? mergePrayerRegenerationDraft(meeting.entries, draft.entries) : draft.entries).map((entry, index) => toPrayerEditEntry(entry, `generated-draft-${index}`)));
      setGenerationDraft(true); setCreationMode("manual"); setEditing(true); setDirty(true);
      setMessage(input.fromArchive ? t("songArchiveReview") : regeneration ? "" : t("uiDraft"));
    }} /> : null}
    {regeneration && !editing && message ? <p className="prayer-message" role="alert" lang={locale}>{actionNotice(message, t)}</p> : null}
    {editing && (!creating || creationMode === "manual") ? <form className="management-form prayer-editor" onSubmit={(event) => {
      event.preventDefault();
      if (replacement && !window.confirm(t(draftIssues.length ? "prayerRegeneratePublishIncomplete" : "prayerRegeneratePublishConfirm"))) return;
      if (!replacement && generationDraft && draftIssues.length && !window.confirm(t("prayerPublishIncomplete"))) return;
      if (pending) return;
      setMessage(""); setSaveError(false);
      startTransition(async () => {
        try {
        const result = await savePrayerMeeting({ id: replacement?.id ?? (generationDraft ? null : meeting?.id ?? null), version: replacement?.version ?? (generationDraft ? 0 : meeting?.version ?? 0), eventDate: date, entries: entries.map(serializePrayerEntry) });
        if (!result.ok || !result.id) { setSaveError(true); setMessage(result.ok ? t("uiSaveUnconfirmed") : result.message); return; }
        window.dispatchEvent(new Event("newavely:inbox"));
        setMessage(result.message); setRemoved(null); setUndoMessage(""); setDirty(false); setEditing(false); router.push(`/prayer?id=${result.id}`); router.refresh();
        } catch { setSaveError(true); setMessage(t("uiSaveUnconfirmed")); }
      });
    }}>
      <p className="editor-notice" lang={locale}>{t(replacement ? "prayerRegenerateDraftNotice" : "prayerEditorNotice")} {replacement && t("prayerRegeneratePrivacy")} {viewer && t("mxAutoSharing")}</p>
      <div className="prayer-editor-top"><label>{replacement ? t("prayerRegenerateDate") : t("uiMeetingDate")}<input type="date" required value={date} readOnly={Boolean(replacement)} disabled={pending} onChange={(event) => { setDate(event.target.value); setDirty(true); }} /></label>
      </div>
      {generationDraft && draftIssues.length ? <div role="status" lang={locale}><strong>{t("prayerResearchDraftIssues")}</strong><ul>{draftIssues.map((issue) => <li key={issue}>{prayerDraftIssueText(issue, t)}</li>)}</ul></div> : null}
      <PrayerTemplateControls entries={entries} disabled={pending} dirty={dirty} onLoad={(loaded) => {
        setRemoved(null); setUndoMessage("");
        setEntries(loaded.map((entry) => toPrayerEditEntry(entry, `template-${newUuid()}`))); setDirty(true);
      }} />
      <DndContext id="prayer-order-editor" sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => {
        if (pending || !over || active.id === over.id) return;
        setEntries((current) => {
          const from = current.findIndex((entry) => entry.key === active.id);
          const to = current.findIndex((entry) => entry.key === over.id);
          return from < 0 || to < 0 ? current : arrayMove(current, from, to);
        });
        setDirty(true);
      }} accessibility={{ screenReaderInstructions: { draggable: t("uiDragHint") } }}>
        <SortableContext items={entries.map((entry) => entry.key)} strategy={verticalListSortingStrategy}>
          <div className="prayer-edit-rows">{entries.map((entry, index) => <PrayerEditRow key={entry.key} entry={entry} leaders={leaders} index={index} pending={pending} onlyRow={entries.length === 1}
            onChange={(changed) => { setEntries((current) => current.map((item) => item.key === changed.key ? changed : item)); setDirty(true); }}
            onDelete={() => { setRemoved({ row: entry, index }); setUndoMessage(t("uiRowRemoved")); setEntries((current) => current.filter((item) => item.key !== entry.key)); setDirty(true); }} />)}</div>
        </SortableContext>
      </DndContext>
      <button className="secondary-button prayer-add-row" type="button" disabled={pending || entries.length >= 100} onClick={() => { setEntries([...entries, toPrayerEditEntry({ title: "기도", detail: "" }, `new-${newUuid()}`)]); setDirty(true); }}><Plus size={17} />{t("editorAddRow")}</button>
      <div className="full-width"><p role="status" aria-atomic="true">{undoMessage}</p>{removed && <button className="secondary-button" type="button" disabled={pending || entries.length >= 100} onClick={() => { setEntries(current => restoreRemovedRow(current, removed)); setRemoved(null); setUndoMessage(t("uiRowRestored")); setDirty(true); }}>{t("uiUndoRow")}</button>}</div>
      <EditorFeedback pending={pending} message={actionNotice(message, t)} tone={saveError ? "error" : "info"} />
      <div className="prayer-save-bar"><button className="secondary-button" type="button" disabled={pending} onClick={cancel}><X size={16} />{t("editorCancel")}</button>
        <button className="primary-button" disabled={pending} type="submit"><Save size={16} />{t(pending ? "bulletinEditorSaving" : replacement ? "prayerRegeneratePublish" : "editorSavePublic")}</button></div>
    </form> : null}
    </PrayerSongArchive>}
    {!editorActive ? (
      <PageViews defaultView="prayer-program" views={[
        { id: "prayer-program", label: "viewPrayerOrder" },
        ...(canEdit ? [{ id: "prayer-history", label: "viewPrayerHistory" as const }] : []),
      ]}>
        <PageView view="prayer-program">
          <div>{meeting ? <PrayerProgram meeting={meeting} sharingRef={sharing} viewer={viewer} leaders={canEdit ? leaders : []} /> : !error ? <div className="prayer-empty"><h2>{t("prayerEmpty")}</h2>{canEdit ? <Link className="primary-button" href="/prayer?new=1"><Plus size={16} />{t("prayerFirst")}</Link> : null}</div> : null}</div>
          <div className="mx-reader-actions">
            {meeting && isAdmin && canEdit && typeof viewer === "object" &&
              <PrayerAttendanceDialog key={meeting.id} actor={viewer} prayer={meeting.id}
                onSelfChange={() => sharing.current?.refresh()} onShare={() => sharing.current?.open()} />}
            {meeting && viewer &&
              <BulletinNotes viewer={viewer} date={meeting.event_date} prayerId={meeting.id} active />}
          </div>
        </PageView>
        {canEdit ? (
          <PageView view="prayer-history">
            <section id="prayer-history" className="prayer-history" lang={locale} aria-label={t("viewPrayerHistory")}><div className="prayer-history-heading"><span className="meta">{t("prayerHistoryCount").replace("{count}", String(count))}</span></div>
      {history.length ? <ul>{history.map((item) => <li key={item.id}><Link prefetch={false} href={`/prayer?id=${item.id}&page=${page}`} aria-current={meeting?.id === item.id ? "page" : undefined}>
        <span>{formatPrayerDate(item.event_date, locale)}</span><span className="meta">{t("prayerCreated")} {new Intl.DateTimeFormat(locale, { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(item.created_at))}</span><ChevronRight size={17} /></Link></li>)}</ul> : <p className="meta">{t("prayerNoHistory")}</p>}
      {(page > 1 || count > 20) && <nav className="prayer-pagination" aria-label={t("prayerPagination")}>{page > 1 ? <Link className="secondary-button" href={`/prayer?page=${page - 1}#prayer-history`}><ChevronLeft size={16} />{t("prayerPrev")}</Link> : null}<span>{page} / {Math.max(1, Math.ceil(count / 20))}</span>{page * 20 < count ? <Link className="secondary-button" href={`/prayer?page=${page + 1}#prayer-history`}>{t("prayerNext")}<ChevronRight size={16} /></Link> : null}</nav>}
    </section>
          </PageView>
        ) : null}
      </PageViews>
    ) : null}
  </div>;
}
