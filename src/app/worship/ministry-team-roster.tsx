"use client";

import { useLanguage } from "@/components/language-provider";
import css from "./ministry-team-roster.module.css";

export function MinistryTeamRoster({ names }: { names: readonly string[] | null }) {
  const { t } = useLanguage();
  return <section className={css.roster} aria-labelledby="ministry-roster-title">
    <div className={css.heading}>
      <h2 id="ministry-roster-title">{t("wwTeamRosterTitle")}</h2>
      {names !== null && <span>{t("wwTeamRosterCount").replace("{count}", String(names.length))}</span>}
    </div>
    {names === null ? <p role="status">{t("wwTeamRosterUnavailable")}</p>
      : names.length === 0 ? <p>{t("wwTeamRosterEmpty")}</p>
      : <ul className={css.names}>{names.map((name, index) => <li key={index}><bdi>{name}</bdi></li>)}</ul>}
  </section>;
}
