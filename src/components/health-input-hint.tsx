"use client";

import type { MessageKey } from "@/lib/i18n";
import { useLanguage } from "./language-provider";

export function HealthInputHint({ id, className, message }: {
  id?: string;
  className?: string;
  message: MessageKey;
}) {
  const { locale, t } = useLanguage();
  const classes = className ? "meta health-input-hint " + className : "meta health-input-hint";

  return <small id={id} className={classes} lang={locale}>{t(message)}</small>;
}
