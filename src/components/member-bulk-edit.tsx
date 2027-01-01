"use client";

import { loadMemberTeams } from "@/app/worship/team-assignment-actions";
import { teamTarget, type TeamSnapshot } from "@/lib/member-teams";
import { MemberTeamEditor } from "./member-team-editor";
import { MemberName } from "@/components/member-name";
import { ListChecks, ArrowRight } from "lucide-react";
import { useState, useTransition } from "react";
import { bulkEditMembers } from "@/app/actions";
import { baptismStatusOptions } from "@/lib/member-field-options";
import { blockedLeaderChange, canBulkEdit, memberChanges, memberSnapshot, type MemberPatch } from "@/lib/member-bulk";
import type { Group, Member } from "@/lib/types";
import { useLanguage } from "./language-provider";
import { PageActionDialog } from "./page-action-dialog";
import css from "./member-bulk-edit.module.css";

const steps = ["selectStep", "editStep", "reviewStep"] as const;
const statuses = ["active", "care", "new", "inactive"] as const;
const baptismKeys = ["baptized", "infant", "first"] as const;

type Props = { members: Member[]; groups: Group[]; previewTeams?: TeamSnapshot };

export function MemberBulkEdit({ members, groups, previewTeams }: Props) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<number | null>(null);
  return <>
    <button type="button" className={css.trigger} aria-haspopup="dialog"
      onClick={() => { setSaved(null); setOpen(true); }}>
      <ListChecks aria-hidden size={18} />{t("memberBulk.title")}
    </button>
    {open && <Editor previewTeams={previewTeams} members={members} groups={groups} close={count => {
      setOpen(false);
      if (count !== undefined) setSaved(count);
    }} />}
    {saved !== null && <span className={css.result} role="status">{saved}{t("memberBulk.done")}</span>}
  </>;
}

function Editor({ members, groups, close, previewTeams }: Props & { close: (count?: number) => void }) {
  const { t } = useLanguage();
  const label = (key: keyof MemberPatch | Member["status"]) => t(`memberBulk.${key}`);
  // Keep a stable snapshot even if the page refreshes while the dialog is open.
  const [roster] = useState(() => members.filter(canBulkEdit));
  const [step, setStep] = useState(0);
  const [query, setQuery] = useState("");
  const [ids, setIds] = useState(new Set<string>());
  const [snapshot, setSnapshot] = useState<TeamSnapshot>();
  const [patch, setPatch] = useState<MemberPatch>({});
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const filtered = roster.filter(m => [m.displayName, m.groupName].some(s => s.toLowerCase().includes(query.trim().toLowerCase())));
  const selected = roster.filter(m => ids.has(m.id));
  const all = filtered.length > 0 && filtered.every(m => ids.has(m.id));
  const overLimit = ids.size + filtered.filter(m => !ids.has(m.id)).length > 200;
  const changed = selected.filter(m => memberChanges(m, patch).length);
  const leaders = new Set(groups.map(g => g.leaderMemberId).filter((id): id is string => !!id));
  const blocked = changed.filter(m => blockedLeaderChange(m, patch, leaders));
  const group = (id: string | null) => groups.find(g => g.id === id)?.name ?? t("memberBulk.none");
  const legacy: Record<string,string> = { "세례": t("memberBulk.legacyBaptized"), "입교": t("memberBulk.confirmed"), "미정": t("memberBulk.undecided"), "미확인": t("memberBulk.unknown") };
  function baptism(value: string) {
    const key = baptismKeys[baptismStatusOptions.findIndex(v => v === value)];
    if (key) return t(`memberBulk.${key}`);
    return value === "미입력" || !value ? t("memberBulk.unset") : legacy[value] ?? value;
  }
  function display(field: keyof MemberPatch, values: MemberPatch) {
    if (field === "status") return label(values.status!);
    if (field === "groupId") return group(values.groupId ?? null);
    return baptism(values.baptismStatus!);
  }
  function choose(list: Member[], checked: boolean) {
    if (pending) return;
    setMessage("");
    const next = new Set(ids);
    for (const m of list) {
      if (checked) next.add(m.id);
      else next.delete(m.id);
    }
    if (next.size <= 200) setIds(next);
  }
  function go(next: number) {
    setMessage("");
    setStep(next);
  }
  function save() {
    if (pending || !changed.length || blocked.length) return;
    start(async () => {
      try {
        const result = await bulkEditMembers(selected.map(memberSnapshot), patch);
        if (result.error) setMessage(t(`memberBulk.${result.error}`));
        else close(result.count);
      } catch { setMessage(t("memberBulk.failed")); }
    });
  }

  const eligible = selected.every(m => m.status === "active" || m.status === "care");
  function editTeams() {
    if (!eligible || pending || !ids.size) return;
    setMessage("");
    if (previewTeams) return setSnapshot(previewTeams);
    start(async () => {
      try {
        const result = await loadMemberTeams(selected.map(teamTarget));
        if ("error" in result) setMessage(t(result.error));
        else setSnapshot(result.snapshot);
      } catch { setMessage(t("wwAssignmentUnavailable")); }
    });
  }
  if (snapshot) return <MemberTeamEditor selected={selected} snapshot={snapshot} preview={!!previewTeams}
    close={close} back={() => setSnapshot(undefined)} />;

  return <PageActionDialog title={t("memberBulk.title")} pending={pending} onClose={() => close()}>
    <div className={css.editor} data-no-tab-swipe>
      <div className={css.bar} aria-live="polite">
        <strong>{step+1}/3 · {t(`memberBulk.${steps[step]}`)}</strong><span>{ids.size}{t("memberBulk.selected")}</span>
      </div>
      {step === 0 && <>
        <input type="search" aria-label={t("memberBulk.search")} placeholder={t("memberBulk.search")} value={query} onChange={e => setQuery(e.target.value)} />
        <label className={css.row}>
          <input type="checkbox" checked={all} disabled={!filtered.length || overLimit}
            ref={el => { if (el) el.indeterminate = !all && filtered.some(m => ids.has(m.id)); }}
            onChange={e => choose(filtered, e.target.checked)} />
          {t("memberBulk.select")} ({filtered.length})
        </label>
        {overLimit && <small>{t("memberBulk.limit")}</small>}
        <div className={css.list}>
          {filtered.length === 0 && <p>{t("memberBulk.empty")}</p>}
          {filtered.map(m => <label key={m.id} className={css.row}>
            <input type="checkbox" checked={ids.has(m.id)} disabled={ids.size >= 200 && !ids.has(m.id)}
              onChange={e => choose([m], e.target.checked)} />
            <span><MemberName inline id={m.id} name={m.displayName} /><small>{group(m.groupId)}{leaders.has(m.id) ? " · " + t("memberBulk.leaderLabel") : ""}</small></span>
            <small>{label(m.status)}</small>
          </label>)}
        </div>
        {members.length > roster.length && <small>{t("memberBulk.excluded")}</small>}
        {!eligible && <small>{t("memberBulk.eligible")}</small>}
        {message && <p role="alert">{message}</p>}
      </>}
      {step === 1 && <div className={css.fields}>
        <label>{t("memberBulk.status")}
          <select value={patch.status ?? ""} onChange={e => setPatch({...patch, status: (e.target.value || undefined) as Member["status"] | undefined})}>
            <option value="">{t("memberBulk.keep")}</option>
            {statuses.map(value => <option key={value} value={value}>{label(value)}</option>)}
          </select>
        </label>
        <label>{t("memberBulk.groupId")}
          <select value={patch.groupId === null ? "none" : patch.groupId ?? ""}
            onChange={e => setPatch({...patch, groupId: e.target.value === "none" ? null : e.target.value || undefined})}>
            <option value="">{t("memberBulk.keep")}</option><option value="none">{t("memberBulk.none")}</option>
            {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </label>
        <label>{t("memberBulk.baptismStatus")}
          <select value={patch.baptismStatus ?? ""} onChange={e => setPatch({...patch, baptismStatus: e.target.value || undefined})}>
            <option value="">{t("memberBulk.keep")}</option>
            {baptismStatusOptions.map(value => <option key={value} value={value}>{baptism(value)}</option>)}
          </select>
        </label>
        {!changed.length && Object.values(patch).some(v => v !== undefined) && <small>{ids.size}{t("memberBulk.unchanged")}</small>}
        {blocked.length > 0 && <p role="alert">{blocked.map((m, i) =>
          <span key={m.id}>{i > 0 && ", "}<MemberName id={m.id} name={m.displayName} /></span>)}: {t("memberBulk.leader")}</p>}
      </div>}
      {step === 2 && <>
        {changed.some(m => patch.status && patch.status !== m.status && (m.authUserId || patch.status === "inactive" || patch.status === "new") &&
          (["active","care"].includes(m.status) !== ["active","care"].includes(patch.status))) &&
          <p>{patch.status === "inactive" || patch.status === "new" ? t("memberBulk.access") : t("memberBulk.restore")}</p>}
        {changed.some(m => m.groupId && patch.groupId !== undefined && m.groupId !== patch.groupId) && <p>{t("memberBulk.move")}</p>}
        <div className={css.list} tabIndex={0}>
          {changed.map(m => <div className={css.review} key={m.id}>
            <strong><MemberName id={m.id} name={m.displayName} /> · {group(m.groupId)}</strong>
            {memberChanges(m, patch).map(key => <div key={key}>
              <small>{label(key)}</small><span>{display(key,m)}</span><ArrowRight size={14} aria-hidden /><b>{display(key,patch)}</b>
            </div>)}
          </div>)}
        </div>
        {selected.length > changed.length && <small>{selected.length - changed.length}{t("memberBulk.unchanged")}</small>}
        {message && <p role="alert">{message}</p>}
      </>}
      <div className={step === 0 ? css.destinations : css.actions}>
        {step === 0 && <button type="button" className="secondary-button" disabled={pending || !ids.size || !eligible} onClick={editTeams}>
          {t(pending ? "memberBulk.loading" : "memberBulk.teams")}
        </button>}
        {step > 0 && <button type="button" className="secondary-button" disabled={pending} onClick={() => go(step-1)}>{t("memberBulk.back")}</button>}
        {step < 2 ? <button key="advance" type="button" className="primary-button"
          disabled={pending || !!previewTeams || !ids.size || (step === 1 && (!changed.length || !!blocked.length))} onClick={() => go(step+1)}>
          {step === 0 ? t("memberBulk.profile") : t("memberBulk.review")}
        </button> : <button key="save" type="button" className="primary-button" disabled={pending} onClick={save}>
          {pending ? t("memberBulk.saving") : t("memberBulk.save").replace("{count}", String(changed.length))}
        </button>}
      </div>
    </div>
  </PageActionDialog>;
}
