"use client";

import { MemberName } from "@/components/member-name";
import { useState } from "react";
import { ArrowRight, Check, Search, X } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { addLeaderGroups, assignMembers, canLead, compareYearAttendance, yearAttendanceRate, type Draft, type YearState, type YearAttendance, type YearAttendanceSort } from "@/lib/group-years";
import css from "./years.module.css";

export function AttendanceMark({ attendance, id }: { attendance: YearAttendance; id: string }) {
  const { locale } = useLanguage();
  const rate = yearAttendanceRate(attendance, id);
  const label = rate === null ? (locale === "ko" ? "기록 없음" : "No records") : (locale === "ko" ? "출석률" : "Attendance rate");
  return <small className={css.attendanceMark} title={label}>
    {rate === null ? "–" : <><b>{rate}%</b><span>{attendance.present[id]}/{attendance.weeks}</span></>}
  </small>;
}

export function PeoplePicker({ state, draft, group, apply, cancel, copy, attendance = null, attendanceSort = "default" }: {
  state: YearState; draft: Draft; group?: string; apply: (draft: Draft) => void;
  cancel?: () => void; copy?: () => void;
  attendance?: YearAttendance | null; attendanceSort?: YearAttendanceSort;
}) {
  const { t } = useLanguage();
  const [query, search] = useState("");
  const [tab, setTab] = useState<"all" | "current" | "chosen">("all");
  const [ids, setIds] = useState<string[]>([]);
  const rows = new Map(draft.rows.map(r => [r.id,r]));
  const groups = new Map(state.groups.map(g => [g.id,g]));
  const leaders = new Set(state.groups.map(g => g.leaderId));
  const candidates = state.members.filter(m => {
    const row = rows.get(m.id);
    return row && (group ? !row.group && (row.duty === "member" || draft.liveIds) : row.duty !== "staff" && canLead(m,"staff"));
  });
  const next = group ? assignMembers(draft, group, ids) : addLeaderGroups(draft, state.members, ids);
  const batch = next.names.slice(draft.names.length);
  const people = new Map(state.members.map(m => [m.id,m]));
  const counts = new Map<string,number>();
  for (const m of state.members) counts.set(m.name,(counts.get(m.name) ?? 0)+1);
  function memberName(id: string) {
    const name = people.get(id)?.name ?? "";
    return (counts.get(name) ?? 0) > 1 ? name+" · "+id.slice(0,6) : name;
  }
  const matches = candidates.filter(m => {
    if (tab === "chosen" && !ids.includes(m.id)) return false;
    if (tab === "current" && !leaders.has(m.id)) return false;
    return [m.name, groups.get(m.groupId ?? "")?.name].join(" ").toLowerCase().includes(query.trim().toLowerCase());
  }).sort((a,b) => compareYearAttendance({ id: a.id, duty: "member", group: "" }, { id: b.id, duty: "member", group: "" }, attendance, attendanceSort));
  const limit = !group && next.names.length >= 100;
  const count = ids.length;
  const title = group ? t("planAddMembers") : draft.names.length ? t("planExtra") : t("planChoose");
  function toggle(id: string) {
    setIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev,id]);
  }
  const action = <button className={css.primary} disabled={!count} onClick={() => apply(next)}>
    {t(group ? "planAdd" : "planCreate").replace("{count}",String(count))}<ArrowRight size={17} aria-hidden/>
  </button>;

  return <div className={css.picker}>
    <div className={css.pickerHead}>
      <h2>{title}{group && " · "+group}</h2>
      {copy && <button onClick={copy}>{t("planCopy")}</button>}
      {cancel && <button onClick={cancel}><X size={16} aria-hidden/>{t("planCancel")}</button>}
    </div>
    <p>{t(group ? "planFromPool" : "planPickHint")}</p>
    <div className={css.pickerLayout}>
      <div>
        <label className={css.search}>
          <Search size={18} aria-hidden/>
          <input type="search" aria-label={t("planSearch")} placeholder={t("planSearch")} value={query}
            onChange={e => search(e.target.value)}/>
        </label>
        <div className={css.tabs}>
          <button aria-pressed={tab === "all"} onClick={() => setTab("all")}>{t("planAll")} {candidates.length}</button>
          {!group && <button aria-pressed={tab === "current"} onClick={() => setTab("current")}>{t("planLeaders")}</button>}
          <button aria-pressed={tab === "chosen"} onClick={() => { setTab("chosen"); search(""); }}>{t("planChosen")} {count}</button>
        </div>
        <div className={css.candidates}>
          {matches.map(person => {
            const row = rows.get(person.id)!;
            const checked = ids.includes(person.id);
            const selectedName = batch[ids.indexOf(person.id)];
            const current = groups.get(person.groupId ?? "")?.name ?? t("planUnassigned");
            const from = row.group || (row.duty === "hold" ? t("planHeld") : "");
            const duplicate = (counts.get(person.name) ?? 0) > 1;
            return <button key={person.id} className={css.candidate} aria-pressed={checked} disabled={limit && !checked}
              onClick={() => toggle(person.id)}>
              <span className={css.tick} aria-hidden>{checked && <Check size={15}/>}</span>
              <span><MemberName inline id={person.id} name={person.name} />{duplicate && <small> · {person.id.slice(0,6)}</small>}</span>
              <small>{selectedName ? "→ "+selectedName : from ? t("planAlready")+" · "+from : current}</small>
              {attendance && <AttendanceMark attendance={attendance} id={person.id} />}
            </button>;
          })}
        </div>
        {!matches.length && <p>{t("planNoMatches")}</p>}
        {!group && <p className={css.fine}>{t(limit ? "planLimit" : "planEligibility")}</p>}
      </div>
      <aside className={css.selection}>
        <div className={css.bar}><h3>{t(group ? "planChosen" : "planPreview")} · {count}</h3>
          {count > 0 && <button onClick={() => setIds([])}>{t("planClear")}</button>}
        </div>
        {!count && <p>{t("planNone")}</p>}
        <div className={css.picks}>{ids.map((id,i) => <div key={id} className={css.pick}>
          <MemberName id={id} name={people.get(id)?.name ?? ""}>{batch[i] ?? memberName(id)}</MemberName>
          {attendance && <AttendanceMark attendance={attendance} id={id} />}
          <button type="button" onClick={() => toggle(id)} aria-label={t("planClear")+" · "+(batch[i] ?? memberName(id))}>
            <X size={16} aria-hidden/>
          </button>
        </div>)}</div>
        {action}
      </aside>
    </div>
    <div className={"editor-save-bar "+css.pickFooter}>
      <button aria-pressed={tab === "chosen"} onClick={() => { setTab(tab === "chosen" ? "all" : "chosen"); search(""); window.scrollTo(0,0); }}>
        {tab === "chosen" ? t("planAll") : t("planSelect")+" "+count}
      </button>{action}
    </div>
  </div>;
}
