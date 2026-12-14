"use client";

import type { ReactNode } from "react";
import { PrayerEntryLinks } from "@/components/prayer-entry-links";
import { useLanguage } from "@/components/language-provider";
import { EditionDate } from "@/components/weekly-edition";
import { WaveLine } from "@/components/wave-line";
import type { PrayerEntry, PrayerMeeting } from "@/lib/prayer-meetings";

export function PrayerMasthead({ meeting, children }: { meeting: PrayerMeeting; children: ReactNode }) {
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
            <span>{t("prayerItemCount").replace("{count}", String(meeting.entries.length))}</span>
            {songs > 0 && <span>{t("prayerSongCount").replace("{count}", String(songs))}</span>}
          </p>
        </div>
      </div>
      <WaveLine />
    </div>
  </header>;
}

function EntryDetail({ entry }: { entry: PrayerEntry }) {
  const { t, locale } = useLanguage();
  if (!entry.detail) return null;
  if (entry.title === "기도") {
    return <p>{entry.detail.split("\n").map((line, i) => {
      // Only split the familiar "기도 - 담당자" notation, never arbitrary hyphens.
      const pair = /^(시작|릴레이|통성|마무리) ?기도(?:\s+-\s+(.+))?$/.exec(line);
      if (!pair) return <span className="prayer-line" key={i}>{line}</span>;
      const key = pair[1] === "시작" ? "prayerOpening" : pair[1] === "릴레이" ? "prayerRelay"
        : pair[1] === "통성" ? "prayerTogether" : "prayerClosing";
      return <span className="prayer-line" key={i}>
        {locale === "ko" ? line.split(/\s+-\s+/, 1)[0] : t(key)}
        {pair[2] && <span className="prayer-leader">{pair[2]}</span>}
      </span>;
    })}</p>;
  }
  if (entry.title === "묵상/나눔") {
    const [passage, ...rest] = entry.detail.split("\n");
    return <p><strong>{passage}</strong>{rest.length > 0 && <span className="prayer-reading">{rest.join("\n")}</span>}</p>;
  }
  return <p>{entry.detail}</p>;
}

export function PrayerProgram({ meeting }: { meeting: PrayerMeeting }) {
  const { t, locale } = useLanguage();
  return <article className="web-bulletin prayer-worship-program" aria-label={t("prayerOrder")} lang={locale}>
    <ol className="prayer-worship-list">{meeting.entries.map((entry, index) => {
      const kind = entry.title === "찬양" ? "prayerSong" : entry.title === "기도" ? "prayerKind"
        : entry.title === "묵상/나눔" ? "prayerReflection" : null;
      return <li className="prayer-worship-row" data-kind={kind} key={index}>
        <h2 className="web-bulletin-row-heading">
          <span className="web-bulletin-sequence" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
          {kind ? <span>{t(kind)}</span> : <span>{entry.title}</span>}
        </h2>
        <div className="prayer-worship-content">
          <EntryDetail entry={entry} />
          <PrayerEntryLinks entry={entry} />
        </div>
      </li>;
    })}</ol>
  </article>;
}
