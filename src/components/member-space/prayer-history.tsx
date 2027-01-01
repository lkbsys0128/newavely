"use client";

import { useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { prayerHistoryKinds, prayerHistoryPageSize, type Actor, type PrayerHistory, type PrayerHistoryKind } from "@/lib/member-space";
import { useLanguage } from "../language-provider";
import { Pager, Status, usePrivate } from "./common";
import { EraseClosed, Gatherings, SharedSessions } from "./gatherings";
import { PrayerPanel } from "./prayer-panel";
import { GroupPrayerPanel, DeleteGroupPrayer } from "./group-prayers";
import { CollectionHeading } from "../collection-heading";
import { HistoryMonthPicker, HistoryMonthReset } from "./history-month-picker";

const labels = { prayer: "mxPrayerTab", group: "mxGroupEvent" } as const;

export function SharedPrayerPage({ actor }: { actor: Actor }) {
  const { locale, t } = useLanguage();
  const [kind, setKind] = useState<PrayerHistoryKind>("prayer");
  const [offset, setOffset] = useState(0);
  const [month, setMonth] = useState<string | null>(null);
  const [boardVersion, setBoardVersion] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const listing = usePrivate<PrayerHistory | { state: "legacy" }>(actor, "my_shared_prayer_history", { kind, month, offset });
  const data = listing.refreshing ? undefined : listing.data;
  const legacy = data && "state" in data;
  const history = data && "items" in data ? data : undefined;
  const formatDate = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const formatCount = new Intl.NumberFormat(locale);

  function reloadHistory() {
    setOffset(0);
    listing.reload();
  }

  return (
    <>
      <CollectionHeading title={t("mxPrayers")} />
      {legacy ? <Gatherings actor={actor} shared /> : (
        <section className="mx-prayer-history" aria-label={t("mxPrayers")}>
          <div className="mx-history-filters" role="group" aria-label={t("mxPrayerHistoryKind")}>
            {prayerHistoryKinds.map((option) => (
              <button key={option} type="button" aria-pressed={kind === option} aria-controls={id + "-records"}
                onClick={() => { if (kind !== option) { setKind(option); setOffset(0); } }}>
                {t(labels[option])}
              </button>
            ))}
          </div>
          <div id={id + "-records"}>
            {kind === "group" ? (
              <GroupPrayerPanel actor={actor} onChange={reloadHistory} version={boardVersion}>
                <SharedSessions actor={actor} kind="group" onMyPrayerChanged={reloadHistory} />
              </GroupPrayerPanel>
            ) : (
              <PrayerPanel title={t("mxMeetingBoard")}>
                <SharedSessions actor={actor} kind="prayer" onMyPrayerChanged={reloadHistory} />
              </PrayerPanel>
            )}
            <div className="mx-archive-tools">
              <h2 ref={heading} tabIndex={-1}>
                {t("mxPrayerHistory")} {history && <span>{formatCount.format(history.counts[kind])}</span>}
              </h2>
              <HistoryMonthPicker compact value={month} change={(next) => {
                if (month !== next) { setMonth(next); setOffset(0); }
              }} />
              <EraseClosed actor={actor} onErase={reloadHistory} />
            </div>
            {month && <HistoryMonthReset month={month} onReset={() => { setMonth(null); setOffset(0); }} />}
            {!history ? <Status error={listing.error} reload={listing.reload} /> : (
              <>
                {history.items.length ? (
                  <ul className="mx-prayer-history-list">
                    {history.items.map((item) => (
                      <li key={item.session}>
                        <details name={id + "-topic"}>
                          <summary>
                            <span className="mx-prayer-history-label">
                              <time dateTime={item.date}>{formatDate.format(new Date(item.date + "T00:00:00Z"))}</time>
                              <small>{item.groupName || t(kind === "group" ? "mxMyGroup" : "mxPrayer")}</small>
                              <span className="mx-prayer-history-excerpt">{item.body}</span>
                            </span>
                            <ChevronDown size={18} aria-hidden />
                          </summary>
                          <p>{item.body}</p>
                          {item.groupRevision && <DeleteGroupPrayer actor={actor} id={item.session}
                            revision={item.groupRevision} onChange={() => {
                              setBoardVersion(v => v + 1);
                              reloadHistory();
                            }} />}
                        </details>
                      </li>
                    ))}
                  </ul>
                ) : <p>{t(offset ? "mxPrayerHistoryPageEmpty" : month ? "mxPrayerHistoryMonthEmpty"
                  : kind === "prayer" ? "mxPrayerHistoryEmptyPrayer" : "mxPrayerHistoryEmptyGroup")}</p>}
                <Pager page={offset} size={prayerHistoryPageSize} more={history.more} change={(next) => {
                  heading.current?.focus();
                  setOffset(next);
                }} />
              </>
            )}
          </div>
        </section>
      )}
    </>
  );
}
