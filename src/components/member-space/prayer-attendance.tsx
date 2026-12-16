"use client";

import { useState } from "react";
import { CalendarCheck, Check, Heart } from "lucide-react";
import type { Actor } from "@/lib/member-space";
import { useLanguage } from "../language-provider";
import { Heading, Row, Status, useMutation, usePrivate } from "./common";

type Person = { id: string; name: string; group: string | null };
type Attendance = {
  date: string;
  upcoming: boolean;
  cancelled: boolean;
  confirmed: boolean;
  canShare: boolean;
  canRecord: boolean;
  canAssign: boolean;
  roster: Person[] | null;
  delegates: Person[] | null;
};

function personLabel(person: Person) {
  return [person.name, person.group].filter(Boolean).join(" · ");
}

export function PrayerAttendance({ actor, prayer }: { actor: Actor; prayer: string }) {
  const { t, locale } = useLanguage();
  const view = usePrivate<Attendance>(actor, "prayer_attendance_view", { prayer }, 20000);
  const mutation = useMutation(actor);
  const [announcement, announce] = useState("");

  if (!view.data) return <Status {...view} />;
  const item = view.data;
  const date = new Date(item.date + "T12:00:00Z").toLocaleDateString(locale, {
    dateStyle: "full", timeZone: "UTC",
  });

  function change(op: string, person: Person, message: string) {
    announce("");
    void mutation.run(op, { prayer, member: person.id }, () => {
      announce(`${person.name} · ${message}`);
      view.reload();
    });
  }

  return (
    <>
      <Heading eyebrow={date} title={t("mxPrayerAttendance")} wave={false} />
      {item.cancelled ? <p>{t("mxCancelled")}</p> : item.confirmed ? (
        <p className="mx-confirmed"><Check aria-hidden />{t("mxConfirmed")}</p>
      ) : <p>{t(item.upcoming ? "mxPrayerAttendanceUpcoming" : "mxPrayerAttendancePending")}</p>}
      {announcement && <small role="status">{announcement}</small>}
      {mutation.error && <p role="alert">{t(mutation.error)}</p>}
      {item.canAssign && (
        <details className="mx-block mx-prayer-attendance">
          <summary>{t("mxPrayerAttendanceDelegates")}</summary>
          <p>{t("mxPrayerAttendanceDelegateHelp")}</p>
          <PersonSearch key={item.delegates?.map((person) => person.id).join(":")}
            actor={actor} prayer={prayer} purpose="delegate" busy={mutation.busy}
            choose={(person) => change("prayer_attendance_grant", person, t("mxPrayerAttendanceGranted"))} />
          {item.delegates?.map((person) => (
            <div className="mx-tools" key={person.id}>
              <span>{personLabel(person)}</span>
              <button type="button" disabled={mutation.busy} onClick={() => {
                if (confirm(`${personLabel(person)}\n${t("mxPrayerAttendanceRevokeAsk")}`)) {
                  change("prayer_attendance_revoke", person, t("mxPrayerAttendanceRevoked"));
                }
              }}>{t("mxPrayerAttendanceRevoke")}</button>
            </div>
          ))}
        </details>
      )}
      {item.roster && (
        <section className="mx-block mx-prayer-attendance" aria-label={t("mxRoster")}>
          <h2>{t("mxRoster")} · {item.roster.length}</h2>
          {item.canRecord && (
            <PersonSearch actor={actor} prayer={prayer} purpose="attendance" busy={mutation.busy}
              selected={item.roster} choose={(person) => {
                if (confirm(`${personLabel(person)}\n${t("mxConfirmAttendee")}`)) {
                  change("prayer_attendance_mark", person, t("mxConfirmed"));
                }
              }} />
          )}
          {!item.roster.length && <p>{t("mxNoRecords")}</p>}
          {item.roster.map((person) => (
            <div className="mx-tools" key={person.id}>
              <span>{personLabel(person)}</span>
              {item.canRecord && person.id !== actor.member && (
                <button type="button" disabled={mutation.busy} onClick={() => {
                  if (confirm(`${personLabel(person)}\n${t("mxPrayerAttendanceRemoveAsk")}`)) {
                    change("prayer_attendance_remove", person, t("mxPrayerAttendanceRemoved"));
                  }
                }}>{t("mxPrayerAttendanceRemove")}</button>
              )}
            </div>
          ))}
        </section>
      )}
      {item.canShare && <Row icon={Heart} title={t("mxPrayerSharing")} href={"/community?prayer=" + prayer} />}
      <Row icon={CalendarCheck} title={t("viewPrayerOrder")} href={"/prayer?id=" + prayer} />
    </>
  );
}

type PersonSearchProps = {
  actor: Actor;
  prayer: string;
  purpose: "attendance" | "delegate";
  busy: boolean;
  selected?: Person[];
  choose: (person: Person) => void;
};

function PersonSearch(props: PersonSearchProps) {
  const { t } = useLanguage();
  const [input, setInput] = useState("");
  return (
    <>
      <label className="mx-prayer-attendance-search">
        {t(props.purpose === "attendance" ? "mxFindAttendee" : "mxPrayerAttendanceDelegateSearch")}
        <input type="search" value={input} autoComplete="off" maxLength={100} onChange={(event) => setInput(event.target.value)} />
      </label>
      {input.trim() && <PersonMatches {...props} query={input.trim()} />}
    </>
  );
}

function PersonMatches({ actor, prayer, purpose, busy, selected, choose, query }: PersonSearchProps & { query: string }) {
  const { t } = useLanguage();
  const matches = usePrivate<Person[]>(actor, "prayer_attendance_find", { prayer, purpose, query }, 0, 250);
  if (!matches.data) return <Status {...matches} />;
  if (!matches.data.length) return <p>{t("mxNoRecords")}</p>;
  return matches.data.map((person) => {
    const marked = selected?.some((entry) => entry.id === person.id);
    return (
      <div className="mx-tools" key={person.id}>
        <span>{personLabel(person)}</span>
        {marked ? <small>{t("mxConfirmed")}</small> : (
          <button type="button" disabled={busy} aria-label={`${personLabel(person)} · ${t(purpose === "attendance" ? "mxAddAttendee" : "mxPrayerAttendanceGrant")}`} onClick={() => choose(person)}>
            {t(purpose === "attendance" ? "mxAddAttendee" : "mxPrayerAttendanceGrant")}
          </button>
        )}
      </div>
    );
  });
}
