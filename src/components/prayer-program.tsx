"use client";

import { useId, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from "react";
import { flushSync } from "react-dom";
import Image from "next/image";
import { ChevronDown, X } from "lucide-react";
import type { Viewer } from "@/lib/member-space";
import type { AvatarPreset, MemberAvatar as Avatar } from "@/lib/member-avatar";
import { PrivateBoundary } from "./member-space/common";
import { MeetingPrayers } from "./member-space/gatherings";
import { PrayerEntryLinks } from "@/components/prayer-entry-links";
import { useLanguage } from "@/components/language-provider";
import { EditionDate } from "@/components/weekly-edition";
import { WaveLine } from "@/components/wave-line";
import { MemberAvatar } from "./member-avatar";
import { resolvePrayerLine, type PrayerLeader } from "@/lib/prayer-leaders";
import type { PrayerEntry, PrayerMeeting } from "@/lib/prayer-meetings";

type LeaderProfile = { name: string; duty: string; avatar?: Avatar };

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
        <h1>{t("prayer")}</h1>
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

function EntryDetail({ entry, leaders, publicPresets, profileDialogId, onViewProfile }: {
  entry: PrayerEntry; leaders: PrayerLeader[]; publicPresets?: (AvatarPreset | undefined)[];
  profileDialogId: string; onViewProfile: (profile: LeaderProfile) => void;
}) {
  const { t, locale } = useLanguage();
  if (!entry.detail) return null;
  if (entry.title === "기도") {
    return <p>{entry.detail.split("\n").map((line, i) => {
      const { label, name, key, leader, assigned } = resolvePrayerLine(line, leaders);
      const preset = publicPresets?.[i];
      const avatar: Avatar | undefined = leader?.avatar ?? (preset ? { kind: "preset", preset } : undefined);
      if (!avatar && !assigned && !(label && !name)) {
        return <span className="prayer-line" key={i}>{line}</span>;
      }
      const duty = locale === "en" && key ? t(key) : label || t("prayerKind");
      return <span className={name ? "prayer-line prayer-line-pair" : "prayer-line"} key={i}>
        <span>{duty}</span>
        {name && <button type="button" className="prayer-leader" aria-haspopup="dialog" aria-controls={profileDialogId}
          aria-label={`${name} · ${t("profileView")}`} onClick={() => onViewProfile({ name, duty, avatar })}>
          {name}
        </button>}
      </span>;
    })}</p>;
  }
  if (entry.title === "묵상/나눔") {
    const [passage, ...rest] = entry.detail.split("\n");
    return <p><strong>{passage}</strong>{rest.length > 0 && <span className="prayer-reading">{rest.join("\n")}</span>}</p>;
  }
  return <p>{entry.detail}</p>;
}

export type SharingHandle = { open: () => void; refresh: () => void };

function SharingStep({ meeting, viewer, entry, detail, sharingRef }: {
  sharingRef?: Ref<SharingHandle>;
  meeting: PrayerMeeting; viewer: Viewer; entry: PrayerEntry; detail: ReactNode;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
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
  }), []);
  const panel = useId();
  return <>
    <div className="prayer-worship-content">
      <button ref={toggle} type="button" className="prayer-sharing-toggle" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>
        <strong>{t("mxPrayerSharing")}</strong>
        <ChevronDown size={19} aria-hidden />
      </button>
      {detail}
      <PrayerEntryLinks entry={entry} />
    </div>
    <div className="mx prayer-sharing-panel" id={panel} hidden={!open}>
      {open && (typeof viewer === "string" ? (
        <p>{t(viewer === "guest" ? "mxPrayerSignIn" : "mxPending")}</p>
      ) : (
        <PrivateBoundary actor={viewer}>
          <MeetingPrayers key={version} actor={viewer} prayer={meeting.id} date={meeting.event_date} />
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
  const profileDialog = useRef<HTMLDialogElement>(null);
  const profileDialogId = useId();
  const [profile, setProfile] = useState<LeaderProfile | null>(null);

  function viewProfile(nextProfile: LeaderProfile) {
    const dialog = profileDialog.current;
    if (!dialog) return;
    // Apply the name and close button before the native dialog moves focus.
    flushSync(() => setProfile(nextProfile));
    dialog.showModal();
  }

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
      const detail = entry.detail ? <EntryDetail entry={entry} leaders={leaders} publicPresets={publicPresets}
        profileDialogId={profileDialogId} onViewProfile={viewProfile} /> : null;
      return <li className="prayer-worship-row" data-kind={kind} key={sharing ? meeting.id : index}>
        <span className="web-bulletin-sequence" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
        {kind && !labeledPrayer && (entry.detail || sharing) && <h2 className="prayer-worship-kind">{t(kind)}</h2>}
        {sharing ? <SharingStep meeting={meeting} viewer={sharing} entry={entry} detail={detail} sharingRef={sharingRef} /> :
        <div className="prayer-worship-content">
          {!kind && entry.detail && <h2>{entry.title}</h2>}
          {detail ?? <p>{entry.title}</p>}
          <PrayerEntryLinks entry={entry} />
        </div>}
      </li>;
    })}</ol>
    <dialog ref={profileDialog} id={profileDialogId} className="prayer-profile-card"
      aria-labelledby={profileDialogId + "-name"} aria-describedby={profileDialogId + "-duty"}
      onClose={(event) => { if (!event.currentTarget.open) setProfile(null); }}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      {profile && <div>
        <header className="prayer-profile-card-header">
          <Image src="/newave-icon.png" width={24} height={31} alt="" unoptimized />
          <div>
            <strong lang="en">Newave</strong>
            <span>{t("prayerProfileTitle")}</span>
          </div>
          <button type="button" className="prayer-profile-card-close" aria-label={t("close")}
            onClick={() => profileDialog.current?.close()}><X size={20} aria-hidden="true" /></button>
        </header>
        <div className="prayer-profile-card-body">
          <MemberAvatar value={profile.avatar} size="large" />
          <div>
            <h2 id={profileDialogId + "-name"}>{profile.name}</h2>
            <dl>
              <dt>{t("prayerProfileDuty")}</dt>
              <dd id={profileDialogId + "-duty"}>{profile.duty}</dd>
            </dl>
          </div>
        </div>
      </div>}
    </dialog>
  </article>;
}
