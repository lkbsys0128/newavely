"use client";

import { useLanguage } from "./language-provider";

export function HealthInputHint({ id, className }: { id?: string; className?: string }) {
  const { locale, t } = useLanguage();
  return <small id={id} className={className ? "meta " + className : "meta"} lang={locale}>
    {t("healthDetailsGuidance")}
  </small>;
}
