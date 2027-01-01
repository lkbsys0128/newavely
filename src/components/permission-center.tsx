"use client";

import { MemberName } from "@/components/member-name";
import { TitleHelp } from "@/components/page-help-button";
import { Check, ChevronRight, LockKeyhole, Pencil, ShieldCheck, X } from "lucide-react";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { submitPermissionChange } from "@/app/permissions/actions";
import type { MessageKey } from "@/lib/i18n";
import { isMergedPlaceholderMember } from "@/lib/member-filters";
import { hasPermission, roles, type Role } from "@/lib/rbac";
import { roleViewLabels } from "@/lib/role-view";
import type { Group, Member } from "@/lib/types";
import {
  allowed, capabilities, changeChoices, covers, individualKeys, isIndividualKey, type IndividualAccess, gained, permissionName, requiresOwnerGrant, scopeKeys, sections,
  type Capability, type PermissionRequest, type RoleTarget,
} from "@/lib/permission-center";
import { AccessControls, AccessDialog, AccessHistory, type AccessChoice } from "./individual-permissions";
import { useLanguage } from "./language-provider";
import { PageView, PageViews } from "./page-views";
import styles from "./permission-center.module.css";

type Props = {
  access?: IndividualAccess[]; me: RoleTarget; members: RoleTarget[]; requests: PermissionRequest[];
  counts: { role: Role; count: number }[]; unavailable: boolean;
  inspector: ReactNode; accounts: ReactNode;
  withdrawals?: ReactNode; withdrawalCount?: number; linkCount?: number; restoreCount?: number;
};
type Selection =
  | AccessChoice
  | { mode: "change"; target: RoleTarget }
  | { mode: "review" | "cancel"; target: RoleTarget; ticket: PermissionRequest };

const statuses = { pending:"pcRequests", approved:"pcApproved", rejected:"pcRejected", cancelled:"pcCancelled" } as const;

export function DeputyRoleControl({ me, member, groups }: {
  me: RoleTarget;
  member: Pick<Member, "id" | "role" | "status" | "displayName" | "groupId" | "groupName" | "email">;
  groups: Pick<Group, "id" | "leaderMemberId">[];
}) {
  const { locale, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<MessageKey>();
  if ((me.role !== "leader" && me.role !== "staff") || !changeChoices(me.role, member.role).length ||
      member.status === "inactive" || isMergedPlaceholderMember(member) ||
      (me.role === "staff" && !groups.some(group => group.id === member.groupId && group.leaderMemberId === me.id))) return null;

  const target = { id: member.id, role: member.role, name: member.displayName, groupName: member.groupName };
  return <>
    <button type="button" className="secondary-button" lang={locale} aria-haspopup="dialog"
      onClick={() => { setMessage(undefined); setOpen(true); }}>
      {t(member.role === "assistant" ? "pcRemoveAssistant" : "pcAssignAssistant")}
    </button>
    {open && <PermissionDialog me={me} selection={{mode:"change", target}} access={[]}
      close={result => { setMessage(result); setOpen(false); }}/>}
    {message && <span lang={locale} role="status">{t(message)}</span>}
  </>;
}

export function PermissionCenter({ access = [], me, members, requests, counts, unavailable, inspector, accounts, withdrawals, withdrawalCount = 0, linkCount = 0, restoreCount = 0 }: Props) {
  const { locale, t } = useLanguage();
  const [selection, select] = useState<Selection | null>(null);
  const [message, notify] = useState<MessageKey>();
  const [filter, setFilter] = useState<"pcAll" | "pcGranted" | "pcMissing">("pcAll");
  const manager = hasPermission(me.role,"roles:manage");
  const showInspector = me.role === "owner" && inspector;
  const history = requests.filter(r => r.member_id === me.id);
  const pending = history.find(r => r.status === "pending");
  const queue = manager ? requests.filter(r => r.member_id !== me.id && r.status === "pending") : [];
  const mine = access.filter(row => row.member_id === me.id);
  const extra = (key:Capability) => mine.find(row => row.status === "granted" && covers(row.capability,key));
  const hasAccess = (key:Capability) => allowed(me.role,key) || Boolean(extra(key));
  const pendingCount = queue.length + (manager ? access.filter(row => row.status === "pending" && row.member_id !== me.id &&
    (!requiresOwnerGrant(row.capability) || me.role === "owner")).length : 0);
  const granted = capabilities.filter(hasAccess);
  const totals = { pcAll: capabilities.length, pcGranted: granted.length, pcMissing: capabilities.length - granted.length };
  // A personal grant is one task, not a list of its underlying operations.
  const visibleSections: typeof sections = manager ? sections : [
    { title: "pcMine", items: granted.filter(key => isIndividualKey(key) || allowed(me.role,key)) },
    { title: "pcRequest", items: individualKeys.filter(key => !hasAccess(key)) },
  ];
  const queues: { id: string; label: MessageKey; count: number }[] = [
    { id: "link-requests", label: "viewLinkRequests", count: linkCount },
    { id: "role-requests", label: "pcRequests", count: pendingCount },
    { id: "deleted-account-restore", label: "viewAccountRestore", count: restoreCount },
  ];
  if (withdrawals) queues.push({ id: "account-withdrawals", label: "withdrawalQueue", count: withdrawalCount });
  const availableQueues = queues.filter(view => accounts || view.id === "role-requests" || view.id === "account-withdrawals");
  const queueDefault = availableQueues.find(view => view.count > 0)?.id ?? availableQueues[0].id;
  const views: { id: string; label: MessageKey; aliases?: string[]; count?: number }[] = [
    { id: "my-access", label: "pcMine", aliases: ["permission-metrics", "permission-matrix", "admin-checks"] },
  ];
  if (manager) {
    views.unshift({ id: "request-center", label: "pcReviewQueue", aliases: availableQueues.map(view => view.id),
      count: availableQueues.reduce((total, view) => total + view.count, 0) });
    views.push({ id: "role-management", label: "pcManageTab" });
  }
  if (showInspector) views.push({ id: "role-views", label: "roleViews" });

  return <div className={styles.center} lang={locale}>
    <header><h1>{t("permissions")}<TitleHelp /></h1></header>
    {unavailable && <p role="alert">{t("pcUnavailable")}</p>}
    {message && <p role="status">{t(message)}</p>}
    <PageViews views={views} defaultView={manager ? "request-center" : "my-access"} compact>
      {manager && <PageView view="request-center">
        <PageViews views={availableQueues} defaultView={queueDefault} compact>
          {accounts}
          <PageView view="role-requests">
            <RoleRequests {...{me,members,queue,unavailable,select,access,pendingCount}} />
          </PageView>
          {withdrawals && <PageView view="account-withdrawals">{withdrawals}</PageView>}
        </PageViews>
      </PageView>}
      <PageView view="my-access">
        <div className={styles.sheet}>
          <div className={styles.identity}>
            <ShieldCheck size={26} aria-hidden/>
            <div>
              <h2><MemberName id={me.id} name={me.name} /> <span>{t(roleViewLabels[me.role])}</span></h2>
              <p>{t(scopeKeys[me.role])}</p>
            </div>
          </div>
          {pending && <div className={styles.row}>
            <div><strong>{t("pcRequests")} · {t(permissionName(pending.capability))}</strong>
              <p>{t(roleViewLabels[pending.requested_role])} · {t("pcOne")}</p></div>
            <button className={styles.action} disabled={unavailable}
              onClick={() => select({mode:"cancel", target:me, ticket:pending})}>{t("pcCancel")}</button>
          </div>}
          {history.some(r => r !== pending) && <details className={styles.history}>
            <summary>{t("pcHistory")} · {t(statuses[history.find(r => r !== pending)!.status])}</summary>
            {history.filter(r => r !== pending).map(r => <div key={r.id} className={styles.row}>
              <div>{t(permissionName(r.capability))}<p>{new Date(r.created_at).toLocaleDateString(locale === "ko" ? "ko-KR" : "en-US",{timeZone:"America/Los_Angeles"})} · {t(roleViewLabels[r.requested_role])}</p></div>
              <strong>{t(statuses[r.status])}</strong>
            </div>)}
          </details>}
          {manager && <AccessHistory items={mine}/>}
          {manager && <div className={styles.filters} role="group" aria-label={t("pcFilter")}>
            {(["pcAll","pcGranted","pcMissing"] as const).map(option => <button key={option}
              aria-pressed={option === filter} onClick={() => setFilter(option)}>{t(option)} {totals[option]}</button>)}
          </div>}
          {filter !== "pcMissing" && <div><h3>{t("pcCommon")}</h3><p>{t("pcCommonText")}</p></div>}
          {filter === "pcMissing" && !totals.pcMissing && <p>{t("pcNoMissing")}</p>}
          {visibleSections.map(section => {
            const items = section.items.filter(key => filter === "pcAll" || hasAccess(key) === (filter === "pcGranted"));
            return items.length ? <section key={section.title} className={styles.activitySection}>
              <h3>{t(section.title)}</h3>
              {items.map(key => {
                const has = hasAccess(key);
                const item = mine.find(r => r.status === "pending" && r.capability === key);
                const grant = !allowed(me.role,key) && extra(key);
                return <div key={key} className={styles.row}>
                  <div className={styles.item}>
                    {has ? <Check size={17} aria-hidden/> : manager && <LockKeyhole className={styles.locked} size={15} aria-label={t("pcMissing")} role="img"/>}
                    {t(permissionName(key))}
                  </div>
                  {has ? <span className={styles.granted}>{t(grant ? "pcIndividual" : "pcDefault")}
                    {grant && grant.expires_on && <small>{t("pcExpiry")} {grant.expires_on}</small>}</span> :
                    !isIndividualKey(key) ? <small>{t(individualKeys.some(task => covers(task, key)) ? "pcMissing" : "pcRestricted")}</small> :
                    item ? <button className={styles.action} aria-label={t("pcCancel") + ": " + t(permissionName(key))} disabled={unavailable}
                      onClick={() => select({mode:"individual",action:"cancel",target:me,key,item})}>{t("pcRequests")} · {t("pcCancel")}</button> :
                    <button className={styles.action} disabled={unavailable}
                      onClick={() => select({mode:"individual",action:"request",target:me,key})}
                      aria-label={t("pcRequest") + ": " + t(permissionName(key))}>{t("pcAsk")} <ChevronRight size={15}/></button>}
                </div>;
              })}
            </section> : null;
          })}
          {!manager && <AccessHistory items={mine}/>}
        </div>
      </PageView>
      {manager && <PageView view="role-management">
        <RoleManagement {...{me,members,counts,queue,unavailable,select}} />
      </PageView>}
      {showInspector && <PageView view="role-views">{inspector}</PageView>}
    </PageViews>
    {selection?.mode === "individual" ? <AccessDialog choice={selection} close={result => {select(null); notify(result);}}/> : selection && <PermissionDialog {...{me,selection,access,select}} close={result => {select(null); notify(result);}}/>}
  </div>;
}

function RoleRequests({ me, members, queue, unavailable, select, access, pendingCount }: Pick<Props,"me"|"members"|"unavailable"> & {
  access: IndividualAccess[]; pendingCount: number; queue: PermissionRequest[]; select: (selection: Selection) => void;
}) {
  const { t } = useLanguage();
  return <div className={styles.sheet}>
    <section>
      <h2>{t("pcRequests")} · {pendingCount}</h2>
      {!pendingCount && !unavailable && <p>{t("pcNone")}</p>}
      {access.filter(r => r.status === "pending" && r.member_id !== me.id &&
        (!requiresOwnerGrant(r.capability) || me.role === "owner")).map(item => {
        const target = members.find(m => m.id === item.member_id);
        if (!target) return <p key={item.id}>{t("pcStale")}</p>;
        return <div className={styles.row} key={item.id}>
          <div><strong><MemberName id={target.id} name={target.name} /></strong> · {t(permissionName(item.capability))}
            <p>{t(roleViewLabels[target.role])} · {t("pcIndividual")}</p></div>
          <button className={styles.action} disabled={unavailable}
            onClick={() => select({mode:"individual",action:"review",item,target,key:item.capability})}>{t("pcReview")}</button>
        </div>;
      })}
      {queue.map(ticket => {
        const target = members.find(m => m.id === ticket.member_id);
        if (!target || target.role !== ticket.previous_role) return <p key={ticket.id}>{t("pcStale")}</p>;
        return <div className={styles.row} key={ticket.id}>
          <div><strong><MemberName id={target.id} name={target.name} /></strong> · {t(permissionName(ticket.capability))}
            <p>{t(roleViewLabels[target.role])} → {t(roleViewLabels[ticket.requested_role])}</p></div>
          <button className={styles.action} disabled={unavailable} onClick={() => select({mode:"review",ticket,target})}>{t("pcReview")}</button>
        </div>;
      })}
    </section>
  </div>;
}

function RoleManagement({ me, members, counts, queue, unavailable, select }: Pick<Props,"me"|"members"|"counts"|"unavailable"> & {
  queue: PermissionRequest[]; select: (selection:Selection) => void;
}) {
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const [limit, setLimit] = useState(30);
  const term = query.trim().toLowerCase();
  const matches = members.filter(m => (!role || m.role === role) &&
    [m.name,m.groupName,m.email,t(roleViewLabels[m.role])].some(s => s?.toLowerCase().includes(term)))
    .sort((a,b) => a.name.localeCompare(b.name,"ko"));
  return <div className={styles.sheet}>
    <section>
      <h2>{t("pcMembers")}</h2>
      <div className={styles.search}>
        <input type="search" value={query} aria-label={t("pcSearch")} placeholder={t("pcSearch")}
          onChange={e => {setQuery(e.target.value);setLimit(30);}}/>
        <select aria-label={t("pcAllRoles")} value={role} onChange={e => {setRole(e.target.value);setLimit(30);}}>
          <option value="">{t("pcAllRoles")}</option>
          {roles.map(r => {
            const count = counts.find(c => c.role === r);
            return <option value={r} key={r}>{t(roleViewLabels[r])}{count ? " · " + count.count : ""}</option>;
          })}
        </select>
      </div>
      {!matches.length && <p>{t("pcEmpty")}</p>}
      {matches.slice(0,limit).map(target => {
        const request = queue.find(ticket => ticket.member_id === target.id);
        return <div key={target.id} className={styles.row}>
          <div><strong><MemberName id={target.id} name={target.name} /></strong><p>{target.groupName || target.email}</p></div>
          {changeChoices(me.role,target.role).length ?
            <button className={styles.action} disabled={unavailable}
              aria-label={target.name + " · " + t(roleViewLabels[target.role]) + " · " + t(request ? "pcReview" : "pcSave")}
              onClick={() => select(request ? {mode:"review",target,ticket:request} : {mode:"change",target})}>
              {t(roleViewLabels[target.role])} <Pencil size={15}/>
            </button> :
            <span className={styles.item} title={t("pcOwnerOnly")}><LockKeyhole size={15}/>{t(roleViewLabels[target.role])}</span>}
        </div>;
      })}
      {matches.length > limit && <button className={styles.action} onClick={() => setLimit(limit + 30)}>{t("pcMore")}</button>}
    </section>
  </div>;
}

function PermissionDialog({ me, selection, close, access, select }: {
  me:RoleTarget; selection:Exclude<Selection,AccessChoice>; access:IndividualAccess[];
  select?:(selection:Selection)=>void; close:(result?: MessageKey)=>void}) {
  const { locale, t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const { mode, target } = selection;
  const ticket = "ticket" in selection ? selection.ticket : undefined;
  const key = ticket?.capability;
  const options = changeChoices(me.role,target.role);
  const [next,setNext] = useState<Role | "">(ticket?.requested_role ?? (options.length === 1 ? options[0] : ""));
  const manager = hasPermission(me.role,"roles:manage");
  const items = access.filter(r => r.member_id === target.id);
  const [error,setError] = useState<MessageKey>();
  const [reviewed,setReviewed] = useState(false);
  const [busy,start] = useTransition();
  const label = {review:"pcReview",cancel:"pcCancel",change:manager ? "pcManageAccess" :
    target.role === "assistant" ? "pcRemoveAssistant" : "pcAssignAssistant"} as const;
  const retained = (key:Capability) => items.some(row => row.status === "granted" && covers(row.capability,key));
  const plus = next ? gained(target.role,next).filter(k => !retained(k)) : [];
  const minus = next ? gained(next,target.role).filter(k => !retained(k)) : [];
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  },[]);

  function submit(operation: "cancel"|"approve"|"reject"|"change") {
    if (!next || busy || ((operation === "approve" || operation === "change") && !reviewed)) return;
    start(async () => {
      try {
        const result = await submitPermissionChange({
          operation, memberId:target.id, expectedRole:target.role, nextRole:next, requestId:ticket?.id,
          capability:key,
        });
        if (result.error) setError(result.error);
        else close("pcDone");
      } catch { setError("pcError"); }
    });
  }
  return <dialog ref={dialog} className={styles.dialog} lang={locale} aria-labelledby="permission-title"
    onCancel={e => {e.preventDefault(); if (!busy) close();}}
    onClick={e => {if (e.target === e.currentTarget && !busy) close();}}>
    <div className={styles.body}>
      <header className={styles.row}>
        <h2 id="permission-title">{t(label[mode])}</h2>
        <button className={styles.action} disabled={busy} aria-label={t("close")} onClick={() => close()}><X size={20}/></button>
      </header>
      <div><strong><MemberName id={target.id} name={target.name} /> · {t(roleViewLabels[target.role])}</strong>
        <p>{target.groupName} {target.email}</p>
        {key && <h3>{t(permissionName(key))}</h3>}
        {ticket && <p>{ticket.reason}</p>}
      </div>
      {ticket && <p>{t("pcBundle")}</p>}
      {manager && mode === "change" && !next && select && <AccessControls target={target} items={items} select={select} managerRole={me.role}/>}
      {mode !== "cancel" && <>
        {ticket ? <strong>{t(roleViewLabels[target.role])} → {t(roleViewLabels[ticket.requested_role])}</strong> :
          <label>{t("pcRole")}
            <select value={next} disabled={busy} onChange={e => { setNext(e.target.value as Role); setReviewed(false); }}>
              <option value="">{t("pcSelect")}</option>
              {options.map(r => <option value={r} key={r}>{t(roleViewLabels[r])}</option>)}
            </select>
          </label>}
        {next && <div aria-live="polite">
          <p>{t(scopeKeys[next])}</p>
          {next === "owner" && <p>{t("pcOwnerOnly")}</p>}
          {plus.length > 0 && <div><h3>{t("pcGains")}</h3><p>{plus.map(k => t(permissionName(k))).join(" · ")}</p></div>}
          {minus.length > 0 && <div><h3>{t("pcLosses")}</h3><p>{minus.map(k => t(permissionName(k))).join(" · ")}</p></div>}
          {!plus.length && !minus.length && <p>{t("pcUnchanged")}</p>}
          {me.id === target.id && mode === "change" && <strong>{t("pcSelfChange")}</strong>}
        </div>}
      </>}
      {mode !== "cancel" && next && <label className={styles.reviewCheck}><input type="checkbox" checked={reviewed} disabled={busy} onChange={e => setReviewed(e.target.checked)} />{t("uiPermissionReview")}</label>}
      {error && <p role="alert">{t(error)}</p>}
      <footer>
        {mode === "review" && <button className="secondary-button" disabled={busy} onClick={() => submit("reject")}>{t("pcReject")}</button>}
        <button className="primary-button" disabled={!next || busy || (mode !== "cancel" && !reviewed)}
          onClick={() => submit(mode === "review" ? "approve" : mode)}>{t(busy ? "pcProcessing" : mode === "review" ? "pcApprove" : mode === "change" ? "pcSave" : label[mode])}</button>
      </footer>
    </div>
  </dialog>;
}
