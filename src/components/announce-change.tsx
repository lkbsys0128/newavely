"use client";

import { BellRing } from "lucide-react";
import { useState } from "react";
import { useLanguage } from "./language-provider";
import { announceChange } from "@/lib/supabase/inbox";

export function AnnounceChange({ kind, date, version, report }: {
  kind: "prayer" | "bulletin"; date: string; version: number; report: (message: string) => void;
}) {
  const { t } = useLanguage();
  const [pending, setPending] = useState(false);
  if (version < 2) return null;
  return <button type="button" disabled={pending} onClick={async () => {
    if (!window.confirm(t("inboxConfirm"))) return;
    setPending(true);
    try {
      const sent = await announceChange(kind, date, version);
      report(t(sent ? "inboxSent" : "inboxSkipped"));
      if (sent) window.dispatchEvent(new Event("newavely:inbox"));
    } catch {
      report(t("inboxError"));
    } finally {
      setPending(false);
    }
  }}><BellRing size={17} aria-hidden />{t("inboxAnnounce")}</button>;
}
