"use client";

import { actionNotice } from "@/lib/interface-messages";

import { MediaImage } from "./media-image";

import { TitleHelp } from "@/components/page-help-button";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import { ExternalLink, Upload, X, Newspaper, Plus, Pencil, ChevronDown, Copy, Settings2, Trash2 } from "lucide-react";
import { ActionOptions, EditOptions } from "@/components/action-tools";
import { AnnounceChange } from "./announce-change";
import { useLanguage } from "@/components/language-provider";
import type { IndividualKey } from "@/lib/permission-center";
import { BulletinAnnouncementSync } from "./bulletin-announcement-sync";
import { BulletinWorshipSyncPanel } from "./bulletin-worship-sync-panel";
import { isSunday, shiftWeek } from "@/lib/weekly-worship";
import { prayerHref } from "@/lib/worship-workspaces";
import { upcomingSunday } from "@/lib/sermons";
import { saveWebBulletin, publishBulletin } from "@/app/bulletin/actions";
import { bulletinMaxBytes, type Bulletin, type BulletinSummary } from "@/lib/bulletin";
import { formatPrayerDate } from "@/lib/prayer-meetings";
import { bulletinShareText } from "@/lib/content-share-text";
import { BulletinShare } from "@/components/prayer-share";
import { WebBulletinDocument } from "./web-bulletin";
import type { PublicLink } from "@/lib/public-links";
import { BulletinDeleteDialog } from "./bulletin-delete-dialog";
import { translatedText } from "@/lib/bulletin-translation";

function BulletinEditorLoading() {
  const { t, locale } = useLanguage();
  return <p role="status" lang={locale}>{t("bulletinEditorLoading")}</p>;
}

const WebBulletinEditor = dynamic(
  () => import("./web-bulletin-editor").then(module => module.WebBulletinEditor),
  { loading: BulletinEditorLoading },
);

export function BulletinPage({ praiseTracks, anonymous = false, viewer, bulletin, imageUrl, canEdit: manager, access = [], error, today, history = [], latestDate = bulletin?.event_date ?? "", links = [], linksError = "", syncDate, reviewDate }: {
  praiseTracks?: import("@/lib/praise-playlist").PraiseTrack[];
  anonymous?: boolean;
  reviewDate?: string;
  syncDate?: string; bulletin: Bulletin | null; imageUrl: string; canEdit: boolean; error: string; today: string;
  viewer?: import("@/lib/member-space").Viewer;
  access?: IndividualKey[]; history?: BulletinSummary[]; latestDate?: string;
  links?: PublicLink[]; linksError?: string;
}) {
  const canEdit = manager || access.includes("bulletin");
  const publishable = manager || access.includes("publish");
  const sync = manager || access.includes("sheetSync");
  const review = !canEdit && publishable && bulletin?.draft_content ? bulletin : null;
  const router = useRouter();
  const { t, locale } = useLanguage();
  const [editing, setEditing] = useState(false);
  const [showNotices, setShowNotices] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [webEdit, setWebEdit] = useState<"new" | "edit" | "copy" | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [{ file, preview }, setImage] = useState<{ file: File | null; preview: string }>({ file: null, preview: "" });
  const setFile = (selected: File | null) => setImage({ file: selected, preview: selected ? URL.createObjectURL(selected) : "" });
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const webReader = !webEdit && !editing && !review && !!bulletin?.content;
  const sunday = upcomingSunday(today);
  const canEditPrayer = canEdit && !error && !!bulletin && isSunday(bulletin.event_date)
    && bulletin.event_date >= sunday && bulletin.event_date <= shiftWeek(sunday, 1);
  const prepDay = syncDate ?? bulletin?.event_date ?? sunday;
  const showWorshipSync = canEdit && !error && !webEdit && !editing && !deleting
    && isSunday(prepDay) && prepDay >= sunday && prepDay <= shiftWeek(sunday, 1);
  const share = !error && bulletin && bulletin.published !== false && (imageUrl || bulletin.content) && bulletin.event_date === latestDate ? <BulletinShare text={bulletin.content ? bulletinShareText(bulletin.title,bulletin.event_date,bulletin.content,locale) : undefined} /> : null;
  const hasManagement = canEdit || (publishable && history.length > 0) || sync;
  const management = hasManagement && !webEdit && !editing ? (
    <details className="bulletin-management" key={bulletin?.event_date} lang={locale} open={showWorshipSync && Boolean(syncDate) || undefined}>
      <summary><Settings2 size={17} aria-hidden="true" />{t("bulletinManage")}<ChevronDown size={16} aria-hidden="true" /></summary>
      <div className="bulletin-management-body">
        {canEdit && <div className="bulletin-actions">
          <ActionOptions label={t("create")} icon={<Plus size={20} aria-hidden="true" />}>
            <button type="button" onClick={() => { setEditing(false); setWebEdit("new"); }}><Plus size={17} />{t("createWebBulletin")}</button>
            {bulletin?.content || bulletin?.draft_content ? <button type="button" onClick={() => { setEditing(false); setWebEdit("copy"); }}><Copy size={17} />{t("copyBulletin")}</button> : null}
            {manager && <button type="button" disabled={pending} onClick={() => { setWebEdit(null); setEditing(true); setReplacing(false); setFile(null); setMessage(""); }}><Upload size={17} />{t("uploadBulletin")}</button>}
          </ActionOptions>
          {bulletin ? <EditOptions>
            <button type="button" onClick={() => { setEditing(false); setWebEdit("edit"); }}><Pencil size={17} />{t("editContent")}</button>
            {canEditPrayer && !review && (bulletin.content || (bulletin.published === false && bulletin.draft_content)) &&
              <Link href={prayerHref(bulletin.event_date)} prefetch={false}><ExternalLink size={17} aria-hidden="true" />{t("prayerEditTitle")}</Link>}
            {manager && bulletin.published && bulletin.event_date === latestDate && bulletin.event_date >= today &&
              <AnnounceChange kind="bulletin" date={bulletin.event_date} version={bulletin.version} report={setMessage} />}
            {manager && imageUrl ? <button type="button" disabled={pending} onClick={() => { setWebEdit(null); setEditing(true); setReplacing(true); setFile(null); setMessage(""); }}><Upload size={17} />{t("replaceImage")}</button> : null}
            {manager && <button type="button" disabled={pending} onClick={() => setDeleting(true)}><Trash2 size={17} aria-hidden="true" />{t("bulletinDelete")}</button>}
          </EditOptions> : null}
        </div>}
        {reviewDate && !canEdit && publishable && !review && bulletin?.event_date === reviewDate && (
          <Link className="bulletin-latest-link" href={`/bulletin?date=${reviewDate}`} prefetch={false}>{t("bulletinDraft")} · {reviewDate}</Link>
        )}
        {latestDate && bulletin && (bulletin.event_date !== latestDate || (reviewDate && review)) && (canEdit || publishable) && (
          <Link className="bulletin-latest-link" href="/bulletin" prefetch={false}>{t("bulletinLatestPublic")} · {latestDate}</Link>
        )}
        {(canEdit || publishable) && history.length > 0 && <details className="bulletin-history">
          <summary><span>{t("bulletinHistory")} <span className="bulletin-count">{history.length}</span></span><ChevronDown size={18} aria-hidden="true" /></summary>
          <ul>{history.map((item) => <li key={item.event_date}><Link prefetch={false} href={`/bulletin?date=${item.event_date}`} aria-current={item.event_date === bulletin?.event_date ? "page" : undefined}>
            <time dateTime={item.event_date}>{item.event_date}</time><span className="bulletin-history-title">{translatedText(item.title, item.titleEn, locale)}</span>{item.published === false ? <span className="bulletin-status">{t("bulletinDraft")}</span> : item.event_date === latestDate ? <span className="bulletin-status">{t("bulletinLatestPublic")}</span> : null}
          </Link></li>)}</ul>
        </details>}
        {showWorshipSync && <BulletinWorshipSyncPanel key={prepDay} date={prepDay} />}
        {sync && !canEdit && <details className="bulletin-history" open={showNotices} onToggle={event => setShowNotices(event.currentTarget.open)}>
          <summary>{t("adsApproved")}</summary>
          <BulletinAnnouncementSync active={showNotices} ai={false} date={sunday} disabled={false} onBusy={() => {}} />
        </details>}
      </div>
    </details>
  ) : null;
  return <>
    {!webEdit && (!webReader || imageUrl) ? <header className="bulletin-heading bulletin-page-heading" lang={locale}>
      {!webReader && <div><p className="eyebrow">{t("bulletinCommunity")}</p><h1><Newspaper size={28} />{t("bulletin")}<TitleHelp /></h1></div>}
      {!webEdit && !editing ? <div className="bulletin-actions" lang={locale}>{imageUrl ? <a className="secondary-button action-icon" aria-label={t("viewOriginal")} title={t("viewOriginal")} href={imageUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={19} aria-hidden="true" /></a> : null}
        {!webReader && share}
      </div> : null}
    </header> : null}
    {!webReader && management}
    {manager && bulletin && deleting ? <BulletinDeleteDialog bulletin={bulletin} latest={bulletin.event_date === latestDate}
      onClose={() => setDeleting(false)} onDeleted={() => { setDeleting(false); setMessage(t("bulletinDeleted")); router.replace("/bulletin"); router.refresh(); }} /> : null}
    {error || message ? <p className="prayer-message" role="status">{actionNotice(error || message, t)}</p> : null}
    {review && <div className="bulletin-heading">
      <strong>{t("bulletinDraft")} · {review.event_date}</strong>
      <button type="button" className="primary-button" disabled={pending} onClick={() => {
        if (!confirm(t("bulletinEditorPublishConfirm"))) return;
        startTransition(async () => {
          const result = await saveWebBulletin({title:review.draft_title || review.title,date:review.event_date,
            version:review.version,content:review.draft_content,publish:true});
          setMessage(t(result.ok ? "pcDone" : "pcPublishError"));
          if (result.ok) { window.dispatchEvent(new Event("newavely:inbox")); router.refresh(); }
        });
      }}>{t("pcPublish")}</button>
    </div>}
    {canEdit && webEdit ? <WebBulletinEditor manager={manager} publishable={publishable} sync={sync} sermons={manager || access.includes("sermons")} key={`${webEdit}-${bulletin?.event_date}`} bulletin={webEdit === "new" ? null : bulletin} currentSunday={sunday} today={syncDate ?? today} copy={webEdit === "copy"} onClose={() => setWebEdit(null)} links={links} linksError={linksError} /> : null}
    {manager && editing ? <form key={replacing ? bulletin?.event_date : "new"} className="management-form bulletin-upload" ref={formRef} onSubmit={(event) => {
      event.preventDefault();
      if (!file) { setMessage(t("uiSelectImage")); return; }
      const data = new FormData(event.currentTarget);
      data.set("image", file);
      data.set("version", String(replacing ? bulletin?.version ?? 0 : 0));
      startTransition(async () => {
        const result = await publishBulletin(data);
        if (result.ok) window.dispatchEvent(new Event("newavely:inbox"));
        setMessage(result.message);
        if (result.ok) { setEditing(false); setFile(null); formRef.current?.reset(); router.push(`/bulletin?date=${data.get("date")}`); router.refresh(); }
      });
    }}>
      <h2>{replacing ? t("uiEditBulletin") : t("uiNewBulletin")}</h2>
      <p className="editor-notice" lang={locale}>{t("bulletinImageEditorNotice")}</p>
      <div className="bulletin-upload-fields"><label>{t("uiBulletinTitle")}<input name="title" defaultValue={replacing ? bulletin?.title : "뉴웨이브 주일 주보"} required maxLength={120} disabled={pending} /></label>
        <label>{t("uiBulletinDate")}<input type="date" name="date" defaultValue={replacing ? bulletin?.event_date : today} readOnly={replacing} required disabled={pending} /></label></div>
      <label><span className="bulletin-file-label">{t("uiBulletinImage")} <span>{t("uiImageLimit")}</span></span><input type="file" name="image" accept="image/jpeg,image/png" required disabled={pending} onChange={(event) => {
        const selected = event.target.files?.[0] ?? null;
        if (selected && (!['image/jpeg', 'image/png'].includes(selected.type) || selected.size > bulletinMaxBytes)) {
          setMessage(t("uiImageHelp")); setFile(null); event.target.value = ""; return;
        }
        setMessage(""); setFile(selected);
      }} /></label>
      {preview ? <MediaImage eager className="bulletin-upload-preview" src={preview} alt={t("uiImagePreview")} /> : null}
      <div className="bulletin-actions"><button type="button" className="secondary-button" disabled={pending} onClick={() => { setEditing(false); setFile(null); }}><X size={16} />{t("uiCancel")}</button>
        <button type="submit" className="primary-button" disabled={pending || !file}><Upload size={16} />{pending ? t("uiSaving") : t("uiSaveBulletin")}</button></div>
    </form> : null}
    {review?.draft_content ? <WebBulletinDocument sermonPreview title={review.draft_title || review.title} date={review.event_date} content={review.draft_content} links={links} linksError={linksError} /> : !webEdit && bulletin?.content ? <WebBulletinDocument praiseTracks={praiseTracks} deferInactive={anonymous && webReader} canEditPrayer={canEditPrayer} today={today} mainTitle={webReader} shareAction={webReader ? share : null} sharePublished={!!share} management={webReader ? management : null} viewer={bulletin.event_date===latestDate ? viewer : undefined} title={bulletin.title} date={bulletin.event_date} content={bulletin.content} links={links} linksError={linksError} /> : !webEdit && bulletin?.draft_content && bulletin.published === false ? <><p className="meta">{t("uiUnpublished")}</p><WebBulletinDocument sermonPreview canEditPrayer={canEditPrayer} title={bulletin.draft_title || bulletin.title} date={bulletin.event_date} content={bulletin.draft_content} links={links} linksError={linksError} /></> : !webEdit && bulletin && imageUrl ? <article className="bulletin-document"><div className="bulletin-caption"><h2>{bulletin.title}</h2><time dateTime={bulletin.event_date}>{formatPrayerDate(bulletin.event_date, locale)}</time></div>
      <a href={imageUrl} target="_blank" rel="noopener noreferrer" aria-label={t("uiZoomBulletin")}><MediaImage eager src={imageUrl} alt={`${bulletin.event_date} ${bulletin.title}`} className="bulletin-image" /></a>
    </article> : !error && !webEdit ? <section className="prayer-empty"><Newspaper size={32} /><h2>{t("bulletinEmpty")}</h2></section> : null}
  </>;
}
