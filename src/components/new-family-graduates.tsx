"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { currentGraduationMonth, graduationMonth, type GraduationMonthData } from "@/lib/new-family-graduates";
import type { NewFamilyApplicant } from "@/lib/types";
import { readGraduationMonth, saveGraduationMonth } from "@/app/new-family/graduation-actions";
import { useUnsavedDraftGuard } from "./use-unsaved-draft-guard";
import css from "./new-family-graduates.module.css";

const messages = {
  ko: {
    title: "이번달 수료자", month: "수료 월", help: "새가족 명단에서 수료 광고 대상자를 선택해 저장하세요. 새가족 상태와 멤버 등록은 변경하지 않습니다.",
    selected: "선택한 수료자", unsaved: "저장되지 않은 변경", savedList: "저장된 명단", noSelected: "아직 선택한 수료자가 없습니다.", search: "새가족 이름 검색", candidates: "새가족 명단",
    noResults: "일치하는 새가족이 없습니다.", add: "추가", remove: "제외", save: "명단 저장", saving: "처리 중…",
    leave: "저장하지 않은 수료자 명단이 있습니다. 취소하면 계속 편집할 수 있습니다. 저장하지 않고 나갈까요?", discardConfirm: "저장하지 않은 수료자 명단 변경을 취소할까요?", discard: "변경 취소", reload: "다시 불러오기", reloadDiscard: "변경 취소 후 다시 불러오기", success: "수료자 명단을 저장했습니다.",
    elsewhere: "다른 월에 등록됨", more: "검색어를 입력해 나머지 새가족을 찾으세요.",
    unknown: "새가족 명단을 다시 동기화해 주세요.", count: "명", denied: "수료자 명단 관리 권한이 없습니다.",
    conflict: "명단이 다른 곳에서 변경되었거나 다른 월에 등록된 사람이 있습니다. 다시 불러온 후 수정해 주세요.",
    invalid: "선택한 명단을 확인해 주세요.", unavailable: "명단을 불러오거나 저장하지 못했습니다. 다시 시도해 주세요.",
    statuses: {new:"신청",contacted:"연락 완료",week_1:"1주차",week_2:"2주차",week_3:"3주차",completed:"수료/등록",archived:"보관"},
  },
  en: {
    title: "Monthly graduates", month: "Graduation month", help: "Select newcomers for the graduation announcement and save the list. This does not change their course status or membership.",
    selected: "Selected graduates", unsaved: "Unsaved changes", savedList: "Saved list", noSelected: "No graduates selected yet.", search: "Search newcomers by name", candidates: "Newcomer roster",
    noResults: "No matching newcomers.", add: "Add", remove: "Remove", save: "Save list", saving: "Working…",
    leave: "The graduation list has unsaved changes. Cancel to continue editing. Leave without saving?", discardConfirm: "Discard the unsaved graduation list changes?", discard: "Discard changes", reload: "Reload", reloadDiscard: "Discard and reload", success: "Graduation list saved.",
    elsewhere: "Listed in another month", more: "Search by name to find more newcomers.",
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
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<"denied" | "conflict" | "invalid" | "unavailable">();
  const [saved, setSaved] = useState(false);
  const writing = useRef(false);
  const mock = process.env.NODE_ENV === "development" && fixture;
  const mockSaved = useRef<Record<string,GraduationMonthData>>({});
  const mockFailed = useRef(false);
  const active = useRef(true);
  const byId = useMemo(() => new Map(applicants.map(applicant => [applicant.id, applicant])), [applicants]);
  const dirty = !!data && (ids.length !== data.ids.length || ids.some(id => !data.ids.includes(id)));
  useUnsavedDraftGuard(dirty, m.leave);
  const selected = new Set(ids);
  const matches = applicants.filter(a => !selected.has(a.id) && a.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    .sort((a, b) => Number(Boolean(data?.elsewhere[a.id])) - Number(Boolean(data?.elsewhere[b.id]))
      || Number(!["week_3", "completed"].includes(a.status)) - Number(!["week_3", "completed"].includes(b.status))
      || a.name.localeCompare(b.name, locale));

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
    setData(undefined); setIds([]); setError(undefined); setSaved(false); setBusy(true); setQuery("");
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
      <label className={css.search}>{m.search}<input type="search" value={query} onChange={e => setQuery(e.target.value)} /></label>
      {!matches.length && <p className="meta">{m.noResults}</p>}
      <ul className={css.candidates}>
        {matches.slice(0, 50).map(a => <li key={a.id}><span><strong>{a.name}</strong><small>{label(a)}{data.elsewhere[a.id] && ` · ${m.elsewhere} (${data.elsewhere[a.id]})`}</small></span>
          <button type="button" className="secondary-button" aria-label={`${m.add} ${a.name}`} disabled={busy || !!data.elsewhere[a.id] || ids.length >= 100} onClick={() => toggle(a.id)}>{m.add}</button>
        </li>)}
      </ul>
      {matches.length > 50 && <p className="meta">{m.more}</p>}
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
