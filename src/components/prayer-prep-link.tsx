"use client";

import { MemberNames } from "@/components/member-name";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { prayerHref, type WorshipPreviewParams } from "@/lib/worship-workspaces";
import { useLanguage } from "./language-provider";
import css from "./prayer-prep-link.module.css";

export function PrayerPrepLink({ day, name, preview, onNavigate, saveBeforeNavigate }: {
  day: string; name?: string; preview?: WorshipPreviewParams; saveBeforeNavigate?: boolean; onNavigate?: (event: { preventDefault: () => void }) => void;
}) {
  const { t } = useLanguage();
  const title = t("prayerEditTitle");
  return <Link className={css.link} href={prayerHref(day, preview)} prefetch={false} onNavigate={onNavigate} data-draft-navigation={saveBeforeNavigate ? "save" : undefined}
    aria-label={name ? name + " · " + title : title} title={title}>
    {name && name !== t("dutyEmpty") ? <MemberNames inline names={name} /> : name || t("prayerEditLink")}<ArrowUpRight size={15} aria-hidden />
  </Link>;
}
