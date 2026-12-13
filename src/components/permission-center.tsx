"use client";

import { Check, ChevronRight, LockKeyhole, Pencil, ShieldCheck, X } from "lucide-react";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { submitPermissionChange } from "@/app/permissions/actions";
import type { MessageKey } from "@/lib/i18n";
import { hasPermission, roles, type Role } from "@/lib/rbac";
import { roleViewLabels } from "@/lib/role-view";
import {
  allowed, capabilities, changeChoices, eligibleRoles, gained, permissionName, scopeKeys, sections,
  type Capability, type PermissionRequest, type RoleTarget,
} from "@/lib/permission-center";
import { useLanguage } from "./language-provider";
import { PageView, PageViews } from "./page-views";
import styles from "./permission-center.module.css";

type Props = {
  me: RoleTarget; members: RoleTarget[]; requests: PermissionRequest[];
  counts: { role: Role; count: number }[]; unavailable: boolean;
  inspector: ReactNode; accounts: ReactNode;
};
type Selection =
  | { mode: "request"; target: RoleTarget; key: Capability }
  | { mode: "change"; target: RoleTarget }
  | { mode: "review" | "cancel"; target: RoleTarget; ticket: PermissionRequest };

const statuses = { pending:"pcRequests", approved:"pcApproved", rejected:"pcRejected", cancelled:"pcCancelled" } as const;

export function PermissionCenter({ me, members, requests, counts, unavailable, inspector, accounts }: Props) {
  const { locale, t } = useLanguage();
  const [selection, select] = useState<Selection | null>(null);
  const [message, notify] = useState<MessageKey>();
  const [filter, setFilter] = useState<"pcAll" | "pcGranted" | "pcMissing">("pcAll");
  const manager = hasPermission(me.role,"roles:manage");
  const delegates = me.role === "leader" || me.role === "staff";
  const history = requests.filter(r => r.member_id === me.id);
  const pending = history.find(r => r.status === "pending");
  const queue = manager ? requests.filter(r => r.member_id !== me.id && r.status === "pending") : [];
  const granted = capabilities.filter(key => allowed(me.role,key)).length;
  const totals = { pcAll: capabilities.length, pcGranted: granted, pcMissing: capabilities.length - granted };
  const views: {id:string; label:MessageKey; aliases?:string[]}[] = [
    {id:"my-access", label:"pcMine", aliases:["permission-metrics","permission-matrix","admin-checks"]},
  ];
  if (manager || delegates) views.push({id:"role-management",label:manager ? "pcManageTab" : "pcDeputies"});
  if (manager) views.push({id:"link-requests",label:"viewLinkRequests"},{id:"deleted-account-restore",label:"viewAccountRestore"});
  if (inspector) views.push({id:"role-views",label:"roleViews"});

  return <div className={styles.center} lang={locale}>
    <header className={styles.row}>
      <h1>{t("permissions")}</h1>
      {queue.length > 0 && <a href="#role-management" className={styles.action}>{t("pcRequests")} {queue.length} <ChevronRight size={16}/></a>}
    </header>
    {unavailable && <p role="alert">{t("pcUnavailable")}</p>}
    {message && <p role="status">{t(message)}</p>}
    <PageViews views={views} defaultView="my-access">
      <PageView view="my-access">
        <div className={styles.sheet}>
          <div className={styles.identity}>
            <ShieldCheck size={26} aria-hidden/>
            <div>
              <h2>{me.name} <span>{t(roleViewLabels[me.role])}</span></h2>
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
          <div className={styles.filters} role="group" aria-label={t("pcFilter")}>
            {(["pcAll","pcGranted","pcMissing"] as const).map(option => <button key={option}
              aria-pressed={option === filter} onClick={() => setFilter(option)}>{t(option)} {totals[option]}</button>)}
          </div>
          {filter !== "pcMissing" && <div><h3>{t("pcCommon")}</h3><p>{t("pcCommonText")}</p></div>}
          {filter === "pcMissing" && !totals.pcMissing && <p>{t("pcNoMissing")}</p>}
          {sections.map(section => {
            const items = section.items.filter(key => filter === "pcAll" || allowed(me.role,key) === (filter === "pcGranted"));
            return items.length ? <section key={section.title}>
              <h3>{t(section.title)}</h3>
              {items.map(key => {
                const has = allowed(me.role,key);
                return <div key={key} className={styles.row}>
                  <div className={styles.item}>
                    {has ? <Check size={17} aria-hidden/> : <LockKeyhole className={styles.locked} size={15} aria-label={t("pcMissing")} role="img"/>}
                    {t(permissionName(key))}
                  </div>
                  {has ? <span className={styles.granted}>{t("pcGranted")}</span> :
                    pending || unavailable ? <small>{t(pending?.capability === key ? "pcRequests" : "pcMissing")}</small> :
                    <button className={styles.action} onClick={() => select({mode:"request",target:me,key})}
                      aria-label={t("pcRequest") + ": " + t(permissionName(key))}>{t("pcAsk")} <ChevronRight size={15}/></button>}
                </div>;
              })}
            </section> : null;
          })}
        </div>
      </PageView>
      {(manager || delegates) && <PageView view="role-management">
        <RoleManagement {...{me,members,counts,queue,unavailable,select}} />
      </PageView>}
      {manager && accounts}
      {inspector && <PageView view="role-views">{inspector}</PageView>}
    </PageViews>
    {selection && <PermissionDialog {...{me,selection}} close={result => {select(null); notify(result);}}/>}
  </div>;
}

function RoleManagement({ me, members, counts, queue, unavailable, select }: Pick<Props,"me"|"members"|"counts"|"unavailable"> & {
  queue: PermissionRequest[]; select: (selection:Selection) => void;
}) {
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const [limit, setLimit] = useState(30);
  const manager = hasPermission(me.role,"roles:manage");
  const term = query.trim().toLowerCase();
  const matches = members.filter(m => (!role || m.role === role) &&
    [m.name,m.groupName,m.email,t(roleViewLabels[m.role])].some(s => s?.toLowerCase().includes(term)))
    .sort((a,b) => a.name.localeCompare(b.name,"ko"));
  return <div className={styles.sheet}>
    {manager && <section>
      <h2>{t("pcRequests")} · {queue.length}</h2>
      {!queue.length && !unavailable && <p>{t("pcNone")}</p>}
      {queue.map(ticket => {
        const target = members.find(m => m.id === ticket.member_id);
        if (!target || target.role !== ticket.previous_role) return <p key={ticket.id}>{t("pcStale")}</p>;
        return <div className={styles.row} key={ticket.id}>
          <div><strong>{target.name}</strong> · {t(permissionName(ticket.capability))}
            <p>{t(roleViewLabels[target.role])} → {t(roleViewLabels[ticket.requested_role])}</p></div>
          <button className={styles.action} disabled={unavailable} onClick={() => select({mode:"review",ticket,target})}>{t("pcReview")}</button>
        </div>;
      })}
    </section>}
    <section>
      <h2>{t(manager ? "pcMembers" : "pcDeputies")}</h2>
      <div className={styles.search}>
        <input type="search" value={query} aria-label={t("pcSearch")} placeholder={t("pcSearch")}
          onChange={e => {setQuery(e.target.value);setLimit(30);}}/>
        <select aria-label={t("pcAllRoles")} value={role} onChange={e => {setRole(e.target.value);setLimit(30);}}>
          <option value="">{t("pcAllRoles")}</option>
          {roles.filter(r => manager || changeChoices(me.role,r).length).map(r => {
            const count = counts.find(c => c.role === r);
            return <option value={r} key={r}>{t(roleViewLabels[r])}{count ? " · " + count.count : ""}</option>;
          })}
        </select>
      </div>
      {!matches.length && <p>{t("pcEmpty")}</p>}
      {matches.slice(0,limit).map(target => {
        const request = queue.find(ticket => ticket.member_id === target.id);
        return <div key={target.id} className={styles.row}>
          <div><strong>{target.name}</strong><p>{target.groupName || target.email}</p></div>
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

function PermissionDialog({ me, selection, close }: {me:RoleTarget; selection:Selection; close:(result?: MessageKey)=>void}) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const { mode, target } = selection;
  const ticket = "ticket" in selection ? selection.ticket : undefined;
  const key = selection.mode === "request" ? selection.key : ticket?.capability;
  const options = mode === "request" ? eligibleRoles(selection.key) : changeChoices(me.role,target.role);
  const [next,setNext] = useState<Role | "">(ticket?.requested_role ?? (options.length === 1 ? options[0] : ""));
  const [reason,setReason] = useState("");
  const [error,setError] = useState<MessageKey>();
  const [busy,start] = useTransition();
  const label = {request:"pcRequest",review:"pcReview",cancel:"pcCancel",change:"pcSave"} as const;
  const plus = next ? gained(target.role,next) : [];
  const minus = next ? gained(next,target.role) : [];
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  },[]);

  function submit(operation: "request"|"cancel"|"approve"|"reject"|"change") {
    if (!next || busy) return;
    start(async () => {
      try {
        const result = await submitPermissionChange({
          operation, memberId:target.id, expectedRole:target.role, nextRole:next, requestId:ticket?.id,
          capability:key, reason:mode === "request" ? reason : undefined,
        });
        if (result.error) setError(result.error);
        else close(operation === "request" ? "pcSent" : "pcDone");
      } catch { setError("pcError"); }
    });
  }
  return <dialog ref={dialog} className={styles.dialog} aria-labelledby="permission-title"
    onCancel={e => {e.preventDefault(); if (!busy) close();}}
    onClick={e => {if (e.target === e.currentTarget && !busy) close();}}>
    <div className={styles.body}>
      <header className={styles.row}>
        <h2 id="permission-title">{t(label[mode])}</h2>
        <button className={styles.action} disabled={busy} aria-label={t("close")} onClick={() => close()}><X size={20}/></button>
      </header>
      <div><strong>{target.name} · {t(roleViewLabels[target.role])}</strong>
        <p>{target.groupName} {target.email}</p>
        {key && <h3>{t(permissionName(key))}</h3>}
        {ticket && <p>{ticket.reason}</p>}
      </div>
      {mode === "request" && <p>{t("pcBundle")}</p>}
      {mode !== "cancel" && <>
        {ticket ? <strong>{t(roleViewLabels[target.role])} → {t(roleViewLabels[ticket.requested_role])}</strong> :
          <label>{t("pcRole")}
            <select value={next} disabled={busy} onChange={e => setNext(e.target.value as Role)}>
              <option value="" disabled>{t("pcSelect")}</option>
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
      {mode === "request" && <label>{t("pcReason")}
        <textarea rows={3} maxLength={400} value={reason} disabled={busy} onChange={e => setReason(e.target.value)}/>
      </label>}
      {error && <p role="alert">{t(error)}</p>}
      <footer>
        {mode === "review" && <button className="secondary-button" disabled={busy} onClick={() => submit("reject")}>{t("pcReject")}</button>}
        <button className="primary-button" disabled={!next || busy || (mode === "request" && !reason.trim())}
          onClick={() => submit(mode === "review" ? "approve" : mode)}>{t(busy ? "pcProcessing" : mode === "review" ? "pcApprove" : label[mode])}</button>
      </footer>
    </div>
  </dialog>;
}
