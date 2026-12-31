"use client";

import { ChevronDown, ExternalLink } from "lucide-react";
import type { ReactNode } from "react";
import { safeBulletinUrl } from "@/lib/bulletin-content";
import { useLanguage } from "@/components/language-provider";
import { announcementAudio } from "@/lib/announcement-audio";
import type { AnnouncementRow } from "@/lib/announcements";
import { phaseLabels } from "./announcement-fields";
import ui from "./announcement-ui.module.css";

export function AnnouncementListEntry({ row, number, meta, children }: {
  row: AnnouncementRow; number?: number; meta?: string; children?: ReactNode;
}) {
  const { t } = useLanguage();
  const detail = meta ?? [t(phaseLabels[row.phase]), row.category].filter(Boolean).join(" · ");
  const url = safeBulletinUrl(row.url);
  return <li className={ui.entry}>
    <details className={ui.entryDisclosure} data-numbered={number !== undefined || undefined}>
      <summary className={ui.entrySummary}>
        {number !== undefined && <span className={ui.entryNumber} aria-hidden>{String(number).padStart(2, "0")}</span>}
        <span className={ui.entryText}>
          <strong>{row.title}</strong>
          {detail && <small>{detail}</small>}
          {announcementAudio.map(({key, team, label}) => row[key] &&
            <small className={ui.audioLabel} key={key}>{t(team)} · {t(label)}</small>)}
        </span>
        <ChevronDown className={ui.indicator} size={16} aria-hidden />
      </summary>
      <div className={ui.entryBody}>
        <p>{row.body}</p>
        {url && <a className={ui.textAction} href={url} target="_blank" rel="noreferrer">
          {t("adsOpenLink")}<ExternalLink size={15} aria-hidden />
        </a>}
      </div>
    </details>
    {children}
  </li>;
}
