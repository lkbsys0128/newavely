"use client";

import { authoredLanguage } from "@/lib/content-language";
import { actionNotice } from "@/lib/interface-messages";

import { MediaImage } from "./media-image";
import { MemberNames } from "@/components/member-name";
import { TitleHelp } from "@/components/page-help-button";
import { BulletinNotes } from "./member-space/notes";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { bulletinApplications, bulletinSongs, hasBulletinSongs } from "@/lib/bulletin-week";
import { BulletinSongList } from "./bulletin-song-list";
import weekStyles from "./bulletin-week.module.css";
import { bulletinTabFromHash, bulletinTabHash } from "@/lib/bulletin-tabs";
import { ChevronLeft, ChevronRight, ChevronDown, ListOrdered, Megaphone, BookOpen, CalendarCheck, CalendarDays, Users, ExternalLink, Globe, SquarePlay, Camera, Network, HandHeart } from "lucide-react";
import type { PublicLink } from "@/lib/public-links";
import { bulletinLinks, bulletinLinkKind } from "@/lib/bulletin-links";
import { linkedSongs, type PraiseTrack } from "@/lib/praise-playlist";
import { isResponseSongRow, isPrayerRow, isScriptureRow, isWorshipPraiseRow, bulletinEnglishSermonUrl, bulletinNextPrayerPerson, bulletinReaderSections, formatBulletinTime, safeBulletinUrl, type BulletinContent } from "@/lib/bulletin-content";
import { parseBibleLink } from "@/lib/bible-links";
import { LanguageToggle, useLanguage } from "./language-provider";
import { BulletinCalendar } from "./bulletin-calendar";
import { BulletinReflection } from "./bulletin-reflection";
import { bulletinCalendarRows } from "@/lib/bulletin-calendar";
import { BulletinAnnouncements } from "./bulletin-announcements";
import { translatedText, translatedBulletinRow } from "@/lib/bulletin-translation";
import { EditionDate } from "./weekly-edition";
import art from "./bulletin-art.module.css";
import book from "./bulletin-booklet.module.css";
import { WaveLine } from "./wave-line";
import { TabTransition } from "./tab-transition";

export function WebBulletinDocument({ praiseTracks, initialPanelOnly = false, deferInactive = false, publishedEnglishSermon = false, sermonPreview = false, canEditPrayer, viewer, today, mainTitle = false, shareAction, sharePublished = false, management, title, date, content, links = [], linksError = "", editorialPreview = false }: { praiseTracks?: PraiseTrack[]; initialPanelOnly?: boolean; deferInactive?: boolean; publishedEnglishSermon?: boolean; sermonPreview?: boolean; canEditPrayer?: boolean; mainTitle?: boolean; shareAction?: React.ReactNode; sharePublished?: boolean; management?: React.ReactNode; viewer?: import("@/lib/member-space").Viewer; today?: string; title: string; date: string; content: BulletinContent; links?: PublicLink[]; linksError?: string; editorialPreview?: boolean }) {
  const Title = mainTitle ? "h1" : "h2";
  const { t, locale } = useLanguage();
  const sections = bulletinReaderSections(content);
  if (viewer && !sections.some(section => section.title === "말씀노트") &&
    content.sections.some(section => section.visible && section.title === "말씀노트")) {
    sections.push({title:"말씀노트",visible:true,rows:[]});
  }
  const calendar = content.sections.find(section => section.title === "캘린더" && section.visible);
  if (calendar && !sections.some(section => section.title === "캘린더")) sections.push(calendar);
  const coverRows = editorialPreview || viewer ? sections.find(section => section.title === "예배 순서")?.rows : undefined;
  const sermonRow = coverRows?.find(row => row.title === "말씀");
  const scriptureRow = coverRows?.find(isScriptureRow);
  const sermon = sermonRow && translatedBulletinRow(sermonRow, locale);
  const scripture = scriptureRow && translatedBulletinRow(scriptureRow, locale);
  const displayTitle = translatedText(title, content.titleEn, locale);
  const previewSermon = sermonPreview && !!content.englishSermon?.text;
  const englishSermonUrl = publishedEnglishSermon || content.englishSermon?.text
    ? `/bulletin/sermon/${date}${previewSermon ? "?preview=1" : ""}` : bulletinEnglishSermonUrl(content);
  const nextPrayerPerson = bulletinNextPrayerPerson(content, locale);
  // BulletinPage sets sharePublished only on the current, public edition.
  // Draft, historical and editorial readers never publish searches or open private applications.
  const publishedWeek = mainTitle && sharePublished && !editorialPreview;
  const article = useRef<HTMLElement>(null);
  const [fragment, setFragment] = useState("");
  const selected = bulletinTabFromHash(fragment);
  const hasSongs = sections.some(section => section.title === "예배 순서" && section.rows.some(hasBulletinSongs));
  useEffect(() => {
    function follow() {
      const hash = location.hash;
      setFragment(!publishedWeek && (hash === "#songs" || hash === "#apply") ? "" : hash);
    }
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [publishedWeek]);
  function selectTab(title: string) {
    setFragment(bulletinTabHash(title, "") ?? "");
    if (!mainTitle || editorialPreview) return;
    const fragment = bulletinTabHash(title, location.hash);
    if (fragment && fragment !== location.hash) history.replaceState(null, "", fragment);
  }
  const firstPanel = sections[0]?.title ?? "섬기는 사람들";
  const current = selected === "섬기는 사람들" || sections.some(section => section.title === selected) ? selected : firstPanel;
  const [opened, setOpened] = useState(() => [firstPanel]);
  // Mount costly panels on first visit, then keep their month, filters and scroll state.
  const shouldDefer = (panel: string) => initialPanelOnly || (deferInactive && (panel === "광고" || panel === "캘린더"));
  if (shouldDefer(current) && !opened.includes(current)) {
    setOpened([...opened, current]);
  }
  const mount = (panel: string) => !shouldDefer(panel) || current === panel || opened.includes(panel);
  const applications = mount("말씀노트")
    ? sections.find(section => section.title === "말씀노트")?.rows
      .map(row => ({ row, questions: bulletinApplications(row) }))
      .filter(item => item.questions.length) ?? [] : [];
  const prompts = applications.flatMap(item => item.questions);
  const allowApplyLink = publishedWeek && typeof viewer === "object" && prompts.length > 0;
  useEffect(() => {
    if (!publishedWeek) return;
    const songs = fragment === "#songs" && current === "예배 순서" && hasSongs;
    const readOnly = fragment === "#apply" && current === "말씀노트" && !allowApplyLink;
    if (!songs && !readOnly) return;
    const target = readOnly
      ? article.current?.querySelector<HTMLElement>("[data-week-question]")
      : article.current?.querySelector<HTMLElement>("details[data-week-songs]")
        ?? article.current?.querySelector<HTMLElement>("[data-week-songs]");
    if (!target) return;
    if (target instanceof HTMLDetailsElement) target.open = true;
    const frame = requestAnimationFrame(() => {
      (target.querySelector("summary") ?? target).focus({ preventScroll: true });
      target.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [allowApplyLink, current, date, fragment, hasSongs, publishedWeek]);
  const unavailable = fragment === "#songs" && !hasSongs ? t("bulletinWeekNoSongs")
    : fragment === "#apply" && !prompts.length ? t("bulletinWeekNoQuestions")
    : fragment === "#apply" && !viewer ? t("bulletinWeekNoNotes") : "";
  const orderedLinks = mount("섬기는 사람들") ? bulletinLinks(links) : [];
  const linkIcons = { linktree: Network, youtube: SquarePlay, instagram: Camera, website: Globe };
  const tabs = useRef<HTMLElement>(null);
  const tabHelpId = useId();
  const navigation = [
    { title: "예배 순서", label: t("bulletinWorshipTab"), icon: ListOrdered },
    { title: "광고", label: t("bulletinNewsTab"), icon: Megaphone },
    { title: "말씀노트", label: t("bulletinDiscussionTab"), icon: BookOpen },
    { title: "캘린더", label: t("bulletinCalendarTab"), icon: CalendarDays },
    { title: "섬기는 사람들", label: t("bulletinInfoTab"), icon: Users },
  ].filter(item => item.title === "섬기는 사람들" || sections.some(section => section.title === item.title));
  const page = navigation.findIndex(item => item.title === current);
  function navigateTabs(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const next = event.key === "ArrowLeft" ? Math.max(0, index - 1)
      : event.key === "ArrowRight" ? Math.min(navigation.length - 1, index + 1)
      : event.key === "Home" ? 0 : event.key === "End" ? navigation.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    if (next === index) return;
    selectTab(navigation[next].title);
    const tab = tabs.current?.querySelectorAll<HTMLButtonElement>("button")[next];
    tab?.focus({ preventScroll: true });
    tab?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  function turn(index: number) {
    selectTab(navigation[index].title);
    const tab = tabs.current?.querySelectorAll("button")[index];
    tab?.focus({ preventScroll: true });
    tab?.scrollIntoView({ block: "start", inline: "nearest" });
  }
  return <article ref={article} className={`web-bulletin ${editorialPreview ? "bulletin-editorial-preview" : book.booklet}`} lang={locale}>
    {editorialPreview ? <header className="bulletin-editorial-cover">
      <div className="bulletin-editorial-masthead"><span>NEWAVE</span><span>{t("bulletinSunday")}</span><div className="web-bulletin-language"><LanguageToggle /></div></div>
      <div className="bulletin-editorial-date"><time dateTime={date}>{date.replaceAll("-", ". ")}</time><span>{formatBulletinTime(content.time, locale)}</span></div>
      <p className="bulletin-editorial-kicker">{t("bulletinMessage")}</p>
      <h2 lang={authoredLanguage(sermon?.body || displayTitle)}>{sermon?.body || displayTitle}</h2>
      <p className="bulletin-editorial-scripture"><span lang={authoredLanguage(scripture?.body)}>{scripture?.body}</span>{scripture?.body && sermon?.person ? <span aria-hidden="true"> · </span> : null}<span lang={authoredLanguage(sermon?.person)}>{sermon?.person}</span></p>
      <div className="bulletin-editorial-rule" aria-hidden="true" />
    </header> :
    <header className="web-bulletin-masthead">
      <div className="web-bulletin-title">
        <div className={`${book.cover} ${art.cover}`} data-month={date.slice(5, 7)}>
          <div className={book.imprint} lang="en"><WaveLine />The Weekly Wave</div>
          <div className="reader-title-bar">
            <Title><span lang={authoredLanguage(displayTitle)}>{displayTitle}</span>{mainTitle && <TitleHelp />}</Title>
            <div className="web-bulletin-tools"><LanguageToggle />{shareAction}</div>
          </div>
          <p className="web-bulletin-date"><EditionDate date={date} inline /><span>{formatBulletinTime(content.time, locale)}</span></p>
        </div>
        {management}
      </div>
    </header>
    }
    <span id={tabHelpId} hidden>{t("bulletinSectionKeyboardHint")}</span>
    <nav ref={tabs} className="web-bulletin-reader-nav" data-section-tabs={editorialPreview ? undefined : ""} aria-label={t("bulletinTabs")} aria-describedby={tabHelpId}>{navigation.map(({ title: sectionTitle, label, icon: Icon }, index) => <button type="button" key={sectionTitle} aria-label={label} aria-describedby={tabHelpId} aria-pressed={current === sectionTitle} onKeyDown={event => navigateTabs(event, index)} onClick={() => selectTab(sectionTitle)}><Icon size={18} aria-hidden="true" /><span>{label}</span></button>)}</nav>
    {publishedWeek && unavailable && <p className="meta" role="status">{unavailable}</p>}
    <TabTransition active={current} ids={navigation.map(item => item.title)} onChange={selectTab}>
    {mount("섬기는 사람들") && <section className="web-bulletin-section" hidden={current !== "섬기는 사람들"} aria-label={t("bulletinCommunityLinks")}>
      <h3>{t("bulletinCommunityLinks")}</h3>
      {linksError ? <p role="status">{actionNotice(linksError, t)}</p> : orderedLinks.length === 0 ? <p className="meta">{t("bulletinNoLinks")}</p> : <ul className="web-bulletin-links">{orderedLinks.map(source => {
        const english = content.linksEn?.find(item => item.url === source.url);
        const link = { ...source, title: translatedText(source.title, english?.title, locale), description: translatedText(source.description ?? "", english?.description, locale) };
        const Icon = linkIcons[bulletinLinkKind(link.url)];
        return <li key={link.id}><a href={link.url} target="_blank" rel="noopener noreferrer"><Icon className="web-bulletin-link-icon" size={22} aria-hidden="true" /><span><strong lang={authoredLanguage(link.title)}>{link.title}</strong>{link.description ? <small lang={authoredLanguage(link.description)}>{link.description}</small> : null}</span><ExternalLink size={16} aria-hidden="true" /></a></li>;
      })}</ul>}
    </section>}
    {calendar ? <section className="web-bulletin-section" hidden={current !== "캘린더"} aria-label={t("bulletinCalendarTab")}>{mount("캘린더") && <BulletinCalendar key={date} date={date} rows={bulletinCalendarRows(content, date)} sharePublished={sharePublished && !editorialPreview} />}</section> : null}
    {sections.filter(section => section.title !== "캘린더" && mount(section.title)).map(section => <section className={`web-bulletin-section ${section.title === "예배 순서" ? "web-bulletin-worship" : section.title === "섬기는 사람들" ? "web-bulletin-staff" : ""}`} key={section.title} hidden={current !== section.title} aria-label={navigation.find(item => item.title === section.title)?.label}>
      {section.title === "예배 순서" && today === date && typeof viewer === "object" && !editorialPreview && (
        <Link className="mx-meeting-link" href="/community?kind=worship">
          <CalendarCheck size={18} aria-hidden />{t("mxCheckWorship")}
        </Link>
      )}
      {section.title === "예배 순서" ? <div className="web-bulletin-worship-links">
        {englishSermonUrl ? <a className="web-bulletin-quick-link web-bulletin-english-sermon" href={englishSermonUrl} target="_blank" rel="noopener noreferrer" aria-label={`English Sermon · ${t(previewSermon ? "uiSermonDraftPreview" : "bulletinEnglishIntro")}`}>
          <BookOpen size={20} aria-hidden="true" />
          <span><strong lang="en">English Sermon</strong><small lang={locale}>{t(previewSermon ? "uiSermonDraftPreview" : "bulletinEnglishShortIntro")}</small></span>
          <ExternalLink size={14} aria-hidden="true" />
        </a> : null}
        <a className="web-bulletin-quick-link" href="https://www.hjservice.org/Auth/Login.aspx" target="_blank" rel="noopener noreferrer" lang={locale}>
          <HandHeart size={20} aria-hidden="true" />
          <span><strong>{t("bulletinOffering")}</strong><small>{t("bulletinOfferingIntro")}</small></span>
          <ExternalLink size={14} aria-hidden="true" />
        </a>
      </div> : null}
      {section.title === "광고" ? mount("광고") && <BulletinAnnouncements key={date} memberProfiles={!!viewer && typeof viewer === "object"} followLinks={mainTitle && !editorialPreview} active={current === "광고"} rows={section.rows} date={date} sharePublished={sharePublished && !editorialPreview} /> : <>
      <h3>{section.title === "말씀노트" ? t("bulletinDiscussion") : section.title === "예배 순서" ? t("bulletinWorshipOrder") : section.title === "섬기는 사람들" ? t("bulletinPeople") : section.title}</h3>
      <div>{section.rows.map((source, rowIndex) => {
        const row = translatedBulletinRow(source, locale);
        const worshipRow = section.title === "예배 순서";
        const isScripture = worshipRow && isScriptureRow(source);
        const isSermon = worshipRow && source.title === "말씀";
        const inlineScripture = isScripture && !editorialPreview;
        const url = safeBulletinUrl(row.url);
        const image = safeBulletinUrl(row.image, true);
        const bibleLink = url ? parseBibleLink(url) : null;
        const linkLabel = row.linkLabel || (inlineScripture || (bibleLink && locale === "en")
          ? t("bulletinReadBible")
          : bibleLink?.label ?? t(source.title === "English Sermon" ? "bulletinEnglish" : "bulletinAnnouncementDetails"));
        const questions = viewer ? applications.find(item => item.row === source)?.questions : undefined;
        const tracks = publishedWeek && worshipRow ? linkedSongs(bulletinSongs(source), praiseTracks, isResponseSongRow(source)) : [];
        const prompt = publishedWeek && applications[0]?.row === source;
        const body = tracks.length ? <BulletinSongList row={row} songs={tracks} />
          : !row.body ? null : section.title === "말씀노트" && source.title === "묵상하기"
          ? <BulletinReflection key={row.body} text={row.body} notes={row.reflectionNotes} />
          : questions?.length && (locale !== "en" || row.body === source.body || questions[0].en)
          ? <ol className="mx-prompts">{questions.map(item => {
              const index = prompts.indexOf(item);
              return <li className="mx-prompt" key={index}>
                <b>Q{index + 1}</b><span lang={authoredLanguage(locale === "en" && item.en || item.question)}>{locale === "en" && item.en || item.question}</span>
              </li>;
            })}</ol>
          : <p lang={authoredLanguage(row.body)} className={isSermon && !editorialPreview ? "web-bulletin-sermon-title" : undefined}>{row.body}</p>;
        const link = url && tracks.length !== 1 ? <a href={url} target="_blank" rel="noopener noreferrer">{linkLabel}<ExternalLink size={14} aria-hidden="true" /></a> : null;
        const rowTitle = <>
          {worshipRow ? <span className="web-bulletin-sequence">{String(rowIndex + 1).padStart(2, "0")}</span> : null}
          <span lang={questions?.length ? undefined : authoredLanguage(row.title)}>{questions?.length ? t("mxApplyTab") : row.title}</span>
          {row.standing ? <span className="web-bulletin-standing" role="img" aria-label={t("bulletinStand")} title={t("bulletinStand")}>*</span> : null}
        </>;
        const prayerRow = worshipRow && isPrayerRow(source);
        const personLabel = row.person || (prayerRow && canEditPrayer ? t("dutyEmpty") : "");
        const person = personLabel ? <span className="web-bulletin-person" lang={authoredLanguage(personLabel)}>
          {!prayerRow && typeof viewer === "object"
            ? <MemberNames names={personLabel} inline={worshipRow && isWorshipPraiseRow(source) && !!row.body.trim()} />
            : personLabel}
        </span> : null;
        const contentBlock = body || link || image ? <div className="web-bulletin-row-content">
          {prompt && <p className={weekStyles.prompt}>{t("bulletinWeekPrompt")}</p>}
          {inlineScripture && (body || link) ? <div className="web-bulletin-scripture">{body}{link}</div> : <>{body}{link}</>}
          {image ? <MediaImage src={image} alt={row.title} /> : null}
        </div> : null;
        if (worshipRow && isWorshipPraiseRow(source) && row.body.trim()) {
          return <details className={`web-bulletin-row web-bulletin-order web-bulletin-praise ${weekStyles.target}`}
            data-week-songs={tracks.length > 0 || undefined} key={`${date}-${row.id}`}>
            <summary>
              <h4><span className="web-bulletin-praise-title">{rowTitle}<ChevronDown size={18} aria-hidden /></span>{person}</h4>
            </summary>
            {contentBlock}
            {publishedWeek && typeof viewer === "object" && <Link className={weekStyles.playlist} prefetch={false} href={"/praise?date=" + date}>
              {t("praiseTitle")} <ChevronRight size={16} aria-hidden />
            </Link>}
          </details>;
        }
        return <div data-week-songs={tracks.length > 0 || undefined} data-week-question={prompt || undefined}
          tabIndex={tracks.length || prompt ? -1 : undefined}
          data-emphasis={editorialPreview && (isScripture || isSermon) ? "scripture" : undefined} className={`web-bulletin-row ${worshipRow || section.title === "섬기는 사람들" ? "web-bulletin-order" : ""} ${tracks.length || prompt ? weekStyles.target : ""}`} key={row.id}>
          <div className="web-bulletin-row-heading"><h4>{rowTitle}</h4>{person}</div>
          {contentBlock}
        </div>;
      })}</div>
      {section.rows.some(row => row.standing) ? <p className="web-bulletin-footnote">{t("bulletinStandNote")}</p> : null}
      {section.title === "예배 순서" && nextPrayerPerson ? <div className="web-bulletin-next-prayer"><span lang={locale}>{t("bulletinNextPrayer")}</span><span lang={authoredLanguage(nextPrayerPerson)}>{nextPrayerPerson}</span></div> : null}
      </>}
    </section>)}
    </TabTransition>
    {viewer && mount("말씀노트") && sections.some(section => section.title === "말씀노트") && (
      <BulletinNotes key={date} viewer={viewer} date={date} active={current === "말씀노트"}
        allowApplyLink={allowApplyLink} questions={prompts} sermon={sermon?.body} />
    )}
    {!editorialPreview && navigation.length > 1 && <nav className={book.folio}
      aria-label={locale === "ko" ? "주보 페이지 이동" : "Bulletin pages"}>
      {page > 0 && <button type="button" aria-label={(locale === "ko" ? "이전 페이지 · " : "Previous page · ") + navigation[page - 1].label}
        onClick={() => turn(page - 1)}><ChevronLeft size={16} aria-hidden />{navigation[page - 1].label}</button>}
      <span>{String(page + 1).padStart(2, "0")} / {String(navigation.length).padStart(2, "0")}</span>
      {page < navigation.length - 1 && <button type="button" aria-label={(locale === "ko" ? "다음 페이지 · " : "Next page · ") + navigation[page + 1].label}
        onClick={() => turn(page + 1)}>{navigation[page + 1].label}<ChevronRight size={16} aria-hidden /></button>}
    </nav>}
  </article>;
}
