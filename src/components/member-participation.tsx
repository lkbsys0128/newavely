"use client";

import { useActionState, useState } from "react";
import { updateMemberParticipation } from "@/app/actions";
import { pacificCalendarToday } from "@/lib/bulletin-calendar";
import { participationKinds, participationLabels, type ParticipationKind } from "@/lib/member-participation";
import type { Member } from "@/lib/types";
import { useLanguage } from "@/components/language-provider";

export function MemberParticipation({ member, canEdit }: { member: Member; canEdit: boolean }) {
  const { t, locale } = useLanguage();
  const latest = member.participationHistory?.[0];
  const [kind, setKind] = useState<ParticipationKind>(latest?.kind ?? "regular");
  const [today] = useState(pacificCalendarToday);
  const [start, setStart] = useState(latest?.seasonStart && latest.seasonStart >= today ? latest.seasonStart : today);
  const [state, action, busy] = useActionState(updateMemberParticipation, { ok: false, message: "" });
  if (!member.participationHistory) return null;
  return <section className="panel" lang={locale}>
    <div className="panel-heading"><h2>{t("participationTitle")}</h2><span>{t(participationLabels[latest?.kind ?? "regular"])}</span></div>
    {latest?.kind === "seasonal" && <p className="meta">{latest.seasonStart} – {latest.seasonEnd}</p>}
    {canEdit && member.status !== "inactive" && <form action={action} className="management-form">
      <input type="hidden" name="memberId" value={member.id} />
      <input type="hidden" name="revision" value={latest?.revision ?? ""} />
      <label>{t("participationTitle")}
        <select name="kind" value={kind} onChange={event => setKind(event.target.value as ParticipationKind)} disabled={busy}>
          {participationKinds.map(value => <option value={value} key={value}>{t(participationLabels[value])}</option>)}
        </select>
      </label>
      {kind === "seasonal" && <>
        <label>{t("participationStart")}<input type="date" name="seasonStart" value={start} min={today} required onChange={event => setStart(event.target.value)} /></label>
        <label>{t("participationEnd")}<input type="date" name="seasonEnd" defaultValue={latest?.seasonEnd && latest.seasonEnd >= start ? latest.seasonEnd : start} min={start} required /></label>
      </>}
      <p className="meta full-width">{t("participationNote")}</p>
      <div className="form-actions full-width">
        {state.message && <p role="status">{t(state.ok ? "participationSaved" : "participationError")}</p>}
        <button type="submit" className="primary-button" disabled={busy}>{t("participationSave")}</button>
      </div>
    </form>}
    {!!member.participationHistory.length && <details>
      <summary>{t("participationHistory")}</summary>
      <ul>{member.participationHistory.map(row => <li key={row.revision}>
        <time dateTime={row.effectiveFrom}>{row.effectiveFrom}</time> · {t(participationLabels[row.kind])}
        {row.kind === "seasonal" && <> · {row.seasonStart} – {row.seasonEnd}</>}
      </li>)}</ul>
    </details>}
  </section>;
}
