"use client";

import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Clock3, Minus, X } from "lucide-react";
import type { Actor, Visit } from "@/lib/member-space";
import { visitColumns, visitHistoryPage } from "@/lib/visit-history";
import { useLanguage } from "../language-provider";
import { Status, usePrivate } from "./common";
import styles from "./visits.module.css";

const markers = {
  present: { icon: Check, label: "mxPresent" },
  absent: { icon: X, label: "mxAbsent" },
  excused: { icon: Clock3, label: "mxExcused" },
  none: { icon: Minus, label: "mxNoVisit" },
} as const;

function Mark({ status, legend = false }: { status: keyof typeof markers; legend?: boolean }) {
  const { t } = useLanguage();
  const { icon: Icon, label } = markers[status];
  return <span className={styles.mark}>
    <Icon aria-hidden size={18} className={styles[status]} />
    <span className={legend ? undefined : styles.hidden}>{t(label)}</span>
  </span>;
}

export function Visits({ actor }: { actor: Actor }) {
  const [offsets, setOffsets] = useState([0]);
  const history = usePrivate<Visit[]>(actor, "history", { offset: offsets.at(-1) });
  return <VisitHistory records={history.data} newer={offsets.length > 1}
    change={size => setOffsets(prev => size ? [...prev, prev[prev.length - 1] + size] : prev.slice(0, -1))}
    pending={<Status {...history} />} />;
}

export function VisitHistory({ records, newer = false, change, pending }: {
  records?: Visit[];
  newer?: boolean;
  change?: (size: number) => void;
  pending?: React.ReactNode;
}) {
  const { t, locale } = useLanguage();
  const heading = useRef<HTMLHeadingElement>(null);
  const page = records && visitHistoryPage(records);
  const monthLabel = new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", { year: "numeric", month: "short", timeZone: "UTC" });
  const weekday = new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", { weekday: "short", timeZone: "UTC" });
  function move(size: number) {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "start" });
    change?.(size);
  }
  return <section className={styles.visits} lang={locale}>
    <header>
      <Link href="/space"><ChevronLeft size={16} aria-hidden />{t("mxSpace")}</Link>
      <h1 ref={heading} tabIndex={-1}>{t("mxVisits")}<TitleHelp /></h1>
    </header>
    {!page ? pending : !page.size ? <p>{t("mxEmptyVisits")}</p> : <>
      <div className={styles.legend}>
        {(["present", "absent", "excused", "none"] as const).map(status => <Mark key={status} status={status} legend />)}
      </div>
      {Array.from(page.months, ([month, days]) => {
        const label = monthLabel.format(new Date(month + "-01T00:00:00Z"));
        return <div key={month} className={styles.tableScroll} role="group" aria-label={t("mxVisits")} tabIndex={0}><table aria-label={label}>
          <thead><tr>
            <th scope="col"><span aria-hidden="true">{label}</span><span className="visually-hidden">{t("uiDate")}</span></th>
            {visitColumns.map(col => <th key={col.label} scope="col">{t(col.label)}</th>)}
          </tr></thead>
          {days.map(day => {
            const regular = day.cells.some(cell => cell.length);
            const other = day.other.length > 0 && <td colSpan={visitColumns.length}>
              {day.other.map((event, i) => <div key={i} className={styles.special}>
                {event.title}<Mark status={event.status} legend />
              </div>)}
            </td>;
            return <tbody key={day.date}>
              <tr>
                <th scope="rowgroup" rowSpan={regular && other ? 2 : 1}><time dateTime={day.date}>
                  {Number(day.date.slice(-2))}<span>{weekday.format(new Date(day.date + "T00:00:00Z"))}</span>
                </time></th>
                {regular ? day.cells.map((cell, i) =>
                  <td key={visitColumns[i].label}>{cell.length ? cell.map((status, index) =>
                    <Mark key={index} status={status} />) : <Mark status="none" />}</td>
                ) : other}
              </tr>
              {regular && other && <tr>{other}</tr>}
            </tbody>;
          })}
        </table></div>;
      })}
    </>}
    {change && (newer || page?.more) && <nav aria-label={t("mxVisits")}>
      {newer && <button type="button" onClick={() => move(0)}><ChevronLeft size={16} aria-hidden />{t("mxNewerVisits")}</button>}
      {page?.more && <button type="button" className={styles.older} onClick={() => move(page.size)}>{t("mxOlderVisits")}<ChevronRight size={16} aria-hidden /></button>}
    </nav>}
  </section>;
}
