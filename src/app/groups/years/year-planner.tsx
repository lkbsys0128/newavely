"use client";

import { DndContext, DragOverlay, MouseSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, ChevronDown, GripVertical, History as HistoryIcon, Pencil, Plus, RotateCcw, Search, Star } from "lucide-react";
import { CollectionHeading } from "@/components/collection-heading";
import { useLanguage } from "@/components/language-provider";
import { canLead, compareIndividualYearAttendance, compareYearAttendance, defaultToLive, liveChanges, liveGroups, move, openLivePlan, prepareDraft, review, validName, validYearAttendanceRange, yearAttendanceRange, yearGroupAttendanceAverages, type Assignment, type Duty, type History, type YearState, type YearAttendance, type YearAttendanceRange, type YearAttendanceSort } from "@/lib/group-years";
import { pacificCalendarToday } from "@/lib/bulletin-calendar";
import { loadHistory, loadYearAttendance, manageYear } from "./actions";
import { EditorCloseButton } from "@/components/editor-close-button";
import { AttendanceMark, PeoplePicker } from "./people-picker";
import css from "./years.module.css";

function useCopy() {
  const { locale } = useLanguage();
  return (ko: string, en: string) => locale === "ko" ? ko : en;
}

export function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog ref={dialog} className={css.dialog} aria-label={title} onCancel={close}>
    <div className={css.bar}><h2>{title}</h2>
      <EditorCloseButton onClick={close}/>
    </div>
    {children}
  </dialog>;
}

function DropGroup({ name, children }: { name: string; children: ReactNode }) {
  const { isOver, setNodeRef } = useDroppable({ id: "group:"+name, data: { name } });
  return <section ref={setNodeRef} className={css.column} data-target={isOver}>{children}</section>;
}

function DraggablePerson({ id, leader, onClick, children }: {
  id: string; leader: boolean; onClick: () => void; children: ReactNode;
}) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id, disabled: leader });
  return <button ref={setNodeRef} {...listeners} onClick={onClick} className={css.person} data-moving={isDragging}>
    {leader ? <Star className={css.star} size={15} aria-hidden/> : <GripVertical size={16} aria-hidden/>}{children}
  </button>;
}

function Archive({ history }: { history: History }) {
  const text = useCopy();
  return <>
    <p>{text("보관 당시 명단 기준 순모임 출석률입니다. 주별 소속 변동은 반영하지 않습니다.",
      "Meeting rates use the roster at capture, without reconstructing weekly membership.")}</p>
    <div className={css.grid}>{history.groups.map(group => {
      const members = history.members.filter(m => m.groupId === group.id);
      return <section key={group.id} className={css.column}>
        <div className={css.bar}><h2>{group.name} · {members.length}</h2>
          <small>{text("출석률","Attendance")} {group.rate === null ? "–" : group.rate + "%"}</small></div>
        <p>{text("순장","Leader")} · {group.leaderName ?? "–"}</p>
        {members.filter(m => m.id !== group.leaderId).map(m =>
          <div className={css.entry} key={m.id}>{m.name}
            {m.role === "assistant" && <small>{text("부순장","Deputy")}</small>}
          </div>)}
      </section>;
    })}</div>
  </>;
}

type Practice = {
  history: (id: string) => History | null;
  submit: (action: "save" | "activate" | "revise", draft: ReturnType<typeof prepareDraft>) => YearState;
};

export function YearPlanner({ initial, preview, practice }: { initial: YearState; preview?: History; practice?: Practice }) {
  const { locale, t } = useLanguage();
  const text = useCopy();
  const [picking, setPicking] = useState<string | null>(null);
  const [view, setView] = useState<"pool" | "groups" | "hold">("groups");
  const [resetting, setResetting] = useState(false);
  const returnGroup = useRef<string | null>(null);
  function openPicker(name: string | null) {
    returnGroup.current = name === null && picking ? picking : null;
    setPicking(name);
    if (!returnGroup.current) window.scrollTo(0,0);
  }
  useEffect(() => {
    if (picking !== null || !returnGroup.current) return;
    const heading = document.getElementById("planned-"+returnGroup.current);
    heading?.focus({preventScroll:true});
    heading?.scrollIntoView({block:"nearest"});
    returnGroup.current = null;
  }, [picking]);
  const [state, setState] = useState(initial);
  const [draft, setDraft] = useState(() => defaultToLive(initial) ? openLivePlan(initial) : prepareDraft(initial));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<"" | "stale" | "denied" | "error" | "saved" | "live" | "restored" | "revised">("");
  const [archive, setArchive] = useState<{ id: string; history: History } | null>(null);
  const [editing, edit] = useState<Assignment | null>(null);
  const [renaming, rename] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [checking, check] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [moving, setMoving] = useState("");
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }));
  const [query, search] = useState("");
  const [today] = useState(() => pacificCalendarToday());
  const [attendanceRange, setAttendanceRange] = useState<YearAttendanceRange>(() => yearAttendanceRange(12, today));
  const [attendancePreset, setAttendancePreset] = useState("12");
  const [attendance, setAttendance] = useState<YearAttendance | null>(null);
  const [attendanceSort, setAttendanceSort] = useState<YearAttendanceSort>("high");
  const [attendanceView, setAttendanceView] = useState<"board" | "individual">("board");
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [attendanceError, setAttendanceError] = useState(false);
  const attendanceInFlight = useRef(false);
  async function showAttendance() {
    if (attendanceInFlight.current || !validYearAttendanceRange(attendanceRange, today)) return;
    attendanceInFlight.current = true;
    setAttendanceLoading(true);
    setAttendanceError(false);
    try {
      let summary: YearAttendance | null;
      if (preview || practice) {
        // The isolated planner demo uses only fictional summary values.
        let weeks = 0;
        for (const day = new Date(attendanceRange.start + "T12:00:00Z"); day.toISOString().slice(0,10) <= attendanceRange.end; day.setUTCDate(day.getUTCDate()+1)) {
          if (day.getUTCDay() === 0) weeks++;
        }
        summary = { range: attendanceRange, weeks, present: Object.fromEntries(state.members.map((person, index) => [person.id, Math.round(weeks * (index % 6) / 5)])) };
      } else {
        summary = await loadYearAttendance(attendanceRange);
      }
      setAttendance(summary);
      setAttendanceError(!summary);
      if (summary) setAttendanceView("individual");
    } catch { setAttendance(null); setAttendanceError(true); }
    finally { attendanceInFlight.current = false; setAttendanceLoading(false); }
  }
  function changeAttendanceRange(key: keyof YearAttendanceRange, value: string) {
    setAttendancePreset("custom");
    setAttendanceRange(previous => ({ ...previous, [key]: value }));
  }
  const live = !!draft.liveIds;
  const year = live ? state.year : state.year + 1;
  const removed = live ? state.groups.filter(g => !draft.liveIds!.includes(g.id)) : [];
  const recovery = state.owner ? state.restore : null;
  const previous = state.year - 1;
  const source = state.archives.find(a => a.id === recovery?.archive && a.year === previous && a.final && !a.reversed && !a.beforeRestore);
  const reviewing = !!source && archive?.id === source.id;
  const result = review(state, draft);
  const changes = live && dirty ? liveChanges(state, draft) : null;
  const unchanged = changes && !changes.groups.length && !changes.moves.length && !removed.length && !result.changes.length;
  const people = new Map(state.members.map(p => [p.id,p]));
  const currentGroups = new Map(state.groups.map(g => [g.id,g.name]));
  const current = (id: string) => currentGroups.get(people.get(id)?.groupId ?? "");
  const nameCounts = new Map<string,number>();
  for (const m of state.members) nameCounts.set(m.name,(nameCounts.get(m.name) ?? 0)+1);
  const selected = editing && people.get(editing.id);
  const dutyLabel = { member: text("순원","Member"), staff: text("순장","Leader"), assistant: text("부순장","Deputy"), hold: text("보류","On hold") };
  const failure = text("처리하지 못했습니다. 새로고침 후 저장 상태를 확인해 주세요.","Refresh and check the saved state before retrying.");
  const conflict = text("명단이나 다른 관리자의 초안이 변경됐습니다. 새로고침 후 다시 검토해 주세요.","Roster or draft changed. Refresh to review the latest version.");
  const date = (value: string) => new Date(value).toLocaleString(locale === "ko" ? "ko-KR" : "en-US",
    { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short", hour12: true });
  const messages = { "": "", stale: conflict, error: failure,
    denied: text("전환 권한을 확인해 주세요.","Check your access."),
    saved: text("초안을 저장했습니다.","Draft saved."),
    revised: t("planLiveDone"),
    restored: text(state.year+"년 순을 복원했습니다. "+year+"년 편성은 초안으로 남겨 두었습니다.",
      "Restored "+state.year+" groups. The "+year+" plan is saved as a draft."),
    live: text(state.year+"년 순으로 전환했습니다.",state.year+" groups are now live.") };
  const pending = live ? !dirty : dirty || state.stale || !state.draft;
  const restoreWarning = dirty ? text("저장하지 않은 변경이 있습니다. 변경을 버리고 복원하려면 새로고침하세요.",
    "Unsaved changes. Reload to discard them before restoring.")
    : recovery?.blocked === "draft" ? text("다음 연도 초안이 이미 저장되어 있어 이전 편성으로 복원할 수 없습니다.",
      "A new draft is already saved. Restoring would overwrite it.")
    : recovery?.blocked === "changed" ? text("전환 후 명단이나 권한이 변경되어 일괄 복원이 중단됐습니다. 순 관리에서 현재 배정을 확인하세요.",
      "The roster or access changed after the switch. Check current assignments in Groups.") : "";
  const eligible = result.ready && !pending && !busy && !unchanged;
  const heldKey = "#hold";
  const choices = ["", ...draft.names, heldKey];
  const label = (name: string) => name === heldKey ? dutyLabel.hold : name || text("미배정","Unassigned");
  const destination = (row: Assignment) => row.duty === "hold" ? heldKey : row.group;
  const changeDestination = (row: Assignment, to: string): Assignment => ({
    id: row.id, group: to === heldKey ? "" : to,
    duty: to === heldKey ? "hold" : !to || row.duty === "hold" ? "member" : row.duty,
  });

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function update(next: typeof draft) {
    setDraft(next);
    setDirty(true);
    setNotice("");
  }
  function switchPlan(current: boolean) {
    if (busy || (dirty && !window.confirm(text("저장하지 않은 변경을 버릴까요?", "Discard unsaved changes?")))) return;
    setDraft(current ? openLivePlan(state) : prepareDraft(state));
    setDirty(false);
    setNotice("");
    search("");
    setPicking(null);
    setView("groups");
    setConfirm("");
  }
  function apply(row: Assignment) {
    update(move(draft, row.id, row.group, row.duty));
    edit(null);
  }
  function start(source: "empty" | "current") {
    if (!resetting && (dirty || state.draft) && !window.confirm(text("작업 중인 편성을 바꿀까요? 저장한 초안은 다시 저장할 때까지 유지됩니다.",
      "Replace these edits? The saved draft stays available until you save again."))) return;
    setResetting(false);
    setView("groups");
    openPicker(null);
    update(prepareDraft(state, source));
    search("");
  }
  async function showArchive(id: string) {
    if (!id) { setArchive(null); return; }
    setBusy(true);
    try {
      const history = practice ? practice.history(id) : preview ?? await loadHistory(id);
      if (history) { setArchive({ id, history }); setNotice(""); }
      else setNotice("error");
    } catch { setNotice("error"); } finally { setBusy(false); }
  }
  async function submit(action: "save" | "activate" | "restore" | "revise") {
    const restoreRequest = source && reviewing && restoring && !restoreWarning && confirm === String(previous) && !preview
      ? { action: "restore" as const, archive: source.id, revision: state.revision, confirm } : null;
    if (busy || (live && (action === "save" || action === "activate")) || (!live && action === "revise") ||
        ((action === "activate" || action === "revise") && (!eligible || confirm !== String(year) || preview))) return;
    setBusy(true);
    setNotice("");
    try {
      const expected = { year, revision: state.revision, basis: state.basis };
      let next: Awaited<ReturnType<typeof manageYear>>;
      if (practice) {
        if (action === "restore") return;
        next = practice.submit(action, draft);
      } else if (action === "restore") {
        if (!restoreRequest) return;
        next = await manageYear(restoreRequest);
      } else if (action === "revise") {
        next = await manageYear({ ...expected, action, confirm, groups: liveGroups(draft), rows: draft.rows });
      } else if (preview) {
        next = { ...state, names: draft.names, draft: draft.rows, savedAt: new Date().toISOString() };
      } else {
        next = await manageYear(action === "save" ? { ...expected, action, names: draft.names, rows: draft.rows } : { ...expected, action, confirm });
      }
      if (typeof next === "string") {
        window.scrollTo(0,0);
        setNotice(next);
        return;
      }
      if (action !== "save") { setPicking(null); setView("groups"); search(""); }
      setState(next);
      setDraft(action === "activate" || action === "revise" ? openLivePlan(next) : prepareDraft(next));
      setDirty(false);
      if (action === "restore") setArchive(null);
      setNotice(action === "save" ? "saved" : action === "restore" ? "restored" : action === "revise" ? "revised" : "live");
      if (action !== "save") window.scrollTo(0,0);
    } catch { window.scrollTo(0,0); setNotice("error"); }
    finally { setBusy(false); setRestoring(false); check(false); setConfirm(""); }
  }

  const placed = draft.rows.length - result.missing - result.held;
  const term = query.trim().toLowerCase();
  const showIndividuals = attendanceView === "individual" && !!attendance;
  const averages = attendance ? yearGroupAttendanceAverages(draft, attendance) : [];
  const groupAverages = new Map(averages.map(item => [item.name, item]));
  const individualRows = showIndividuals ? draft.rows.filter(row => people.has(row.id) &&
    [people.get(row.id)?.name, current(row.id), label(destination(row))].join(" ").toLowerCase().includes(term))
    .sort((a,b) => compareIndividualYearAttendance(a.id, b.id, attendance, attendanceSort)) : [];
  const averageLabel = (rate: number | null | undefined) => rate == null ? "–" : rate + "%";
  function column(name: string) {
    const all = draft.rows.filter(row => destination(row) === name);
    const group = name !== heldKey && !!name;
    const visible = all.filter(row => [people.get(row.id)?.name,current(row.id),name].join(" ").toLowerCase().includes(term))
      .sort((a,b) => compareYearAttendance(a, b, null, "default"));
    return <DropGroup name={name} key={name}>
      <div className={css.bar}>
        <div><h2 tabIndex={-1} id={"planned-"+name}>{label(name)} <span>{all.length}</span></h2>
          {group && attendance && <small className={css.groupAverage}>{text("평균 출석률", "Average attendance")} <strong>{averageLabel(groupAverages.get(name)?.rate)}</strong></small>}
        </div>
        {group && <button aria-label={text("순 편집 ","Edit group ")+name} onClick={() => rename(name)}><Pencil size={16}/></button>}
      </div>
      {group && result.leaders.includes(name) && <small className={css.warning}>
        {t(all.some(r => r.duty === "staff") ? "planLeaderConflict" : "planLeaderNeeded")}
      </small>}
      {!visible.length && (term || !group) && <p className={css.fine}>
        {t(term ? "planNoResults" : name ? "planHoldHint" : "planAllPlaced")}
      </p>}
      <div className={css.roster}>{visible.map(row => {
        const person = people.get(row.id)!;
        const duplicate = (nameCounts.get(person.name) ?? 0) > 1;
        return <DraggablePerson key={row.id} id={row.id} leader={row.duty === "staff"} onClick={() => edit(row)}>
          <span>{person.name}{duplicate && <small> · {person.id.slice(0,6)}</small>}</span>
          {!group && <small>{current(row.id) ?? label("")}</small>}
          {group && row.duty !== "member" && <strong data-duty={row.duty}>{dutyLabel[row.duty]}</strong>}
          {attendance && <AttendanceMark attendance={attendance} id={row.id} />}
        </DraggablePerson>;
      })}</div>
      {group && !term && !!result.missing && <button className={css.addPeople}
        aria-label={name+" · "+t("planAddMembers")} onClick={() => openPicker(name)}>
        <Plus size={15} aria-hidden/>{t("planAddMembers")}
      </button>}
    </DropGroup>;
  }

  const selectedArchive = state.archives.find(a => a.id === archive?.id);
  const leaderConflict = editing && editing.group && draft.rows.some(row =>
    row.id !== editing.id && row.group === editing.group && row.duty === "staff");
  return <div className={css.page+" editor-workspace"} lang={locale} data-editor-active={!archive}>
    <div className={css.topline}>
      <Link href="/groups" prefetch={false} onClick={event => {
        if (dirty && !window.confirm(text("저장하지 않은 변경을 버릴까요?","Discard unsaved changes?"))) event.preventDefault();
      }}><ArrowLeft size={16}/>{text("순 관리","Groups")}</Link>
      <div className={css.archiveLink}>
        <HistoryIcon size={16} aria-hidden/>{t("planRecords")}<ChevronDown size={14} aria-hidden/>
        <select aria-label={text("편성 연도와 기록","Plan or archive")} disabled={busy}
          value={archive?.id ?? ""} onChange={event => void showArchive(event.target.value)}>
          <option value="">{t(live ? "planLiveTab" : "planNextTab").replace("{year}",String(year))}</option>
          {state.archives.map(item => <option key={item.id} value={item.id}>
            {item.year} · {item.beforeRestore ? text("복원 직전","Before restore") : item.reversed ? text("복원 완료","Restored")
            : item.final ? text("전환 직전","At transition") : text("보관본","Snapshot")} · {date(item.date)}
          </option>)}
        </select>
      </div>
    </div>
    <CollectionHeading eyebrow={selectedArchive ? "ARCHIVE" : "SMALL GROUPS"}
      title={selectedArchive ? t("planArchiveYear").replace("{year}",String(selectedArchive.year)) : t("planTitle").replace("{year}",String(year))}>
      {archive ? <button onClick={() => void showArchive("")}>{t("planBack")}</button> :
        !live && <small>{t("planCurrent").replace("{year}",String(state.year))}</small>}
    </CollectionHeading>
    {!archive && state.groups.length > 0 && <div className={css.tabs+" "+css.years}>
      <button disabled={busy} aria-pressed={live} onClick={() => !live && switchPlan(true)}>
        {t("planLiveTab").replace("{year}",String(state.year))}
      </button>
      <button disabled={busy} aria-pressed={!live} onClick={() => live && switchPlan(false)}>
        {t("planNextTab").replace("{year}",String(state.year + 1))}
      </button>
    </div>}
    {selectedArchive && <small>{date(selectedArchive.date)}</small>}
    <div role="status">{busy ? text("처리 중…","Working…") : messages[notice]}</div>
    {source && recovery && (!live || !!archive) && <div className={css.recovery}>
      {reviewing ? <>
        <div>
          <strong>{text(previous+"년 전환 직전 명단",previous+" final roster")}</strong>
          <small>{restoreWarning || text("아래 명단을 확인하고 복원할 수 있습니다.","Check the roster below before restoring.")}</small>
        </div>
        <button disabled={busy || !!restoreWarning} onClick={() => { setConfirm(""); setRestoring(true); }}>
          <RotateCcw size={16} aria-hidden/>{text("복원 검토","Review restore")}
        </button>
      </> : <button disabled={busy} onClick={() => void showArchive(source.id)}>
        <RotateCcw size={16} aria-hidden/>{text(previous+"년 복원할 명단 보기","View "+previous+" roster for restore")}
      </button>}
    </div>}
    {archive && <Archive history={archive.history}/>}
    <fieldset hidden={!!archive} disabled={busy || !!archive}>
      {live && <p className={css.fine}>{t("planLiveHint")}</p>}
      {!live && state.stale && <p className={css.warning}>{text("초안 저장 후 명단이 바뀌었습니다. 현재 대상자만 표시합니다. 배정과 역할을 다시 검토하고 저장하세요.",
        "Roster changed. Only current candidates are shown. Review placements and roles, then save again.")}</p>}
      <section className={css.attendanceTools} aria-label={text("출석률 조회", "Attendance rates")}>
        <div className={css.attendanceFilters}>
          <label><small>{text("출석 기간", "Attendance period")}</small>
            <select disabled={attendanceLoading} value={attendancePreset} onChange={event => {
              const value = event.target.value;
              setAttendancePreset(value);
              if (value !== "custom") setAttendanceRange(yearAttendanceRange(Number(value), today));
            }}>
              {[4, 12, 26, 52].map(weeks => <option key={weeks} value={weeks}>{text("최근 " + weeks + "주", "Last " + weeks + " weeks")}</option>)}
              <option value="custom">{text("직접 지정", "Custom dates")}</option>
            </select>
          </label>
          <label><small>{text("시작일", "Start date")}</small><input type="date" max={today} value={attendanceRange.start} disabled={attendanceLoading}
            onChange={event => changeAttendanceRange("start", event.target.value)} /></label>
          <label><small>{text("종료일", "End date")}</small><input type="date" max={today} value={attendanceRange.end} disabled={attendanceLoading}
            onChange={event => changeAttendanceRange("end", event.target.value)} /></label>
          <button type="button" className={css.attendanceSubmit} disabled={attendanceLoading || !validYearAttendanceRange(attendanceRange, today)} onClick={() => void showAttendance()}>
            {attendanceLoading ? text("조회 중…", "Loading…") : text("출석률 조회", "Show rates")}
          </button>
          <label><small>{text("개인별 정렬", "Individual order")}</small>
            <select value={attendanceSort} disabled={!attendance?.weeks || attendanceLoading} onChange={event => { setAttendanceSort(event.target.value as YearAttendanceSort); setAttendanceView("individual"); }}>
              <option value="default">{text("기존 순서", "Default order")}</option>
              <option value="high">{text("출석률 높은 순", "Highest attendance")}</option>
              <option value="low">{text("출석률 낮은 순", "Lowest attendance")}</option>
            </select>
          </label>
        </div>
        <small role="status">{attendanceError ? text("출석률을 불러오지 못했습니다. 기간을 확인하고 다시 조회해 주세요.", "Could not load rates. Check the dates and try again.") :
          !validYearAttendanceRange(attendanceRange, today) ? text("오늘까지 최대 1년의 기간을 선택해 주세요.", "Choose up to one year ending today or earlier.") :
          attendance ? (preview || practice ? text("예시 · ", "Demo · ") : "") + attendance.range.start + " – " + attendance.range.end + " · " +
            (attendance.weeks ? text("기록된 주일 " + attendance.weeks + "회", attendance.weeks + " recorded Sundays") : text("출석 기록 없음", "No attendance records")) : ""}</small>
        <small>{text("예배 또는 순모임 중 하나라도 출석한 주일을 1회로 계산합니다. 기록이 있는 주일 기준이며, 정렬은 배정을 변경하지 않습니다.",
          "Worship or small group attendance counts once per recorded Sunday. Sorting does not change assignments.")}</small>
      </section>
      <div className={css.tabs+" "+css.attendanceViewTabs} aria-label={text("편성 보기", "Planning view")}>
        <button type="button" aria-pressed={!showIndividuals} onClick={() => setAttendanceView("board")}>{text("순 편성", "Group assignments")}</button>
        <button type="button" aria-pressed={showIndividuals} disabled={!attendance} onClick={() => setAttendanceView("individual")}>{text("개인별 출석률", "Individual attendance")}</button>
      </div>
      {showIndividuals && attendance && <section className={css.individualPanel} aria-label={text("전체 개인 출석률", "All individual attendance rates")}>
        {averages.length > 0 && <section className={css.averagePanel} aria-label={text("편성 순별 평균 출석률", "Average attendance by planned group")}>
          <h2>{text("편성 순별 평균 출석률", "Average attendance by planned group")}</h2>
          <small>{text("순장 포함, 미배정·보류 제외 · 현재 편성 기준", "Includes leaders; excludes unassigned and held members · Current plan")}</small>
          <div className={css.averageGrid}>{averages.map(group => <div key={group.name} className={css.averageItem}>
            <div><strong>{group.name}</strong><small>{text(group.count + "명", group.count + " members")}</small></div>
            <div><b>{averageLabel(group.rate)}</b>{group.rate === null && group.count > 0 && attendance.weeks > 0 && group.known < group.count &&
              <small>{text("재조회 필요", "Refresh rates")}</small>}</div>
          </div>)}</div>
        </section>}
        <div className={css.individualHead}>
          <h2>{text("전체 개인별 출석률", "Individual attendance")} <small>{individualRows.length} / {draft.rows.length}</small></h2>
          <label className={css.search}><Search size={18} aria-hidden/>
            <input type="search" aria-label={t("planSearch")} placeholder={t("planSearch")} value={query} onChange={event => search(event.target.value)} />
          </label>
        </div>
        <table className={css.individualTable} aria-label={text("편성 대상자 개인별 출석률", "Attendance for all planning candidates")}>
          <thead><tr><th scope="col">{text("이름", "Name")}</th><th scope="col">{text("배정 순", "Assigned group")}</th><th scope="col" aria-sort={attendanceSort === "high" ? "descending" : attendanceSort === "low" ? "ascending" : "none"}>{text("출석률", "Attendance rate")}</th></tr></thead>
          <tbody>{individualRows.map(row => { const person = people.get(row.id)!; return <tr key={row.id}>
            <th scope="row">{picking === null && draft.names.length > 0 ? <button type="button" onClick={() => edit(row)}>{person.name}{(nameCounts.get(person.name) ?? 0) > 1 && <small> · {person.id.slice(0,6)}</small>}</button> : <>{person.name}{(nameCounts.get(person.name) ?? 0) > 1 && <small> · {person.id.slice(0,6)}</small>}</>}</th>
            <td>{label(destination(row))}{row.group && row.duty !== "member" && row.duty !== "hold" && <small>{dutyLabel[row.duty]}</small>}</td>
            <td><AttendanceMark attendance={attendance} id={row.id}/></td>
          </tr>; })}</tbody>
        </table>
        {!individualRows.length && <p>{t("planNoResults")}</p>}
      </section>}
      <div className={css.planningPanel} hidden={showIndividuals}>
      {picking !== null || !draft.names.length ?
        <PeoplePicker key={picking ?? "start"} state={state} draft={draft} group={picking || undefined}
          attendance={attendance} attendanceSort={attendanceSort}
          cancel={draft.names.length ? () => openPicker(null) : undefined}
          copy={!live && !draft.names.length && state.groups.length ? () => start("current") : undefined}
          apply={next => { update(next); openPicker(null); search(""); setView("groups"); }} />
        : <>
        <div className={css.boardHead}>
          <div className={css.progress}>
            <div><strong>{t("planAssigned")} {placed} / {draft.rows.length}</strong>
              <small>{t("planGroups").replace("{count}",String(draft.names.length))}</small>
            </div>
            <div className={css.track} aria-hidden>
              <span style={{width: placed / Math.max(1,draft.rows.length) * 100+"%"}}/>
              <span style={{width: result.held / Math.max(1,draft.rows.length) * 100+"%"}}/>
            </div>
          </div>
          <div className={css.tools}>
            <button onClick={() => openPicker("")} disabled={draft.names.length >= 100}><Plus size={17}/>{t("planExtra")}</button>
            {live ? dirty && <button aria-label={t("planDiscard")} title={t("planDiscard")} onClick={() => switchPlan(true)}><RotateCcw size={17}/></button>
              : <button aria-label={t("planReset")} title={t("planReset")} onClick={() => setResetting(true)}><RotateCcw size={17}/></button>}
          </div>
        </div>
        <div className={css.boardTools}>
          <label className={css.search}><Search size={18} aria-hidden/>
            <input type="search" aria-label={t("planSearch")} placeholder={t("planSearch")}
              value={query} onChange={event => search(event.target.value)} />
          </label>
          <small className={css.wideHint}>{t("planHint")}</small>
          <small className={css.narrowHint}>{t("planMobileHint")}</small>
        </div>
        {result.leaders.length > 0 && <p className={css.warning}>{text("순장이 한 명이어야 합니다","One leader required")} · {result.leaders.join(", ")}</p>}
        {!!result.invalid.length && <p className={css.warning}>{text("역할 확인","Check roles")} · {result.invalid.map(r => people.get(r.id)?.name).join(", ")}</p>}
        {result.ownerOnly && <p>{text("최고관리자가 포함된 편성은 최고관리자가 전환합니다.","Only an owner can apply a plan involving an owner.")}</p>}
        <div className={css.mobileTabs+" "+css.tabs}>
          <button aria-pressed={view === "groups"} onClick={() => setView("groups")}>{t("planGroupTab")} {placed}</button>
          <button aria-pressed={view === "pool"} onClick={() => setView("pool")}>{label("")} {result.missing}</button>
          <button aria-pressed={view === "hold"} onClick={() => setView("hold")}>{dutyLabel.hold} {result.held}</button>
        </div>
        <DndContext id="group-plan" sensors={sensors} collisionDetection={pointerWithin}
          onDragStart={({active}) => setMoving(String(active.id))}
          onDragCancel={() => setMoving("")}
          onDragEnd={({active,over}) => {
            setMoving("");
            const row = draft.rows.find(r => r.id === active.id);
            const name = over?.data.current?.name;
            if (row && !busy && row.duty !== "staff" && typeof name === "string" && destination(row) !== name) apply(changeDestination(row, name));
          }}>
          <div className={css.board} data-view={view}>
            <div className={css.pool}>
              <div>{column("")}</div>
              <div>{column(heldKey)}</div>
            </div>
            <div className={css.groups}>{draft.names.map(column)}</div>
          </div>
          <DragOverlay dropAnimation={null}>{moving && <div className={css.drag}>{people.get(moving)?.name}</div>}</DragOverlay>
        </DndContext>
        </>
      }
      </div>
      {live && dirty && picking === null && <div className={"editor-save-bar "+css.save}>
        <button onClick={() => switchPlan(true)}>{t("planDiscard")}</button>
        <button className={css.primary} disabled={!eligible} onClick={() => check(true)}>{t(unchanged ? "planNoEdit" : "planRevise")} <ArrowRight size={16}/></button>
      </div>}
      {!live && picking === null && draft.names.length > 0 && <div className={"editor-save-bar "+css.save}>
        <small>{dirty || state.stale ? t("planNotSaved") : state.savedAt ? t("planSaved")+" · "+date(state.savedAt) : t("planNew")}</small>
        <div className={css.tools}>
          {(pending || !eligible) && <button className={pending ? css.primary : ""} onClick={() => void submit("save")} disabled={!dirty && !state.stale}>
            {t("planSave")}</button>}
          {eligible && <button className={css.primary} onClick={() => check(true)}>{t("planReview")} <ArrowRight size={16}/></button>}
        </div>
      </div>}
    </fieldset>
    {resetting && <Dialog title={t("planReset")} close={() => setResetting(false)}>
      <p>{text("저장하지 않은 변경을 버리고 다시 시작합니다. 운영 순은 그대로 유지됩니다.",
        "Restart and discard unsaved changes. Live groups stay as they are.")}</p>
      <div className={css.tools}>
        <button disabled={!state.groups.length} onClick={() => start("current")}>{t("planCopy")}</button>
        <button className={css.primary} onClick={() => start("empty")}>{t("planSelectLeader")}</button>
      </div>
    </Dialog>}
    {renaming !== null && <Dialog title={renaming} close={() => rename(null)}>
      <form onSubmit={event => {
        event.preventDefault();
        const name = String(new FormData(event.currentTarget).get("name")).trim();
        if (!validName(draft.names.filter(n => n !== renaming),name)) {
          window.alert(text("중복되거나 사용할 수 없는 순 이름입니다.","Choose a different, unique group name.")); return;
        }
        update({ ...draft, names: draft.names.map(n => n === renaming ? name : n),
          rows: draft.rows.map(row => row.group === renaming ? { ...row, group: name } : row) });
        rename(null);
      }}>
        <label>{text("순 이름","Group name")}<input required maxLength={60} name="name" defaultValue={renaming}/></label>
        <div className={css.bar}>
          <button type="button" className={css.warning} onClick={() => {
            if (!window.confirm(t(live ? "planLiveRemove" : "planRemoveHint"))) return;
            update({ names: draft.names.filter(n => n !== renaming),
              liveIds: draft.liveIds?.filter((_,i) => draft.names[i] !== renaming),
              rows: draft.rows.map(row => row.group === renaming ? changeDestination(row,"") : row) });
            rename(null);
          }}>{t("planRemove")}</button>
          <button className={css.primary}>{text("적용","Apply")}</button>
        </div>
      </form>
    </Dialog>}
    {editing && selected && <Dialog title={selected.name} close={() => edit(null)}>
      <p>{text("현재","Now")} · {current(selected.id) ?? label("")} · {selected.id.slice(0,6)}</p>
      <label>{text("배정할 순","Destination")}<select value={destination(editing)}
        onChange={event => edit(changeDestination(editing,event.target.value))}>
        {choices.map(name => <option value={name} key={name}>{label(name)}</option>)}
      </select></label>
      {editing.group && <label>{text("역할","Role")}<select value={editing.duty}
        onChange={event => edit({ ...editing, duty: event.target.value as Duty })}>
        {(["staff","assistant","member"] as const).map(role =>
          <option key={role} value={role} disabled={!canLead(selected,role) || (!!leaderConflict && role === "staff")}>{dutyLabel[role]}</option>)}
      </select></label>}
      {leaderConflict && editing.duty === "staff" && <p>{t("planNewLeader")}</p>}
      {!canLead(selected,"assistant") && <p>{text("기존 권한과 교적 상태에 따라 선택할 수 있는 역할이 제한됩니다.",
        "Role options depend on existing access and membership status.")}</p>}
      <button className={css.primary} disabled={!canLead(selected,editing.duty) || (!!leaderConflict && editing.duty === "staff")} onClick={() => apply(editing)}>
        <Check size={16}/>{live ? t("planLiveApply") : text("초안에 적용","Apply to draft")}</button>
    </Dialog>}
    {restoring && reviewing && recovery && archive && <Dialog title={text("이전 순 편성 복원","Restore previous groups")}
      close={() => { setRestoring(false); setConfirm(""); }}>
      <strong>{state.year} → {previous} · {text(archive.history.groups.length+"개 순, "+archive.history.members.length+"명",
        archive.history.groups.length+" groups, "+archive.history.members.length+" people")}</strong>
      <p>{text("전환 직전의 순장과 소속을 복원합니다. 현재 편성은 보관하고 "+state.year+"년 초안으로 다시 열 수 있습니다.",
        "Leaders and assignments return to their previous state. Current groups are archived and the "+state.year+" draft is restored.")}</p>
      <p>{text("미배정으로 복귀","Return to unassigned")} · {recovery.unassigned}<br/>
        {text("비활성 등 제외 인원 소속 복구","Restore links for excluded records")} · {recovery.excluded}</p>
      <h3>{text("권한 변경","Access changes")} · {recovery.changes.length}</h3>
      {recovery.changes.map(({name,from,to},i) => <div className={css.roleChange} key={i}>
        <span>{name}</span><span>{dutyLabel[from]} → {dutyLabel[to]}</span>
      </div>)}
      <p>{text("출석 기록은 유지됩니다. 이전 기도제목의 공유는 다시 열리지 않습니다.",
        "Attendance is kept. Previous prayer requests stay private.")}</p>
      <label>{text("복원할 연도를 입력하세요","Type the year to restore")} · {previous}
        <input inputMode="numeric" maxLength={4} autoComplete="off" value={confirm} disabled={busy}
          onChange={event => setConfirm(event.target.value)}/>
      </label>
      <button className={css.primary} disabled={busy || !!preview || !!restoreWarning || confirm !== String(previous)}
        onClick={() => void submit("restore")}>
        {text(previous+"년 순으로 복원","Restore "+previous+" groups")}
      </button>
    </Dialog>}
    {checking && <Dialog title={live ? t("planRevise") : text("일괄 전환 검토","Review transition")} close={() => { check(false); setConfirm(""); }}>
      <p>{!live && state.year+" → "}{year} · {draft.names.length}{text("개 순"," groups")}</p>
      {!!removed.length && <p className={css.warning}>{t("planRemoved")} · {removed.map(g => g.name).join(", ")}</p>}
      {changes?.groups.map(g => <p key={g.name}>{g.id ? currentGroups.get(g.id)+" → " : "+ "}{g.name}</p>)}
      {changes?.moves.map(row => {
        const person = people.get(row.id)!;
        const same = row.group === current(row.id);
        return <div className={css.roleChange} key={row.id}>
          <span>{person.name}{(nameCounts.get(person.name) ?? 0) > 1 && " · "+row.id.slice(0,6)}</span>
          <span>{same ? row.group+" · "+dutyLabel[row.duty] : (current(row.id) ?? dutyLabel.hold)+" → "+(row.group || dutyLabel.hold)}</span>
        </div>;
      })}
      <h3>{text("권한 변경","Access changes")} · {result.changes.length}</h3>
      <small>{t("planLeaderAccess")}</small>
      {result.changes.map(r => {
        const person = people.get(r.id)!;
        return <div key={r.id} className={css.roleChange}>
          <span>{person.name}{(nameCounts.get(person.name) ?? 0) > 1 && " · "+r.id.slice(0,6)}</span>
          <span>{dutyLabel[person.role as "member" | "staff" | "assistant"]} → {dutyLabel[r.duty === "hold" ? "member" : r.duty]}</span>
        </div>;
      })}
      <details open={!live}>
        <summary>{t("planFullRoster")}</summary>
        {draft.names.map(name => <p key={name}><b>{name}</b> · {draft.rows.filter(r => r.group === name)
          .map(r => people.get(r.id)?.name+" ("+dutyLabel[r.duty]+")").join(", ")}</p>)}
        {!!result.held && <p>{dutyLabel.hold} · {draft.rows.filter(r => r.duty === "hold").map(r => people.get(r.id)?.name).join(", ")}</p>}
      </details>
      {draft.rows.some(r => r.duty === "staff" && people.get(r.id)?.role === "welcome") &&
        <p>{text("웰컴팀원은 순장으로 배정해도 웰컴팀 권한을 유지합니다. 순원 정보 수정과 출석 체크 권한은 추가되지 않습니다.",
          "Welcome team members keep their existing access when assigned as leaders. They cannot edit group members or mark attendance.")}</p>}
      {practice ? <p className={css.warning}>{t("planPracticeNotice")}</p> : live ? <>
        {state.draft && <p>{t("planFutureWarning")}</p>}
        <p className={css.warning}>{t("planLiveWarning")}</p>
      </> : <><p>{text("기존 순은 보관되고 비활성 등 편성 제외 인원의 기존 순 연결이 해제됩니다. 출석 기록과 공동체 리더 그룹은 유지됩니다.",
        "Old groups will be archived. Excluded records will lose their old group link. Attendance and the community leadership group stay intact.")} ({state.excluded})</p>
      <p className={css.warning}>{text("즉시 적용됩니다. 전환 후 명단·권한이 바뀌거나 다음 초안을 저장하면 일괄 복원이 제한됩니다.","Changes apply immediately. Roster or access changes and new drafts can prevent restoring.")}</p>
      </>}
      <label>{live ? t("planReviewYear") : text("전환하려면 입력하세요","Type to confirm")} · {year}
        <input value={confirm} onChange={event => setConfirm(event.target.value)} inputMode="numeric" autoComplete="off"/>
      </label>
      <button className={css.primary} disabled={!eligible || !!preview || confirm !== String(year)} onClick={() => void submit(live ? "revise" : "activate")}>
        {live ? t("planReconfirm") : text("일괄 전환","Switch groups")}</button>
    </Dialog>}
  </div>;
}
