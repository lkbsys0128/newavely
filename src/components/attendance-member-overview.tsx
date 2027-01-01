"use client";

import { MemberName } from "@/components/member-name";
import Link from "next/link";
import { Check, MessageSquare, X, Minus } from "lucide-react";
import { createPortal } from "react-dom";
import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import type { AttendanceEvent, Member } from "@/lib/types";
import { attendanceNote, attendanceReasonInputCategories, type AttendanceFollowupDetails, type AttendanceReasonFilter } from "@/lib/attendance-followup";
import { attendancePeriodStart, memberAttendanceRates } from "@/lib/member-attendance-rates";
import css from "./attendance-overview.module.css";

export const reasonLabels: Record<AttendanceReasonFilter, MessageKey> = {
  health: "atHealth", work: "atWork", family: "atFamily", travel: "atTravel", other: "atOther", unclassified: "atUnclassified",
};
export const checkStatusLabels = { present: "atPresent", excused: "atExcused", absent: "atAbsent" } as const;
const statusIcons = { present: Check, excused: MessageSquare, absent: X };

export function attendanceEventLabel(title: string, t: (key: MessageKey) => string) {
  return title === "주일 예배" ? t("atWorship") : title === "순모임" ? t("atGroup") : title;
}

export function AttendanceStatusButton({ memberName, event, status, className, canChange, pending, showEvent, expected = true, unrecorded = false, onOpenReason, onToggle }: {
  memberName: string;
  event: AttendanceEvent;
  status: keyof typeof checkStatusLabels;
  className: string;
  canChange: boolean;
  pending: boolean;
  showEvent?: boolean;
  expected?: boolean;
  unrecorded?: boolean;
  onOpenReason: () => void;
  onToggle: () => void;
}) {
  const { t } = useLanguage();
  const label = attendanceEventLabel(event.title, t);
  const opensReason = status === "excused";
  const optional = status === "absent" && !expected;
  const iconOnly = !showEvent && !optional && !opensReason;
  const Icon = optional ? Minus : statusIcons[status];
  const statusLabel = t(optional ? "participationNotExpected" : unrecorded && status === "absent" ? "uiAtUnrecorded" : checkStatusLabels[status]);
  return <button type="button" className={(optional ? className.replace(/\babsent\b/g, "") : className) + " " + css.statusButton}
    data-attendance-status={optional ? undefined : status}
    data-unrecorded={unrecorded && !optional || undefined}
    data-participation-optional={optional || undefined}
    aria-label={`${memberName} ${label} ${statusLabel}`}
    title={iconOnly ? statusLabel : undefined}
    aria-haspopup={opensReason ? "dialog" : undefined}
    aria-pressed={opensReason ? undefined : status === "present"}
    disabled={!opensReason && (!canChange || pending)}
    aria-busy={!opensReason && pending}
    onClick={opensReason ? onOpenReason : onToggle}>
    <Icon size={iconOnly ? 22 : 15} strokeWidth={2.5} aria-hidden />
    {!iconOnly && <span>{showEvent && label + " "}{statusLabel}</span>}
  </button>;
}

type Overview = { member: Member; events: AttendanceEvent[]; selected: AttendanceEvent[]; end: string; followup?: AttendanceFollowupDetails };

function AttendanceOverview({ member, events, selected, end, followup, focusEventId, onMarkPresent }: Overview & {
  focusEventId?: string;
  onMarkPresent?: (event: AttendanceEvent) => void;
}) {
  const { t } = useLanguage();
  const eventType = followup?.eventType ?? "all";
  const rates = memberAttendanceRates(member, events, followup?.start ?? attendancePeriodStart(end, 4), followup?.end ?? end);
  if (!rates) return <p className={css.muted}>{t("atNoHistory")}</p>;
  const recentNotes = followup ? [] : member.attendanceHistory
    .filter((record) => record.eventDate <= end && !selected.some((event) => event.id === record.eventId))
    .map((record) => ({ record, ...attendanceNote(record.note) }))
    .filter(({ category, text }) => category || text)
    .sort((a, b) => b.record.eventDate.localeCompare(a.record.eventDate))
    .slice(0, 2);
  const focused = selected.find((event) => event.id === focusEventId);
  const shownEvents = focused ? [focused, ...selected.filter((event) => event.id !== focused.id)] : selected;
  return <>
    {selected.length > 0 && <section aria-label={t("atSelectedDate")} className={css.selectedDetails}>
      <time dateTime={selected[0].eventDate}>{selected[0].eventDate}</time>
      <ul className={css.detailList}>
      {shownEvents.map((event) => {
        const record = member.attendanceHistory.find(({ eventId }) => eventId === event.id);
        const { category, text } = attendanceNote(record?.note);
        const status = record?.status ?? "absent";
        return <li key={event.id}>
          <span>{attendanceEventLabel(event.title, t)}</span>
          <strong className={css[status]}>{t(record ? checkStatusLabels[status] : "uiAtUnrecorded")}</strong>
          {(category || text || status === "excused") && <p>
            {category && <b>{t(reasonLabels[category])} </b>}{text || (!category && t("atNoReason"))}
          </p>}
          {focused?.id === event.id && status === "excused" && onMarkPresent && (
            <button type="button" className={`secondary-button ${css.markPresent}`}
              aria-label={attendanceEventLabel(event.title, t) + " · " + t("atMarkPresent")}
              onClick={() => onMarkPresent(event)}>{t("atMarkPresent")}</button>
          )}
        </li>;
      })}
      </ul>
    </section>}
    <div className={css.rateBlock}>
      <p className={css.muted}>
        {t(followup?.weeks === 12 ? "atRecent12" : "atRecent4")}
        {followup && <> · {followup.start} – {followup.end}</>}
      </p>
      <dl className={css.rates}>
        {rates.filter(({ title }) => eventType === "all" || eventType === title).map(({ title, rate, present, total }) => <div key={title}>
          <dt>{attendanceEventLabel(title, t)}</dt>
          <dd>{rate === null ? <span>{t("atNoEvents")}</span> : <>
            <strong>{present}/{total} {t("atCount")}</strong><small>{rate}%</small>
          </>}</dd>
        </div>)}
      </dl>
    </div>
    {recentNotes.length > 0 && <ul className={css.detailList} aria-label={t("atNote")}>
      {recentNotes.map(({ record, category, text }) => <li key={record.eventId}>
        <span>{record.eventDate} · {attendanceEventLabel(record.title, t)}</span>
        {category && <strong>{t(reasonLabels[category])}</strong>}
        {text && <p>{text}</p>}
      </li>)}
    </ul>}
    {!!followup?.reasons.length && <ul className={css.detailList} aria-label={t("atReason")}>
      {followup.reasons.map(({ date, title, category, text }) => <li key={date + ":" + title}>
        <span>{date} · {attendanceEventLabel(title, t)}</span>
        <strong>{t(reasonLabels[category])}</strong>
        <p>{text || t("atNoReason")}</p>
      </li>)}
    </ul>}
  </>;
}

export function AttendanceMemberTrigger({ member, events, selected, end, onOpen, className }: Overview & {
  onOpen: () => void;
  className?: string;
}) {
  const { t, locale } = useLanguage();
  const [position, setPosition] = useState<CSSProperties | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancelTimer = () => clearTimeout(timer.current);
  const dismiss = () => { cancelTimer(); setPosition(null); };
  const leave = () => { cancelTimer(); timer.current = setTimeout(() => setPosition(null), 160); };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!position) return;
    const hide = () => { clearTimeout(timer.current); setPosition(null); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") hide(); };
    const onScroll = (event: Event) => {
      if (!(event.target instanceof Element && event.target.closest("[data-attendance-hover]"))) hide();
    };
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", hide);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", hide);
    };
  }, [position]);
  function preview(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerType !== "mouse" || member.attendanceHistoryHidden || (event.target as Element).closest("[data-profile-name]")) return;
    cancelTimer();
    const button = event.currentTarget;
    timer.current = setTimeout(() => {
      const { left, top, bottom } = button.getBoundingClientRect();
      const width = Math.min(352, window.innerWidth - 24);
      const below = top < window.innerHeight / 2;
      const edge = below ? bottom : window.innerHeight - top;
      setPosition({
        width, left: Math.max(12, Math.min(left, window.innerWidth - width - 12)),
        [below ? "top" : "bottom"]: edge,
        maxHeight: `min(400px, calc(100dvh - ${edge + 16}px))`,
      });
    }, 200);
  }
  const hasNote = !member.attendanceHistoryHidden && selected.some((event) => {
    const note = attendanceNote(member.attendanceHistory.find(({ eventId }) => eventId === event.id)?.note);
    return note.category || note.text;
  });
  return <>
    <button type="button" className={className} lang={locale} aria-haspopup="dialog" aria-label={[member.displayName, t("atOpenOverview"), hasNote ? t("atNote") : ""].filter(Boolean).join(" · ")}
      onPointerEnter={preview} onPointerOver={event => { if ((event.target as Element).closest("[data-profile-name]")) dismiss(); }} onPointerLeave={leave} onClick={() => { dismiss(); onOpen(); }}>
      <MemberName inline className={css.memberName} id={member.id} name={member.displayName} />
      {hasNote && <MessageSquare size={15} aria-hidden className={css.noteIcon} />}
    </button>
    {position && createPortal(<aside className={css.hoverCard} style={position} lang={locale} data-attendance-hover
      aria-label={t("atMemberOverview")} onPointerEnter={cancelTimer} onPointerLeave={leave}>
      <strong><MemberName id={member.id} name={member.displayName} /></strong>
      <AttendanceOverview member={member} events={events} selected={selected} end={end} />
    </aside>, document.body)}
  </>;
}

export function AttendanceMemberDialog({ member, events, selected, end, followup, focusEventId, canViewDetail, onClose, onReason, onMarkPresent }: Overview & {
  focusEventId?: string;
  canViewDetail: boolean;
  onClose: () => void;
  onReason?: () => void;
  onMarkPresent?: (event: AttendanceEvent) => void;
}) {
  const { t, locale } = useLanguage();
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
  }, []);
  return <dialog ref={dialog} className={css.dialog} aria-labelledby={title} lang={locale} onClose={onClose}
    onClick={(event) => { if (event.currentTarget === event.target) event.currentTarget.close(); }}>
    <div className={css.dialogBody}>
      <header className={css.dialogHeader}>
        <div><h2 id={title}><MemberName id={member.id} name={member.displayName} /></h2><p className={css.muted}>{member.groupName}</p></div>
        <button type="button" className="secondary-button" onClick={() => dialog.current?.close()}>{t("atClose")}</button>
      </header>
      <AttendanceOverview member={member} events={events} selected={selected} end={end} followup={followup}
        focusEventId={focusEventId} onMarkPresent={onMarkPresent} />
      {(canViewDetail || onReason) && <footer className={css.dialogActions}>
        {canViewDetail && <Link className="secondary-button" href={`/members/${member.id}`}>{t("atDetails")}</Link>}
        {onReason && <button type="button" className="primary-button" onClick={onReason}>{t("atEditReason")}</button>}
      </footer>}
    </div>
  </dialog>;
}

export function AttendanceReasonFields({ member, attendanceDate, events, focusEventId }: {
  member: Member;
  attendanceDate: string;
  events: AttendanceEvent[];
  focusEventId?: string;
}) {
  const { t } = useLanguage();
  const [eventId, setEventId] = useState(() => (
    events.find((event) => event.id === focusEventId) ??
    events.find((event) => !member.attendanceHistory.some((record) => record.eventId === event.id && record.status === "present")) ??
    events[0]
  )?.id ?? "");
  const record = member.attendanceHistory.find((item) => item.eventId === eventId);
  const { category, text } = attendanceNote(record?.note);
  return <>
    <input name="memberId" type="hidden" value={member.id} />
    <label>{t("atTarget")}
      <select name="eventId" value={eventId} onChange={(event) => setEventId(event.target.value)}>
        {events.map((event) => <option key={event.id} value={event.id}>{attendanceEventLabel(event.title, t)}</option>)}
      </select>
    </label>
    <p className={css.reasonScope}>{t("atReasonScope")}</p>
    <label key={eventId + "-category"}>{t("atReasonType")}
      <select name="reasonCategory" required defaultValue={category === "health" ? "" : category ?? "none"}>
        {category === "health" && <option value="" disabled hidden>{t("atReasonChooseAgain")}</option>}
        <option value="none">{t("atReasonOptional")}</option>
        {attendanceReasonInputCategories.map((key) => <option key={key} value={key}>{t(reasonLabels[key])}</option>)}
      </select>
    </label>
    <label key={eventId + "-start"}>{t("atStart")}
      <input name="excuseStartDate" type="date" defaultValue={record?.excuseStartDate || attendanceDate} />
    </label>
    <label key={eventId + "-end"}>{t("atEnd")}
      <input name="excuseEndDate" type="date" defaultValue={record?.excuseEndDate || attendanceDate} />
    </label>
    <label key={eventId + "-note"} className="reason-note-field">{t("atNote")}
      <textarea name="note" defaultValue={text} />
    </label>
  </>;
}
