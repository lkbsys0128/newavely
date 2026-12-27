"use client";

import { useId, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useLanguage } from "../language-provider";

const months = Array.from({ length: 12 }, (_, month) => String(month + 1).padStart(2, "0"));
const dateForMonth = (month: string) => new Date(month + "-01T00:00:00Z");

export function HistoryMonthPicker({ value, change, compact = false }: {
  value: string | null; change: (month: string | null) => void; compact?: boolean;
}) {
  const { locale, t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(0);
  const monthAndYear = new Intl.DateTimeFormat(locale, { year: "numeric", month: "long", timeZone: "UTC" });
  const yearOnly = new Intl.DateTimeFormat(locale, { year: "numeric", timeZone: "UTC" });
  const monthOnly = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });
  const current = value ? monthAndYear.format(dateForMonth(value)) : t("mxHistoryAllMonths");
  const yearKey = String(year || 1).padStart(4, "0");

  function show() {
    const panel = dialog.current;
    if (!panel || panel.open) return;
    const seattleYear = new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone: "America/Los_Angeles" });
    setYear(value ? Number(value.slice(0, 4)) : Number(seattleYear.format(new Date())));
    panel.showModal();
    setOpen(true);
  }

  function pick(month: string | null) {
    change(month);
    dialog.current?.close();
  }

  return (
    <>
      <button type="button" className="mx-history-month-trigger" aria-haspopup="dialog" aria-expanded={open}
        aria-controls={id} aria-label={t("mxHistoryChooseMonth") + " · " + current} title={t("mxHistoryChooseMonth")}
        data-filtered={!!value} onClick={show}>
        <CalendarDays size={compact ? 21 : 18} aria-hidden />
        {!compact && current}
      </button>
      <dialog ref={dialog} id={id} lang={locale} className="mx mx-notes mx-history-month-dialog" aria-labelledby={id + "-title"}
        onClose={() => setOpen(false)}
        onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
        <div className="mx-note-panel">
          <header>
            <h3 id={id + "-title"}>{t("mxHistoryChooseMonth")}</h3>
            <button type="button" aria-label={t("close")} onClick={() => dialog.current?.close()}>
              <X size={20} aria-hidden />
            </button>
          </header>
          <div className="mx-history-year">
            <button type="button" aria-label={t("mxHistoryPreviousYear")} disabled={year <= 1} onClick={() => setYear(year - 1)}>
              <ChevronLeft size={20} aria-hidden />
            </button>
            <strong aria-live="polite">{yearOnly.format(dateForMonth(yearKey + "-01"))}</strong>
            <button type="button" aria-label={t("mxHistoryNextYear")} disabled={year >= 9999} onClick={() => setYear(year + 1)}>
              <ChevronRight size={20} aria-hidden />
            </button>
          </div>
          <div className="mx-history-month-grid">
            {months.map(month => {
              const key = yearKey + "-" + month;
              const date = dateForMonth(key);
              return <button key={month} type="button" aria-label={monthAndYear.format(date)} aria-pressed={value === key}
                onClick={() => pick(key)}>{monthOnly.format(date)}</button>;
            })}
          </div>
          <button type="button" className="mx-history-month-all" aria-pressed={value === null} onClick={() => pick(null)}>
            {t("mxHistoryAllMonths")}
          </button>
        </div>
      </dialog>
    </>
  );
}

export function HistoryMonthReset({ month, onReset }: { month: string; onReset: () => void }) {
  const { locale, t } = useLanguage();
  const label = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(dateForMonth(month));
  return <button type="button" className="mx-active-month" onClick={onReset}
    title={t("mxHistoryAllMonths")} aria-label={label + " · " + t("mxHistoryAllMonths")}>
    {label}<X size={16} aria-hidden />
  </button>;
}
