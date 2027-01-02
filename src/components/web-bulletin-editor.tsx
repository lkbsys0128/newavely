"use client";

import { useUnsavedDraftGuard } from "./use-unsaved-draft-guard";

import { actionNotice } from "@/lib/interface-messages";

import { cloneBulletinData } from "@/lib/browser-compat";
import { TitleHelp } from "@/components/page-help-button";
import { useEffect, useState, useTransition } from "react";
import { DndContext, closestCenter, PointerSensor, KeyboardSensor, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { BulletinSortableRow } from "@/components/bulletin-sortable-row";
import { BulletinTimeField } from "./bulletin-time-field";
import { useRouter } from "next/navigation";
import { ArrowUp, ArrowDown, Plus, Trash2, X, Eye, Pencil, Save, Send } from "lucide-react";
import type { PublicLink } from "@/lib/public-links";
import { bulletinStaffForDate, prayerSlot, isResponseSongRow, responseSongRow, isScriptureRow, emptyBulletinContent, newBulletinRow, withCongregationLabel, type BulletinContent } from "@/lib/bulletin-content";
import type { Bulletin } from "@/lib/bulletin";
import { PrayerBiblePicker } from "./prayer-bible-picker";
import { BulletinAnnouncementSync } from "./bulletin-announcement-sync";
import { customPoster } from "@/lib/poster-plan";
import { editAnnouncementLink, isSheetAnnouncement, resetCopiedSheetLinks } from "@/lib/bulletin-sync-review";
import { saveWebBulletin, uploadBulletinAsset } from "@/app/bulletin/actions";
import { useLanguage } from "./language-provider";
import { reflectionParagraphs } from "@/lib/bulletin-reflection";
import { validAnnouncementDate } from "@/lib/bulletin-announcement-priority";
import { BulletinEnglishEditor } from "./bulletin-english-editor";
import { BulletinSermonSource } from "./bulletin-sermon-source";
import { bulletinPrayerRoster } from "@/app/bulletin/prayer-roster";
import { applyPrayerRoster, prayerName, setPrayerName, type PrayerRoster } from "@/lib/bulletin-prayer-roster";
import { isSunday, shiftWeek } from "@/lib/weekly-worship";
import { prayerHref } from "@/lib/worship-workspaces";
import { PrayerPrepLink } from "./prayer-prep-link";
import { SermonPdfImport } from "./sermon-pdf-import";
import { discussionRows, mergeDiscussion, parts } from "@/lib/sermon-pdf";
import { upcomingSunday } from "@/lib/sermons";
import { WebBulletinDocument } from "./web-bulletin";

import editorStyles from "./bulletin-editor.module.css";
import { EditorSectionNav } from "./editor-section-nav";
import { TabTransition } from "./tab-transition";
import { EditorFeedback } from "./editor-feedback";

export function WebBulletinEditor({ manager = true, publishable = manager, sync = manager, sermons = manager, bulletin, today, currentSunday = upcomingSunday(today), copy = false, onClose, links = [], linksError = "" }: { manager?: boolean; publishable?: boolean; sync?: boolean; sermons?: boolean; bulletin: Bulletin | null; today: string; currentSunday?: string; copy?: boolean; onClose: () => void; links?: PublicLink[]; linksError?: string }) {
  const { t, locale } = useLanguage();
  const router = useRouter();
  const [title, setTitle] = useState(bulletin?.draft_title || bulletin?.title || "뉴웨이브 주일 주보");
  const [date, setDate] = useState(copy ? upcomingSunday(today) : bulletin?.event_date || upcomingSunday(today));
  const [content, setContent] = useState<BulletinContent>(() => {
    const next = cloneBulletinData(bulletin?.draft_content || bulletin?.content || emptyBulletinContent());
    next.sections[0].rows = next.sections[0].rows.map(row => prayerSlot(0, row) ? row : withCongregationLabel(row));
    if (copy || !bulletin) next.sections[4].rows = bulletinStaffForDate(next.sections[4].rows, date, true);
    if (copy) {
      for (const row of next.sections[1].rows) {
        if (customPoster(row)) row.image = "";
        delete row.poster;
      }
      resetCopiedSheetLinks(next);
      setPrayerName(next, "current", "");
      setPrayerName(next, "next", "");
    }
    return next;
  });
  const [originalSlots] = useState(() => new Set(content.sections.flatMap((section, si) =>
    section.rows.filter(row => prayerSlot(si, row)).map(row => row.id))));
  const [preview, setPreview] = useState(false);
  const [editingEnglish, setEditingEnglish] = useState(false);
  const [activeSection, setActiveSection] = useState(-1);
  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  const [message, setMessage] = useState(copy && (bulletin?.draft_content || bulletin?.content)?.sections[1].rows
    .some(row => isSheetAnnouncement(row) && row.url) ? t("bulletinCopyLinks") : "");
  const [saveError, setSaveError] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [saving, startTransition] = useTransition();
  const [savePending, setSavePending] = useState(false);
  const creating = copy || !bulletin;
  const [roster, setRoster] = useState<PrayerRoster | null>();
  const [initialDate] = useState(date);
  const [modified, setModified] = useState(false);
  const pending = saving || (creating && roster === undefined);
  useUnsavedDraftGuard(modified || generating || saving, t("bulletinEditorCloseConfirm"));
  const canEditPrayer = isSunday(date) && date >= currentSunday && date <= shiftWeek(currentSunday, 1);
  useEffect(() => {
    if (!creating) return;
    let cancelled = false;
    void bulletinPrayerRoster().then(result => {
      if (cancelled) return;
      const defaults = "data" in result ? result.data : null;
      setRoster(defaults);
      if (defaults?.names.length) setContent(old => applyPrayerRoster(old, initialDate, defaults));
    }).catch(() => { if (!cancelled) setRoster(null); });
    return () => { cancelled = true; };
  }, [creating, initialDate]);
  const responseSong = responseSongRow(content);
  const sectionLabels = [t("bulletinEditorBasics"), t("bulletinWorshipTab"), t("bulletinNewsTab"), t("bulletinDiscussionTab"), t("bulletinCalendarTab"), t("bulletinInfoTab")];
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const update = (fn: (next: BulletinContent) => void) => {
    setModified(true);
    setContent(old => { const next = cloneBulletinData(old); fn(next); return next; });
  };
  const save = (publish: boolean, goToPrayer = false) => startTransition(async () => {
    if (generating) return;
    setSaveError(false);
    setMessage("");
    if (content.sections.some((section, si) => section.rows.some(row => {
      const slot = prayerSlot(si, row);
      return slot && !originalSlots.has(row.id) && !(slot === "next" && roster?.names.length && row.person);
    }))) { setSaveError(true); setMessage(t("prayerEditTitle")); return; }
    if (content.sections[1].rows.some(row => row.announcementPriority === "deadline" && !validAnnouncementDate(row.deadlineDate))) { setSaveError(true); setMessage(t("bulletinDeadlineRequired")); return; }
    setSavePending(true);
    try {
      const result = await saveWebBulletin({ title, date, content, version: copy ? 0 : bulletin?.version ?? 0, publish });
      setSaveError(!result.ok);
      if (result.ok && publish) window.dispatchEvent(new Event("newavely:inbox"));
      setMessage(result.message);
      if (result.ok) { onClose(); router.push(goToPrayer ? prayerHref(date) : `/bulletin?date=${date}`); router.refresh(); }
    } catch { setSaveError(true); setMessage(t("uiSaveUnconfirmed")); }
    finally { setSavePending(false); }
  });
  const prayerLink = canEditPrayer && <PrayerPrepLink day={date} saveBeforeNavigate onNavigate={event => {
    if (!pending && !generating && !modified && !creating) return;
    event.preventDefault();
    if (!pending && !generating && confirm(t("prayerLeave"))) save(false, true);
  }} />;
  return <section className={editorStyles.editor} data-pwa-blocked="true">
    <header data-help-row className={editorStyles.header} lang={locale}><div><h1>{t(copy || !bulletin ? "bulletinEditorNew" : "bulletinEditorTitle")}<TitleHelp /></h1><div className={editorStyles.editionStatus}><time dateTime={date}>{date.replaceAll("-", ". ")}</time><span data-published={!creating && !!bulletin?.published}>{!creating && bulletin?.published ? (locale === "ko" ? "게시됨" : "Published") : t("bulletinDraft")}</span>{!creating && bulletin?.published && bulletin?.draft_content && <span>{t("bulletinDraft")}</span>}{modified && <span>{locale === "ko" ? "미저장 변경" : "Unsaved changes"}</span>}</div></div><div className={editorStyles.tools}>
      <button type="button" aria-label={t(preview ? "edit" : "bulletinEditorPreview")} title={t(preview ? "edit" : "bulletinEditorPreview")} aria-pressed={preview} disabled={generating} onClick={() => setPreview(!preview)}>{preview ? <Pencil size={19} /> : <Eye size={19} />}</button>
      <button type="button" aria-label={t("close")} title={t("close")} disabled={pending} onClick={() => { if (confirm(t("bulletinEditorCloseConfirm"))) onClose(); }}><X size={20} /></button></div></header>
    {!preview ? <p className={editorStyles.notice} lang={locale}>{t("bulletinEditorDraftNotice")}</p> : null}
    <EditorFeedback pending={savePending} message={actionNotice(message, t)} tone={saveError ? "error" : "info"} />
    {preview ? <WebBulletinDocument sermonPreview title={title} date={date} content={content} links={links} linksError={linksError} /> : <fieldset className={`management-form web-bulletin-fields ${editorStyles.fields}`} disabled={pending}>
      <EditorSectionNav label={t("bulletinEditorSections")} value={String(activeSection)} onChange={value => setActiveSection(Number(value))} disabled={pending || generating}
        sections={sectionLabels.map((label, index) => ({ id: String(index - 1), label, count: index > 0 ? content.sections[index - 1].rows.length : undefined }))} />
      <TabTransition active={String(activeSection)} ids={sectionLabels.map((_, index) => String(index - 1))} onChange={value => setActiveSection(Number(value))} disabled={pending || generating} spaced>
      <div className={editorStyles.sectionHeader}><h2>{sectionLabels[activeSection + 1]}</h2><div className={editorStyles.languages} role="group" aria-label={t("bulletinEditLanguage")}>
        <button type="button" aria-pressed={!editingEnglish} disabled={generating} onClick={() => setEditingEnglish(false)}>{t("uiKorean")}</button><span aria-hidden="true">/</span>
        <button type="button" aria-pressed={editingEnglish} disabled={generating} onClick={() => setEditingEnglish(true)}>English</button>
      </div></div>
      {editingEnglish ? <BulletinEnglishEditor content={content} title={title} section={activeSection} links={links} update={update} /> : <>
      <section className="web-bulletin-edit-section" hidden={activeSection !== -1}>
      <div className="bulletin-upload-fields"><label>{t("uiBulletinTitle")}<input value={title} maxLength={120} onChange={e => { setModified(true); setTitle(e.target.value); }} /></label>
        <label>{t("uiDate")}<input type="date" value={date} disabled={generating} readOnly={Boolean(bulletin) && !copy} onChange={e => { setModified(true); const day = e.target.value;
          setContent(old => {
            const next = roster?.names.length ? applyPrayerRoster(old, day, roster, date) : cloneBulletinData(old);
            if (day && day.slice(0, 4) !== date.slice(0, 4)) {
              next.sections[4].rows = bulletinStaffForDate(next.sections[4].rows, day, true);
            }
            return next;
          });
          setDate(day); }} /></label>
        <BulletinTimeField label={locale === "ko" ? "예배 시간" : "Worship time"} value={content.time}
          onChange={time => update(next => { next.time = time; })} /></div>
      {responseSong && <label className={editorStyles.responseSong}>{t("bulletinResponseSongTitle")}
        <textarea rows={2} maxLength={10000} disabled={generating} value={responseSong.body} onChange={event => {
          const body = event.target.value;
          update(next => {
            const target = responseSongRow(next);
            if (target?.id === responseSong.id) target.body = body;
          });
        }} />
      </label>}
      <div className={editorStyles.prayer}>
        <span>{t("cuePrayer")} · {prayerName(content, "current") || t("dutyEmpty")}</span>
        {prayerName(content, "next") && <span>{t("bulletinNextPrayer")} · {prayerName(content, "next")}</span>}
        {prayerLink}
      </div>
      {sermons && <BulletinSermonSource ai={manager} content={content} date={date} onChange={value => { setModified(true); setContent(value); }} onBusy={setGenerating} />}
      {content.englishSermon ? <details className="web-bulletin-attachments"><summary>{t("sermonEnglish")}</summary><div className="web-bulletin-extra">
        <label>{t("sermonEnglishTitle")}<input maxLength={200} value={content.englishSermon.title} onChange={e => update(next => { next.englishSermon!.title = e.target.value; })} /></label>
        <label>{t("sermonEnglishText")}<textarea rows={16} maxLength={100000} value={content.englishSermon.text} onChange={e => update(next => { next.englishSermon!.text = e.target.value; })} /></label>
      </div></details> : null}
      </section>
      {content.sections.map((section, si) => <section className="web-bulletin-edit-section" key={section.title} hidden={activeSection !== si}>
        {si === 2 && <SermonPdfImport bulletin date={date} disabled={pending || generating}
          title={content.sections[0].rows.find(row => row.title === "말씀")?.body ?? ""}
          passage={content.sections[0].rows.find(isScriptureRow)?.body ?? ""}
          onApply={(source, selected) => {
            if (source.mode !== "group") return false;
            const changes = discussionRows(source.discussion).filter((_, i) => selected.includes(parts[i]));
            try {
              const rows = mergeDiscussion(section.rows, changes);
              update(next => { next.sections[si].rows = rows; });
              setExpandedRow(rows.find(row => row.title === "묵상하기")?.id ?? null);
              return true;
            } catch { return false; }
          }} />}
        <div className="bulletin-heading"><h3>{sectionLabels[si + 1]} <small>{section.rows.length}{t("uiFields")}</small></h3><label className="web-bulletin-toggle"><input type="checkbox" checked={section.visible} onChange={e => update(next => { next.sections[si].visible = e.target.checked; })} />{t("uiShowBulletin")}</label></div>
        {sync && section.title === "광고" ? <BulletinAnnouncementSync active={activeSection === si} ai={manager} disabled={pending} date={date} onBusy={setGenerating}
          draft={{ rows: section.rows, dates: content.sections[3].rows }} onApply={({ rows, dates }) => {
          update(next => { next.sections[si].rows = rows; next.sections[3].rows = dates; });
        }} /> : null}
        {section.rows.length === 0 ? <p className="web-bulletin-empty">{t("uiEmptyItems")}</p> : null}
        <DndContext id={`bulletin-section-${si}`} sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => {
          if (pending || !over || active.id === over.id) return;
          update(next => {
            const rows = next.sections[si].rows;
            const from = rows.findIndex(row => row.id === active.id);
            const to = rows.findIndex(row => row.id === over.id);
            if (from >= 0 && to >= 0) next.sections[si].rows = arrayMove(rows, from, to);
          });
        }}>
        <SortableContext items={section.rows.map(row => row.id)} strategy={verticalListSortingStrategy}>
        {section.rows.map((row, ri) => {
          const slot = prayerSlot(si, row);
          // Keep partially typed titles such as 기도회 editable. Only existing listings are locked.
          const managed = slot && (originalSlots.has(row.id) || (slot === "next" && !!roster?.names.length && row.person !== ""));
          const duplicate = slot && section.rows.some((other, index) => index !== ri && prayerSlot(si, other) === slot);
          return <BulletinSortableRow key={row.id} id={row.id} index={ri} title={row.title} person={row.person} disabled={pending} open={expandedRow === row.id} onToggle={() => setExpandedRow(expandedRow === row.id ? null : row.id)}>
          <div className="web-bulletin-row-fields">
          <div className="web-bulletin-row-tools"><span>{ri + 1}</span><button type="button" className="prayer-icon-button" title={t("uiUp")} disabled={pending || ri === 0} onClick={() => update(next => { const rows = next.sections[si].rows; [rows[ri - 1], rows[ri]] = [rows[ri], rows[ri - 1]]; })}><ArrowUp size={16} /></button>
            <button type="button" className="prayer-icon-button" title={t("uiDown")} disabled={pending || ri === section.rows.length - 1} onClick={() => update(next => { const rows = next.sections[si].rows; [rows[ri + 1], rows[ri]] = [rows[ri], rows[ri + 1]]; })}><ArrowDown size={16} /></button>
            {(!managed || duplicate) && <button type="button" className="prayer-icon-button" title={t("uiRemoveItem")} onClick={() => { if (confirm(t("uiConfirmItem"))) update(next => { next.sections[si].rows.splice(ri, 1); }); }}><Trash2 size={16} /></button>}</div>
          {managed ? <div className={editorStyles.prayer}>
            <span>{row.title} · {row.person || (slot === "next" && row.body) || t("dutyEmpty")}</span>
            {prayerLink}
          </div> : <div className="bulletin-upload-fields"><label>{si === 4 ? t("uiPosition") : t("uiItemTitle")}<input value={row.title} maxLength={120} onChange={e => update(next => { next.sections[si].rows[ri].title = e.target.value; })} /></label>
            {slot ? prayerLink : <label>{si === 4 ? "이름" : si === 3 ? t("uiLocation") : "담당자"}<input value={row.person} maxLength={120} onChange={e => update(next => { next.sections[si].rows[ri].person = e.target.value; })} /></label>}</div>}
          {section.title === "광고" ? <div className="bulletin-upload-fields">
            <label>{t("bulletinAnnouncementPriority")}<select value={row.announcementPriority ?? "normal"} onChange={e => update(next => { next.sections[si].rows[ri].announcementPriority = e.target.value as "normal" | "important" | "deadline"; })}>
              <option value="normal">{t("bulletinPriorityNormal")}</option><option value="important">{t("bulletinPriorityImportant")}</option><option value="deadline">{t("bulletinPriorityDeadline")}</option>
            </select></label>
            {row.announcementPriority === "deadline" ? <label>{t("bulletinDeadlineDate")}<input type="date" required min="2000-01-01" max="2099-12-31" value={row.deadlineDate ?? ""} onChange={e => update(next => { next.sections[si].rows[ri].deadlineDate = e.target.value; })} /></label> : null}
          </div> : null}
          {si !== 4 && slot !== "next" ? <><label>{si === 0 && isResponseSongRow(row) ? t("bulletinResponseSongTitle") : si === 3 ? t("uiTimeContent") : t("uiContent")}<textarea rows={si === 0 ? 2 : 4} value={row.body} maxLength={10000} onChange={e => update(next => { next.sections[si].rows[ri].body = e.target.value; })} /></label>
            {si === 3 && expandedRow === row.id ? <div className="bulletin-upload-fields">
              <label>{t("sermonScheduleDate")}<input type="date" value={row.schedule?.date ?? ""} onChange={e => update(next => { const item = next.sections[si].rows[ri]; if (!e.target.value) { delete item.schedule; return; } item.schedule = { date: e.target.value, time: item.schedule?.time ?? "", allDay: item.schedule?.allDay ?? false, sourceId: item.schedule?.sourceId ?? "" }; })} /></label>
              <BulletinTimeField label={t("sermonTime")} optional disabled={!row.schedule || row.schedule.allDay}
                value={row.schedule?.time ?? ""} onChange={time => update(next => { next.sections[si].rows[ri].schedule!.time = time; })} />
              <label className="web-bulletin-toggle"><input type="checkbox" disabled={!row.schedule} checked={row.schedule?.allDay ?? false} onChange={e => update(next => { const schedule = next.sections[si].rows[ri].schedule!; schedule.allDay = e.target.checked; if (schedule.allDay) schedule.time = ""; })} />{t("sermonAllDay")}</label>
            </div> : null}
            {si === 2 && row.title === "묵상하기" ? <details className="web-bulletin-attachments">
              <summary>{t("bulletinReflectionNotesEdit")}</summary>
              <div className="web-bulletin-extra">
                <p>{t("bulletinReflectionNotesHint")}</p>
                {reflectionParagraphs(row.body).slice(0, 50).map((paragraph, index) => <label key={`${row.id}-${index}`}>
                  {index + 1}. {t("bulletinReflectionNote")}<small>{paragraph}</small>
                  <textarea rows={4} maxLength={10000} value={row.reflectionNotes?.find(item => item.text === paragraph)?.note ?? ""} onChange={e => update(next => {
                    const target = next.sections[si].rows[ri];
                    const active = new Set(reflectionParagraphs(target.body));
                    target.reflectionNotes = [...(target.reflectionNotes ?? []).filter(item => item.text !== paragraph && active.has(item.text)), { text: paragraph, note: e.target.value }];
                  })} />
                </label>)}
              </div>
            </details> : null}
            {si === 0 ? <label className="web-bulletin-toggle"><input type="checkbox" checked={row.standing} onChange={e => update(next => { next.sections[si].rows[ri].standing = e.target.checked; })} />{t("bulletinStand")}</label> : null}
            <details className="web-bulletin-attachments"><summary>{si === 0 || si === 2 ? t("uiScripture") : t("uiMedia")}</summary><div className="web-bulletin-extra">
              {(si === 0 || si === 2) ? <PrayerBiblePicker label={`${sectionLabels[si + 1]} ${ri + 1}`} disabled={pending} sourceUrl={row.url} onSelect={url => update(next => { next.sections[si].rows[ri].url = url; })} /> : null}
              <label>{t("bulletinCalendarLink")}<input type="url" value={row.url} maxLength={2000} onChange={e => {
                const url = e.target.value;
                update(next => {
                  const item = next.sections[si].rows[ri];
                  if (section.title === "광고") editAnnouncementLink(next, item, url);
                  else item.url = url;
                });
              }} /></label>
              {section.title === "광고" ? <label>{t("bulletinAnnouncementLinkLabel")}<input value={row.linkLabel ?? ""} maxLength={80} placeholder={t("bulletinAnnouncementDetails")} onChange={e => update(next => { next.sections[si].rows[ri].linkLabel = e.target.value; })} /></label> : null}
              {row.poster && <button type="button" className="secondary-button" onClick={() => update(next => {
                const item = next.sections[si].rows[ri];
                if (customPoster(item)) item.image = "";
                delete item.poster;
              })}><X size={16} />{locale === "ko" ? "지정한 포스터 서식 해제" : "Remove poster design"}</button>}
              <label>{t("uiImageUrl")}<input type="url" value={row.image} maxLength={2000} onChange={e => update(next => { next.sections[si].rows[ri].image = e.target.value; })} /></label>
              {manager && <label>{t("uiUpload")}<input type="file" accept="image/jpeg,image/png" onChange={e => {
                const file = e.target.files?.[0]; if (!file) return;
                const form = new FormData(); form.set("image", file);
                startTransition(async () => { const result = await uploadBulletinAsset(form); setSaveError(!result.url); setMessage(result.message);
                  if (result.url) update(next => { const target = next.sections[si].rows.find(item => item.id === row.id); if (target) target.image = result.url!; }); });
              }} /></label>}
              {row.image ? <button type="button" className="secondary-button" onClick={() => update(next => { next.sections[si].rows[ri].image = ""; })}><X size={16} />{t("uiRemoveImage")}</button> : null}
            </div></details></> : null}
          </div>
        </BulletinSortableRow>; })}
        </SortableContext>
        </DndContext>
        <button type="button" className="secondary-button web-bulletin-add" disabled={pending || section.rows.length >= 50} onClick={() => { const row = newBulletinRow(); update(next => { next.sections[si].rows.push(row); }); setExpandedRow(row.id); }}><Plus size={16} />{t("uiAddItem")}</button>
      </section>)}
    </>}
      </TabTransition>
    </fieldset>}
    <div className={editorStyles.saveBar} lang={locale}>
        <button type="button" className={editorStyles.saveDraft} disabled={pending || generating} onClick={() => save(false)}><Save size={17} />{t("sermonSaveDraft")}</button>
        {publishable && <button type="button" className="primary-button" disabled={pending || generating} onClick={() => { if (confirm(t("bulletinEditorPublishConfirm"))) save(true); }}><Send size={17} />{t(saving ? "bulletinEditorSaving" : "bulletinEditorPublish")}</button>}
    </div>
  </section>;
}
