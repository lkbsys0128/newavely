"use client";

import Link from "next/link";
import { ChevronDown, Pencil } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { Locale } from "@/lib/i18n";
import type { MemberStatusMessage } from "@/lib/types";

export function MemberStatusBoard({ messages, recent = false, readOnly = false }: { messages: MemberStatusMessage[] | null; recent?: boolean; readOnly?: boolean }) {
  const { t, locale } = useLanguage();
  const id = recent ? "dashboard-recent-notes" : "member-status-board";
  const headingId = `${id}-title`;
  if (!messages?.length) {
    return (
      <section className="member-status-board empty" id={id} aria-labelledby={headingId} lang={locale}>
        <div>
          <h2 id={headingId}>{readOnly ? t("memberNotesTitle") : t("memberNotesEmpty")}</h2>
          {readOnly ? <p className="meta">{t(messages ? "memberNotesEmpty" : "communityHomeUnavailable")}</p> : null}
        </div>
        {!readOnly ? <Link className="secondary-button" href="/profile#today-message" prefetch={false}>
          {t("writeMyNote")}
        </Link> : null}
      </section>
    );
  }

  const visibleCount = recent ? 3 : 8;
  const remaining = recent ? messages.slice(visibleCount) : [];
  return (
    <section className="member-status-board" id={id} aria-labelledby={headingId} lang={locale}>
      <div className="member-status-board-heading">
        <h2 id={headingId}>{t("memberNotesTitle")}</h2>
        {!readOnly ? <Link className="secondary-button action-icon" href="/profile#today-message" prefetch={false} aria-label={t("writeMyNote")} title={t("writeMyNote")}>
          <Pencil size={17} aria-hidden="true" />
        </Link> : null}
      </div>
      <MemberStatusList messages={messages.slice(0, visibleCount)} locale={locale} />
      {remaining.length > 0 ? (
        <details className="member-status-more">
          <summary>
            <span className="member-status-expand">{t("memberNotesShowMore").replace("{count}", String(remaining.length))}</span>
            <span className="member-status-collapse">{t("memberNotesShowLess")}</span>
            <ChevronDown size={16} aria-hidden="true" />
          </summary>
          <MemberStatusList messages={remaining} locale={locale} />
        </details>
      ) : null}
    </section>
  );
}

function MemberStatusList({ messages, locale }: { messages: MemberStatusMessage[]; locale: Locale }) {
  return (
    <div className="member-status-list">
      {messages.map((message) => (
        <article className="member-status-card" key={message.memberId}>
          <div className="member-status-person">
            <strong>{message.memberName}</strong>
            {message.groupName ? <span>{message.groupName}</span> : null}
          </div>
          <p>{message.message}</p>
          <time dateTime={message.updatedAt}>{formatStatusUpdatedAt(message.updatedAt, locale)}</time>
        </article>
      ))}
    </div>
  );
}

const statusFormatters = new Map<string, Intl.DateTimeFormat>();

export function formatStatusUpdatedAt(value: string, noteLocale?: Locale) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return noteLocale === "en" ? "Just now" : "방금";
  const timeZone = "America/Los_Angeles";
  const key = noteLocale ?? "default";
  if (!statusFormatters.has(key)) statusFormatters.set(key, new Intl.DateTimeFormat(noteLocale === "en" ? "en-US" : "ko-KR", {
    timeZone,
    year: "numeric",
    timeZoneName: noteLocale ? undefined : "short",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }));
  const formatted = statusFormatters.get(key)!.format(date);
  if (!noteLocale) return formatted;
  // Resolve the abbreviation independently from the display language.
  if (!statusFormatters.has("zone")) statusFormatters.set("zone", new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" }));
  const zone = statusFormatters.get("zone")!
    .formatToParts(date).find((part) => part.type === "timeZoneName")?.value;
  return zone ? `${formatted} ${zone}` : formatted;
}
