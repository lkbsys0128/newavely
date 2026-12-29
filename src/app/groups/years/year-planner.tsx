"use client";

import { DndContext, DragOverlay, MouseSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Check, GripVertical, Pencil, Plus, RotateCcw, X } from "lucide-react";
import { CollectionHeading } from "@/components/collection-heading";
import { useLanguage } from "@/components/language-provider";
import { canLead, move, prepareDraft, review, validName, type Assignment, type Duty, type History, type YearState } from "@/lib/group-years";
import { loadHistory, manageYear } from "./actions";
import css from "./years.module.css";

function useCopy() {
  const { locale } = useLanguage();
  return (ko: string, en: string) => locale === "ko" ? ko : en;
}

function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const text = useCopy();
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog ref={dialog} className={css.dialog} aria-label={title} onCancel={close}>
    <div className={css.bar}><h2>{title}</h2>
      <button type="button" onClick={close} aria-label={text("닫기","Close")}><X size={20}/></button>
    </div>
    {children}
  </dialog>;
}

function DropGroup({ name, children }: { name: string; children: ReactNode }) {
  const { isOver, setNodeRef } = useDroppable({ id: "group:"+name, data: { name } });
  return <section ref={setNodeRef} className={css.column} data-target={isOver}>{children}</section>;
}

function DraggablePerson({ id, disabled, onClick, children }: {
  id: string; disabled: boolean; onClick: () => void; children: ReactNode;
}) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id, disabled });
  return <button ref={setNodeRef} {...listeners} onClick={onClick} className={css.person} data-moving={isDragging}>
    <GripVertical size={16} aria-hidden/>{children}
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

export function YearPlanner({ initial, preview }: { initial: YearState; preview?: History }) {
  const { locale } = useLanguage();
  const text = useCopy();
  const [state, setState] = useState(initial);
  const [draft, setDraft] = useState(() => prepareDraft(initial));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<"" | "stale" | "denied" | "error" | "saved" | "live" | "restored">("");
  const [archive, setArchive] = useState<{ id: string; history: History } | null>(null);
  const [editing, edit] = useState<Assignment | null>(null);
  const [renaming, rename] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [checking, check] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [moving, setMoving] = useState("");
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }));
  const [query, search] = useState("");
  const year = state.year + 1;
  const recovery = state.owner ? state.restore : null;
  const previous = state.year - 1;
  const source = state.archives.find(a => a.id === recovery?.archive && a.year === previous && a.final && !a.reversed && !a.beforeRestore);
  const reviewing = !!source && archive?.id === source.id;
  const result = review(state, draft);
  const people = new Map(state.members.map(p => [p.id,p]));
  const current = (id: string) => state.groups.find(g => g.id === people.get(id)?.groupId)?.name;
  const selected = editing && people.get(editing.id);
  const dutyLabel = { member: text("순원","Member"), staff: text("순장","Leader"), assistant: text("부순장","Deputy"), hold: text("보류","On hold") };
  const failure = text("처리하지 못했습니다. 새로고침 후 저장 상태를 확인해 주세요.","Refresh and check the saved state before retrying.");
  const conflict = text("명단이나 다른 관리자의 초안이 변경됐습니다. 새로고침 후 다시 검토해 주세요.","Roster or draft changed. Refresh to review the latest version.");
  const date = (value: string) => new Date(value).toLocaleString(locale === "ko" ? "ko-KR" : "en-US",
    { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" });
  const messages = { "": "", stale: conflict, error: failure,
    denied: text("전환 권한을 확인해 주세요.","Check your access."),
    saved: text("초안을 저장했습니다.","Draft saved."),
    restored: text(state.year+"년 순을 복원했습니다. "+year+"년 편성은 초안으로 남겨 두었습니다.",
      "Restored "+state.year+" groups. The "+year+" plan is saved as a draft."),
    live: text(state.year+"년 순으로 전환했습니다.",state.year+" groups are now live.") };
  const pending = dirty || state.stale || !state.draft;
  const restoreWarning = dirty ? text("저장하지 않은 변경이 있습니다. 변경을 버리고 복원하려면 새로고침하세요.",
    "Unsaved changes. Reload to discard them before restoring.")
    : recovery?.blocked === "draft" ? text("다음 연도 초안이 이미 저장되어 있어 이전 편성으로 복원할 수 없습니다.",
      "A new draft is already saved. Restoring would overwrite it.")
    : recovery?.blocked === "changed" ? text("전환 후 명단이나 권한이 변경되어 일괄 복원이 중단됐습니다. 순 관리에서 현재 배정을 확인하세요.",
      "The roster or access changed after the switch. Check current assignments in Groups.") : "";
  const eligible = result.ready && !pending && !busy;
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
  function apply(row: Assignment) {
    update(move(draft, row.id, row.group, row.duty));
    edit(null);
  }
  function start(source: "empty" | "current") {
    if ((dirty || state.draft) && !window.confirm(text("작업 중인 편성을 바꿀까요? 저장한 초안은 다시 저장할 때까지 유지됩니다.",
      "Replace these edits? The saved draft stays available until you save again."))) return;
    update(prepareDraft(state, source));
    search("");
  }
  async function showArchive(id: string) {
    if (!id) { setArchive(null); return; }
    setBusy(true);
    try {
      const history = preview ?? await loadHistory(id);
      if (history) { setArchive({ id, history }); setNotice(""); }
      else setNotice("error");
    } catch { setNotice("error"); } finally { setBusy(false); }
  }
  async function submit(action: "save" | "activate" | "restore") {
    const restoreRequest = source && reviewing && restoring && !restoreWarning && confirm === String(previous) && !preview
      ? { action: "restore" as const, archive: source.id, revision: state.revision, confirm } : null;
    if (busy || (action === "activate" && (!eligible || confirm !== String(year) || preview))) return;
    setBusy(true);
    setNotice("");
    try {
      const expected = { year, revision: state.revision, basis: state.basis };
      let next: Awaited<ReturnType<typeof manageYear>>;
      if (action === "restore") {
        if (!restoreRequest) return;
        next = await manageYear(restoreRequest);
      } else if (preview) {
        next = { ...state, names: draft.names, draft: draft.rows, savedAt: new Date().toISOString() };
      } else {
        next = await manageYear(action === "save" ? { ...expected, action, ...draft } : { ...expected, action, confirm });
      }
      if (typeof next === "string") {
        setNotice(next);
        return;
      }
      setState(next);
      setDraft(prepareDraft(next));
      setDirty(false);
      if (action === "restore") { setArchive(null); search(""); }
      setNotice(action === "save" ? "saved" : action === "restore" ? "restored" : "live");
    } catch { setNotice("error"); }
    finally { setBusy(false); setRestoring(false); check(false); setConfirm(""); }
  }

  return <div className={css.page} lang={locale}>
    <Link href="/groups" prefetch={false} onClick={event => {
      if (dirty && !window.confirm(text("저장하지 않은 변경을 버릴까요?","Discard unsaved changes?"))) event.preventDefault();
    }}><ArrowLeft size={16}/>{text("순 관리","Groups")}</Link>
    <CollectionHeading eyebrow="SMALL GROUPS" title={text("연도별 순 편성","Group planning")} />
    <div className={css.bar}>
      <select aria-label={text("편성 연도와 기록","Plan or archive")} disabled={busy}
        value={archive?.id ?? ""} onChange={event => void showArchive(event.target.value)}>
        <option value="">{year}{text("년 편성 초안"," draft")}</option>
        {state.archives.map(item => <option key={item.id} value={item.id}>
          {item.year} · {item.beforeRestore ? text("복원 직전","Before restore") : item.reversed ? text("복원 완료","Restored")
            : item.final ? text("전환 직전","At transition") : text("보관본","Snapshot")} · {date(item.date)}
        </option>)}
      </select>
      <small>{text("현재 운영","Live")} · {state.year}</small>
    </div>
    <div role="status">{busy ? text("처리 중…","Working…") : messages[notice]}</div>
    {source && recovery && <div className={css.recovery}>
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
    {archive ? <Archive history={archive.history}/> : <fieldset disabled={busy}>
      <p>{text("이름을 끌거나 눌러 순과 역할을 정하세요. 초안은 관리자만 볼 수 있습니다.",
        "Drag or select a name to set the group and role. Only admins can see drafts.")}</p>
      <div className={css.tools}>
        <button onClick={() => start("current")}>{text("현재 순 복사","Copy live groups")}</button>
        <button onClick={() => start("empty")}>{text("빈 편성으로 시작","Start empty")}</button>
        <button onClick={() => rename("")} disabled={draft.names.length >= 100}><Plus size={17}/>{text("순 추가","Add group")}</button>
      </div>
      <div className={css.stats}>
        <strong>{text("순","Groups")} {draft.names.length}</strong>
        <span>{text("배정","Placed")} {draft.rows.length - result.missing - result.held}</span>
        <span>{label("")} {result.missing}</span><span>{dutyLabel.hold} {result.held}</span>
      </div>
      {state.stale && <p className={css.warning}>{text("초안 저장 후 명단이 바뀌었습니다. 현재 대상자만 표시합니다. 배정과 역할을 다시 검토하고 저장하세요.",
        "Roster changed. Only current candidates are shown. Review placements and roles, then save again.")}</p>}
      {result.leaders.length > 0 && <p className={css.warning}>{text("순장이 한 명이어야 합니다","One leader required")} · {result.leaders.join(", ")}</p>}
      {!!result.invalid.length && <p className={css.warning}>{text("역할 확인","Check roles")} · {result.invalid.map(r => people.get(r.id)?.name).join(", ")}</p>}
      {result.ownerOnly && <p>{text("최고관리자가 포함된 편성은 최고관리자가 전환합니다.","Only an owner can apply a plan involving an owner.")}</p>}
      <div className={css.bar}>
        <small>{dirty ? text("저장 전","Unsaved") : state.savedAt ? date(state.savedAt) : text("새 초안","New draft")}</small>
        <div className={css.tools}>
          <button className={pending ? css.primary : ""} onClick={() => void submit("save")} disabled={!dirty && !state.stale}>
            {text("초안 저장","Save draft")}</button>
          <button className={!pending ? css.primary : ""} disabled={!eligible} onClick={() => check(true)}>
            {text("전환 검토","Review switch")}</button>
        </div>
      </div>
      <input type="search" aria-label={text("이름 검색","Find a person")} placeholder={text("이름 검색","Find a person")}
        value={query} onChange={event => search(event.target.value)} />
      <DndContext id="group-plan" sensors={sensors} collisionDetection={pointerWithin}
        onDragStart={({active}) => setMoving(String(active.id))}
        onDragCancel={() => setMoving("")}
        onDragEnd={({active,over}) => {
          setMoving("");
          const row = draft.rows.find(r => r.id === active.id);
          const name = over?.data.current?.name;
          if (row && !busy && typeof name === "string" && destination(row) !== name) apply(changeDestination(row, name));
        }}>
      <div className={css.grid}>{choices.map(name => {
        const all = draft.rows.filter(r => destination(r) === name);
        const visible = all.filter(r => people.get(r.id)?.name.toLowerCase().includes(query.trim().toLowerCase()));
        const group = name !== heldKey && !!name;
        return <DropGroup name={name} key={name}>
          <div className={css.bar}>
            <h2>{label(name)} · {all.length}</h2>
            {group && <button aria-label={text("순 편집 ","Edit group ")+name} onClick={() => rename(name)}><Pencil size={16}/></button>}
          </div>
          {!group && <small>{name ? text("새 순에 배정하지 않음","Will remain without a group") :
            text("모두 배정하거나 보류하세요.","Assign everyone or place them on hold.")}</small>}
          {!visible.length && group && <p>{query ? "–" : text("여기로 이름을 옮기세요","Move people here")}</p>}
          <div className={css.roster}>{visible.map(row => {
            const person = people.get(row.id)!;
            return <DraggablePerson key={row.id} id={row.id} disabled={busy} onClick={() => edit(row)}>
              <span>{person.name}<small>{text("현재","Now")} · {current(row.id) ?? label("")}
                {state.members.some(p => p.name === person.name && p.id !== person.id) && " · "+person.id.slice(0,6)}</small></span>
              {group && <strong data-duty={row.duty}>{dutyLabel[row.duty]}</strong>}
            </DraggablePerson>;
          })}</div>
        </DropGroup>;
      })}</div>
      <DragOverlay dropAnimation={null}>{moving && <div className={css.drag}>{people.get(moving)?.name}</div>}</DragOverlay>
      </DndContext>
    </fieldset>}
    {renaming !== null && <Dialog title={renaming || text("순 추가","Add group")} close={() => rename(null)}>
      <form onSubmit={event => {
        event.preventDefault();
        const name = String(new FormData(event.currentTarget).get("name")).trim();
        if (!validName(draft.names.filter(n => n !== renaming),name)) {
          window.alert(text("중복되거나 사용할 수 없는 순 이름입니다.","Choose a different, unique group name.")); return;
        }
        update(renaming ? { names: draft.names.map(n => n === renaming ? name : n),
          rows: draft.rows.map(row => row.group === renaming ? { ...row, group: name } : row) }
          : { ...draft, names: [...draft.names,name] });
        rename(null);
      }}>
        <label>{text("순 이름","Group name")}<input required maxLength={60} name="name" defaultValue={renaming}/></label>
        <div className={css.bar}>
          {renaming && <button type="button" disabled={draft.rows.some(r => r.group === renaming)}
            onClick={() => { update({ ...draft,names:draft.names.filter(n => n !== renaming) }); rename(null); }}>
            {text("빈 순 삭제","Remove empty group")}</button>}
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
          <option key={role} value={role} disabled={!canLead(selected,role)}>{dutyLabel[role]}</option>)}
      </select></label>}
      {!canLead(selected,"assistant") && <p>{text("기존 권한과 교적 상태에 따라 선택할 수 있는 역할이 제한됩니다.",
        "Role options depend on existing access and membership status.")}</p>}
      <button className={css.primary} disabled={!canLead(selected,editing.duty)} onClick={() => apply(editing)}>
        <Check size={16}/>{text("초안에 적용","Apply to draft")}</button>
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
    {checking && <Dialog title={text("일괄 전환 검토","Review transition")} close={() => { check(false); setConfirm(""); }}>
      <p>{state.year} → {year} · {draft.names.length}{text("개 순"," groups")}</p>
      {draft.names.map(name => <p key={name}><b>{name}</b> · {draft.rows.filter(r => r.group === name)
        .map(r => people.get(r.id)?.name+" ("+dutyLabel[r.duty]+")").join(", ")}</p>)}
      {!!result.held && <p>{dutyLabel.hold} · {draft.rows.filter(r => r.duty === "hold").map(r => people.get(r.id)?.name).join(", ")}</p>}
      <p>{text("권한 변경","Access changes")} · {result.changes.map(r => people.get(r.id)?.name+" → "+dutyLabel[r.duty === "hold" ? "member" : r.duty]).join(", ") || "–"}</p>
      <p>{text("기존 순은 보관되고 비활성 등 편성 제외 인원의 기존 순 연결이 해제됩니다. 출석 기록과 공동체 리더 그룹은 유지됩니다.",
        "Old groups will be archived. Excluded records will lose their old group link. Attendance and the community leadership group stay intact.")} ({state.excluded})</p>
      <p className={css.warning}>{text("즉시 적용됩니다. 전환 후 명단·권한이 바뀌거나 다음 초안을 저장하면 일괄 복원이 제한됩니다.","Changes apply immediately. Roster or access changes and new drafts can prevent restoring.")}</p>
      <label>{text("전환하려면 입력하세요","Type to confirm")} · {year}
        <input value={confirm} onChange={event => setConfirm(event.target.value)} inputMode="numeric" autoComplete="off"/>
      </label>
      <button className={css.primary} disabled={!eligible || !!preview || confirm !== String(year)} onClick={() => void submit("activate")}>
        {text("일괄 전환","Switch groups")}</button>
    </Dialog>}
  </div>;
}
