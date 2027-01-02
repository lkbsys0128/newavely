import { MemberNames } from "@/components/member-name";
import { CircleAlert, Clock3, Play, ChevronDown, Mic, Monitor, Piano, Volume2 } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { PrayerPrepLink } from "@/components/prayer-prep-link";
import { formatClockTime } from "@/lib/clock-time";
import { announcementAudio } from "@/lib/announcement-audio";
import { announcementCues, cueFocusKey, type CueEdits, type CueSources, type worshipCues } from "@/lib/worship-cue";
import type { WorshipPreviewParams } from "@/lib/worship-workspaces";
import { cueRunPoints } from "@/lib/worship-cue-points";
import type { DisplayFocus, PointMode } from "@/lib/worship-cue-personal";
import css from "./cue.module.css";

type Focus = DisplayFocus | null;

export function CueGuidance({ focus, guides }: { focus: Focus; guides?: CueEdits["guides"] }) {
  const { t } = useLanguage();
  if (!focus?.guides.length && !focus?.guideText) return null;
  return <div className={css.focusGuide} aria-live="polite">
    <h2>{t("cueFocusGuide")}</h2>
    {focus.guideText && <p>{focus.guideText}</p>}
    {(!focus.guideText || focus.value === "mine" && focus.pointRoles) && focus.guides.length > 0 && (focus.guides.length === 1 ? <p>{guides?.[focus.guides[0]] ?? t(focus.guides[0])}</p>
      : <ul>{focus.guides.map(guide => <li key={guide}>{guides?.[guide] ?? t(guide)}</li>)}</ul>)}
  </div>;
}

function AudioCues({ items, other = false }: {items?: ReturnType<typeof announcementCues>; other?: boolean}) {
  const { t } = useLanguage();
  if (!items?.length) return null;
  return <div className={css.audio}>
    {other && <strong>{t("cueOther")}</strong>}
    {items.map(item => <div key={item.number}>
      <span>{t("adsAudioNumber").replace("{number}", String(item.number))}</span>
      {item.title && <span>{item.title}</span>}
      {announcementAudio.map(({key, team, label}) => {
        if (!item[key]) return null;
        const Icon = key === "piano" ? Piano : Volume2;
        return <strong key={key}><Icon size={16} aria-hidden />{t(team)} · {t(label)}</strong>;
      })}
    </div>)}
  </div>;
}

function NoticeList({ rows, other=false }: {rows: CueSources["ads"]; other?: boolean}) {
  const { t } = useLanguage();
  if (!rows?.length) return null;
  return <details className={css.notices}>
    <summary>{t(other ? "cueOther" : "cueAdsList")} · {rows.length}<ChevronDown size={16} aria-hidden /></summary>
    <ol>{rows.map((notice,i)=><li key={i}>
      <strong>{notice.title}</strong><p>{notice.body}</p>
      {notice.url?.startsWith("https://") && <a href={notice.url} target="_blank" rel="noopener noreferrer">{t("bulletinCalendarLink")}</a>}
    </li>)}</ol>
  </details>;
}

export function CueTimeline({ data, cues, focus, preview, canEditPrayer, draft, selectedCue, showPoints = true, mode = focus ? "focus" : "all" }: {
  data: CueSources;
  cues: ReturnType<typeof worshipCues>;
  focus: Focus;
  preview?: WorshipPreviewParams;
  canEditPrayer?: boolean;
  draft?: boolean;
  selectedCue?: string;
  showPoints?: boolean;
  mode?: PointMode;
}) {
  const { day, current, team } = data;
  const { t, locale } = useLanguage();
  const points = showPoints ? cueRunPoints(cues, focus) : null;
  const clock = (value?: string) => formatClockTime(value, locale, "cue");
  return <>
    <div className={css.columns} aria-hidden>
      <span>{t("cueTime")}</span><span>{t("cueRun")}</span><span>{t("cuePerson")}</span>
      <span>{t("cueMic")}</span><span>{t("cueScreen")}</span><span>{t("cueNote")}</span>
    </div>
    <ol className={css.timeline} aria-label={t("cueRun")}>
      {cues.map(cue => {
        const primary = focus?.primary.has(cueFocusKey(cue));
        const preparation = !primary && focus?.preparation.has(cueFocusKey(cue));
        return <li className={css.row} key={cue.id} id={(draft ? "draft-" : "worship-") + cueFocusKey(cue)} tabIndex={-1}
          data-focus={primary ? "primary" : preparation ? "preparation" : undefined} data-selected-cue={selectedCue === cueFocusKey(cue) || undefined}>
          <div className={css.time}>
            <time dateTime={cue.start}>{clock(cue.start)}</time>
            {cue.seconds>0 && <small>{cue.runtime}</small>}
          </div>
          <div className={css.content}>
            <h2>{cue.label || t(cue.title)}</h2>
            {(primary || preparation) && <span className={css.focusLabel}>{t(!primary ? "cueFocusPreparation" : focus?.value === "mine" ? "cueMine" : "cueFocusPrimary")}</span>}
            {cue.title!=="cuePrepare" && cue.lines?.map((line,i)=><div key={i}>{cue.title==="cuePraise" && (i+1)+". "}{line}</div>)}
            {cue.waiting === "cueRestricted" && !cue.audio?.length && <small>{t(cue.waiting)}</small>}
          </div>
          <div className={css.owner}>{cue.title === "cuePrayer" && canEditPrayer && day >= current && !team
            ? <PrayerPrepLink day={day} preview={preview} name={cue.owner || t("dutyEmpty")} />
            : cue.team ? t(cue.team) : cue.owner ? <MemberNames names={cue.owner} /> : null}</div>
          <div className={css.gear}>
            {cue.mic && <span><Mic size={14} aria-label={t("cueMic")}/>{cue.mic}</span>}
            {(cue.screenText || cue.screen) && <span className={css.screen}><Monitor size={14} aria-label={t("cueScreen")}/>
              {cue.screenText ?? (cue.screen && t(cue.screen))}</span>}
          </div>
          {(cue.noteText || cue.note) && <details className={css.note}><summary>{t("uiCueNote")}<ChevronDown size={15} aria-hidden /></summary><p>
            {cue.noteText ?? (cue.note && t(cue.note).replace("{timer}",clock(cue.lines?.[0])).replace("{stage}",clock(cue.lines?.[1])))}
          </p></details>}
          {points?.get(cue.id)?.map(point => {
            if (mode === "only" && point.priority === "other") return null;
            const priority = mode === "all" ? undefined : point.priority;
            const Icon = point.tone === "check" ? CircleAlert : point.tone === "standby" ? Clock3 : Play;
            return <div className={css.point} key={point.label} data-point={point.tone} data-priority={priority}>
              <strong><Icon size={15} aria-hidden />{t(point.label)}</strong>
              <span className={css.pointAction}>{point.time && <time dateTime={point.time}>{clock(point.time)} </time>}
                {t(point.text).replace("{mic}", () => point.mic ?? "")}</span>
              <span className={css.pointTeams}>{priority === "prepare" && <b>{t("pointReady")} · </b>}{t(point.teams)}</span>
            </div>;
          })}
          <AudioCues items={cue.audio} />
          <NoticeList rows={cue.notices} />
        </li>;
      })}
    </ol>
    {cues.length === 0 && <p className={css.emptyCue}>{t("cueEmptyOrder")}</p>}
    <AudioCues items={announcementCues(data, "other")} other />
    <NoticeList rows={data.ads?.filter(a=>a.phase==="other")} other />
  </>;
}
