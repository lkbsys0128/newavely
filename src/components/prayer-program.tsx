"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PrayerEntryLinks } from "@/components/prayer-entry-links";
import { useLanguage } from "@/components/language-provider";
import { EditionDate } from "@/components/weekly-edition";
import { WaveLine } from "@/components/wave-line";
import { MemberAvatar } from "./member-avatar";
import { findPrayerLeader, prayerLine, type PrayerLeader } from "@/lib/prayer-leaders";
import type { PrayerEntry, PrayerMeeting } from "@/lib/prayer-meetings";

// This link belongs to the reader, never to public meeting data or AI prompts.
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

export function PrayerProgram({ meeting, leaders = [], sharing = false }: { meeting: PrayerMeeting; leaders?: PrayerLeader[]; sharing?: boolean }) {
  const { t, locale } = useLanguage();
  const { entries, slot } = program(meeting.entries, sharing);
  return <article className="web-bulletin prayer-worship-program" aria-label={t("prayerOrder")} lang={locale}>
    <ol className="prayer-worship-list">{entries.map((entry, index) => {
      const kind = index === slot ? "mxSharing" : entry.title === "찬양" ? "prayerSong" : entry.title === "기도" ? "prayerKind"
        : entry.title === "묵상/나눔" ? "prayerReflection" : null;
      return <li className="prayer-worship-row" data-kind={kind} key={index}>
        <h2 className="web-bulletin-row-heading">
          <span className="web-bulletin-sequence" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
          {kind ? <span>{t(kind)}</span> : <span>{entry.title}</span>}
        </h2>
        <div className="prayer-worship-content">
          {index === slot && <Link className="mx-prayer-board-link" prefetch={false}
            href={meeting.id ? "/community?prayer=" + meeting.id : "/community?kind=prayer"}>
            {t("mxPrayerSharing")} <ArrowUpRight size={17} aria-hidden />
          </Link>}
          <EntryDetail entry={entry} leaders={leaders} />
          <PrayerEntryLinks entry={entry} />
        </div>
      </li>;
    })}</ol>
  </article>;
}
