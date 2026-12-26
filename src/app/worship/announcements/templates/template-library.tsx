"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { AnnouncementRow, AnnouncementTemplate, ArchivedAnnouncement } from "@/lib/announcements";
import type { MessageKey } from "@/lib/i18n";
import { useLanguage } from "@/components/language-provider";
import { readArchivedAnnouncements, saveAnnouncementTemplate, searchAnnouncementTemplates } from "../actions";
import { AnnouncementFields, emptyAnnouncement, phaseLabels } from "../announcement-fields";
import css from "../announcements.module.css";

type Edit = { row: AnnouncementRow; revision: number; id?: string; original?: ArchivedAnnouncement };

export function AnnouncementTemplateLibrary({ templates: initial, editor }: { templates: AnnouncementTemplate[]; editor: boolean }) {
  const { t, locale } = useLanguage();
  const [templates, setTemplates] = useState(initial);
  const [query, setQuery] = useState("");
  const [archive, setArchive] = useState<{ candidates: ArchivedAnnouncement[]; omitted: number }>();
  const [archiveQuery, setArchiveQuery] = useState("");
  const [edit, setEdit] = useState<Edit>();
  const [reviewed, setReviewed] = useState(false);
  const [message, setMessage] = useState<MessageKey>();
  const [pending, start] = useTransition();
  const running = useRef(false);
  const editorForm = useRef<HTMLFormElement>(null);
  const editKey = edit ? edit.id ?? edit.original?.row ?? "new" : null;
  useEffect(() => {
    if (editKey !== null) editorForm.current?.focus();
  }, [editKey]);

  function run(action: "search" | "archive" | "save") {
    if (running.current || (action === "save" && !edit)) return;
    running.current = true;
    setMessage(undefined);
    start(async () => {
      try {
        if (action === "archive") {
          const result = await readArchivedAnnouncements();
          if ("data" in result) setArchive(result.data);
          else setMessage(result.error);
          return;
        }
        if (action === "save" && edit) {
          const result = await saveAnnouncementTemplate({
            row: edit.row, revision: edit.revision, id: edit.id, archiveRow: edit.original?.row, reviewed,
          });
          if ("error" in result) { setMessage(result.error); return; }
          setEdit(undefined); setReviewed(false); setMessage("adsSaved");
        }
        const result = await searchAnnouncementTemplates(query);
        if ("data" in result) setTemplates(result.data.templates);
        else setMessage(result.error);
      } catch { setMessage("adsOperationFailed"); }
      finally { running.current = false; }
    });
  }

  function select(next: Edit) {
    setReviewed(false);
    setEdit(next);
    setMessage(undefined);
  }

  const archived = archive?.candidates.filter(candidate =>
    `${candidate.draft.title} ${candidate.draft.category}`.toLocaleLowerCase(locale).includes(archiveQuery.trim().toLocaleLowerCase(locale)));

  return <div className={css.page} lang={locale}>
    <form className={css.controls} onSubmit={e => { e.preventDefault(); run("search"); }}>
      <label>{t("adsSearch")}<input value={query} onChange={e => setQuery(e.target.value)} maxLength={120} /></label>
      <button type="submit" className="secondary-button" disabled={pending}>{t("adsSearchButton")}</button>
      {editor && <>
        <button type="button" className="secondary-button" disabled={pending} onClick={() => select({ row: { ...emptyAnnouncement }, revision: 0 })}>{t("adsNewTemplate")}</button>
        <button type="button" className="secondary-button" disabled={pending} onClick={() => run("archive")}>{t("adsArchiveRead")}</button>
      </>}
    </form>
    {message && <p role="status">{t(message)}</p>}
      {edit && <form ref={editorForm} tabIndex={-1} className={`${css.surface} ${css.templateForm}`}
        onSubmit={e => { e.preventDefault(); run("save"); }}>
      <h2>{t(edit.original ? "adsHistory" : "adsTemplates")}</h2>
      {edit.original && <div>
        <p className={css.status}>{t("adsArchiveHint")}</p>
        <p>{t("adsArchiveOriginal")} · {[...edit.original.dates, edit.original.originalLink].filter(Boolean).join(" · ")}</p>
      </div>}
      <AnnouncementFields row={edit.row} disabled={pending} change={row => setEdit({ ...edit, row })} />
      {edit.original && <label><input type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)} /> {t("adsArchiveReview")}</label>}
      {edit.id && <p className={css.status}>{t("adsTemplateChangeHint")}</p>}
      <div className={css.controls}>
        <button type="submit" className="primary-button" disabled={pending || Boolean(edit.original && !reviewed)}>{t("adsSaveTemplate")}</button>
        <button type="button" className="secondary-button" disabled={pending} onClick={() => setEdit(undefined)}>{t("adsCancel")}</button>
      </div>
    </form>}
    {archive && <section className={css.surface}>
      <h2>{t("adsHistory")}</h2>
      <p className={css.status}>{t("adsArchiveSkipped").replace("{count}", String(archive.omitted))}</p>
      <label>{t("adsSearch")}<input value={archiveQuery} onChange={e => setArchiveQuery(e.target.value)} maxLength={120} /></label>
      <ul className={`${css.list} ${css.preview}`}>
        {archived?.map(original => <li key={original.row} className={css.listItem}>
          <strong>{original.draft.title}</strong> <small>{original.draft.category} · {original.dates.filter(Boolean).join(" – ")}</small>
          <button type="button" className="secondary-button" disabled={pending}
            onClick={() => select({ row: { ...original.draft }, revision: 0, original })}>{t("adsHistory")}</button>
        </li>)}
      </ul>
    </section>}
    <section className={css.surface}>
      <h2>{t("adsTemplates")}</h2>
      {templates.length === 0 && <p>{t("adsNoTemplates")}</p>}
      <ul className={css.list}>
        {templates.map(template => <li className={css.listItem} key={template.id}>
          <strong>{template.row_data.title}</strong> <small>{template.row_data.category} · {t(phaseLabels[template.row_data.phase])}</small>
          <p>{template.row_data.body}</p>
          {editor && <button type="button" className="secondary-button" disabled={pending}
            onClick={() => select({ row: { ...template.row_data }, id: template.id, revision: template.revision })}>{t("adsEdit")}</button>}
        </li>)}
      </ul>
    </section>
  </div>;
}
