"use client";
import { useLanguage } from "@/components/language-provider";

import type { ReactNode } from "react";

export function DisclosurePanel({
  children,
  defaultOpen = false,
  id,
  meta,
  title,
}: {
  children: ReactNode;
  defaultOpen?: boolean;
  id?: string;
  meta?: string;
  title: string;
}) {
  const { t } = useLanguage();
  return (
    <details className="panel disclosure-panel" id={id} open={defaultOpen}>
      <summary>
        <div>
          <h2>{title}</h2>
          {meta ? <span>{meta}</span> : null}
        </div>
        <span className="disclosure-indicator">
          <span className="when-closed">{t("uiOpen")}</span>
          <span className="when-open">{t("uiClose")}</span>
        </span>
      </summary>
      <div className="disclosure-body">{children}</div>
    </details>
  );
}
