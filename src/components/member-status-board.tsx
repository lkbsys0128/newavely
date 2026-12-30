"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown, Pencil } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { Locale } from "@/lib/i18n";
import type { MemberStatusMessage } from "@/lib/types";
import styles from "./community-home.module.css";

export function MemberStatusBoard({ messages, recent = false, readOnly = false }: { messages: MemberStatusMessage[] | null; recent?: boolean; readOnly?: boolean }) {
  const { t, locale } = useLanguage();
  const [expanded, setExpanded] = useState(false);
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
  const remaining = recent ? messages.length - visibleCount : 0;
  const listId = `${id}-list`;
  const toggle = {
    "aria-controls": listId,
    "aria-expanded": expanded,
    onClick: () => setExpanded(open => !open),
  };
  return (
    <section className="member-status-board" id={id} aria-labelledby={headingId} lang={locale}>
      <div className="member-status-board-heading">
        <h2 id={headingId}>{remaining > 0 ? (
          <button type="button" className={styles.expandTitle} {...toggle}>
            {t("memberNotesTitle")}<ChevronDown size={18} aria-hidden />
          </button>
        ) : t("memberNotesTitle")}</h2>
        {!readOnly ? <Link className="secondary-button action-icon" href="/profile#today-message" prefetch={false} aria-label={t("writeMyNote")} title={t("writeMyNote")}>
          <Pencil size={17} aria-hidden="true" />
        </Link> : null}
      </div>
      <MemberStatusList id={listId} messages={expanded && recent ? messages : messages.slice(0, visibleCount)} locale={locale} />
      {remaining > 0 ? (
        <button type="button" className={styles.notesExpand} {...toggle}>
          {expanded ? t("memberNotesShowLess") : t("memberNotesShowMore").replace("{count}", String(remaining))}
          <ChevronDown size={16} aria-hidden />
        </button>
      ) : null}
    </section>
  );
}

function MemberStatusList({ id, messages, locale }: { id: string; messages: MemberStatusMessage[]; locale: Locale }) {
  return (
    <div className="member-status-list" id={id}>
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
    hour: "numeric", hour12: true,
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
