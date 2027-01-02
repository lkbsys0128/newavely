"use client";

import { ListEmptyState } from "@/components/list-empty-state";
import { MemberName } from "@/components/member-name";
import { useId, useRef, useState } from "react";
import { CalendarCheck, Check, Heart, X } from "lucide-react";
import type { Actor } from "@/lib/member-space";
import { useLanguage } from "../language-provider";
import { Heading, PrivateBoundary, Row, Status, useMutation, usePrivate } from "./common";

type Person = { id: string; name: string; group: string | null; selfReported?: boolean };
type Attendance = {
  date: string;
  upcoming: boolean;
  cancelled: boolean;
  confirmed: boolean;
  canShare: boolean;
  canRecord: boolean;
  canSelfRecord?: boolean;
  canConfirmSelf?: boolean;
  canRemoveSelf?: boolean;
  past?: boolean;
  canAssign: boolean;
  selfReported?: boolean;
  roster: Person[] | null;
  delegates: Person[] | null;
};

function personLabel(person: Person) {
  return [person.name, person.group].filter(Boolean).join(" · ");
}

type AttendanceProps = { actor: Actor; prayer: string; onShare?: () => void; onSelfChange?: () => void };

export function PrayerAttendanceDialog({ actor, prayer, onShare, onSelfChange }: AttendanceProps) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [opened, setOpened] = useState(false);
  const label = t("mxPrayerAttendance");
  return <>
    <button type="button" className="mx-note-trigger mx-attendance-trigger" title={label} aria-label={label}
      aria-haspopup="dialog" aria-controls={id} aria-expanded={opened} onClick={() => {
        dialog.current?.showModal();
        setOpened(true);
      }}>
      <CalendarCheck size={22} aria-hidden />
      <small>{label}</small>
    </button>
    <dialog ref={dialog} id={id} className="mx mx-notes" aria-label={label}
      onClose={() => setOpened(false)}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div className="mx-note-panel">
        <header>
          <h3>{label}</h3>
          <button type="button" aria-label={t("close")} title={t("close")} onClick={() => dialog.current?.close()}>
            <X size={22} aria-hidden />
          </button>
        </header>
        {opened && <PrivateBoundary actor={actor}>
          <PrayerAttendance actor={actor} prayer={prayer} inline onSelfChange={onSelfChange}
            onShare={onShare && (() => { dialog.current?.close(); onShare(); })} />
        </PrivateBoundary>}
      </div>
    </dialog>
  </>;
}

export function PrayerAttendance({ actor, prayer, inline = false, dateSelected = false, onShare, onSelfChange }: AttendanceProps & { inline?: boolean; dateSelected?: boolean }) {
  const { t, locale } = useLanguage();
  const view = usePrivate<Attendance>(actor, "prayer_attendance_view", { prayer }, 20000);
  const mutation = useMutation(actor);
  const [announcement, announce] = useState("");

  if (!view.data) return <Status {...view} />;
  const item = view.data;
  const date = new Date(item.date + "T12:00:00Z").toLocaleDateString(locale, {
    dateStyle: "full", timeZone: "UTC",
  });

  function change(op: string, person: Person, message: string, onSuccess?: () => void) {
    announce("");
    void mutation.run(op, { prayer, member: person.id }, () => {
      announce(`${person.name} · ${message}`);
      if (person.id === actor.member) onSelfChange?.();
      onSuccess?.();
      view.reload();
    });
  }

  function confirmAttendee(person: Person, onSuccess?: () => void) {
    if (confirm(`${personLabel(person)}\n${t("mxConfirmAttendee")}`)) {
      change("prayer_attendance_mark", person, t("mxConfirmed"), onSuccess);
    }
  }

  function checkSelf() {
    announce("");
    void mutation.run("prayer_attendance_self", { prayer }, () => {
      view.reload();
      onSelfChange?.();
    });
  }

  return (
    <>
      {!dateSelected && (inline ? <p>{date}</p> : <Heading eyebrow={date} title={t("mxPrayerAttendance")} wave={false} />)}
      {item.past && item.canRecord && <small>{t("mxPastAttendance")}</small>}
      {item.cancelled ? <p>{t("mxCancelled")}</p> : dateSelected && !item.canRecord ? null :
        item.canSelfRecord && (!item.confirmed || (item.selfReported && item.canConfirmSelf)) ? (
        <button className="mx-primary" type="button" disabled={mutation.busy} onClick={checkSelf}>
          <Check size={18} aria-hidden />{t(item.canConfirmSelf ? "mxPrayerSelfConfirm" : "mxPrayerSelfCheck")}
        </button>
      ) : item.confirmed ? (
        <>
          <p className="mx-confirmed" role="status"><Check aria-hidden />
            {t(item.selfReported ? "mxPrayerSelfRecorded" : "mxConfirmed")}
          </p>
          {item.selfReported && <p>{t("mxPrayerSharingNeedsConfirmation")}</p>}
        </>
      ) : <p>{t(item.canRecord ? "mxPrayerAttendanceAskAnother" :
        item.upcoming ? "mxPrayerAttendanceUpcoming" : "mxPrayerAttendancePending")}</p>}
      {announcement && <small role="status">{announcement}</small>}
      {mutation.error && <p role="alert">{t(mutation.error)}</p>}
      {inline && item.canShare && onShare && <Row icon={Heart} title={t("mxPrayerSharing")} onClick={onShare} />}
      {item.roster && (
        <section className="mx-block mx-prayer-attendance" aria-label={t("mxRoster")}>
          <h2>{t("mxRoster")} · {item.roster.length}</h2>
          {item.canRecord && (
            <PersonSearch actor={actor} prayer={prayer} purpose="attendance" busy={mutation.busy}
              selected={item.roster} choose={confirmAttendee} />
          )}
          {!item.roster.length && <p>{t("mxNoRecords")}</p>}
          {item.roster.map((person) => (
            <div className="mx-tools" key={person.id}>
              <span><MemberName id={person.id} name={person.name} />{person.group && " · " + person.group}{person.selfReported && <small>{t("mxPrayerSelfRecorded")}</small>}</span>
              {item.canRecord && person.id !== actor.member && person.selfReported && (
                <button type="button" disabled={mutation.busy}
                  aria-label={`${personLabel(person)} · ${t("mxAddAttendee")}`} onClick={() => confirmAttendee(person)}>
                  {t("mxAddAttendee")}
                </button>
              )}
              {item.canRecord && (person.id !== actor.member || item.canRemoveSelf) && (
                <button type="button" disabled={mutation.busy} title={t("mxPrayerAttendanceRemove")}
                  aria-label={`${personLabel(person)} · ${t("mxPrayerAttendanceRemove")}`} onClick={() => {
                  if (confirm(`${personLabel(person)}\n${t("mxPrayerAttendanceRemoveAsk")}`)) {
                    change("prayer_attendance_remove", person, t("mxPrayerAttendanceRemoved"));
                  }
                }}><X size={18} aria-hidden /></button>
              )}
            </div>
          ))}
        </section>
      )}
      {item.canAssign && (
        <details className="mx-block mx-prayer-attendance">
          <summary>{t("mxPrayerAttendanceDelegates")}</summary>
          <p>{t("mxPrayerAttendanceDelegateHelp")}</p>
          <PersonSearch key={item.delegates?.map((person) => person.id).join(":")}
            actor={actor} prayer={prayer} purpose="delegate" busy={mutation.busy}
            choose={(person) => change("prayer_attendance_grant", person, t("mxPrayerAttendanceGranted"))} />
          {item.delegates?.map((person) => (
            <div className="mx-tools" key={person.id}>
              <span><MemberName id={person.id} name={person.name} />{person.group && " · " + person.group}</span>
              <button type="button" disabled={mutation.busy} onClick={() => {
                if (confirm(`${personLabel(person)}\n${t("mxPrayerAttendanceRevokeAsk")}`)) {
                  change("prayer_attendance_revoke", person, t("mxPrayerAttendanceRevoked"));
                }
              }}>{t("mxPrayerAttendanceRevoke")}</button>
            </div>
          ))}
        </details>
      )}
      {!inline && item.canShare && <Row icon={Heart} title={t("mxPrayerSharing")} href={"/community?prayer=" + prayer} />}
      {!inline && <Row icon={CalendarCheck} title={t("viewPrayerOrder")} href={"/prayer?id=" + prayer} />}
    </>
  );
}

type PersonSearchProps = {
  actor: Actor;
  prayer: string;
  purpose: "attendance" | "delegate";
  busy: boolean;
  selected?: Person[];
  choose: (person: Person, onSuccess?: () => void) => void;
};

function PersonSearch(props: PersonSearchProps) {
  const { t } = useLanguage();
  const [input, setInput] = useState("");
  const field = useRef<HTMLInputElement>(null);
  return (
    <>
      <label className="mx-prayer-attendance-search">
        {t(props.purpose === "attendance" ? "mxFindAttendee" : "mxPrayerAttendanceDelegateSearch")}
        <input ref={field} type="search" value={input} readOnly={props.busy} autoComplete="off" maxLength={100} onChange={(event) => setInput(event.target.value)} />
      </label>
      {input.trim() && <PersonMatches {...props} query={input.trim()} choose={person => props.choose(person, () => {
        setInput("");
        field.current?.focus();
      })} />}
    </>
  );
}

function PersonMatches({ actor, prayer, purpose, busy, selected, choose, query }: PersonSearchProps & { query: string }) {
  const { t } = useLanguage();
  const matches = usePrivate<Person[]>(actor, "prayer_attendance_find", { prayer, purpose, query }, 0, 250);
  if (!matches.data) return <Status {...matches} />;
  if (!matches.data.length) return <ListEmptyState inline message={t("atRosterEmpty")} />;
  return matches.data.map((person) => {
    const marked = selected?.some((entry) => entry.id === person.id && !entry.selfReported);
    return (
      <div className="mx-tools" key={person.id}>
        <span><MemberName id={person.id} name={person.name} />{person.group && " · " + person.group}</span>
        {marked ? <small>{t("mxConfirmed")}</small> : (
          <button type="button" disabled={busy} aria-label={`${personLabel(person)} · ${t(purpose === "attendance" ? "mxAddAttendee" : "mxPrayerAttendanceGrant")}`} onClick={() => choose(person)}>
            {purpose === "attendance" && <Check size={16} aria-hidden />}
            {t(purpose === "attendance" ? "mxAddAttendee" : "mxPrayerAttendanceGrant")}
          </button>
        )}
      </div>
    );
  });
}
