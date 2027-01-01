"use client";

import { actionNotice } from "@/lib/interface-messages";
import { useLanguage } from "@/components/language-provider";

import { MemberName } from "@/components/member-name";
import { useActionState, useState } from "react";
import { bulkAssignGroupMembers } from "@/app/actions";
import type { Group, Member } from "@/lib/types";

export function GroupBulkAssignment({ group, groups, members }: { group: Group; groups: Group[]; members: Member[] }) {
  const { t } = useLanguage();
  const [selected, setSelected] = useState<string[]>([]);
  const [target, setTarget] = useState("");
  const [state, action, pending] = useActionState(bulkAssignGroupMembers, { ok: false, message: "" });
  const currentIds = selected.filter((id) => members.some((member) => member.id === id));
  const allSelected = members.length > 0 && currentIds.length === members.length;
  return (
    <details className="group-bulk-assignment">
      <summary>{t("uiBulkAssign")}</summary>
      <form action={action} className="management-form">
        <input name="sourceGroupId" type="hidden" value={group.id} />
        <fieldset disabled={pending} className="group-bulk-members">
          <legend>{t("uiMoveMembers")}</legend>
          <label className="group-bulk-choice">
            <input type="checkbox" checked={allSelected} onChange={(event) => setSelected(event.target.checked ? members.map((member) => member.id) : [])} />
            <span>{t("uiSelectAll")}{members.length}{t("uiEndCount")}</span>
          </label>
          <div className="group-bulk-options">
            {members.map((member) => (
              <label key={member.id} className="group-bulk-choice">
                <input type="checkbox" name="memberIds" value={member.id} checked={currentIds.includes(member.id)}
                  onChange={(event) => setSelected(event.target.checked ? [...currentIds, member.id] : currentIds.filter((id) => id !== member.id))} />
                <span><MemberName inline id={member.id} name={member.displayName} />{member.id === group.leaderMemberId ? t("uiGroupLeader") : ""}{member.status === "inactive" ? t("uiInactiveTag") : ""}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <label>{t("uiDestination")}
          <select name="targetGroupId" value={target} disabled={pending} onChange={(event) => setTarget(event.target.value)}>
            <option value="">{t("uiUnassigned")}</option>
            {groups.filter((item) => item.id !== group.id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <p className="meta">{t("uiMoveHelp")}</p>
        <button className="primary-button" disabled={pending || currentIds.length === 0} type="submit">
          {pending ? t("uiChanging") : t("uiMove").replace("{count}", () => String(currentIds.length)).replace("{group}", () => String(groups.find((item) => item.id === target)?.name ?? t("uiUnassigned")))}
        </button>
        {state.message ? <p role={state.ok ? "status" : "alert"}>{actionNotice(state.message, t)}</p> : null}
      </form>
    </details>
  );
}
