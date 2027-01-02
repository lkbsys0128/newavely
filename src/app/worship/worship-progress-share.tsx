"use client";

import { useLanguage } from "@/components/language-provider";
import { PageShare } from "@/components/prayer-share";
import { worshipHref } from "@/lib/worship-workspaces";

export function WorshipProgressShare({ day }: { day: string }) {
  const { t } = useLanguage();
  return <PageShare title={t("wwProgressTitle") + " · " + day} description={t("shareInternalLink")}
    buildLink={origin => new URL(worshipHref({}, day), origin).href} />;
}
