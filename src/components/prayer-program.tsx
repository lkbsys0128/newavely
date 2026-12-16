"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { Viewer } from "@/lib/member-space";
import { PrivateBoundary } from "./member-space/common";
import { MeetingPrayers } from "./member-space/gatherings";
import { PrayerEntryLinks } from "@/components/prayer-entry-links";
import { useLanguage } from "@/components/language-provider";
import { EditionDate } from "@/components/weekly-edition";
import { WaveLine } from "@/components/wave-line";
import { MemberAvatar } from "./member-avatar";
import { findPrayerLeader, prayerLine, type PrayerLeader } from "@/lib/prayer-leaders";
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
    <div className="web-bulletin-title-top">
      <p className="edition-label" lang="en">NEWAVE · PRAYER</p>
      {children}
    </div>
    <div className="web-bulletin-title">
      <div className="bulletin-edition-heading">
        <EditionDate date={meeting.event_date} />
        <div>
          <h1>{t("prayer")}</h1>
          <p className="web-bulletin-date">
            <span>{t("prayerItemCount").replace("{count}", String(program(meeting.entries, sharing).entries.length))}</span>
            {songs > 0 && <span>{t("prayerSongCount").replace("{count}", String(songs))}</span>}
          </p>
        </div>
      </div>
      <WaveLine />
    </div>
  </header>;
}

function EntryDetail({ entry, leaders }: { entry: PrayerEntry; leaders: PrayerLeader[] }) {
  const { t, locale } = useLanguage();
  if (!entry.detail) return null;
  if (entry.title === "기도") {
    return <p>{entry.detail.split("\n").map((line, i) => {
      const { label, name, key } = prayerLine(line);
      const leader = findPrayerLeader(name, leaders);
      if (!leader?.avatar && !(key && (!name || /\s+-\s+/.test(line)))) {
        return <span className="prayer-line" key={i}>{line}</span>;
      }
      return <span className="prayer-line" key={i}>
        {label && <span>{locale === "en" && key ? t(key) : label}</span>}
        {name && <span className="prayer-leader">
          {leader?.avatar && <MemberAvatar value={leader.avatar} />}
          <span>{name}</span>
        </span>}
      </span>;
    })}</p>;
  }
  if (entry.title === "묵상/나눔") {
    const [passage, ...rest] = entry.detail.split("\n");
    return <p><strong>{passage}</strong>{rest.length > 0 && <span className="prayer-reading">{rest.join("\n")}</span>}</p>;
  }
  return <p>{entry.detail}</p>;
}

function SharingStep({ meeting, viewer, index, entry, leaders }: {
  meeting: PrayerMeeting; viewer: Viewer; index: number; entry: PrayerEntry; leaders: PrayerLeader[];
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const panel = useId();
  return <li className="prayer-worship-row prayer-sharing-step" data-kind="mxSharing">
    <h2>
      <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>
        <span className="web-bulletin-sequence" aria-hidden>{String(index + 1).padStart(2, "0")}</span>
        {t("mxPrayerSharing")}
        <ChevronDown size={19} aria-hidden />
      </button>
    </h2>
    {(entry.detail || entry.sourceUrl) && <div className="prayer-worship-content">
      <EntryDetail entry={entry} leaders={leaders} />
      <PrayerEntryLinks entry={entry} />
    </div>}
    <div className="mx prayer-sharing-panel" id={panel} hidden={!open}>
      {open && (typeof viewer === "string" ? (
        <p>{t(viewer === "guest" ? "mxPrayerSignIn" : "mxPending")}</p>
      ) : (
        <PrivateBoundary actor={viewer}>
          <MeetingPrayers actor={viewer} prayer={meeting.id} date={meeting.event_date} />
        </PrivateBoundary>
      ))}
    </div>
  </li>;
}

export function PrayerProgram({ meeting, leaders = [], viewer }: { meeting: PrayerMeeting; leaders?: PrayerLeader[]; viewer?: Viewer }) {
  const { t, locale } = useLanguage();
  const { entries, slot } = program(meeting.entries, !!viewer);
  return <article className="web-bulletin prayer-worship-program" aria-label={t("prayerOrder")} lang={locale}>
    <ol className="prayer-worship-list">{entries.map((entry, index) => {
      if (index === slot && viewer) return <SharingStep key={meeting.id} meeting={meeting} viewer={viewer}
        index={index} entry={entry} leaders={leaders} />;
      const kind = entry.title === "찬양" ? "prayerSong" : entry.title === "기도" ? "prayerKind"
        : entry.title === "묵상/나눔" ? "prayerReflection" : null;
      return <li className="prayer-worship-row" data-kind={kind} key={index}>
        <h2 className="web-bulletin-row-heading">
          <span className="web-bulletin-sequence" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
          {kind ? <span>{t(kind)}</span> : <span>{entry.title}</span>}
        </h2>
        <div className="prayer-worship-content">
          <EntryDetail entry={entry} leaders={leaders} />
          <PrayerEntryLinks entry={entry} />
        </div>
      </li>;
    })}</ol>
  </article>;
}
