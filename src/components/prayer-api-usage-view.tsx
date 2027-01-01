"use client";

import { useLanguage } from "./language-provider";

type UsageRow = { id: string; event_date: string; status: string; calls: number; vision_calls: number;
  input_tokens: number | null; cached_tokens: number | null; output_tokens: number | null;
  search_calls: number; estimated_usd: number | null; unpriced_calls: number };
export type UsageReport = { estimated_usd: number | null; calls: number; untracked_requests: number;
  unpriced_calls: number; rows: UsageRow[] };
export function PrayerApiUsageView({ report }: { report: UsageReport | null }) {
  const { t } = useLanguage();
  const money = (value: number | null) => value === null ? t("uiUntracked") : `$${Number(value).toFixed(4)}`;
  const number = (value: number | null) => value === null ? "—" : Number(value).toLocaleString("ko-KR");
  const statuses: Record<string, string> = { queued: t("uiReceived"), running: t("uiRunning"), completed: t("uiComplete"),
    needs_input: t("uiNeedsReview"), failed: t("uiFailure"), cancelled: t("uiCancelled") };
  return <details className="prayer-api-usage" id="prayer-usage">
    <summary>{t("uiUsage")}</summary>
    {!report ? <p role="status">{t("uiUsageError")}</p> : <>
      <div className="prayer-usage-totals"><strong>{t("uiEstimated")} {money(report.estimated_usd)}</strong>
        <span>{t("uiResponses")} {t("uiRecordCount").replace("{count}", String(number(report.calls)))}</span><span>{t("uiMissingRequests")} {t("uiRecordCount").replace("{count}", String(number(report.untracked_requests)))}</span>
        <span>{t("uiUnpriced")} {t("uiRecordCount").replace("{count}", String(number(report.unpriced_calls)))}</span></div>
      <p>{t("uiBilling")}</p>
      {report.rows.length ? <div className="prayer-usage-scroll" tabIndex={0} aria-label={t("uiPrayerUsage")}>
        <table><thead><tr><th>{t("uiRequest")}</th><th>{t("uiStatus")}</th><th>{t("uiCost")}</th><th>{t("uiCalls")}</th><th>{t("uiTokens")}</th><th>{t("uiSearch")}</th></tr></thead>
          <tbody>{report.rows.map((row) => <tr key={row.id}>
            <td>{row.event_date}<small title={row.id}>{row.id.slice(0, 8)}</small></td>
            <td>{statuses[row.status] ?? row.status}</td><td>{money(row.estimated_usd)}{row.unpriced_calls > 0 ? t("uiPlusUnknown") : ""}</td>
            <td>{number(row.calls)} / {number(row.vision_calls)}</td>
            <td>{number(row.input_tokens)} / {number(row.cached_tokens)} / {number(row.output_tokens)}</td>
            <td>{number(row.search_calls)}</td>
          </tr>)}</tbody></table></div> : <p>{t("uiNoGenerations")}</p>}
      <small>{t("uiUsageHint")}</small>
    </>}
  </details>;
}
