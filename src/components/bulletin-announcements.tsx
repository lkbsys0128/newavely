"use client";

import { authoredLanguage } from "@/lib/content-language";
import { MemberNames } from "@/components/member-name";
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight, Clock3, ExternalLink, Pin, X, ZoomIn, ZoomOut } from "lucide-react";
import { PageShare } from "@/components/prayer-share";
import { useLanguage } from "./language-provider";
import { safeBulletinUrl, type BulletinRow } from "@/lib/bulletin-content";
import { announcementStatus, groupAnnouncements, validAnnouncementDate } from "@/lib/bulletin-announcement-priority";
import { pacificCalendarToday } from "@/lib/bulletin-calendar";
import { validPlan, customPoster } from "@/lib/poster-plan";
import { announcementHash, linkedAnnouncement } from "@/lib/bulletin-tabs";
import { FadeImage } from "@/components/fade-image";
import { CardPreview, MediaImage } from "./media-image";
import media from "./media-image.module.css";
import { bulletinCard, bulletinPrint } from "@/lib/bulletin-poster";
import styles from "./bulletin-announcements.module.css";

type View = "posters" | "list";
const defaultView: View = "posters";
const viewKey = "newavely:bulletin:news-view";
function subscribeView(notify: () => void) {
  window.addEventListener(viewKey, notify);
  return () => window.removeEventListener(viewKey, notify);
}
function savedView(): View {
  try {
    if (sessionStorage.getItem(viewKey) === "list") return "list";
  } catch { /* Browser storage may be blocked. */ }
  return defaultView;
}

type Card = ReturnType<typeof bulletinCard>;

function posterSource(row: BulletinRow, day: string) {
  const plan = validPlan(row.poster) && row.poster.day === day &&
    (!row.poster.background || customPoster(row)) ? row.poster : undefined;
  const image = !customPoster(row) && safeBulletinUrl(row.image, true);
  return { plan, image };
}

function Artwork({ card, day, previewId }: { card: Card; day: string; previewId?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const { art: { title, body }, subject, row } = card;
  const { plan, image } = posterSource(row, day);
  useEffect(() => {
    const node = canvas.current;
    if (!node || failed || image) return;
    let stale = false;
    async function draw(target: HTMLCanvasElement) {
      try {
        const { paintBulletin } = await import("./bulletin-poster");
        if (stale) return;
        const ok = await paintBulletin(target, subject, title, body, day, plan);
        if (!stale) { setReady(ok); setFailed(!ok); }
      } catch { if (!stale) setFailed(true); }
    }
    if (previewId || !("IntersectionObserver" in window)) {
      void draw(node);
      return () => { stale = true; };
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { observer.disconnect(); void draw(node); }
    }, { rootMargin: "160px" });
    observer.observe(node);
    return () => { stale = true; observer.disconnect(); };
  }, [subject, title, body, day, image, failed, plan, previewId]);
  if (image) return <MediaImage src={image} alt={row.title} className={styles.upload}
    eager={!!previewId} previewId={previewId} />;
  return <span className={styles.art + " " + media.surface} aria-hidden="true"
    data-media={failed ? "failed" : ready ? "ready" : "pending"}>
    {failed ? <span>{title}</span> : <>
      {previewId && <CardPreview buttonId={previewId} />}
      <canvas className={media.reveal} width={previewId ? 1920 : 1088} height={previewId ? 1080 : 612} ref={canvas} />
    </>}
  </span>;
}

function onBackdrop(event: React.MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  // The dialog itself also receives clicks on the margins beside the text.
  const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
  return event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom;
}

// The frame pans horizontally, but the dialog scrolls vertically below its sticky toolbar.
function preservePosterFocus(frame: HTMLDivElement, dialog: HTMLDialogElement) {
  const image = frame.querySelector("img");
  function measure() {
    const width = frame.scrollWidth, height = frame.clientHeight;
    const viewport = dialog.clientHeight - frame.offsetTop;
    // Uploaded photos use object-fit: contain. The padding changes when rotating.
    const ratio = image?.naturalHeight ? image.naturalWidth / image.naturalHeight : width / height;
    return {
      width, height, viewport, client: frame.clientWidth, overflow: Math.max(0, height - viewport),
      photoWidth: Math.min(width, height * ratio), photoHeight: Math.min(height, width / ratio),
    };
  }
  let size = measure();
  let left = frame.scrollLeft, top = dialog.scrollTop;
  const horizontalFocus = () => (left - (size.width - size.client) / 2) / size.photoWidth;
  const verticalFocus = () => (top - size.overflow / 2) / size.photoHeight;
  let x = horizontalFocus(), y = verticalFocus();
  function remember() {
    // A browser can clamp offsets and dispatch scroll before ResizeObserver runs.
    if (frame.clientWidth !== size.client || frame.clientHeight !== size.height ||
        dialog.clientHeight - frame.offsetTop !== size.viewport) return;
    if (left !== frame.scrollLeft) {
      left = frame.scrollLeft;
      x = horizontalFocus();
    }
    if (top !== dialog.scrollTop) {
      top = dialog.scrollTop;
      y = verticalFocus();
    }
  }
  const observer = new ResizeObserver(() => {
    const next = measure();
    if (!next.width || !next.height) return;
    frame.scrollLeft = (next.width - next.client) / 2 + x * next.photoWidth;
    // Keep the caption in view if the reader has scrolled past the photo.
    dialog.scrollTop = top > size.overflow ? next.overflow + (top - size.overflow)
      : Math.max(0, Math.min(next.overflow, next.overflow / 2 + y * next.photoHeight));
    // Retain the original focus even if this orientation cannot scroll that far.
    size = next;
    left = frame.scrollLeft;
    top = dialog.scrollTop;
  });
  function loaded() {
    size = measure();
    x = horizontalFocus();
    y = verticalFocus();
  }
  image?.addEventListener("load", loaded);
  observer.observe(frame);
  observer.observe(dialog);
  frame.addEventListener("scroll", remember);
  dialog.addEventListener("scroll", remember);
  return () => {
    observer.disconnect();
    image?.removeEventListener("load", loaded);
    frame.removeEventListener("scroll", remember);
    dialog.removeEventListener("scroll", remember);
  };
}

function PosterViewer({ card, day, index, count, close, previewId }: {
  card: Card; day: string; index: number; count: number; close: () => void; previewId: string;
}) {
  const { t, locale } = useLanguage();
  const ko = locale === "ko";
  const [zoom, setZoom] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const label = zoom ? (ko ? "축소" : "Zoom out") : (ko ? "확대" : "Zoom in");
  const zoomCenter = useRef(.5);
  function toggle(center = .5) {
    zoomCenter.current = center;
    setZoom(!zoom);
  }
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    el.scrollLeft = zoom ? zoomCenter.current * el.scrollWidth - el.clientWidth / 2 : 0;
    const dialog = el.closest("dialog");
    if (zoom && dialog && typeof ResizeObserver !== "undefined") return preservePosterFocus(el, dialog);
  }, [zoom]);
  return <>
    <div className={styles.tools}>
      <span aria-live="polite">{t("bulletinNewsTab")}　{index+1} / {count}</span>
      <button type="button" onClick={() => toggle()}>
        {zoom ? <ZoomOut size={18} aria-hidden /> : <ZoomIn size={18} aria-hidden />}{label}
      </button>
      <button type="button" aria-label={ko ? "닫기" : "Close"} onClick={close}><X size={21} aria-hidden /></button>
    </div>
    <div className={styles.frame} ref={frame} tabIndex={zoom ? 0 : -1}
      role="group" aria-label={card.row.title}
      onKeyDown={e => {
        if (zoom && (e.key === "ArrowLeft" || e.key === "ArrowRight")) e.stopPropagation();
      }}>
      <button type="button" tabIndex={-1} className={styles.picture} aria-label={label}
        data-zoom={zoom} onClick={e => {
          const rect = e.currentTarget.getBoundingClientRect();
          toggle(e.detail ? (e.clientX - rect.left) / rect.width : .5);
        }}>
        <Artwork card={card} day={day} previewId={previewId} />
      </button>
    </div>
  </>;
}

function Status({ row, today }: { row: BulletinRow; today: string }) {
  const { t, locale } = useLanguage();
  const status = announcementStatus(row, today);
  if (status === "normal") return null;
  const badge = status === "important" ? "bulletinPriorityImportant" : status === "today" ? "bulletinDueToday" : status === "expired" ? "bulletinDeadlinePassed" : "bulletinPriorityDeadline";
  return <span className={styles.badge} lang={locale}>
    {status === "important" ? <Pin size={14} aria-hidden /> : <Clock3 size={14} aria-hidden />}{t(badge)}
    {status !== "important" && validAnnouncementDate(row.deadlineDate) &&
      <time dateTime={row.deadlineDate}>{new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US",
        { timeZone: "UTC", month: "long", day: "numeric" }).format(new Date(row.deadlineDate+"T00:00:00Z"))}</time>}
  </span>;
}

function FullText({ row, memberProfiles = false }: { row: BulletinRow; memberProfiles?: boolean }) {
  const { t } = useLanguage();
  const url = safeBulletinUrl(row.url);
  return <>
    {row.person && <p className={styles.person} lang={authoredLanguage(row.person)}>{memberProfiles ? <MemberNames names={row.person} freeText /> : row.person}</p>}
    {row.body && <p className={styles.body} lang={authoredLanguage(row.body)}>{row.body}</p>}
    {url && <a className={styles.cta} href={url} target="_blank" rel="noopener noreferrer">
      {row.linkLabel?.trim() || t("bulletinAnnouncementDetails")}<ExternalLink size={16} aria-hidden />
    </a>}
  </>;
}

export function BulletinAnnouncements({ rows, date, memberProfiles = false, sharePublished = false, active = true, followLinks = false }: {
  rows: BulletinRow[]; date?: string; memberProfiles?: boolean; sharePublished?: boolean; active?: boolean; followLinks?: boolean;
}) {
  const { t, locale } = useLanguage();
  const ko = locale === "ko";
  const [today, setToday] = useState("");
  const stored = useSyncExternalStore(subscribeView, savedView, () => defaultView);
  const [temporary, setTemporary] = useState<View | null>(null);
  const view = temporary ?? stored;
  const posters = view === "posters";
  function chooseView(next: View) {
    try {
      sessionStorage.setItem(viewKey, next);
      setTemporary(null);
      window.dispatchEvent(new Event(viewKey));
    } catch { setTemporary(next); }
  }
  const [selected, setSelected] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const day = validAnnouncementDate(date) ? date : "";
  useEffect(() => {
    if (!active || !followLinks || !day) return;
    function follow(event?: Event) {
      const hash = location.hash;
      if (!event && !hash.startsWith("#news?")) return;
      const id = linkedAnnouncement(hash, day, rows);
      setSelected(id ?? null);
      setMissing(hash.startsWith("#news?") && !id);
    }
    follow();
    window.addEventListener("hashchange", follow);
    window.addEventListener("popstate", follow);
    return () => {
      window.removeEventListener("hashchange", follow);
      window.removeEventListener("popstate", follow);
    };
  }, [active, followLinks, day, rows]);
  function select(item?: BulletinRow) {
    setSelected(item?.id ?? null);
    setMissing(false);
    if (followLinks && day && location.hash.startsWith("#news?")) {
      history.replaceState(null, "", item ? announcementHash(day, item) : "#news");
    }
  }
  const pressedBackdrop = useRef(false);
  const heading = useId();
  useEffect(() => {
    if (!active) return;
    const refresh = () => { if (!document.hidden) setToday(pacificCalendarToday()); };
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [active]);
  const { featured, regular } = groupAnnouncements(rows, today);
  const ordered = [...featured, ...regular];
  const index = ordered.findIndex(row => row.id === selected);
  const card = index >= 0 ? bulletinCard(ordered[index], locale) : null;
  const row = card?.row;
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (active && index >= 0) {
      if (!node.open) node.showModal();
      // Changing the keyed viewer removes its focused zoom or close button.
      if (!node.contains(document.activeElement)) node.focus({ preventScroll: true });
      node.scrollTop = 0;
    } else if (node.open) node.close();
  }, [active, index, selected]);
  function artKey(item: Card) {
    return JSON.stringify([item.row.id, item.art, item.row.image, item.row.poster, day, locale]);
  }
  function share(item: BulletinRow) {
    return sharePublished && <PageShare key={item.id} title={item.title}
      text={[date, item.title, item.body].filter(Boolean).join("\n\n")}
      buildLink={origin => new URL("/bulletin#news", origin).href} />;
  }
  function group(items: BulletinRow[], title: string) {
    if (!items.length) return null;
    return <section className={styles.group} aria-label={title}>
      {!posters && <h3>{title} <span>{items.length}</span></h3>}
      <div className={posters ? styles.grid : styles.list}>
        {items.map((source, position) => {
          const item = bulletinCard(source, locale);
          const print = posters && active ? bulletinPrint(position, items.length, item.subject) : null;
          const { plan, image } = posterSource(item.row, day);
          return <article key={source.id} className={styles.item} data-layout={print?.layout}>
            <button type="button" id={posters ? heading + "-card-" + position : undefined} className={styles.open} aria-haspopup="dialog" data-tab-swipe=""
              onClick={() => select(source)}>
              {print && (plan || image ? <Artwork key={artKey(item)} card={item} day={day} /> :
                <span className={styles.scene} data-scene={print.asset}>
                  <FadeImage unoptimized loading={position === 0 ? "eager" : "lazy"} src={`/newave/slides/${print.asset}.webp`}
                    width={960} height={540} alt="" style={{ objectPosition: print.focus }} />
                </span>)}
              <span className={styles.caption}>
                <span className={styles.copy}>
                  <Status row={item.row} today={today} />
                  <strong>{item.row.title}</strong>
                  {item.caption && <span className={styles.lead}>{item.caption}</span>}
                </span>
                <ChevronRight size={19} aria-hidden />
              </span>
            </button>
            <div className={styles.print}><h4 lang={authoredLanguage(item.row.title)}>{item.row.title}</h4><Status row={item.row} today={today} /><FullText row={item.row} /></div>
          </article>;
        })}
      </div>
    </section>;
  }
  return <div className={styles.announcements}>
    <div className={styles.bar}>
      <strong>{t("bulletinNewsTab")} <span>{rows.length}</span></strong>
      <div role="group" aria-label={t("bulletinNewsView")}>
        <button type="button" aria-pressed={posters} onClick={() => chooseView("posters")}>{t("bulletinNewsPosters")}</button>
        <button type="button" aria-pressed={!posters} onClick={() => chooseView("list")}>{t("bulletinNewsList")}</button>
      </div>
    </div>
    {missing && <p role="status">{ko ? "이 광고는 현재 주보에 없습니다. 아래에서 최신 광고를 확인해 주세요." :
      "This announcement is no longer in the bulletin. See the latest notices below."}</p>}
    {posters ? group(ordered, t("bulletinNewsTab")) : <>
      {group(featured, t("bulletinFeaturedAnnouncements"))}
      {group(regular, t("bulletinCommunityNews"))}
    </>}
    <dialog ref={dialog} data-no-tab-swipe="" aria-labelledby={heading} className={styles.detail} onClose={e => { if (e.target === e.currentTarget && !e.currentTarget.open) select(); }}
      onPointerDown={e => { pressedBackdrop.current = e.isPrimary && e.button === 0 && onBackdrop(e); }}
      onPointerCancel={() => { pressedBackdrop.current = false; }}
      onClick={e => {
        if (pressedBackdrop.current && onBackdrop(e)) e.currentTarget.close();
        pressedBackdrop.current = false;
      }}
      onKeyDown={e => {
        if (e.target instanceof Element && e.target.closest("dialog") !== dialog.current) return;
        const next = e.key === "ArrowLeft" ? index - 1 : e.key === "ArrowRight" ? index + 1 : -1;
        if (ordered[next]) { e.preventDefault(); select(ordered[next]); }
      }}>
      {row && card && <>
        <PosterViewer previewId={heading + "-card-" + index} key={artKey(card)} card={card} day={day} index={index} count={rows.length}
          close={() => dialog.current?.close()} />
        <div className={styles.content} aria-live="polite">
          <Status row={row} today={today} />
          <h4 id={heading} lang={authoredLanguage(row.title)}>{row.title}</h4>
          <FullText row={row} memberProfiles={memberProfiles} />
          <div className={styles.actions}>
            {share(row)}
            <button type="button" aria-label={ko ? "이전 광고" : "Previous announcement"} disabled={!index} onClick={() => select(ordered[index-1])}><ChevronLeft size={20} aria-hidden /></button>
            <button type="button" aria-label={ko ? "다음 광고" : "Next announcement"} disabled={index === rows.length-1} onClick={() => select(ordered[index+1])}><ChevronRight size={20} aria-hidden /></button>
          </div>
        </div>
      </>}
    </dialog>
  </div>;
}
