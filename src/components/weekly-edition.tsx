"use client";

import Link from "next/link";
import { ArrowUpRight, Newspaper } from "lucide-react";
import { useLanguage } from "./language-provider";
import { editionDateParts } from "@/lib/weekly-edition";

export function EditionDate({ date }: { date: string }) {
  const { locale } = useLanguage();
  const parts = editionDateParts(date, locale);
  if (!parts) return null;
  return <time className="edition-date" dateTime={date} aria-label={parts.label}>
    <span>{parts.month} {parts.year}</span><strong>{parts.day}</strong><span>{parts.weekday}</span>
  </time>;
}

export function WeeklyEditionLink({ date = "", state = "ready" }: { date?: string; state?: "ready" | "empty" | "unavailable" | "loading" }) {
  const { t, locale } = useLanguage();
  const parts = editionDateParts(date, locale);
  return <div className="weekly-edition" lang={locale}>
    <p className="edition-label" lang="en">THE WEEKLY WAVE</p>
    <Link className="weekly-edition-link" href="/bulletin">
      {parts ? <EditionDate date={date} /> : <Newspaper size={28} aria-hidden="true" />}
      <span className="weekly-edition-copy"><strong>{t("editionLatest")}</strong><span>{t(state === "empty" ? "editionEmpty" : state === "unavailable" ? "editionUnavailable" : state === "loading" ? "editionLoading" : "homeBulletinDetail")}</span></span>
      <ArrowUpRight size={20} aria-hidden="true" />
    </Link>
  </div>;
}
