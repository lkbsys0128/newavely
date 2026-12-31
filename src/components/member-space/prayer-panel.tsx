"use client";

import { MemberName } from "@/components/member-name";
import { useState, type ReactNode } from "react";
import { ChevronDown, Heart, LockKeyhole, Pencil, PenLine, RefreshCw, Trash2 } from "lucide-react";
import { EditOptions, IconAction } from "../action-tools";
import { useLanguage } from "../language-provider";
import { MemberAvatar } from "../member-avatar";

export function PrayerPanel({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="mx-prayer-history-gatherings mx-group-prayers" onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>
        <span><Heart size={18} aria-hidden />{title}</span>
        <ChevronDown size={18} aria-hidden />
      </summary>
      {open && children}
    </details>
  );
}

export function PrayerToolbar({ audience, busy, refresh, write }: {
  audience: string; busy: boolean; refresh: () => void; write?: () => void;
}) {
  const { t } = useLanguage();
  return (
    <div className="mx-group-toolbar">
      <small><LockKeyhole size={14} aria-hidden />{audience}</small>
      <div>
        <IconAction label={t("mxRefresh")} disabled={busy} onClick={refresh}><RefreshCw size={17} aria-hidden /></IconAction>
        {write && <button type="button" className="mx-primary" disabled={busy} onClick={write}>
          <PenLine size={17} aria-hidden />{t("mxGroupWrite")}
        </button>}
      </div>
    </div>
  );
}

export function PrayerByline({ name, member, avatar, until, busy, edit, remove }: {
  member?: string | null;
  name: string; avatar: unknown; until: string; busy: boolean; edit?: () => void; remove?: () => void;
}) {
  const { t, locale } = useLanguage();
  return (
    <div className="mx-group-byline">
      <MemberAvatar value={avatar} />
      <div>
        <h3><MemberName id={member} name={name} /></h3>
        <small><time dateTime={until}>{t("mxGroupUntil")} {new Date(until).toLocaleString(locale, {
          timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", hour12: true, minute: "2-digit",
        })}</time></small>
      </div>
      {edit && (remove ? (
        <EditOptions label={t("mxMyPrayer")} disabled={busy}>
          <button type="button" onClick={edit}><Pencil size={16} aria-hidden />{t("mxEdit")}</button>
          <button type="button" className="mx-group-delete" onClick={remove}><Trash2 size={16} aria-hidden />{t("mxDelete")}</button>
        </EditOptions>
      ) : (
        <IconAction label={t("mxEdit") + " · " + name} disabled={busy} onClick={edit}><Pencil size={18} aria-hidden /></IconAction>
      ))}
    </div>
  );
}
