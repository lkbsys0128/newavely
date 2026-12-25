"use client";

import { useLanguage } from "./language-provider";

export function HealthInputHint({ id, className, message = "healthDetailsGuidance" }: {
  id?: string;
  className?: string;
  message?: "healthDetailsGuidance" | "mxPrivacy";
}) {
  const { locale, t } = useLanguage();
  const classes = className ? "meta health-input-hint " + className : "meta health-input-hint";

  return <small id={id} className={classes} lang={locale}>{t(message)}</small>;
}
