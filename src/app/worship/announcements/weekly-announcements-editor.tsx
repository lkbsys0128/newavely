"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import type { AnnouncementRow, AnnouncementTemplate, WeekAnnouncements } from "@/lib/announcements";
import { announcementWorkspaceHref } from "@/lib/announcements";
import { announcementSourceUrl } from "@/lib/bulletin-announcements";
import type { MessageKey } from "@/lib/i18n";
import { useLanguage } from "@/components/language-provider";
import { editWeeklyAnnouncements, searchAnnouncementTemplates } from "./actions";
import { AnnouncementFields, emptyAnnouncement, phaseLabels } from "./announcement-fields";
import css from "./announcements.module.css";

type Operation = "save" | "import" | "approve";

export function WeeklyAnnouncementsEditor({ initial, maxDay, currentDay }: { initial: WeekAnnouncements; maxDay: string; currentDay: string }) {
  const { t, locale } = useLanguage();
  const [week, setWeek] = useState(initial);
  const [rows, setRows] = useState(initial.rows);
  const [editable, setEditable] = useState(initial.editor && initial.source !== "sheet");
  const [message, setMessage] = useState<MessageKey>();
  const [templates, setTemplates] = useState<AnnouncementTemplate[]>();
  const [query, setQuery] = useState("");
  const [pending, start] = useTransition();
  const running = useRef(false);
  const dirty = editable && (JSON.stringify(rows) !== JSON.stringify(week.rows) || week.source === "sheet");
  const source = week.source === "app" ? "adsSourceApp" : week.source === "sheet" ? "adsSourceSheet" : "adsSourceLegacy";
  const canImport = week.editor && week.day === currentDay;

  function run(action: Operation) {
    if (running.current) return;
    running.current = true;
    setMessage(undefined);
    start(async () => {
      try {
        const base = { day: week.day, revision: week.revision };
        const result = await editWeeklyAnnouncements(action === "save" ? { action, ...base, rows } : { action, ...base });
        if ("error" in result) { setMessage(result.error); return; }
        setWeek(result.data); setRows(result.data.rows);
        setEditable(result.data.editor && result.data.source !== "sheet");
        setMessage(result.message);
      } catch { setMessage("adsOperationFailed"); }
      finally { running.current = false; }
    });
  }

  function loadTemplates() {
    if (running.current) return;
    running.current = true;
    start(async () => {
      try {
        const result = await searchAnnouncementTemplates(query);
        if ("data" in result) setTemplates(result.data.templates);
        else setMessage(result.error);
      } catch { setMessage("adsOperationFailed"); }
      finally { running.current = false; }
    });
  }

  function move(index: number, offset: -1 | 1) {
    const next = [...rows];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setRows(next);
  }

  return <div className={css.page} lang={locale}>
    <form action={announcementWorkspaceHref()} className={css.controls}>
      <label>{t("adsServiceDate")}<input type="date" name="date" defaultValue={week.day} max={maxDay} required /></label>
      <button className="secondary-button" type="submit" disabled={pending || dirty}>{t("adsDateOpen")}</button>
      <Link className="secondary-button" href="/worship/announcements/templates" prefetch={false}>{t("adsTemplates")}</Link>
    </form>
    <section className={css.surface} aria-label={t("adsWorkspace")}>
      <p className={css.status}><strong>{t(source)}</strong> · {t(week.approved ? "adsApproved" : "adsPending")}</p>
      {week.approved && week.approvedAt && <time dateTime={week.approvedAt}>
        {new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles" }).format(new Date(week.approvedAt))}
      </time>}
      <div className={css.controls}>
        <a className="secondary-button" href={announcementSourceUrl} target="_blank" rel="noreferrer">{t("adsOpenSheet")}</a>
        {canImport && <button type="button" className="secondary-button" disabled={pending || dirty}
          aria-describedby="ads-import-hint" onClick={() => run("import")}>{t("adsImport")}</button>}
        {week.editor && !editable && <button type="button" className="secondary-button" disabled={pending}
          aria-describedby="ads-app-hint" onClick={() => setEditable(true)}>{t("adsUseApp")}</button>}
      </div>
      {canImport && <p id="ads-import-hint" className={css.status}>{t("adsImportHint")}</p>}
      {week.editor && week.source === "sheet" && <p id="ads-app-hint" className={css.status}>{t("adsUseAppHint")}</p>}
    </section>

    {editable && <form className={css.controls} onSubmit={e => { e.preventDefault(); loadTemplates(); }}>
      <label>{t("adsSearch")}<input value={query} onChange={e => setQuery(e.target.value)} maxLength={120} /></label>
      <button type="submit" className="secondary-button" disabled={pending}>{t("adsLoadTemplates")}</button>
    </form>}
    {editable && templates && <ul className={`${css.list} ${css.preview}`}>
      {templates.length === 0 && <li>{t("adsNoTemplates")}</li>}
      {templates.map(({ id, row_data }) => <li className={css.listItem} key={id}>
        <strong>{row_data.title}</strong> {row_data.category && <small>{row_data.category}</small>}
        <button type="button" className="secondary-button" disabled={pending || rows.length >= 50}
          onClick={() => setRows([...rows, { ...row_data }])}>{t("adsUseTemplate")}</button>
      </li>)}
    </ul>}

    <form className={css.page} onSubmit={e => { e.preventDefault(); run("save"); }}>
      <ol className={css.list}>
        {rows.map((row, index) => <li key={index} className={css.surface}>
          {editable ? <>
            <AnnouncementFields row={row} disabled={pending} change={next => setRows(rows.map((item, at) => index === at ? next : item))} />
            <div className={css.controls}>
              <button type="button" className="secondary-button" disabled={pending || index === 0} onClick={() => move(index, -1)}>{t("adsMoveUp")}</button>
              <button type="button" className="secondary-button" disabled={pending || index === rows.length - 1} onClick={() => move(index, 1)}>{t("adsMoveDown")}</button>
              <button type="button" className="secondary-button" disabled={pending} onClick={() => setRows(rows.filter((_, at) => at !== index))}>{t("adsRemove")}</button>
            </div>
          </> : <>
            <small>{t(phaseLabels[row.phase])}</small><strong>{row.title}</strong>
            <p className={css.listItem}>{row.body}</p>
            {row.url && <a href={row.url} target="_blank" rel="noreferrer">{t("adsLink")}</a>}
          </>}
        </li>)}
      </ol>
      {!rows.length && <p className={css.status}>{t("adsEmpty")}</p>}
      <div className={css.controls}>
        {editable && <>
          <button className="secondary-button" type="button" disabled={pending || rows.length >= 50}
            onClick={() => setRows([...rows, { ...emptyAnnouncement }])}>{t("adsAdd")}</button>
          <button className="primary-button" type="submit" disabled={pending || !dirty}>{t("adsDraft")}</button>
          {dirty && <button className="secondary-button" type="button" disabled={pending}
            onClick={() => { setRows(week.rows); setEditable(week.editor && week.source !== "sheet"); }}>{t("adsCancel")}</button>}
        </>}
        {week.approver && !week.approved && <button type="button" className="primary-button"
          disabled={pending || dirty || !week.revision || !week.rows.some(row => row.phase === "start")}
          onClick={() => run("approve")}>{t("adsApprove")}</button>}
      </div>
      {week.approver && dirty && <p className={css.status}>{t("adsSaveFirst")}</p>}
      {message && <p role="status">{t(message)}</p>}
    </form>
  </div>;
}
