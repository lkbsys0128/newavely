"use client";

import { useActionState } from "react";
import { saveWorshipTeamAssignments } from "@/app/worship/team-assignment-actions";
import { worshipTeamIds, worshipTeams, type WorshipTeam } from "@/lib/worship-workspaces";
import { useLanguage } from "./language-provider";

const results = {
  saved: "wwAssignmentSaved", forbidden: "wwAssignmentDenied", conflict: "wwAssignmentConflict", error: "wwError",
} as const;

export function WorshipTeamAssignmentForm({ memberId, assigned }: {
  memberId: string;
  assigned: readonly WorshipTeam[] | null;
}) {
  const { locale, t } = useLanguage();
  const [status, save, pending] = useActionState(saveWorshipTeamAssignments, null);
  return <section className="ministry-label-editor full-width" lang={locale}>
    <div className="ministry-label-heading">
      <div><strong>{t("wwAssignmentTitle")}</strong><span>{t("wwAssignmentHint")}</span></div>
    </div>
    {assigned === null ? <p role="status">{t("wwAssignmentUnavailable")}</p> : <form action={save} className="management-form">
      <input type="hidden" name="member" value={memberId} />
      <fieldset className="ministry-label-list full-width" key={assigned.join(",")} disabled={pending}>
        <legend>{t("wwTeamPages")}</legend>
        {assigned.map(team => <input key={team} name="expected" value={team} type="hidden" />)}
        {worshipTeamIds.map(team => <label key={team} className="ministry-label-chip">
          <input type="checkbox" name="team" value={team} defaultChecked={assigned.includes(team)} />
          <span>{t(worshipTeams[team].title)}</span>
        </label>)}
      </fieldset>
      <div className="form-actions full-width">
        {status && <span role={status === "saved" ? "status" : "alert"}>{t(results[status])}</span>}
        <button type="submit" className="primary-button" disabled={pending}>{t("wwAssignmentSave")}</button>
      </div>
    </form>}
  </section>;
}
