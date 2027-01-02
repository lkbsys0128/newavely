"use client";

import { ListEmptyState } from "@/components/list-empty-state";
import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { ArrowLeft, PencilLine, Plus, Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import type { AnnouncementRow, AnnouncementTemplate, ArchivedAnnouncement } from "@/lib/announcements";
import { mergeAnnouncementTemplates, type AnnouncementArchive } from "@/lib/announcement-template-library";
import type { MessageKey } from "@/lib/i18n";
import { useLanguage } from "@/components/language-provider";
import { saveAnnouncementTemplate, searchAnnouncementTemplates } from "../actions";
import { AnnouncementFields, emptyAnnouncement } from "../announcement-fields";
import { AnnouncementListEntry } from "../announcement-list-entry";
import ui from "../announcement-ui.module.css";
import css from "./template-library.module.css";

type Edit = { row: AnnouncementRow; revision: number; id?: string; original?: ArchivedAnnouncement };
type Feedback = { label: MessageKey; error?: boolean };
type Props = {
  templates: AnnouncementTemplate[];
  editor: boolean;
  archive?: AnnouncementArchive;
  archiveError?: boolean;
  backHref: string;
  preview?: {
    search: typeof searchAnnouncementTemplates;
    save: typeof saveAnnouncementTemplate;
  };
};

export function AnnouncementTemplateLibrary({ templates: initial, editor, archive: initialArchive, archiveError: initialArchiveError, backHref, preview }: Props) {
  const { t, locale } = useLanguage();
  const [templates, setTemplates] = useState(initial);
  const [query, setQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"all" | "saved" | "archive">("all");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [canEdit, setCanEdit] = useState(editor);
  const [archive, setArchive] = useState(initialArchive);
  const [archiveError, setArchiveError] = useState(Boolean(initialArchiveError));
  const [edit, setEdit] = useState<Edit>();
  const [reviewed, setReviewed] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>();
  const [editError, setEditError] = useState<MessageKey>();
  const [pending, start] = useTransition();
  const running = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const dialogHeading = useRef<HTMLHeadingElement>(null);
  const dialogTitle = useId();
  const editOpen = Boolean(edit);
  useEffect(() => {
    if (editOpen) dialogHeading.current?.focus({ preventScroll: true });
  }, [editOpen]);

  function run(action: "search" | "save", term = query) {
    if (running.current || (action === "save" && (!canEdit || !edit))) return;
    running.current = true;
    setFeedback(undefined);
    setEditError(undefined);
    start(async () => {
      let saved = false;
      try {
        if (action === "save" && edit) {
          const result = await (preview?.save ?? saveAnnouncementTemplate)({
            row: edit.row, revision: edit.revision, id: edit.id, archiveRow: edit.original?.row, reviewed,
          });
          if ("error" in result) { setEditError(result.error); return; }
          saved = true;
          dialog.current?.close();
          setEdit(undefined);
          setReviewed(false);
          setFeedback({ label: "adsSaved" });
        }
        const filter = action === "save" ? appliedQuery : term.trim();
        const result = await (preview?.search ?? searchAnnouncementTemplates)(filter, canEdit && !archive);
        if ("data" in result) {
          setTemplates(result.data.templates);
          setAppliedQuery(filter);
          setCanEdit(result.data.editor);
          if (!result.data.editor) setSourceFilter("all");
          if (!result.data.editor) { setArchive(undefined); setArchiveError(false); }
          else if (result.data.archive) { setArchive(result.data.archive); setArchiveError(false); }
          else if (result.data.archiveError) setArchiveError(true);
        } else {
          if (result.error === "adsWriteDenied") { setTemplates([]); setCanEdit(false); setArchive(undefined); setArchiveError(false); }
          setFeedback(saved ? { label: "adsTemplateRefresh" } : { label: result.error, error: true });
        }
      } catch {
        if (action === "save" && !saved) setEditError("adsOperationFailed");
        else setFeedback(saved ? { label: "adsTemplateRefresh" } : { label: "adsOperationFailed", error: true });
      } finally { running.current = false; }
    });
  }

  function select(next: Edit) {
    setReviewed(false);
    setEdit(next);
    setFeedback(undefined);
    setEditError(undefined);
    dialog.current?.showModal();
  }

  const allChoices = mergeAnnouncementTemplates(templates, canEdit ? archive : undefined, appliedQuery);
  const choices = sourceFilter === "all" ? allChoices : allChoices.filter(choice => choice.source === sourceFilter);
  const searchEmpty = !pending && !feedback?.error && choices.length === 0 &&
    appliedQuery !== "" && appliedQuery === query.trim();
  const count = choices.length === 1 ? t("adsOne") : t("adsCount").replace("{count}", String(choices.length));

  return <div className={`${ui.layout} ${css.library}`} lang={locale}>
    <Link className={`${ui.textAction} ${ui.back}`} href={backHref} prefetch={false}><ArrowLeft size={16} aria-hidden />{t("adsWorkspace")}</Link>
    {preview && <p className={css.muted}>{t("adsDemo")}</p>}
    <header className={ui.header}><h1>{t("adsTemplates")}<TitleHelp /></h1></header>
    <form className={css.search} onSubmit={e => { e.preventDefault(); run("search"); }}>
      <label className={ui.field}>{t("adsSearch")}
        <input type="search" value={query} onChange={e => setQuery(e.target.value)} maxLength={120} />
      </label>
      <button type="submit" className={ui.searchAction} disabled={pending}>
        <Search size={16} aria-hidden /><span className={ui.buttonLabel}>{t("adsSearchButton")}</span>
      </button>
    </form>
    {searchEmpty && <ListEmptyState inline message={t("adsNoTemplates")} />}
    {appliedQuery && <div className={css.applied}>
      <span className={css.muted}>{t("adsSearchButton")} · {appliedQuery}</span>
      <button type="button" className={ui.textAction} disabled={pending} onClick={() => { setQuery(""); run("search", ""); }}>
        <X size={16} aria-hidden />{t("adsSearchClear")}
      </button>
    </div>}
    {pending && <p role="status" className={ui.feedback}>{t("adsBusy")}</p>}
    {feedback && <p role={feedback.error ? "alert" : "status"} className={`${ui.feedback} ${feedback.error ? ui.error : ""}`}>{t(feedback.label)}</p>}

    {canEdit && archiveError && <div role="alert" className={ui.feedback}>
      <p>{t("adsArchiveFailed")}</p>
      <button type="button" className={ui.textAction} disabled={pending} onClick={() => run("search", appliedQuery)}>{t("prepPrayerRetry")}</button>
    </div>}
    {canEdit && archive && archive.omitted > 0 && <p className={css.muted}>{t("adsArchiveSkipped").replace("{count}", String(archive.omitted))}</p>}
    <section className={css.saved} aria-label={t("adsAllTemplates")}>
      <div className={`${ui.sectionTitle} ${css.savedHeader}`}>
        <h2>{t("adsAllTemplates")} <small>{count}</small></h2>
        {canEdit && <button type="button" className={ui.textAction} disabled={pending}
          onClick={() => select({ row: { ...emptyAnnouncement }, revision: 0 })}>
          <Plus size={16} aria-hidden /><span className={ui.buttonLabel}>{t("adsNewTemplate")}</span>
        </button>}
      </div>
      {canEdit && <div className={css.sourceFilters} role="group" aria-label={t("adsAllTemplates")}>
        {(["all", "saved", "archive"] as const).map(source => <button key={source} type="button" disabled={pending} aria-pressed={sourceFilter === source} onClick={() => setSourceFilter(source)}>
          {source === "all" ? t("adsAllTemplates") : t(source === "saved" ? "adsSavedTemplates" : "adsHistory")} · {allChoices.filter(choice => source === "all" || choice.source === source).length}
        </button>)}
      </div>}
      {!choices.length && !searchEmpty && <p className={ui.empty}>{t("adsNoTemplates")}</p>}
      {choices.length > 0 && <ul className={ui.list}>
        {choices.map(choice => <AnnouncementListEntry key={choice.key} row={choice.row}
          meta={[t(choice.source === "saved" ? "adsSavedTemplates" : "adsHistory"), choice.row.category,
            choice.source === "archive" ? choice.original.dates.filter(Boolean).join(" – ") : ""].filter(Boolean).join(" · ")}>
          {canEdit && (choice.source === "saved" ? <button type="button" className={ui.iconAction} disabled={pending} title={t("adsEdit")}
            aria-label={`${t("adsEdit")} · ${choice.row.title}`}
            onClick={() => select({ row: { ...choice.row }, id: choice.template.id, revision: choice.template.revision })}>
            <PencilLine size={17} aria-hidden />
          </button> : <button type="button" className={ui.textAction} disabled={pending}
            onClick={() => select({ row: { ...choice.row }, revision: 0, original: choice.original })}>{t("adsArchiveReviewAction")}</button>)}
        </AnnouncementListEntry>)}
      </ul>}
    </section>

    <dialog ref={dialog} className={ui.dialog} aria-labelledby={dialogTitle}
      onCancel={e => { if (running.current) e.preventDefault(); }} onClose={() => setEdit(undefined)}>
      {edit && <>
        <header>
          <h2 id={dialogTitle} ref={dialogHeading} tabIndex={-1}>
            {t(edit.original ? "adsHistory" : edit.id ? "adsTemplateEditTitle" : "adsNewTemplate")}
          </h2>
          <button className={ui.iconAction} type="button" disabled={pending} aria-label={t("adsClose")}
            onClick={() => dialog.current?.close()}><X size={20} aria-hidden /></button>
        </header>
        <form onSubmit={e => { e.preventDefault(); run("save"); }}>
          {edit.original && <div className={css.original}>
            <p>{t("adsArchiveHint")}</p>
            {(edit.original.dates.length > 0 || edit.original.originalLink) &&
              <p>{t("adsArchiveOriginal")} · {[...edit.original.dates, edit.original.originalLink].filter(Boolean).join(" · ")}</p>}
          </div>}
          <AnnouncementFields row={edit.row} disabled={pending} change={row => setEdit({ ...edit, row })} />
          {edit.original && <label className={css.reviewed}>
            <input type="checkbox" checked={reviewed} disabled={pending} onChange={e => setReviewed(e.target.checked)} />{t("adsArchiveReview")}
          </label>}
          {edit.id && <p className={css.muted}>{t("adsTemplateChangeHint")}</p>}
          {editError && <p className={ui.error} role="alert">{t(editError)}</p>}
          <div className={ui.dialogActions}>
            <button type="button" className={ui.textAction} disabled={pending} onClick={() => dialog.current?.close()}>{t("adsCancel")}</button>
            <button type="submit" className={ui.action} disabled={pending || Boolean(edit.original && !reviewed)}>
              <span className={ui.buttonLabel}>{t(pending ? "adsBusy" : "adsSaveTemplate")}</span>
            </button>
          </div>
        </form>
      </>}
    </dialog>
  </div>;
}
