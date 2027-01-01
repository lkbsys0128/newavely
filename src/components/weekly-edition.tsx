"use client";

import Link from "next/link";
import art from "./bulletin-art.module.css";
import { ChevronRight } from "lucide-react";
import { useLanguage } from "./language-provider";
import { editionDateParts, editionDayLabel } from "@/lib/weekly-edition";

export function EditionDate({ date, inline = false }: { date: string; inline?: boolean }) {
  const { locale } = useLanguage();
  if (inline) {
    const label = editionDayLabel(date, locale);
    return label ? <time dateTime={date}>{label}</time> : null;
  }
  const parts = editionDateParts(date, locale);
  if (!parts) return null;
  return <time className="edition-date" dateTime={date} aria-label={parts.label}>
    <span>{parts.month} {parts.year}</span><strong>{parts.day}</strong><span>{parts.weekday}</span>
  </time>;
}

export function WeeklyEditionLink({ date = "", state = "ready" }: { date?: string; state?: "ready" | "empty" | "unavailable" | "loading" }) {
  const { t, locale } = useLanguage();
  return <div className="weekly-edition weekly-edition-feature" lang={locale}>
    <Link className={`weekly-edition-link ${art.cover} ${art.widget}`} data-month={state === "ready" && date ? date.slice(5, 7) : undefined} href="/bulletin" prefetch={false}>
      <span className="edition-heading">
        <span className="edition-feature-label" lang="en">THE WEEKLY WAVE</span>
        {state === "ready" && <EditionDate date={date} inline />}
      </span>
      <span className="weekly-edition-copy"><strong>{t("editionLatest")}</strong><span>{t(state === "empty" ? "editionEmpty" : state === "unavailable" ? "editionUnavailable" : state === "loading" ? "editionLoading" : "homeBulletinDetail")}</span></span>
      <ChevronRight size={20} aria-hidden="true" />
    </Link>
  </div>;
}
