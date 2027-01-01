"use client";

import { ArrowRight } from "lucide-react";
import { useState, useTransition } from "react";
import { saveMemberTeams } from "@/app/worship/team-assignment-actions";
import { labelOnly, teamReview, teamTarget, type TeamChanges, type TeamSnapshot } from "@/lib/member-teams";
import { worshipTeamIds, worshipTeams, type WorshipTeam } from "@/lib/worship-workspaces";
import type { Member } from "@/lib/types";
import { useLanguage } from "./language-provider";
import { MemberName } from "./member-name";
import { PageActionDialog } from "./page-action-dialog";
import { useUnsavedDraftGuard } from "./use-unsaved-draft-guard";
import css from "./member-bulk-edit.module.css";

const choices = [["keepTeam", undefined], ["assign", true], ["remove", false]] as const;

export function MemberTeamEditor({ selected, snapshot, back, close, preview }: {
  selected: Member[];
  snapshot: TeamSnapshot;
  back: () => void;
  close: (count?: number) => void;
  preview: boolean;
}) {
  const { t } = useLanguage();
  const [changes, setChanges] = useState<TeamChanges>({});
  const [review, setReview] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const rows = teamReview(selected, snapshot, changes);
  const names = (teams: WorshipTeam[]) => teams.map(team => t(worshipTeams[team].title)).join(", ") || t("memberBulk.noTeam");
  useUnsavedDraftGuard(!!rows.length, t("memberBulk.leave"));
  function discard(action: () => void) {
    if (!pending && (!rows.length || window.confirm(t("memberBulk.leave")))) action();
  }
  function save() {
    if (preview || pending || !rows.length || !review) return;
    start(async () => {
      try {
        const result = await saveMemberTeams(selected.map(teamTarget), changes, snapshot);
        if ("error" in result) setMessage(t(result.error));
        else close(result.count);
      } catch { setMessage(t("memberBulk.failed")); }
    });
  }
  return <PageActionDialog title={t("memberBulk.teams")} pending={pending} onClose={() => discard(() => close())}>
    <div className={css.editor} data-no-tab-swipe>
      <div className={css.bar} aria-live="polite">
        <strong>{review ? "3/3" : "2/3"} · {t(review ? "memberBulk.reviewStep" : "memberBulk.editStep")}</strong>
        <span>{selected.length}{t("memberBulk.selected")}</span>
      </div>
      {!review ? <>
        <small>{selected.length === 1 ? <MemberName id={selected[0].id} name={selected[0].displayName} /> : t("memberBulk.teamHint")}</small>
        <div>
          {worshipTeamIds.map(team => {
            const count = selected.filter(m => snapshot[m.id].teams.includes(team)).length;
            const labels = selected.filter(m => labelOnly(snapshot[m.id], team)).length;
            return <div key={team} className={css.teamRow} role="group" aria-labelledby={`team-${team}`}>
              <div id={`team-${team}`}><strong>{t(worshipTeams[team].title)}</strong>
                <small>{t("memberBulk.teamCount").replace("{count}", String(count))}
                  {labels > 0 && " · " + t("memberBulk.labels").replace("{count}", String(labels))}</small>
              </div>
              <div className={css.choices}>
                {choices.map(([label, value]) => <button type="button" key={label}
                  aria-pressed={changes[team] === value}
                  disabled={value === true ? count === selected.length : value === false && !count && !labels}
                  onClick={() => setChanges(current => {
                    const next = { ...current };
                    if (value === undefined) delete next[team];
                    else next[team] = value;
                    return next;
                  })}>
                  {t(`memberBulk.${label}`)}
                </button>)}
              </div>
            </div>;
          })}
        </div>
      </> : <>
        <p>{t("memberBulk.teamAccess")}</p>
        <div className={css.list} tabIndex={0}>
          {rows.map(({ member, before, after, removedLabels }) =>
            <div className={css.review} key={member.id}>
              <strong><MemberName id={member.id} name={member.displayName} /> · {member.groupName || t("memberBulk.none")}</strong>
              {before.join() !== after.join() && <div><span>{names(before)}</span><ArrowRight size={16} aria-hidden /><b>{names(after)}</b></div>}
              {removedLabels.length > 0 && <small>{t("memberBulk.oldLabel")} {names(removedLabels)}</small>}
            </div>)}
        </div>
      </>}
      {selected.length > rows.length && (review || Object.values(changes).some(value => value !== undefined)) &&
        <small role="status">{selected.length - rows.length}{t("memberBulk.unchanged")}</small>}
      {message && <p role="alert">{message}</p>}
      <div className={css.actions}>
        <button type="button" className="secondary-button" disabled={pending}
          onClick={() => {
            if (review) { setReview(false); setMessage(""); }
            else discard(back);
          }}>{t("memberBulk.back")}</button>
        {review ? <button type="button" key="save" className="primary-button" disabled={pending || preview} onClick={save}>
          {pending ? t("memberBulk.saving") : t("memberBulk.save").replace("{count}", String(rows.length))}
        </button> : <button type="button" key="review" className="primary-button" disabled={!rows.length}
          onClick={() => setReview(true)}>{t("memberBulk.review")}</button>}
      </div>
    </div>
  </PageActionDialog>;
}
