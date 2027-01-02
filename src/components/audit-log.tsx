"use client";

import { ListEmptyState } from "@/components/list-empty-state";
import { MemberName } from "@/components/member-name";
import { TitleHelp } from "@/components/page-help-button";
import { useState } from "react";
import { ChevronLeft, ChevronRight, RotateCcw, Search } from "lucide-react";
import { searchAuditLogs } from "@/app/audit/search";
import { auditKo } from "@/lib/audit-messages";
import { auditCategories, auditNameScopes, auditPageSize, auditPeriods, changedFields, defaultAuditFilters,
  validAuditFilters, type AuditFilters, type AuditPage } from "@/lib/audit-search";
import { hasPermission, type Role } from "@/lib/rbac";
import type { AuditLog } from "@/lib/types";
import { useLanguage } from "./language-provider";
import "@/app/audit/audit.css";

const scopes = { all: "auditBoth", actor: "auditActor", target: "auditAffected" } as const;
const periods = { all: "auditAny", today: "auditNow", week: "auditWeek", month: "auditMonth", custom: "auditCustom" } as const;
const categories = { all: "auditAll", members: "members", groups: "groups", attendance: "attendance",
  permissions: "permissions", newcomers: "newcomers", prayer: "prayer", bulletin: "bulletin", sermons: "sermons", other: "auditOther" } as const;

function AuditDetails({ log }: { log: AuditLog }) {
  const { t } = useLanguage();
  const changes = changedFields(log.beforeData, log.afterData);
  function value(data: unknown) {
    if (typeof data === "string" && data.trim()) return data;
    return data === undefined ? t("auditRemoved") : JSON.stringify(data, null, 2);
  }
  return <details className="audit-details">
    <summary>{t("auditDetails")}{changes.length ? " · " + changes.length : ""}</summary>
    {changes.length === 0 && <p className="meta">{t("auditNoDiff")}</p>}
    {changes.map(({ field, before, after }, index) => (
      <div className="audit-change" key={index}>
        <strong className="audit-field-name">{field || log.targetTable}</strong>
        <div><small>{t("auditBefore")}</small><del>{value(before)}</del></div>
        <div><small>{t("auditAfter")}</small><ins>{value(after)}</ins></div>
      </div>
    ))}
    <details>
      <summary>{t("auditData")}</summary>
      <pre>{JSON.stringify({ before: log.beforeData, after: log.afterData, metadata: log.metadata }, null, 2)}</pre>
    </details>
  </details>;
}

export function AuditLogPageContent({ role, initial }: { role: Role; initial?: AuditPage }) {
  const { t, locale } = useLanguage();
  const [filters, setFilters] = useState(defaultAuditFilters);
  const [applied, setApplied] = useState(defaultAuditFilters);
  const [results, setResults] = useState(initial);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"auditError" | "auditInvalid">();
  async function search(next: AuditFilters, page = 1) {
    if (busy) return;
    if (!validAuditFilters(next)) {
      setError("auditInvalid");
      return;
    }
    setError(undefined);
    setBusy(true);
    try {
      const result = await searchAuditLogs(next, page);
      if (!result) throw new Error();
      setApplied(next);
      setResults(result);
    } catch {
      setResults(undefined);
      setError("auditError");
    } finally {
      setBusy(false);
    }
  }
  const empty = !busy && !error && results?.total === 0;
  const showByName = filtersOpen && applied.name.trim() !== "" && filters.name === applied.name;
  const pages = Math.ceil((results?.total ?? 0) / auditPageSize);
  const format = new Intl.DateTimeFormat(locale, { timeZone: "America/Los_Angeles", year: "numeric",
    month: "short", day: "numeric", hour: "numeric", hour12: true, minute: "2-digit", second: "2-digit", timeZoneName: "short" });
  return <div lang={locale} className="audit-view">
    <header className="topbar workspace-heading"><div><p className="eyebrow">{t("auditOps")}</p><h1>{t("audit")}<TitleHelp /></h1></div></header>
    {!hasPermission(role, "roles:manage") ? <p>{t("auditOwnerOnly")}</p> :
      <section className="panel" id="audit-list">
        <form onSubmit={event => { event.preventDefault(); void search(filters); }}>
          <fieldset disabled={busy} className="audit-filters">
            <label>{t("auditPeriod")}
              <select value={filters.period} onChange={e => setFilters({ ...filters, period: e.target.value as AuditFilters["period"] })}>
                {auditPeriods.map(key => <option key={key} value={key}>{t(periods[key])}</option>)}
              </select>
            </label>
            {filters.period === "custom" && <>
              <label>{t("auditStart")}<input type="date" required value={filters.start} max={filters.end || undefined}
                onChange={e => setFilters({ ...filters, start: e.target.value })} /></label>
              <label>{t("auditEnd")}<input type="date" required value={filters.end} min={filters.start || undefined}
                onChange={e => setFilters({ ...filters, end: e.target.value })} /></label>
            </>}
            <details className="audit-filter-options" onToggle={e => setFiltersOpen(e.currentTarget.open)}>
              <summary>{t("viewFilters")}{(filters.name || filters.category !== "all") && ` · ${t(categories[filters.category])}`}</summary>
              <div className="audit-filter-fields">
                <label>{t("auditScope")}
                  <select value={filters.scope} onChange={e => setFilters({ ...filters, scope: e.target.value as AuditFilters["scope"] })}>
                    {auditNameScopes.map(key => <option key={key} value={key}>{t(scopes[key])}</option>)}
                  </select>
                </label>
                <label>{t("auditWho")}
                  <input type="search" placeholder={t("auditPlaceholder")} autoComplete="off" maxLength={80}
                    value={filters.name} onChange={e => setFilters({ ...filters, name: e.target.value })} />
                </label>
                {empty && showByName && <ListEmptyState inline message={t("auditEmpty")} />}
                <label>{t("auditType")}
                  <select value={filters.category} onChange={e => setFilters({ ...filters, category: e.target.value as AuditFilters["category"] })}>
                    {auditCategories.map(key => <option key={key} value={key}>{t(categories[key])}</option>)}
                  </select>
                </label>
              </div>
            </details>
            <div className="audit-actions">
              <button type="button" className="secondary-button" title={t("auditClear")} aria-label={t("auditClear")}
                onClick={() => { setFilters(defaultAuditFilters); void search(defaultAuditFilters); }}>
                <RotateCcw size={17} aria-hidden />
              </button>
              <button type="submit" className="primary-button"><Search size={17} aria-hidden />{t("auditSearch")}</button>
            </div>
          </fieldset>
        </form>
        {error && <p role="alert">{t(error)}</p>}
        <div className="audit-results">
          <h2>{t("auditResult")}</h2>
          <span role="status">{busy ? t("auditBusy") : results && t("auditCount").replace("{count}", results.total.toLocaleString(locale))}</span>
          {results && pages > 1 && <nav className="compact-page-pagination" aria-label={t("viewAuditPages")}>
            <button type="button" className="secondary-button" disabled={busy || results.page === 1}
              aria-label={t("viewPreviousPage")} title={t("viewPreviousPage")} onClick={() => search(applied, results.page - 1)}>
              <ChevronLeft size={18} aria-hidden />
            </button>
            <span aria-live="polite">{results.page} / {pages}</span>
            <button type="button" className="secondary-button" disabled={busy || results.page === pages}
              aria-label={t("viewNextPage")} title={t("viewNextPage")} onClick={() => search(applied, results.page + 1)}>
              <ChevronRight size={18} aria-hidden />
            </button>
          </nav>}
        </div>
        <div className="audit-list" aria-busy={busy}>
          {empty && !showByName && <p>{t("auditEmpty")}</p>}
          {results?.items.map(log => {
            const key = "audit." + log.action;
            const { meetingKind, meetingDate, groupName } = log.metadata;
            const meeting = meetingKind === "prayer" ? t("prayer") : meetingKind === "group" ? t("auditGroupMeeting") : null;
            const meetingSummary = log.targetTable === "gatherings" && meeting && typeof meetingDate === "string"
              ? [meetingDate, meeting, typeof groupName === "string" ? groupName : null].filter(Boolean).join(" · ")
              : null;
            return <article className="audit-row" key={log.id}>
              <div className="person-block">
                <strong>{Object.hasOwn(auditKo, key) ? t(key as keyof typeof auditKo) : log.action}</strong>
                <span>{log.actorName ? <MemberName name={log.actorName} /> : t("auditUnknown")} · {log.targetTable}{log.targetId && " · " + log.targetId.slice(0, 8)}</span>
                {!!log.memberSummaries.length && <span>{t("auditTarget")}: {log.memberSummaries.map((target, i) =>
                  <span key={i}>{i > 0 && ", "}{typeof target === "string" ? target : <>
                    <MemberName id={target.id} name={target.name} /> · {target.group}
                  </>}</span>)}</span>}
                {meetingSummary && <span>{t("auditEvent")}: {meetingSummary}</span>}
                {!!log.eventSummaries.length && <span>{t("auditEvent")}: {log.eventSummaries.join(", ")}</span>}
              </div>
              <time className="meta" dateTime={log.createdAt}>{format.format(new Date(log.createdAt))}</time>
              <AuditDetails log={log} />
            </article>;
          })}
        </div>
      </section>}
  </div>;
}
