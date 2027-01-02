"use client";

import { usePageDisclosure } from "@/lib/page-return";
import { authoredLanguage } from "@/lib/content-language";
import { MemberName } from "@/components/member-name";
import { TitleHelp } from "@/components/page-help-button";
import { useId, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from "react";
import { ChevronDown } from "lucide-react";
import type { Viewer } from "@/lib/member-space";
import type { MemberAvatar as Avatar } from "@/lib/member-avatar";
import { PrivateBoundary } from "./member-space/common";
import { MeetingPrayers } from "./member-space/gatherings";
import { PrayerEntryLinks } from "@/components/prayer-entry-links";
import { useLanguage } from "@/components/language-provider";
import { EditionDate } from "@/components/weekly-edition";
import { WaveLine } from "@/components/wave-line";
import { MemberAvatar } from "./member-avatar";
import { displayPrayerLabel, resolvePrayerLine, type PrayerLeader } from "@/lib/prayer-leaders";
import type { PrayerEntry, PrayerMeeting } from "@/lib/prayer-meetings";

// The sharing step belongs to the reader, never to public meeting data or AI prompts.
function program(entries: PrayerEntry[], sharing: boolean) {
  if (!sharing) return { entries, slot: -1 };
  const existing = entries.findIndex(e => /^기도\s*제목\s*(나눔|공유)?$/.test(e.title.trim()));
  if (existing !== -1) return { entries, slot: existing };
  const after = entries.findIndex(e => e.title === "묵상/나눔");
  const slot = after < 0 ? entries.length : after + 1;
  const rows = entries.slice();
  rows.splice(slot, 0, { title: "기도제목 나눔", detail: "" });
  return { entries: rows, slot };
}

export function PrayerMasthead({ meeting, children, sharing = false }: { meeting: PrayerMeeting; children: ReactNode; sharing?: boolean }) {
  const { t, locale } = useLanguage();
  const songs = meeting.entries.filter(entry => entry.title === "찬양").length;
  return <header className="web-bulletin-masthead prayer-masthead" lang={locale}>
    <div className="web-bulletin-title">
      <div className="reader-title-bar">
        <h1>{t("prayer")}<TitleHelp /></h1>
        {children}
      </div>
      <p className="web-bulletin-date"><EditionDate date={meeting.event_date} inline /></p>
      <p className="web-bulletin-date">
        {songs > 0 && <span>{t("prayerSongCount").replace("{count}", String(songs))}</span>}
        <span>{t("prayerItemCount").replace("{count}", String(program(meeting.entries, sharing).entries.length))}</span>
      </p>
      <WaveLine />
    </div>
  </header>;
}

function PrayerLeaderName({ name, label, avatar }: { name: string; label: string; avatar: Avatar }) {
  const { t } = useLanguage();
  const id = useId();
  const card = useRef<HTMLSpanElement>(null);
  const preview = useRef(false);

  function peek(button: HTMLButtonElement) {
    if (!card.current?.showPopover || card.current.matches(":popover-open")) return;
    preview.current = true;
    card.current.showPopover({ source: button });
  }

  return <span className="prayer-leader" onPointerLeave={event => {
    if (event.pointerType === "mouse" && preview.current && !event.currentTarget.matches(":focus-within")) {
      card.current?.hidePopover();
    }
  }}>
    <button type="button" className="prayer-leader-name" popoverTarget={id}
      aria-label={`${name} · ${t("profileView")}`}
      onPointerEnter={event => { if (event.pointerType === "mouse") peek(event.currentTarget); }}
      onFocus={event => { if (event.currentTarget.matches(":focus-visible")) peek(event.currentTarget); }}
      onBlur={() => card.current?.hidePopover?.()}
      onClick={event => {
        // A first click keeps the hover/focus preview open; the next toggles it closed.
        if (preview.current && card.current?.matches(":popover-open")) event.preventDefault();
        preview.current = false;
      }}>{name}</button>
    <span ref={card} id={id} popover="auto" role="group" aria-label={name} className="prayer-leader-card"
      onBeforeToggle={event => { if (event.newState === "closed") preview.current = false; }}>
      <MemberAvatar value={avatar} size="large" />
      <span><strong>{name}</strong><small>{label}</small></span>
    </span>
  </span>;
}

function EntryDetail({ entry, leaders, publicPresets, registered }: {
  registered: boolean;
  entry: PrayerEntry; leaders: PrayerLeader[]; publicPresets?: (Avatar["preset"] | undefined)[];
}) {
  const { t, locale } = useLanguage();
  if (!entry.detail) return null;
  if (entry.title === "기도") {
    return <p>{entry.detail.split("\n").map((line, i) => {
      const { label, name, key, leader, assigned } = resolvePrayerLine(line, leaders);
      const preset = publicPresets?.[i];
      const avatar: Avatar | undefined = leader?.avatar ?? (preset ? { kind: "preset", preset } : undefined);
      if (!avatar && !assigned && !(label && !name)) {
        return <span className="prayer-line" key={i} lang={authoredLanguage(displayPrayerLabel(line))}>{displayPrayerLabel(line)}</span>;
      }
      const heading = locale === "en" && key ? t(key) : label || t("prayerKind");
      return <span className={name ? "prayer-line prayer-line-pair" : "prayer-line"} key={i}>
        <span lang={authoredLanguage(heading)}>{heading}</span>
        {name && (registered
          ? <span className="prayer-leader"><MemberName className="prayer-leader-name" name={leader?.name ?? name}>{name}</MemberName></span>
          : avatar ? <PrayerLeaderName name={name} label={heading} avatar={avatar} />
          : <span className="prayer-leader">{name}</span>)}
      </span>;
    })}</p>;
  }
  if (entry.title === "묵상/나눔") {
    const [passage, ...rest] = entry.detail.split("\n");
    return <p><strong lang={authoredLanguage(passage)}>{passage}</strong>{rest.length > 0 && <span className="prayer-reading" lang={authoredLanguage(rest.join("\n"))}>{rest.join("\n")}</span>}</p>;
  }
  return <p lang={authoredLanguage(entry.detail)}>{entry.detail}</p>;
}

export type SharingHandle = { open: () => void; refresh: () => void };

function SharingStep({ meeting, viewer, entry, detail, sharingRef, sequence }: {
  sharingRef?: Ref<SharingHandle>;
  sequence: ReactNode;
  meeting: PrayerMeeting; viewer: Viewer; entry: PrayerEntry; detail: ReactNode;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = usePageDisclosure("sharing", false);
  const [tools, setTools] = useState<HTMLDivElement | null>(null);
  const [version, setVersion] = useState(0);
  const toggle = useRef<HTMLButtonElement>(null);
  useImperativeHandle(sharingRef, () => ({
    open() {
      setOpen(true);
      toggle.current?.focus({ preventScroll: true });
      toggle.current?.scrollIntoView({ block: "center" });
    },
    // Recheck the private session immediately after the viewer's attendance changes.
    refresh() { setVersion(value => value + 1); },
  }), [setOpen]);
  const panel = useId();
  function togglePanel() {
    const row = toggle.current?.closest("li");
    if (open && row && row.getBoundingClientRect().top < 0) {
      requestAnimationFrame(() => row.scrollIntoView({ block: "start", behavior: "instant" }));
    }
    setOpen(!open);
  }
  return <>
    <div className="prayer-sharing-bar" data-open={open}>
      {sequence}
      <div className="prayer-worship-content">
        <button ref={toggle} type="button" className="prayer-sharing-toggle" aria-expanded={open} aria-controls={panel} onClick={togglePanel}>
          <strong>{t("mxPrayerSharing")}</strong>
          <ChevronDown size={19} aria-hidden />
        </button>
      </div>
      {!open && <h2 className="prayer-worship-kind">{t("prayerReflection")}</h2>}
      <div ref={setTools} className="prayer-sharing-tools" />
    </div>
    <div className="prayer-sharing-intro">{detail}<PrayerEntryLinks entry={entry} /></div>
    <div className="mx prayer-sharing-panel" id={panel} hidden={!open}>
      {open && (typeof viewer === "string" ? (
        <p>{t(viewer === "guest" ? "mxPrayerSignIn" : "mxPending")}</p>
      ) : (
        <PrivateBoundary key={viewer.account + viewer.member} actor={viewer}>
          <MeetingPrayers key={version} actor={viewer} prayer={meeting.id} date={meeting.event_date} tools={tools} />
        </PrivateBoundary>
      ))}
    </div>
  </>;
}

export function PrayerProgram({ meeting, leaders = [], viewer, sharingRef }: {
  meeting: PrayerMeeting; leaders?: PrayerLeader[]; viewer?: Viewer; sharingRef?: Ref<SharingHandle>;
}) {
  const { t, locale } = useLanguage();
  const { entries, slot } = program(meeting.entries, !!viewer);

  return <article className="web-bulletin prayer-worship-program" aria-label={t("prayerOrder")} lang={locale}>
    <ol className="prayer-worship-list">{entries.map((entry, index) => {
      const sharing = index === slot && viewer;
      const kind = sharing || entry.title === "묵상/나눔" ? "prayerReflection"
        : entry.title === "찬양" ? "prayerSong" : entry.title === "기도" ? "prayerKind" : null;
      const publicAvatars = meeting.leader_avatars;
      const sourceIndex = publicAvatars ? meeting.entries.indexOf(entry) : -1;
      const publicPresets = publicAvatars && kind === "prayerKind"
        ? entry.detail.split("\n").map((_, line) => publicAvatars[sourceIndex + ":" + line])
        : undefined;
      const labeledPrayer = kind === "prayerKind" && entry.detail.split("\n").some((line, lineIndex) => {
        const { label, leader } = resolvePrayerLine(line, leaders);
        return label || leader?.avatar || publicPresets?.[lineIndex];
      });
      const detail = entry.detail ? <EntryDetail entry={entry} registered={typeof viewer === "object"} leaders={leaders} publicPresets={publicPresets} /> : null;
      const sequence = <span className="web-bulletin-sequence" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>;
      return <li className="prayer-worship-row" data-kind={kind} data-sharing={sharing ? "true" : undefined} key={sharing ? meeting.id : index}>
        {sharing ? <SharingStep meeting={meeting} viewer={sharing} entry={entry} sequence={sequence} detail={detail} sharingRef={sharingRef} /> : <>
        {sequence}
        {kind && !labeledPrayer && entry.detail && <h2 className="prayer-worship-kind">{t(kind)}</h2>}
        <div className="prayer-worship-content">
          {!kind && entry.detail && <h2>{displayPrayerLabel(entry.title)}</h2>}
          {detail ?? <p>{displayPrayerLabel(entry.title)}</p>}
          <PrayerEntryLinks entry={entry} />
        </div></>}
      </li>;
    })}</ol>
  </article>;
}
