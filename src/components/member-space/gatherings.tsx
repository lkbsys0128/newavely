"use client";

import { usePageDisclosure } from "@/lib/page-return";
import { MemberName } from "@/components/member-name";
import { TitleHelp } from "@/components/page-help-button";
import { Fragment, useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarCheck, Check, ChevronDown, ChevronRight, Church, CircleCheck, Ellipsis, Heart, LockKeyhole, Plus, RefreshCw, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { WaveLine } from "../wave-line";
import type { Actor, GroupMember, Session, Sessions, Topic } from "@/lib/member-space";
import { MemberAvatar } from "../member-avatar";
import { usePwaUpdateBlocker } from "../pwa-update";
import { useLanguage } from "../language-provider";
import { Heading, Row, Status, useMutation, usePrivate } from "./common";
import { GroupPrayerMoment } from "./group-prayer-moment";
import { GroupPrayerPanel } from "./group-prayers";
import { PrayerByline, PrayerToolbar } from "./prayer-panel";
import { ActionOptions } from "../action-tools";

const states = {
  waiting: "mxWaiting",
  open: "mxOpenNow",
  cancelled: "mxCancelled",
  closed: "mxClosed",
  revoked: "mxRevoked",
  limited: "mxLimited",
} as const;

type WorshipStatus = { state: "open" | "closed" | "confirmed" | "correction" | "unavailable" | "legacy" };

const worshipSummaries = {
  open: "mxOpenNow",
  confirmed: "mxWorshipConfirmed",
  closed: "mxWorshipSunday",
  correction: "mxWorshipReview",
  unavailable: "mxWorshipUnavailable",
  legacy: null,
} as const;

export function SundayWorship({ actor, initiallyExpanded, service }: { actor: Actor; initiallyExpanded?: boolean; service?: string }) {
  const { t } = useLanguage();
  const inline = initiallyExpanded !== undefined;
  const [expanded, setExpanded] = usePageDisclosure("sunday", initiallyExpanded ?? true);
  const panelId = useId();
  const listing = usePrivate<WorshipStatus>(actor, "worship_status", {}, expanded ? 30000 : 0);
  const mutation = useMutation(actor);
  const state = listing.data?.state;
  const confirmed = state === "confirmed";
  const summary = state ? worshipSummaries[state] : null;
  const saving = mutation.busy || listing.refreshing;
  const checkIn = state === "open" && (
    <button className="mx-primary" type="button" disabled={saving} aria-label={t(saving ? "mxWorshipSaving" : "mxCheckWorship")}
      onClick={() => void mutation.run<WorshipStatus>("worship_check", {}, listing.reload)}>
      {t(saving ? "mxWorshipSaving" : inline ? "mxCheck" : "mxCheckWorship")}
    </button>
  );
  const content = state === "legacy" ? <Gatherings actor={actor} kind="worship" /> : (
    <>
      {(!inline || (state && !confirmed && state !== "open")) && (
        <div className="mx-block">
          {!state ? <Status {...listing} /> : state === "open" ? checkIn : (
            <p role="status">{t(confirmed ? "mxWorshipConfirmed" : state === "correction" ? "mxCorrection"
              : state === "closed" ? "mxSundayOnly" : "mxUnavailable")}</p>
          )}
          {!inline && mutation.error && <p role="alert">{t(mutation.error)}</p>}
        </div>
      )}
      <Link href="/space/attendance" prefetch={false}><CalendarCheck size={18} aria-hidden />{t("mxWorshipDone")}</Link>
    </>
  );
  if (!inline) {
    return (
      <>
        {state !== "legacy" && <h1>{t("mxWorship")}<TitleHelp /></h1>}
        {content}
      </>
    );
  }

  return (
    <section className="mx-service" aria-label={t("mxSelfWorship")}>
      <div className="mx-service-lead" data-confirmed={confirmed}>
        <WaveLine />
        <button className="mx-worship-toggle" type="button" aria-expanded={expanded} aria-controls={panelId}
          onClick={() => setExpanded((open) => !open)}>
          <Church size={24} aria-hidden />
          <strong>{t("mxWorship")}</strong>
          <small>{state === "open" && service ? `${t("uiWorshipOpen")} · ${service}`
            : state === "legacy" ? t("mxSelfWorship") : summary ? t(summary) : !listing.error && t("mxLoading")}</small>
        </button>
        {checkIn}
        <span className="mx-worship-check" role="status">
          {confirmed && <><CircleCheck size={18} aria-hidden />{t("mxWorshipConfirmed")}</>}
        </span>
      </div>
      {listing.error && <Status {...listing} />}
      {mutation.error && !confirmed && <p role="alert">{t(mutation.error)}</p>}
      <div id={panelId} className="mx-worship-panel" hidden={!expanded}>
        {expanded && content}
      </div>
    </section>
  );
}

// Current sharing and the older attendee-only group sessions use the same private reader.
export function SharedSessions({ actor, kind, onMyPrayerChanged }: {
  actor: Actor; kind: "group" | "prayer"; onMyPrayerChanged: () => void;
}) {
  const { t, locale } = useLanguage();
  const [selected, select] = useState("");
  const listing = usePrivate<Sessions>(actor, "sessions", {}, selected || kind === "prayer" ? 30000 : 0);
  const [now, setNow] = useState(Date.now);
  const available = (listing.data?.items ?? []).filter(s => s.kind === kind && canReadPrayers(s)
    && s.session && s.until && s.state !== "cancelled" && s.state !== "revoked"
    && Date.parse(s.until) > now);
  const nextExpiry = Math.min(...available.map(s => Date.parse(s.until!)));
  useEffect(() => {
    if (!Number.isFinite(nextExpiry)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, nextExpiry - Date.now()));
    return () => window.clearTimeout(timer);
  }, [nextExpiry]);
  if (!listing.data) return kind === "group" && !listing.error ? null : <Status error={listing.error} reload={listing.reload} />;
  // Never fold an attendee-only group post into the group-wide feed.
  const active = selected ? available.find(s => s.session === selected)
    : kind === "prayer" && available.length === 1 ? available[0] : undefined;
  if (active) return (
    <>
      {selected && <div className="mx-session-back">
        <button type="button" onClick={() => select("")}>{t("mxBack")}</button>
        {kind === "group" && <small>{t("mxGroupLegacy")}</small>}
      </div>}
      <Prayers key={active.session} actor={actor} item={active} onMyPrayerChanged={onMyPrayerChanged}
        archiveDate={new Date(active.date + "T12:00:00Z").toLocaleDateString(locale, {
          month: "short", day: "numeric", timeZone: "UTC",
        })} />
    </>
  );
  if (!available.length) return kind === "group" ? null : <p>{t("mxNoSessions")}</p>;
  return (
    <div className="mx-session-choices">
      {kind === "group" && <small><LockKeyhole size={14} aria-hidden />{t("mxGroupLegacy")}</small>}
      {available.map(s => (
        <button key={s.session} type="button" onClick={() => select(s.session!)}>
          <CalendarCheck size={17} aria-hidden />{new Date(s.date + "T12:00:00Z").toLocaleDateString(locale, {
            month: "long", day: "numeric", weekday: "short", timeZone: "UTC",
          })}<ChevronRight size={16} aria-hidden />
        </button>
      ))}
    </div>
  );
}

export function Gatherings({
  actor,
  kind,
  session,
  prayer,
  shared = false,
  onMyPrayerChanged,
}: {
  actor: Actor;
  kind?: string;
  session?: string;
  prayer?: string;
  shared?: boolean;
  onMyPrayerChanged?: () => void;
}) {
  const { t, locale } = useLanguage();
  const myGroup = kind === "group" && !shared;
  const listing = usePrivate<Sessions>(actor, "sessions", myGroup ? { includeGroup: true } : kind === "prayer" ? { includeUpcomingPrayers: true } : {}, 30000);
  const [selected, select] = useState(session || (prayer ? prayer + ":null" : ""));
  const [reading, read] = useState(!!prayer || !!session);
  const all = listing.data?.items || [];
  const items = all.filter((s) => shared ? canReadPrayers(s) : !kind || s.kind === kind);
  const current = kind === "worship" && !shared
    ? items[0]
    : items.find((s) => s.session === selected || s.source + ":" + s.scope === selected);
  const title = (s: Session) => s.kind === "group" ? s.label + " · " + t("mxGroup")
    : t(s.kind === "worship" ? "mxWorship" : "mxPrayer");
  const stateLabel = (s: Session) => {
    if (s.kind === "prayer" && s.state === "waiting") return t(s.today ? "mxPrayerAttendancePending" : "mxPrayerAttendanceUpcoming");
    if (s.state === "cancelled") {
      if (s.kind === "worship") return t("mxWorshipStopped");
      if (s.kind === "group") return t("mxGroupCheckinCancelled");
    }
    return t(states[s.state]);
  };
  const day = (s: Session) =>
    new Date(s.date + "T12:00:00Z").toLocaleDateString(locale, {
      month: "long",
      day: "numeric",
      weekday: "short",
      timeZone: "UTC",
    });
  function back() {
    if (!shared && reading && current && canReadPrayers(current)) {
      read(false);
      return;
    }
    select("");
    read(false);
    listing.reload();
  }
  const sessionRow = (s: Session) => (
    <Row
      key={s.source + ":" + s.scope}
      icon={s.confirmed ? Check : CalendarCheck}
      title={title(s)}
      sub={day(s) + " · " + (s.confirmed ? t("mxConfirmed") : stateLabel(s))}
      href={s.kind === "worship" ? "/community?kind=worship" : s.kind === "prayer" && !shared ? "/community?attendance=" + s.source : undefined}
      onClick={s.kind === "worship" || (s.kind === "prayer" && !shared) ? undefined : () => {
        select(s.source + ":" + s.scope);
        read(shared);
      }}
    />
  );
  return (
    <>
      {selected && (
        <button type="button" onClick={back}>
          {t(!shared && reading && current && canReadPrayers(current) ? "mxCheckinDetails" : "mxBack")}
        </button>
      )}
      {!shared && !selected && !current && (
        <Heading
          eyebrow={myGroup ? "MY SPACE / MY GROUP" : "COMMUNITY"}
          title={myGroup ? listing.data?.groupName || t("mxMyGroup") : t(
            kind === "prayer" ? "mxPrayer" : kind === "worship" ? "mxWorship" : "mxGather",
          )}
          subtitle={myGroup || kind === "worship" ? undefined : t("mxGatherSub")}
        />
      )}
      {!listing.data ? (
        <Status {...listing} />
      ) : selected || current ? (
        !current ? (
          <p>{t("mxUnavailable")}</p>
        ) : current.kind === "worship" && kind !== "worship" ? (
          <SundayWorship actor={actor} />
        ) : reading && canReadPrayers(current) ? (
          <Prayers key={current.session} actor={actor} item={current} title={title(current)}
            onMyPrayerChanged={onMyPrayerChanged} />
        ) : current.kind === "prayer" ? (
          <Row icon={CalendarCheck} title={t("mxPrayerAttendance")} href={"/community?attendance=" + current.source} />
        ) : (
          <Checkin
            key={current.source + ":" + current.scope}
            actor={actor}
            item={current}
            date={day(current)}
            title={title(current)}
            stateLabel={stateLabel(current)}
            reload={listing.reload}
            read={() => read(true)}
          />
        )
      ) : (
        <>
          {myGroup && !listing.data.groupName && <p>{t("mxNoGroup")}</p>}
          {myGroup && items.some(s => s.today) && <section className="p2-current-meetings" aria-label={t("bulletinCalendarToday")}>
            <h2 className="mx-recent-title">{t("bulletinCalendarToday")}</h2>
            {items.filter(s => s.today).map(sessionRow)}
          </section>}
          {myGroup && listing.data.groupName && (
            <Fragment key={listing.data.groupName}>
              <GroupPrayerMoment actor={actor} />
              <GroupPrayerPanel actor={actor} />
            </Fragment>
          )}
          {myGroup && listing.data.groupMembers && <GroupMembers members={listing.data.groupMembers} />}
          {myGroup && items.some(s => !s.today) && <details className="p2-meeting-history" open>
            <summary>{t("mxGroupMeetings")}</summary>
            {items.filter(s => !s.today).map(sessionRow)}
          </details>}
          {!items.length && (!myGroup || listing.data.groupName) && <p>{t(shared ? "mxNoSessions" : "mxNone")}</p>}
          {!myGroup && items.map(sessionRow)}
          <button type="button" onClick={listing.reload}>
            <RefreshCw size={16} aria-hidden />
            {t("mxRefresh")}
          </button>
          {shared && <EraseClosed actor={actor} onErase={onMyPrayerChanged} />}
          {!shared && kind !== "worship" && <Row href="/prayer" icon={Heart} title={t("mxPrayer")} />}
        </>
      )}
    </>
  );
}

function GroupMembers({ members }: { members: GroupMember[] }) {
  const { t } = useLanguage();
  return (
    <section className="mx-group-members">
      <h2>{t("mxGroupPeople")} <span>{members.length}</span></h2>
      <ul>
        {members.map((member, index) => (
          <li key={index}>
            <MemberAvatar value={member.avatar} />
            <div>
              <strong><MemberName name={member.name} /></strong>
              {(member.leader || member.self) && (
                <small>{[member.leader && t("mxGroupLeader"), member.self && t("mxGroupSelf")].filter(Boolean).join(" · ")}</small>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function EraseClosed({ actor, onErase }: { actor: Actor; onErase?: () => void }) {
  const { t } = useLanguage();
  const { busy, error, run } = useMutation(actor);
  const [done, setDone] = useState(false);
  return (
    <>
      <ActionOptions label={t("mxPrayerManage")} icon={<Ellipsis size={20} aria-hidden />} disabled={busy}>
        <button
          className="danger-text-button"
          type="button"
          disabled={busy}
          onClick={() => {
            if (!confirm(t("mxEraseAsk"))) return;
            setDone(false);
            void run("erase_closed", {}, () => {
              setDone(true);
              onErase?.();
            });
          }}
        >
          <Trash2 size={17} aria-hidden />{t("mxErase")}
        </button>
      </ActionOptions>
      {error && <p role="alert">{t(error)}</p>}
      {done && <p role="status">{t("mxErased")}</p>}
    </>
  );
}

function canReadPrayers(session: Session) {
  return session.kind !== "worship" && session.confirmed && !session.sharingClosed;
}

function Checkin({
  actor,
  item: s,
  date,
  title,
  stateLabel,
  reload,
  read,
}: {
  actor: Actor;
  item: Session;
  date: string;
  title: string;
  stateLabel: string;
  reload: () => void;
  read: () => void;
}) {
  const { t } = useLanguage();
  const [enter, setEnter] = useState(false);
  const worship = s.kind === "worship";
  const sharingEnded = s.sharingClosed || s.state === "cancelled";
  const [code, input] = useState("");
  const { busy, error, run } = useMutation(actor);
  return (
    <>
      <Heading eyebrow={s.date} title={title} subtitle={worship ? undefined : t("mxGatherSub")} wave={!worship} />
      <div className="mx-block">
        <h2>{date}</h2>
        {s.confirmed ? (
          <>
            <p className="mx-confirmed" role="status">
              <Check aria-hidden />
              {t("mxConfirmed")}
            </p>
            {s.kind !== "group" && canReadPrayers(s) && <p>{t("mxConfirmedSub")}</p>}
          </>
        ) : s.state === "open" && s.eligible ? (
          enter ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run("check", { session: s.session, code }, () => {
                  input("");
                  reload();
                });
              }}
            >
              <label>
                {t("mxCode")}
                <input
                  autoComplete="off"
                  spellCheck={false}
                  required
                  minLength={6}
                  maxLength={6}
                  value={code}
                  onChange={(e) => input(e.target.value.toUpperCase())}
                />
              </label>
              <button disabled={busy} className="mx-primary">
                {t(busy ? "mxLoading" : "mxCheck")}
              </button>
              {error && <p role="alert">{t(error)}</p>}
            </form>
          ) : (
            <button className="mx-primary" type="button" onClick={() => setEnter(true)}>
              {t(worship ? "mxCheckWorship" : "mxCheckGroup")}
            </button>
          )
        ) : (
          <p>{stateLabel}</p>
        )}
      </div>
      {worship ? (
        <Row icon={CalendarCheck} title={t("mxWorshipDone")} href="/space/attendance" />
      ) : s.kind === "group" ? (
        <>
          {s.eligible && <GroupPrayerPanel actor={actor} />}
          {!sharingEnded && canReadPrayers(s) && <Row icon={LockKeyhole} title={t("mxGroupLegacy")} onClick={read} />}
        </>
      ) : sharingEnded ? (
        <small>{t("mxSharingEnded")}</small>
      ) : canReadPrayers(s) ? (
        <Row icon={Heart} title={t("mxToday")} sub={t("mxConfirmedSub")} onClick={read} />
      ) : (
        <div className="mx-row">
          <LockKeyhole aria-hidden />
          <span>
            <strong>{t("mxToday")}</strong>
            <small>{t("mxLocked")}</small>
          </span>
        </div>
      )}
      {!worship && !sharingEnded && <small>{t("mxSeparate")}</small>}
      <button type="button" onClick={reload}>
        <RefreshCw size={16} aria-hidden />
        {t("mxRefresh")}
      </button>
      {s.manager && (s.state !== "cancelled" || s.restoreAvailable) && <Host actor={actor} item={s} reload={reload} />}
    </>
  );
}

function Host({ actor, item: s, reload }: { actor: Actor; item: Session; reload: () => void }) {
  const { t } = useLanguage();
  const [code, setCode] = useState("");
  const [show, toggle] = useState(false);
  const { busy, error, run } = useMutation(actor);
  const [revision, bump] = useState(0);
  const cancelled = s.state === "cancelled";
  const closed = s.attendanceClosed ?? (s.state === "closed");
  const reopen = s.kind === "group" && s.today && closed && !cancelled;
  function action(op: string, member?: string) {
    if (op === "cancel") {
      const question = s.kind === "worship" ? "mxStopWorshipAsk" : "mxCancelGroupAsk";
      if (!confirm(t(question))) return;
    }
    if (op === "revoke" && !confirm(t("mxConfirm"))) return;
    void run<{ code?: string }>(op, { session: s.session, source: s.source, scope: s.scope, member }, (r) => {
      if (r.code) setCode(r.code);
      if (op === "cancel" || op === "restore_group") {
        setCode("");
        toggle(false);
      }
      bump((v) => v + 1);
      reload();
    });
  }
  return (
    <details className="mx-block" open={s.restoreAvailable || reopen || !!code || undefined}>
      <summary>{t("mxHost")}</summary>
      {code && !closed && !cancelled && (
        <p role="status">
          {t("mxCode")} <strong className="mx-code">{code}</strong>
        </p>
      )}
      <div className="mx-tools">
        {cancelled ? (
          <button disabled={busy} onClick={() => action("restore_group")} type="button">
            {t("mxRestoreGroup")}
          </button>
        ) : !s.session ? (
          <button disabled={busy || !!code} onClick={() => action("open")}>
            {t("mxOpen")}
          </button>
        ) : (
          <>
            {reopen && (
              <button disabled={busy} onClick={() => action("reopen_group")} type="button">
                {t("mxReopenGroup")}
              </button>
            )}
            {s.today && !closed && (
              <button disabled={busy} onClick={() => action("rotate")}>
                {t("mxRotate")}
              </button>
            )}
            <button disabled={busy} onClick={() => toggle((v) => !v)} aria-expanded={show}>
              {t("mxRoster")}
            </button>
            {s.canCancel !== false && <button disabled={busy} onClick={() => action("cancel")}>
              {t(s.kind === "worship" ? "mxStopWorship" : "mxCancelGroup")}
            </button>}
          </>
        )}
      </div>
      {error && <p role="alert">{t(error)}</p>}
      {show && s.session && !cancelled && (
        <Roster
          actor={actor}
          session={s.session}
          key={revision}
          busy={busy}
          revoke={s.kind === "worship" ? undefined : (member) => action("revoke", member)}
        />
      )}
    </details>
  );
}

function Roster({
  actor,
  session,
  busy,
  revoke,
}: {
  actor: Actor;
  session: string;
  busy: boolean;
  revoke?: (member: string) => void;
}) {
  const { t } = useLanguage();
  const result = usePrivate<{ member: string; name: string }[]>(actor, "roster", { session }, 20000);
  if (!result.data) return <Status {...result} />;
  return result.data.length ? (
    result.data.map((r) => (
      <div key={r.member} className="mx-tools">
        <MemberName id={r.member} name={r.name} />
        {revoke && <button disabled={busy} onClick={() => revoke(r.member)}>
          {t("mxRevoke")}
        </button>}
      </div>
    ))
  ) : (
    <p>{t("mxNoRecords")}</p>
  );
}

type PrayerTools = { tools?: HTMLDivElement | null };

// Render the current private reader's controls in the sticky row, without another subscription.
function ReadingTools({ tools, read }: PrayerTools & {
  read: { reload: () => void; refreshing: boolean };
}) {
  const { t } = useLanguage();
  if (!tools) return null;
  return createPortal(
    <button type="button" title={t("mxRefresh")} aria-label={t("mxRefresh")}
      aria-busy={read.refreshing} disabled={read.refreshing} onClick={read.reload}>
      <RefreshCw size={18} aria-hidden />
    </button>, tools
  );
}

export function MeetingPrayers({ actor, prayer, date, tools }: PrayerTools & { actor: Actor; prayer: string; date: string }) {
  const { t } = useLanguage();
  const listing = usePrivate<Sessions>(actor, "sessions", { includeUpcomingPrayers: true }, 30000);
  if (!listing.data) return <Status {...listing} />;
  const item = listing.data.items.find(s => s.kind === "prayer" && s.source === prayer && s.date === date);
  if (!item || !item.session || !canReadPrayers(item) || item.sharingClosed || item.state === "cancelled" || item.state === "revoked") {
    const message = !item || item.sharingClosed ? "mxPrayerUnavailable"
      : item.state === "cancelled" || item.state === "revoked" ? states[item.state]
      : item.state === "waiting" && !item.today ? "mxPrayerAttendanceUpcoming" : "mxPrayerUnconfirmed";
    return <><ReadingTools tools={tools} read={listing} /><p>{t(message)}</p></>;
  }
  return <Prayers key={item.session} actor={actor} item={item} tools={tools} />;
}

type PrayerProps = PrayerTools & { actor: Actor; item: Session; title?: string; archiveDate?: string; onMyPrayerChanged?: () => void };

function Prayers(props: PrayerProps) {
  const { t } = useLanguage();
  const until = props.item.until;
  const [expired, expire] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => expire(true), Math.max(0, Date.parse(until!) - Date.now()));
    return () => clearTimeout(timer);
  }, [until]);
  if (expired) return <p>{t("mxUnavailable")}</p>;
  return <ActivePrayers {...props} />;
}

function ActivePrayers({ actor, item, title, tools, archiveDate, onMyPrayerChanged }: PrayerProps) {
  const { locale, t } = useLanguage();
  const session = item.session;
  const result = usePrivate<Topic[]>(actor, item.board ? "board" : "prayers", { session }, 15000);
  const { busy, error, run } = useMutation(actor);
  const [draft, setDraft] = useState<{ body: string; revision: string | null; member?: string }>();
  const [consent, agree] = useState(false);
  usePwaUpdateBlocker(!!draft || busy);
  const privacyHintId = useId();
  const deadline = new Date(item.until!);
  const mine = result.data?.find((p) => p.mine);
  const inlineEntry = !archiveDate && item.board && mine && !mine.body && !draft?.member;
  const edit = draft ?? (inlineEntry ? { body: "", revision: null, member: undefined } : undefined);
  function done() {
    setDraft(undefined);
    agree(false);
    result.reload();
  }
  function savedMyPrayer() {
    done();
    onMyPrayerChanged?.();
  }
  const cancel = <button type="button" disabled={busy} onClick={done}>{t("mxCancel")}</button>;
  const submit = <button className="mx-primary" disabled={busy || !consent || !edit?.body.trim()}>{t("mxShare")}</button>;
  const editor = edit && (
        <form
          className={archiveDate ? "mx-group-editor" : undefined} data-pwa-managed
          data-editor-active={archiveDate ? "true" : undefined}
          onSubmit={(e) => {
            e.preventDefault();
            if (!consent || !edit.body.trim()) return;
            void run(edit.member ? "share_for" : "share", { ...edit, session, consent }, edit.member ? done : savedMyPrayer);
          }}
        >
          <label>
            {archiveDate ? <span>{edit.member ? t("mxAddFor") : t("mxMyPrayer")} · {archiveDate}</span>
              : t(inlineEntry ? "mxMyPrayer" : "mxToday")}
            <textarea
              required
              maxLength={1500}
              rows={archiveDate ? 4 : inlineEntry ? 3 : 5}
              autoComplete="off"
              spellCheck={false}
              value={edit.body}
              aria-describedby={privacyHintId}
              disabled={busy}
              onChange={(e) => setDraft({ ...edit, body: e.target.value })}
            />
          </label>
          <small id={privacyHintId} lang={locale}>{t("mxPrivacy")}</small>
          {draft && <>
            <label className="mx-consent">
              <input type="checkbox" checked={consent} required onChange={(e) => agree(e.target.checked)} />
              {t(edit.member ? "mxDelegateConsent" : item.board ? "mxBoardConsent" : "mxConsent")}
            </label>
            {archiveDate ? <div className="mx-group-submit">{cancel}{submit}</div> : <>{submit}{cancel}</>}
            {error && <p role="alert">{t(error)}</p>}
          </>}
        </form>
  );
  if (!result.data) return <Status error={result.error} reload={result.reload} />;
  const shared = result.data.filter(p => p.body);
  const pending = result.data.filter(p => !p.body && !p.mine);
  function topic(p: Topic, index: number) {
    const delegate = item.board && item.manager && !p.mine && p.member;
    const editing = edit && (edit.member ? edit.member === p.member : p.mine);
    function startEditing() {
      agree(false);
      setDraft({ body: p.body || "", revision: p.revision, member: delegate || undefined });
    }
    function withdraw() {
      if (confirm(t("mxWithdrawAsk"))) void run("withdraw", { session, revision: p.revision }, savedMyPrayer);
    }
    return (
      <article key={p.mine ? "mine" : p.member || p.revision || index} className="mx-topic">
        {archiveDate && p.body ? (
          <PrayerByline member={p.member} name={p.name} avatar={p.avatar} until={item.until!} busy={busy}
            edit={!edit && (p.mine || delegate) ? startEditing : undefined}
            remove={p.mine ? withdraw : undefined} />
        ) : <div className="mx-topic-line">
          <h2><MemberAvatar value={p.avatar} /><MemberName id={p.member} name={p.name} /></h2>
          {!editing && (p.mine || delegate) && (
            <button type="button" disabled={busy || !!draft} onClick={startEditing}>
              {t(p.body ? "mxEdit" : delegate ? "mxAddFor" : "mxAdd")}
            </button>
          )}
        </div>}
        {editing ? editor : <>
          {p.body && <p className="mx-body">{p.body}</p>}
          {p.managed && <small>{t("mxManaged")}</small>}
          {!archiveDate && p.body && p.mine && (
            <button type="button" disabled={busy || !!edit} onClick={withdraw}>{t("mxWithdraw")}</button>
          )}
        </>}
      </article>
    );
  }
  return (
    <>
      {title && <Heading eyebrow={item.date + " · " + title} title={t("mxMutual")} wave={false} />}
      <ReadingTools tools={tools} read={result} />
      {archiveDate ? (
        <PrayerToolbar audience={archiveDate + " · " + t("mxAttendeesOnly")} busy={busy} refresh={result.reload}
          write={!edit && !mine?.body && (!item.board || mine)
            ? () => setDraft({ body: "", revision: mine?.revision ?? null }) : undefined} />
      ) : <div className="mx-topic-access">
        <small>
          <Users aria-hidden size={16} />
          {t("mxOnly")}
        </small>
        <small>
          {t("mxUntil")} ·{" "}
          {deadline.toLocaleString(locale, {
            timeZone: "America/Los_Angeles",
            dateStyle: "medium",
            timeStyle: "short", hour12: true,
          })}
        </small>
      </div>}
      {archiveDate ? !mine?.body && !edit?.member && editor : mine && !mine.body && topic(mine, 0)}
      {!shared.length && (!archiveDate || !edit) && <p>{t("mxNoPrayer")}</p>}
      <div className="mx-topic-list">{shared.map(topic)}</div>
      {pending.length > 0 && <details className="mx-topic-pending">
        <summary>{t("mxAwaitingPrayer")} ({pending.length})<ChevronDown size={17} aria-hidden /></summary>
        {pending.map(topic)}
      </details>}
      {!archiveDate && !item.board && !mine && (editor || (
        <button className="mx-primary" type="button" onClick={() => setDraft({ body: "", revision: null })}>
          <Plus aria-hidden />
          {t("mxAdd")}
        </button>
      ))}
      {!draft && error && <p role="alert">{t(error)}</p>}
    </>
  );
}
