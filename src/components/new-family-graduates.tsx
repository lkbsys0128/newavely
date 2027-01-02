"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { currentGraduationMonth, graduationMonth, type GraduationMonthData } from "@/lib/new-family-graduates";
import type { NewFamilyApplicant } from "@/lib/types";
import { readGraduationMonth, saveGraduationMonth } from "@/app/new-family/graduation-actions";
import { ListEmptyState } from "./list-empty-state";
import { useUnsavedDraftGuard } from "./use-unsaved-draft-guard";
import css from "./new-family-graduates.module.css";

const messages = {
  ko: {
    title: "이번달 수료자", month: "수료 월", help: "새가족 명단에서 수료 광고 대상자를 선택해 저장하세요. 새가족 상태와 멤버 등록은 변경하지 않습니다.",
    selected: "선택한 수료자", unsaved: "저장되지 않은 변경", savedList: "저장된 명단", noSelected: "아직 선택한 수료자가 없습니다.", search: "새가족 이름 검색", candidates: "새가족 명단",
    noResults: "현재 검색 조건에 맞는 새가족이 없습니다.", noApplicants: "아직 새가족 명단이 없습니다.", allSelected: "명단의 모든 새가족이 이미 선택되었습니다.", clearFilters: "검색·필터 초기화", add: "추가", remove: "제외", save: "명단 저장", saving: "처리 중…",
    leave: "저장하지 않은 수료자 명단이 있습니다. 취소하면 계속 편집할 수 있습니다. 저장하지 않고 나갈까요?", discardConfirm: "저장하지 않은 수료자 명단 변경을 취소할까요?", discard: "변경 취소", reload: "다시 불러오기", reloadDiscard: "변경 취소 후 다시 불러오기", success: "수료자 명단을 저장했습니다.",
    elsewhere: "다른 월에 등록됨", allStatuses: "전체 상태", status: "상태", prev: "이전", next: "다음", limit: "최대 100명까지 선택할 수 있습니다.",
    unknown: "새가족 명단을 다시 동기화해 주세요.", count: "명", denied: "수료자 명단 관리 권한이 없습니다.",
    conflict: "명단이 다른 곳에서 변경되었거나 다른 월에 등록된 사람이 있습니다. 다시 불러온 후 수정해 주세요.",
    invalid: "선택한 명단을 확인해 주세요.", unavailable: "명단을 불러오거나 저장하지 못했습니다. 다시 시도해 주세요.",
    statuses: {new:"신청",contacted:"연락 완료",week_1:"1주차",week_2:"2주차",week_3:"3주차",completed:"수료/등록",archived:"보관"},
  },
  en: {
    title: "Monthly graduates", month: "Graduation month", help: "Select newcomers for the graduation announcement and save the list. This does not change their course status or membership.",
    selected: "Selected graduates", unsaved: "Unsaved changes", savedList: "Saved list", noSelected: "No graduates selected yet.", search: "Search newcomers by name", candidates: "Newcomer roster",
    noResults: "No newcomers match these filters.", noApplicants: "There are no newcomers yet.", allSelected: "All newcomers on the roster are already selected.", clearFilters: "Clear search and filters", add: "Add", remove: "Remove", save: "Save list", saving: "Working…",
    leave: "The graduation list has unsaved changes. Cancel to continue editing. Leave without saving?", discardConfirm: "Discard the unsaved graduation list changes?", discard: "Discard changes", reload: "Reload", reloadDiscard: "Discard and reload", success: "Graduation list saved.",
    elsewhere: "Listed in another month", allStatuses: "All statuses", status: "Status", prev: "Previous", next: "Next", limit: "You can select up to 100 people.",
    unknown: "Refresh the newcomer roster.", count: "people", denied: "You do not have permission to manage graduation lists.",
    conflict: "The list changed or a selected person is listed in another month. Reload before editing.",
    invalid: "Check the selected applicants.", unavailable: "Could not load or save the list. Please try again.",
    statuses: {new:"New",contacted:"Contacted",week_1:"Week 1",week_2:"Week 2",week_3:"Week 3",completed:"Graduated / registered",archived:"Archived"},
  },
};

export function NewFamilyGraduates({ applicants, fixture = false }: { applicants: NewFamilyApplicant[]; fixture?: boolean }) {
  const { locale } = useLanguage();
  const m = messages[locale];
  const [month, setMonth] = useState(currentGraduationMonth);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState<GraduationMonthData>();
  const [ids, setIds] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<NewFamilyApplicant["status"] | "all">("all");
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<"denied" | "conflict" | "invalid" | "unavailable">();
  const [saved, setSaved] = useState(false);
  const writing = useRef(false);
  const mock = process.env.NODE_ENV === "development" && fixture;
  const mockSaved = useRef<Record<string,GraduationMonthData>>({});
  const mockFailed = useRef(false);
  const active = useRef(true);
  const roster = useRef<HTMLUListElement>(null);
  const byId = useMemo(() => new Map(applicants.map(applicant => [applicant.id, applicant])), [applicants]);
  const dirty = !!data && (ids.length !== data.ids.length || ids.some(id => !data.ids.includes(id)));
  useUnsavedDraftGuard(dirty, m.leave);
  const selected = new Set(ids);
  const available = applicants.filter(a => !selected.has(a.id));
  const filtered = Boolean(query.trim()) || status !== "all";
  const matches = available.filter(a => (status === "all" || a.status === status) && a.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    .sort((a, b) => Number(Boolean(data?.elsewhere[a.id])) - Number(Boolean(data?.elsewhere[b.id]))
      || Number(!["week_3", "completed"].includes(a.status)) - Number(!["week_3", "completed"].includes(b.status))
      || a.name.localeCompare(b.name, locale) || a.id.localeCompare(b.id));
  const pageSize = 25;
  const lastPage = Math.max(0, Math.ceil(matches.length / pageSize) - 1);
  const currentPage = Math.min(page, lastPage);
  const start = currentPage * pageSize;
  useEffect(()=>{ if(roster.current) roster.current.scrollTop=0; },[currentPage,query,status]);

  useEffect(() => {
    active.current = true;
    let cancelled = false;
    const request = mock ? Promise.resolve({data: mockSaved.current[month] ?? {month,revision:0,ids:[],elsewhere:{}}}) : readGraduationMonth(month);
    void request.then(result => {
      if (cancelled) return;
      if ("data" in result) { setData(result.data); setIds(result.data.ids); }
      else { setData(undefined); setError(result.error); }
      setBusy(false);
    }).catch(() => { if (!cancelled) { setData(undefined); setError("unavailable"); setBusy(false); } });
    return () => { cancelled = true; active.current = false; };
  }, [month, reload, mock]);

  function load(next: string) {
    if (busy || !graduationMonth.safeParse(next).success || (dirty && !window.confirm(m.discardConfirm))) return;
    setData(undefined); setIds([]); setError(undefined); setSaved(false); setBusy(true); setQuery(""); setStatus("all"); setPage(0);
    if (month === next) setReload(n => n + 1); else setMonth(next);
  }
  function toggle(id: string) {
    if (busy || !data || (data.elsewhere[id] && !selected.has(id))) return;
    setIds(previous => previous.includes(id) ? previous.filter(value => value !== id) : previous.length < 100 ? [...previous, id] : previous);
    setSaved(false);
  }
  async function save() {
    if (busy || writing.current || !data || !dirty) return;
    writing.current = true; setBusy(true); setError(undefined); setSaved(false);
    try {
      const result = mock
        ? (!mockFailed.current ? (mockFailed.current=true,{error:"unavailable" as const})
          : {data: (mockSaved.current[month] = {...data,ids,revision:data.revision+1})})
        : await saveGraduationMonth({ month, revision: data.revision, ids });
      if (!active.current) return;
      if ("data" in result) { setData(result.data); setIds(result.data.ids); setSaved(true); }
      else setError(result.error);
    } catch { if (active.current) setError("unavailable"); }
    finally { writing.current = false; if (active.current) setBusy(false); }
  }

  const label = (applicant: NewFamilyApplicant) => [m.statuses[applicant.status],
    applicant.submittedAt && new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "America/Los_Angeles" }).format(new Date(applicant.submittedAt))].filter(Boolean).join(" · ");
  return <section className={`panel ${css.panel}`} aria-labelledby="monthly-graduates-title" lang={locale} data-pwa-managed data-pwa-blocked={dirty}>
    <div className={css.heading}>
      <h2 id="monthly-graduates-title">{m.title}</h2>
      <label>{m.month}<input type="month" min="2000-01" max="2099-12" value={month} disabled={busy || dirty} onChange={e => load(e.target.value)} /></label>
    </div>
    <p className="meta">{m.help}</p>
    {busy && <p role="status" className="meta">{m.saving}</p>}
    {error && <p role="alert" className={css.error}>{m[error]}</p>}
    {saved && <p role="status">{m.success}</p>}
    {!data && !busy && <button type="button" className="secondary-button" onClick={() => load(month)}>{m.reload}</button>}
    {data && <>
      <details className={css.selection}>
        <summary>{m.selected} · <strong>{ids.length} {m.count}</strong></summary>
      {!ids.length && <p className="meta">{m.noSelected}</p>}
      <ul className={css.selected}>
        {ids.map(id => <li key={id}><span><strong>{byId.get(id)?.name ?? m.unknown}</strong>{byId.has(id) && <small>{label(byId.get(id)!)}</small>}</span>
          <button type="button" className="secondary-button" aria-label={`${m.remove} ${byId.get(id)?.name ?? id}`} disabled={busy} onClick={() => toggle(id)}>{m.remove}</button>
        </li>)}
      </ul>
      </details>
      <h3>{m.candidates}</h3>
      <div className={css.filters}>
        <label className={css.search}>{m.search}<input ref={search} type="search" value={query} onChange={e => {setQuery(e.target.value);setPage(0);}} /></label>
        {!matches.length && <ListEmptyState inline={Boolean(query.trim())}
          message={!applicants.length ? m.noApplicants : !available.length ? m.allSelected : m.noResults}
          action={filtered && available.length ? m.clearFilters : undefined}
          onReset={() => { setQuery(""); setStatus("all"); setPage(0); search.current?.focus(); }} />}
        <label className={css.search}>{m.status}<select value={status} onChange={e=>{setStatus(e.target.value as typeof status);setPage(0);}}>
          <option value="all">{m.allStatuses}</option>
          {Object.entries(m.statuses).map(([key,value])=><option key={key} value={key}>{value}</option>)}
        </select></label>
      </div>
      <div className={css.pager}>
        <button type="button" className="secondary-button" disabled={busy || currentPage===0} onClick={()=>setPage(currentPage-1)}>{m.prev}</button>
        <small role="status">{matches.length ? `${start+1}–${Math.min(start+pageSize,matches.length)} / ${matches.length} ${m.count}` : `0 ${m.count}`}</small>
        <button type="button" className="secondary-button" disabled={busy || currentPage===lastPage} onClick={()=>setPage(currentPage+1)}>{m.next}</button>
      </div>
      <ul ref={roster} className={css.candidates}>
        {matches.slice(start, start + pageSize).map(a => <li key={a.id}><span><strong>{a.name}</strong><small>{label(a)}{data.elsewhere[a.id] && ` · ${m.elsewhere} (${data.elsewhere[a.id]})`}</small></span>
          <button type="button" className="secondary-button" aria-label={`${m.add} ${a.name}`} disabled={busy || !!data.elsewhere[a.id] || ids.length >= 100} onClick={() => toggle(a.id)}>{m.add}</button>
        </li>)}
      </ul>
      {ids.length >= 100 && <p className="meta" role="status">{m.limit}</p>}
      <div className={css.saveBar}>
        <span role="status">{ids.length} {m.count} · {dirty ? m.unsaved : m.savedList}</span>
        <div className={css.controls}>
          <button type="button" className="secondary-button" disabled={busy} onClick={() => load(month)}>{dirty ? m.reloadDiscard : m.reload}</button>
          {dirty && <button type="button" className="secondary-button" disabled={busy} onClick={() => {if(window.confirm(m.discardConfirm)){setIds(data.ids);setError(undefined);}}}>{m.discard}</button>}
          <button type="button" className="primary-button" disabled={busy || !dirty} onClick={save}>{m.save}</button>
        </div>
      </div>
    </>}
  </section>;
}
