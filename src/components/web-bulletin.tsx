"use client";

import { useState, useTransition } from "react";
import { DndContext, closestCenter, PointerSensor, KeyboardSensor, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { BulletinSortableRow } from "@/components/bulletin-sortable-row";
import { useRouter } from "next/navigation";
import { ArrowUp, ArrowDown, Plus, Trash2, X, Eye, Pencil, Save, Send, ListOrdered, Megaphone, BookOpen, CalendarDays, Users, ExternalLink, Globe, SquarePlay, Camera, Network, HandHeart } from "lucide-react";
import type { PublicLink } from "@/lib/public-links";
import { bulletinLinks, bulletinLinkKind } from "@/lib/bulletin-links";
import { bulletinEnglishSermonUrl, bulletinNextPrayerPerson, bulletinReaderSections, emptyBulletinContent, formatBulletinTime, newBulletinRow, safeBulletinUrl, type BulletinContent } from "@/lib/bulletin-content";
import { mergeAnnouncementCalendar } from "@/lib/bulletin-announcements";
import { type Bulletin } from "@/lib/bulletin";
import { parseBibleLink } from "@/lib/bible-links";
import { PrayerBiblePicker } from "./prayer-bible-picker";
import { BulletinAnnouncementSync } from "./bulletin-announcement-sync";
import { saveWebBulletin, uploadBulletinAsset } from "@/app/bulletin/actions";
import { LanguageToggle, useLanguage } from "./language-provider";
import { BulletinCalendar } from "./bulletin-calendar";
import { BulletinReflection } from "./bulletin-reflection";
import { reflectionParagraphs } from "@/lib/bulletin-reflection";
import { bulletinCalendarRows } from "@/lib/bulletin-calendar";
import { BulletinAnnouncements } from "./bulletin-announcements";
import { mergeAnnouncementPriorities, validAnnouncementDate } from "@/lib/bulletin-announcement-priority";
import { translatedText, translatedBulletinRow } from "@/lib/bulletin-translation";
import { BulletinEnglishEditor } from "./bulletin-english-editor";
import { BulletinSermonSource } from "./bulletin-sermon-source";
import { upcomingSunday } from "@/lib/sermons";
import editorStyles from "./bulletin-editor.module.css";

export function WebBulletinDocument({ title, date, content, links = [], linksError = "", editorialPreview = false }: { title: string; date: string; content: BulletinContent; links?: PublicLink[]; linksError?: string; editorialPreview?: boolean }) {
  const { t, locale } = useLanguage();
  const sections = bulletinReaderSections(content);
  const calendar = content.sections.find(section => section.title === "캘린더" && section.visible);
  if (calendar && !sections.some(section => section.title === "캘린더")) sections.push(calendar);
  const calendarRows = bulletinCalendarRows(content);
  const worship = sections.find(section => section.title === "예배 순서");
  const sermon = worship?.rows.map(row => ({ source: row, text: translatedBulletinRow(row, locale) })).find(row => row.source.title === "말씀")?.text;
  const scripture = worship?.rows.map(row => ({ source: row, text: translatedBulletinRow(row, locale) })).find(row => row.source.title === "성경봉독")?.text;
  const displayTitle = translatedText(title, content.titleEn, locale);
  const englishSermonUrl = content.englishSermon?.text ? `/bulletin/sermon/${date}` : bulletinEnglishSermonUrl(content);
  const nextPrayerPerson = bulletinNextPrayerPerson(content, locale);
  const [selected, setSelected] = useState("");
  const current = selected === "섬기는 사람들" || sections.some(section => section.title === selected) ? selected : sections[0]?.title ?? "섬기는 사람들";
  const orderedLinks = bulletinLinks(links);
  const linkIcons = { linktree: Network, youtube: SquarePlay, instagram: Camera, website: Globe };
  const navigation = [
    { title: "예배 순서", label: t("bulletinWorshipTab"), icon: ListOrdered },
    { title: "광고", label: t("bulletinNewsTab"), icon: Megaphone },
    { title: "말씀노트", label: t("bulletinDiscussionTab"), icon: BookOpen },
    { title: "캘린더", label: t("bulletinCalendarTab"), icon: CalendarDays },
    { title: "섬기는 사람들", label: t("bulletinInfoTab"), icon: Users },
  ];
  return <article className={`web-bulletin${editorialPreview ? " bulletin-editorial-preview" : ""}`} lang={locale}>
    {editorialPreview ? <header className="bulletin-editorial-cover">
      <div className="bulletin-editorial-masthead"><span>NEWAVE</span><span>{t("bulletinSunday")}</span><div className="web-bulletin-language"><LanguageToggle /></div></div>
      <div className="bulletin-editorial-date"><time dateTime={date}>{date.replaceAll("-", ". ")}</time><span>{formatBulletinTime(content.time, locale)}</span></div>
      <p className="bulletin-editorial-kicker">{t("bulletinMessage")}</p>
      <h2>{sermon?.body || displayTitle}</h2>
      <p className="bulletin-editorial-scripture">{scripture?.body}{scripture?.body && sermon?.person ? <span aria-hidden="true"> · </span> : null}{sermon?.person}</p>
      <div className="bulletin-editorial-rule" aria-hidden="true" />
    </header> :
    <header className="web-bulletin-title">
      <div className="web-bulletin-title-top"><p>{t("bulletinCommunity")}</p><div className="web-bulletin-language"><LanguageToggle /></div></div>
      <h2>{displayTitle}</h2>
      <p className="web-bulletin-date"><time dateTime={date}>{date.replaceAll("-", ". ")}</time><span>{formatBulletinTime(content.time, locale)}</span></p>
    </header>
    }
    <nav className="web-bulletin-reader-nav" aria-label={t("bulletinTabs")}>{navigation.filter(item => item.title === "섬기는 사람들" || sections.some(section => section.title === item.title)).map(({ title: sectionTitle, label, icon: Icon }) => <button type="button" key={sectionTitle} aria-label={label} aria-pressed={current === sectionTitle} onClick={() => setSelected(sectionTitle)}><Icon size={18} aria-hidden="true" /><span>{label}</span></button>)}</nav>
    <section className="web-bulletin-section" hidden={current !== "섬기는 사람들"} aria-label={t("bulletinCommunityLinks")}>
      <h3>{t("bulletinCommunityLinks")}</h3>
      {linksError ? <p role="status">{linksError}</p> : orderedLinks.length === 0 ? <p className="meta">{t("bulletinNoLinks")}</p> : <ul className="web-bulletin-links">{orderedLinks.map(source => {
        const english = content.linksEn?.find(item => item.url === source.url);
        const link = { ...source, title: translatedText(source.title, english?.title, locale), description: translatedText(source.description ?? "", english?.description, locale) };
        const Icon = linkIcons[bulletinLinkKind(link.url)];
        return <li key={link.id}><a href={link.url} target="_blank" rel="noopener noreferrer"><Icon className="web-bulletin-link-icon" size={22} aria-hidden="true" /><span><strong>{link.title}</strong>{link.description ? <small>{link.description}</small> : null}</span><ExternalLink size={16} aria-hidden="true" /></a></li>;
      })}</ul>}
    </section>
    {calendar ? <section className="web-bulletin-section" hidden={current !== "캘린더"} aria-label={t("bulletinCalendarTab")}><BulletinCalendar key={date} date={date} rows={calendarRows} /></section> : null}
    {sections.filter(section => section.title !== "캘린더").map(section => <section className={`web-bulletin-section ${section.title === "예배 순서" ? "web-bulletin-worship" : section.title === "섬기는 사람들" ? "web-bulletin-staff" : ""}`} key={section.title} hidden={current !== section.title} aria-label={navigation.find(item => item.title === section.title)?.label}>
      {section.title === "예배 순서" ? <div className="web-bulletin-worship-links">
        {englishSermonUrl ? <a className="web-bulletin-quick-link web-bulletin-english-sermon" href={englishSermonUrl} target="_blank" rel="noopener noreferrer" aria-label={`English Sermon · ${t("bulletinEnglishIntro")}`}>
          <BookOpen size={20} aria-hidden="true" />
          <span><strong lang="en">English Sermon</strong><small lang={locale}>{t("bulletinEnglishShortIntro")}</small></span>
          <ExternalLink size={14} aria-hidden="true" />
        </a> : null}
        <a className="web-bulletin-quick-link" href="https://www.hjservice.org/Auth/Login.aspx" target="_blank" rel="noopener noreferrer" lang={locale}>
          <HandHeart size={20} aria-hidden="true" />
          <span><strong>{t("bulletinOffering")}</strong><small>{t("bulletinOfferingIntro")}</small></span>
          <ExternalLink size={14} aria-hidden="true" />
        </a>
      </div> : null}
      {section.title === "광고" ? <BulletinAnnouncements rows={section.rows} /> : <>
      <h3>{section.title === "말씀노트" ? t("bulletinDiscussion") : section.title === "예배 순서" ? t("bulletinWorshipOrder") : section.title === "섬기는 사람들" ? t("bulletinPeople") : section.title}</h3>
      <div>{section.rows.map((source, rowIndex) => { const row = translatedBulletinRow(source, locale); return <div data-emphasis={editorialPreview && section.title === "예배 순서" && ["말씀", "성경봉독"].includes(source.title) ? "scripture" : undefined} className={`web-bulletin-row ${section.title === "예배 순서" || section.title === "섬기는 사람들" ? "web-bulletin-order" : ""}`} key={row.id}>
        <div className="web-bulletin-row-heading"><h4>{section.title === "예배 순서" ? <span className="web-bulletin-sequence">{String(rowIndex + 1).padStart(2, "0")}</span> : null}{row.title}{row.standing ? <span className="web-bulletin-standing" aria-label={t("bulletinStand")} title={t("bulletinStand")}>*</span> : null}</h4>{row.person ? <span className="web-bulletin-person">{row.person}</span> : null}</div>
        {row.body || safeBulletinUrl(row.url) || safeBulletinUrl(row.image, true) ? <div className="web-bulletin-row-content">{row.body ? section.title === "말씀노트" && source.title === "묵상하기" ? <BulletinReflection key={row.body} text={row.body} notes={row.reflectionNotes} /> : <p>{row.body}</p> : null}
          {safeBulletinUrl(row.url) ? <a href={safeBulletinUrl(row.url)} target="_blank" rel="noopener noreferrer">{row.linkLabel || (parseBibleLink(row.url) ? locale === "en" ? t("bulletinReadBible") : parseBibleLink(row.url)?.label : source.title === "English Sermon" ? t("bulletinEnglish") : t("bulletinAnnouncementDetails"))}<ExternalLink size={14} aria-hidden="true" /></a> : null}
          {safeBulletinUrl(row.image, true) ? <img src={safeBulletinUrl(row.image, true)} alt={row.title} loading="lazy" referrerPolicy="no-referrer" /> : null}</div> : null}
      </div>; })}</div>
      {section.rows.some(row => row.standing) ? <p className="web-bulletin-footnote">{t("bulletinStandNote")}</p> : null}
      {section.title === "예배 순서" && nextPrayerPerson ? <div className="web-bulletin-next-prayer"><span lang={locale}>{t("bulletinNextPrayer")}</span><span>{nextPrayerPerson}</span></div> : null}
      </>}
    </section>)}
  </article>;
}

export function WebBulletinEditor({ bulletin, today, copy = false, onClose, links = [], linksError = "" }: { bulletin: Bulletin | null; today: string; copy?: boolean; onClose: () => void; links?: PublicLink[]; linksError?: string }) {
  const { t, locale } = useLanguage();
  const router = useRouter();
  const [title, setTitle] = useState(bulletin?.draft_title || bulletin?.title || "뉴웨이브 주일 주보");
  const [date, setDate] = useState(copy ? upcomingSunday(today) : bulletin?.event_date || upcomingSunday(today));
  const [content, setContent] = useState<BulletinContent>(() => structuredClone(bulletin?.draft_content || bulletin?.content || emptyBulletinContent()));
  const [preview, setPreview] = useState(false);
  const [editingEnglish, setEditingEnglish] = useState(false);
  const [activeSection, setActiveSection] = useState(-1);
  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [generating, setGenerating] = useState(false);
  const [pending, startTransition] = useTransition();
  const sectionLabels = [t("bulletinEditorBasics"), t("bulletinWorshipTab"), t("bulletinNewsTab"), t("bulletinDiscussionTab"), t("bulletinCalendarTab"), t("bulletinInfoTab")];
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const update = (fn: (next: BulletinContent) => void) => setContent(old => { const next = structuredClone(old); fn(next); return next; });
  const save = (publish: boolean) => startTransition(async () => {
    if (generating) return;
    if (content.sections[1].rows.some(row => row.announcementPriority === "deadline" && !validAnnouncementDate(row.deadlineDate))) { setMessage(t("bulletinDeadlineRequired")); return; }
    const result = await saveWebBulletin({ title, date, content, version: copy ? 0 : bulletin?.version ?? 0, publish });
    setMessage(result.message);
    if (result.ok) { onClose(); router.push(`/bulletin?date=${date}`); router.refresh(); }
  });
  return <section className={editorStyles.editor}>
    <header className={editorStyles.header} lang={locale}><div><h1>{t(copy || !bulletin ? "bulletinEditorNew" : "bulletinEditorTitle")}</h1><time dateTime={date}>{date.replaceAll("-", ". ")}</time></div><div className={editorStyles.tools}>
      <button type="button" aria-label={t(preview ? "edit" : "bulletinEditorPreview")} title={t(preview ? "edit" : "bulletinEditorPreview")} aria-pressed={preview} onClick={() => setPreview(!preview)}>{preview ? <Pencil size={19} /> : <Eye size={19} />}</button>
      <button type="button" aria-label={t("close")} title={t("close")} disabled={pending} onClick={() => { if (confirm(t("bulletinEditorCloseConfirm"))) onClose(); }}><X size={20} /></button></div></header>
    {!preview ? <p className={editorStyles.notice} lang={locale}>{t("bulletinEditorDraftNotice")}</p> : null}
    {message ? <p role="status">{message}</p> : null}
    {preview ? <WebBulletinDocument title={title} date={date} content={content} links={links} linksError={linksError} /> : <fieldset className={`management-form web-bulletin-fields ${editorStyles.fields}`} disabled={pending}>
      <nav className={editorStyles.tabs} aria-label={t("bulletinEditorSections")} lang={locale}>
        {sectionLabels.map((name, index) => <button type="button" key={index} aria-pressed={activeSection === index - 1} onClick={event => { setActiveSection(index - 1); event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" }); }}><span>{name}</span>{index > 0 ? <small>{content.sections[index - 1].rows.length}</small> : null}</button>)}
      </nav>
      <div className={editorStyles.sectionHeader}><h2>{sectionLabels[activeSection + 1]}</h2><div className={editorStyles.languages} role="group" aria-label={t("bulletinEditLanguage")}>
        <button type="button" aria-pressed={!editingEnglish} onClick={() => setEditingEnglish(false)}>한글</button><span aria-hidden="true">/</span>
        <button type="button" aria-pressed={editingEnglish} onClick={() => setEditingEnglish(true)}>English</button>
      </div></div>
      {editingEnglish ? <BulletinEnglishEditor content={content} title={title} section={activeSection} links={links} update={update} /> : <>
      <section className="web-bulletin-edit-section" hidden={activeSection !== -1}>
      <div className="bulletin-upload-fields"><label>주보 제목<input value={title} maxLength={120} onChange={e => setTitle(e.target.value)} /></label>
        <label>날짜<input type="date" value={date} disabled={generating} readOnly={Boolean(bulletin) && !copy} onChange={e => setDate(e.target.value)} /></label>
        <label>예배 시간<input type="time" value={content.time} onChange={e => update(next => { next.time = e.target.value; })} /></label></div>
      <BulletinSermonSource content={content} date={date} onChange={setContent} onBusy={setGenerating} />
      {content.englishSermon ? <details className="web-bulletin-attachments"><summary>{t("sermonEnglish")}</summary><div className="web-bulletin-extra">
        <label>{t("sermonEnglishTitle")}<input maxLength={200} value={content.englishSermon.title} onChange={e => update(next => { next.englishSermon!.title = e.target.value; })} /></label>
        <label>{t("sermonEnglishText")}<textarea rows={16} maxLength={100000} value={content.englishSermon.text} onChange={e => update(next => { next.englishSermon!.text = e.target.value; })} /></label>
      </div></details> : null}
      </section>
      {content.sections.map((section, si) => <section className="web-bulletin-edit-section" key={section.title} hidden={activeSection !== si}>
        <div className="bulletin-heading"><h3>{section.title} <small>{section.rows.length}개 항목</small></h3><label className="web-bulletin-toggle"><input type="checkbox" checked={section.visible} onChange={e => update(next => { next.sections[si].visible = e.target.checked; })} />주보에 표시</label></div>
        {section.title === "광고" ? <BulletinAnnouncementSync disabled={pending} date={date} onBusy={setGenerating} onApply={(rows, dates) => {
          let calendar;
          try { calendar = mergeAnnouncementCalendar(content.sections[3].rows, dates); }
          catch { return false; }
          update(next => { next.sections[si].rows = mergeAnnouncementPriorities(next.sections[si].rows, rows); next.sections[3].rows = calendar; });
          return true;
        }} /> : null}
        {section.rows.length === 0 ? <p className="web-bulletin-empty">등록된 항목이 없습니다.</p> : null}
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
        {section.rows.map((row, ri) => <BulletinSortableRow key={row.id} id={row.id} index={ri} title={row.title} person={row.person} disabled={pending} open={expandedRow === row.id} onToggle={() => setExpandedRow(expandedRow === row.id ? null : row.id)}>
          <div className="web-bulletin-row-fields">
          <div className="web-bulletin-row-tools"><span>{ri + 1}</span><button type="button" className="prayer-icon-button" title="위로" disabled={pending || ri === 0} onClick={() => update(next => { const rows = next.sections[si].rows; [rows[ri - 1], rows[ri]] = [rows[ri], rows[ri - 1]]; })}><ArrowUp size={16} /></button>
            <button type="button" className="prayer-icon-button" title="아래로" disabled={pending || ri === section.rows.length - 1} onClick={() => update(next => { const rows = next.sections[si].rows; [rows[ri + 1], rows[ri]] = [rows[ri], rows[ri + 1]]; })}><ArrowDown size={16} /></button>
            <button type="button" className="prayer-icon-button" title="항목 삭제" onClick={() => { if (confirm("이 항목을 삭제할까요?")) update(next => { next.sections[si].rows.splice(ri, 1); }); }}><Trash2 size={16} /></button></div>
          <div className="bulletin-upload-fields"><label>{si === 4 ? "직책" : "항목 / 제목"}<input value={row.title} maxLength={120} onChange={e => update(next => { next.sections[si].rows[ri].title = e.target.value; })} /></label>
            <label>{si === 4 ? "이름" : si === 3 ? "장소" : "담당자"}<input value={row.person} maxLength={120} onChange={e => update(next => { next.sections[si].rows[ri].person = e.target.value; })} /></label></div>
          {section.title === "광고" ? <div className="bulletin-upload-fields">
            <label>{t("bulletinAnnouncementPriority")}<select value={row.announcementPriority ?? "normal"} onChange={e => update(next => { next.sections[si].rows[ri].announcementPriority = e.target.value as "normal" | "important" | "deadline"; })}>
              <option value="normal">{t("bulletinPriorityNormal")}</option><option value="important">{t("bulletinPriorityImportant")}</option><option value="deadline">{t("bulletinPriorityDeadline")}</option>
            </select></label>
            {row.announcementPriority === "deadline" ? <label>{t("bulletinDeadlineDate")}<input type="date" required min="2000-01-01" max="2099-12-31" value={row.deadlineDate ?? ""} onChange={e => update(next => { next.sections[si].rows[ri].deadlineDate = e.target.value; })} /></label> : null}
          </div> : null}
          {si !== 4 ? <><label>{si === 3 ? "날짜 · 시간 / 내용" : "내용"}<textarea rows={si === 0 ? 2 : 4} value={row.body} maxLength={10000} onChange={e => update(next => { next.sections[si].rows[ri].body = e.target.value; })} /></label>
            {si === 3 ? <div className="bulletin-upload-fields">
              <label>{t("sermonScheduleDate")}<input type="date" value={row.schedule?.date ?? ""} onChange={e => update(next => { const item = next.sections[si].rows[ri]; if (!e.target.value) { delete item.schedule; return; } item.schedule = { date: e.target.value, time: item.schedule?.time ?? "", allDay: item.schedule?.allDay ?? false, sourceId: item.schedule?.sourceId ?? "" }; })} /></label>
              <label>{t("sermonTime")}<input type="time" disabled={!row.schedule || row.schedule.allDay} value={row.schedule?.time ?? ""} onChange={e => update(next => { next.sections[si].rows[ri].schedule!.time = e.target.value; })} /></label>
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
            <details className="web-bulletin-attachments"><summary>{si === 0 || si === 2 ? "성경 말씀 · 링크 · 이미지" : "링크 · 이미지"}</summary><div className="web-bulletin-extra">
              {(si === 0 || si === 2) ? <PrayerBiblePicker label={`${section.title} ${ri + 1}`} disabled={pending} sourceUrl={row.url} onSelect={url => update(next => { next.sections[si].rows[ri].url = url; })} /> : null}
              <label>관련 링크<input type="url" value={row.url} maxLength={2000} onChange={e => update(next => { next.sections[si].rows[ri].url = e.target.value; })} /></label>
              {section.title === "광고" ? <label>{t("bulletinAnnouncementLinkLabel")}<input value={row.linkLabel ?? ""} maxLength={80} placeholder={t("bulletinAnnouncementDetails")} onChange={e => update(next => { next.sections[si].rows[ri].linkLabel = e.target.value; })} /></label> : null}
              <label>이미지 주소 (HTTPS)<input type="url" value={row.image} maxLength={2000} onChange={e => update(next => { next.sections[si].rows[ri].image = e.target.value; })} /></label>
              <label>이미지 업로드 · JPEG / PNG · 3MB<input type="file" accept="image/jpeg,image/png" onChange={e => {
                const file = e.target.files?.[0]; if (!file) return;
                const form = new FormData(); form.set("image", file);
                startTransition(async () => { const result = await uploadBulletinAsset(form); setMessage(result.message);
                  if (result.url) update(next => { const target = next.sections[si].rows.find(item => item.id === row.id); if (target) target.image = result.url!; }); });
              }} /></label>
              {row.image ? <button type="button" className="secondary-button" onClick={() => update(next => { next.sections[si].rows[ri].image = ""; })}><X size={16} />이미지 제거</button> : null}
            </div></details></> : null}
          </div>
        </BulletinSortableRow>)}
        </SortableContext>
        </DndContext>
        <button type="button" className="secondary-button web-bulletin-add" disabled={pending || section.rows.length >= 50} onClick={() => { const row = newBulletinRow(); update(next => { next.sections[si].rows.push(row); }); setExpandedRow(row.id); }}><Plus size={16} />항목 추가</button>
      </section>)}
    </>}
    </fieldset>}
    <div className={editorStyles.saveBar} lang={locale}><button type="button" className={editorStyles.saveDraft} disabled={pending || generating} onClick={() => save(false)}><Save size={17} />{t("sermonSaveDraft")}</button>
      <button type="button" className="primary-button" disabled={pending || generating} onClick={() => { if (confirm(t("bulletinEditorPublishConfirm"))) save(true); }}><Send size={17} />{t(pending ? "bulletinEditorSaving" : "bulletinEditorPublish")}</button></div>
  </section>;
}
