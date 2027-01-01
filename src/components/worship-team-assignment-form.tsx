"use client";

import { labelOnly } from "@/lib/member-teams";
import { useUnsavedDraftGuard } from "./use-unsaved-draft-guard";
import { startTransition, useActionState, useState, type FormEvent } from "react";
import { saveWorshipTeamAssignments } from "@/app/worship/team-assignment-actions";
import { worshipTeamIds, worshipTeams, type WorshipTeam } from "@/lib/worship-workspaces";
import { useLanguage } from "./language-provider";

const results = {
  saved: "wwAssignmentSaved", forbidden: "wwAssignmentDenied", conflict: "wwAssignmentConflict", error: "wwError",
} as const;

export function WorshipTeamAssignmentForm({ memberId, assigned, labels, preview = false }: {
  labels: string[];
  preview?: boolean;
  memberId: string;
  assigned: readonly WorshipTeam[] | null;
}) {
  const { locale, t } = useLanguage();
  const [draft, setDraft] = useState<{ before: readonly WorshipTeam[]; teams: WorshipTeam[] } | null>(null);
  const [status, save, pending] = useActionState(async (previous: keyof typeof results | null, data: FormData) => {
    if (preview) return null;
    const result = await saveWorshipTeamAssignments(previous, data);
    if (result === "saved") setDraft(null);
    return result;
  }, null);
  function submit(event: FormEvent<HTMLFormElement>) {
    // A form action would reset checked inputs to their initial values after React commits.
    event.preventDefault();
    if (pending || preview) return;
    const data = new FormData(event.currentTarget);
    startTransition(() => save(data));
  }
  const removed = assigned ? worshipTeamIds.filter(team =>
    labelOnly({ teams: [...assigned], labels }, team) && !draft?.teams.includes(team)) : [];
  const dirty = !!draft;
  useUnsavedDraftGuard(dirty, t("memberBulk.leave"));
  return <section className="ministry-label-editor full-width" lang={locale}>
    <div className="ministry-label-heading">
      <div><strong>{t("wwAssignmentTitle")}</strong><span>{t("wwAssignmentHint")}</span></div>
    </div>
    {assigned === null ? <p role="status">{t("wwAssignmentUnavailable")}</p> : <form onSubmit={submit} className="management-form">
      <input type="hidden" name="member" value={memberId} />
      <fieldset className="ministry-label-list full-width" disabled={pending}>
        <legend>{t("wwTeamPages")}</legend>
        {(draft?.before ?? assigned).map(team => <input key={team} name="expected" value={team} type="hidden" />)}
        {worshipTeamIds.map(team => <label key={team} className="ministry-label-chip">
          <input type="checkbox" name="team" value={team} checked={(draft?.teams ?? assigned).includes(team)}
            onChange={event => {
              const checked = event.target.checked;
              const before = draft?.before ?? assigned;
              const teams = worshipTeamIds.filter(id => id === team ? checked : (draft?.teams ?? assigned).includes(id));
              setDraft(worshipTeamIds.some(id => teams.includes(id) !== before.includes(id)) ? { before, teams } : null);
            }} />
          <span>{t(worshipTeams[team].title)}</span>
        </label>)}
      </fieldset>
      {removed.length > 0 && <small className="full-width">{t("memberBulk.oldLabel")} · {removed.map(team => t(worshipTeams[team].title)).join(", ")}</small>}
      <div className="form-actions full-width">
        {status && !(dirty && status === "saved") && <span role={status === "saved" ? "status" : "alert"}>{t(results[status])}</span>}
        <button type="submit" className="primary-button" disabled={pending || preview || (!dirty && !removed.length)}>{t("wwAssignmentSave")}</button>
      </div>
    </form>}
  </section>;
}
