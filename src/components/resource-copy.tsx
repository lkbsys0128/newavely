"use client";

import { useEffect, useState } from "react";
import { Check, Copy, X } from "lucide-react";
import { useLanguage } from "./language-provider";

export function ResourceCopy({ title, url }: { title: string; url: string }) {
  const { t } = useLanguage();
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  useEffect(() => {
    if (state !== "copied") return;
    const timer = window.setTimeout(() => setState("idle"), 2200);
    return () => window.clearTimeout(timer);
  }, [state]);
  async function copy() {
    if (state === "manual") return setState("idle");
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
    } catch {
      setState("manual");
    }
  }
  const label = state === "manual" ? t("close") : t("copyLink");
  const Icon = state === "manual" ? X : state === "copied" ? Check : Copy;
  return <>
    <button type="button" className="resource-copy" onClick={copy} title={label} aria-label={label + " · " + title}>
      <Icon size={18} aria-hidden />
      <span role="status" className="sr-only">{state === "copied" ? t("linkCopied") : ""}</span>
    </button>
    {state === "manual" && <label className="resource-manual">
      <span role="status">{t("copyFailed")}</span>
      <input readOnly value={url} onFocus={event => event.target.select()} />
    </label>}
  </>;
}
