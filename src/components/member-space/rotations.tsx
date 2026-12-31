"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowLeftRight, ArrowUp, Bell, Check, ChevronLeft, ChevronRight, LockKeyhole, Plus, Search, UsersRound, X } from "lucide-react";
import { CollectionHeading } from "../collection-heading";
import { useLanguage } from "../language-provider";
import { createClient } from "@/lib/supabase/browser";
import { startVisibleRead } from "@/lib/visible-read";
import { formatTurn, rotationLabels, useRotations, type Rotation, type RotationKind, type Participant, type Turn } from "@/lib/rotations";
import styles from "./rotations.module.css";

type Operation = (rpc: "exchange_rotation" | "save_rotation", params: Record<string, unknown>) => Promise<void>;
const days = (a: string, b: string) => (Date.parse(a) - Date.parse(b)) / 86400000;

export function Rotations({ initial }: { initial?: string }) {
  const { locale, t } = useLanguage();
  const ko = locale === "ko";
  const [revision, refresh] = useState(0);
  const [selected, select] = useState(initial);
  const board = useRotations(false, true, revision);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const kinds = (Object.keys(rotationLabels) as RotationKind[]).filter(kind =>
    board?.setup.includes(kind) || board?.lists.some(list => list.kind === kind));
  const current = kinds.find(k => k === selected) ?? board?.lists[0]?.kind ?? kinds[0];
  const list = board?.lists.find(item => item.kind === current);
  const run: Operation = async (rpc, params) => {
    if (busy) return;
    setBusy(true);
    try {
      const { error } = await createClient().rpc(rpc, { p_kind: current, p_revision: list?.revision ?? 0, ...params })
        .abortSignal(AbortSignal.timeout(15000));
      if (error) throw error;
      setStatus(rpc === "exchange_rotation"
        ? ko ? "순서를 맞바꿨어요. 두 사람의 알림함에 새 일정을 보냈어요." : "Swapped. Both schedules have been updated."
        : ko ? "명단을 저장했어요. 참여자만 일정을 볼 수 있어요." : "Saved. Only participants can see this schedule.");
    } catch {
      setStatus(ko ? "변경 결과를 확인하지 못했어요. 최신 일정을 확인해 주세요." : "Could not confirm the change. Check the latest schedule.");
    } finally {
      setBusy(false);
      refresh(v => v + 1);
    }
  };

  return <div className={styles.board} lang={locale}>
    <CollectionHeading title={t("mxRotations")} />
    {status && <p role="status">{status}</p>}
    {board === null ? <button className={styles.soft} onClick={() => refresh(v => v + 1)}>{ko ? "순서표 다시 불러오기" : "Retry loading"}</button>
      : !board ? <p role="status">{ko ? "순서표 확인 중…" : "Loading…"}</p>
      : !kinds.length ? <p className={styles.note}><LockKeyhole size={17} />{ko ? "참여 중인 순서표가 없어요. 명단에 등록되면 여기에 표시돼요." : "Your schedules will appear here when you join a rotation."}</p>
      : <>
        <div className={styles.tabs}>
          {kinds.map(k => <button key={k} aria-pressed={current === k} disabled={busy} onClick={() => { select(k); setStatus(""); }}>
            {t(rotationLabels[k])}{board.setup.includes(k) && <Plus size={16} aria-hidden />}
          </button>)}
        </div>
        {list ? <Schedule key={current} list={list} today={board.today} run={run} busy={busy} />
          : <Roster key={current} kind={current} today={board.today} run={run} busy={busy} />}
      </>}
  </div>;
}

function Schedule({ list, today, run, busy }: { list: Rotation; today: string; run: Operation; busy: boolean }) {
  const { locale, t } = useLanguage();
  const ko = locale === "ko";
  const [page, setPage] = useState(0);
  const [editing, edit] = useState(false);
  const [swap, setSwap] = useState<Turn>();
  const available = list.turns.filter(turn => days(turn.day, today) <= 364 && list.people[turn.pos-1].name);
  const mine = available.filter(turn => turn.pos === list.mine);
  const others = available.filter(turn => turn.pos !== list.mine);
  const diff = days(list.next, today);
  const name = (pos: number) => list.people[pos-1].name || (ko ? "연결 해제" : "Unlinked");
  const visible = list.turns.slice(page * 6, page * 6 + 6);
  if (editing) return <Roster kind={list.kind} today={today} list={list} close={() => edit(false)} run={run} busy={busy} />;
  return <>
    <section className={styles.hero}>
      <div>
        <p>{ko ? "다음 내 차례" : "My next turn"} <b>{diff === 0 ? ko ? "오늘" : "Today" : diff === 1 ? ko ? "내일" : "Tomorrow" : "D−" + diff}</b></p>
        <strong>{formatTurn(list.next, locale)}</strong>
      </div>
      {mine.length > 0 && others.length > 0 && <button className={styles.primary} onClick={() => setSwap(mine[0])}>
        <ArrowLeftRight size={17} aria-hidden />{ko ? "순서 바꾸기" : "Swap turns"}</button>}
    </section>
    <p className={styles.note}><Bell size={15} aria-hidden />{ko ? "전날 오전 9시 알림 · 시애틀 시간" : "Reminder the day before at 9 AM Seattle time"}</p>
    <div className={styles.heading}>
      <h2>{new Date(visible[0].day).getUTCFullYear()}{ko ? "년 순서표" : " schedule"}</h2>
      <button aria-label={ko ? "이전 6주" : "Previous six weeks"} disabled={!page} onClick={() => setPage(page-1)}><ChevronLeft size={19}/></button>
      <button aria-label={ko ? "다음 6주" : "Next six weeks"} disabled={(page+1)*6 >= list.turns.length} onClick={() => setPage(page+1)}><ChevronRight size={19}/></button>
    </div>
    <ol className={styles.rows} aria-label={t(rotationLabels[list.kind])}>
      {visible.map(turn => {
        const me = turn.pos === list.mine;
        const date = formatTurn(turn.day, locale);
        return <li key={turn.day} data-mine={me}>
          <time dateTime={turn.day}>{turn.day.slice(0,4) !== visible[0].day.slice(0,4) && turn.day.slice(0,4)+" "}{date}</time>
          <strong>{name(turn.pos)}</strong>
          {me && <span>{ko ? "나" : "Me"}</span>}
          <div className={styles.spacer} />
          {mine.length > 0 && others.length > 0 && available.includes(turn) && <button
            aria-label={(ko ? "순서 교환 " : "Swap ") + date + " " + name(turn.pos)} onClick={() => setSwap(turn)}>
            <ArrowLeftRight size={17} aria-hidden /></button>}
        </li>;
      })}
    </ol>
    <div className={styles.footer}>
      <p className={styles.note}><LockKeyhole size={15} aria-hidden />{ko ? "참여자 " + list.people.length + "명만 공개" : "Private to " + list.people.length + " participants"}</p>
      {list.editor && <button onClick={() => edit(true)}><UsersRound size={16} aria-hidden />{ko ? "명단 관리" : "Manage roster"}</button>}
    </div>
    {swap && <Exchange list={list} mine={mine} others={others} start={swap} busy={busy} run={run} close={() => setSwap(undefined)} />}
  </>;
}

function Confirm({ children, title, action, busy, close, submit }: {
  children: ReactNode; title: string; action: string; busy: boolean; close: () => void; submit: () => void;
}) {
  const { locale } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return <dialog className={styles.sheet} ref={dialog} aria-labelledby="rotation-confirm" onCancel={e => {
    e.preventDefault();
    if (!busy) close();
  }}>
    <div>
      <h2 id="rotation-confirm">{title}</h2>
      <section>{children}</section>
      <footer>
        <button disabled={busy} onClick={close}>{locale === "ko" ? "취소" : "Cancel"}</button>
        <button disabled={busy} className={styles.primary} onClick={submit}>{busy ? "…" : action}</button>
      </footer>
    </div>
  </dialog>;
}

function Exchange({ list, mine, others, start, run, close, busy }: {
  list: Rotation; mine: Turn[]; others: Turn[]; start: Turn; run: Operation; busy: boolean; close: () => void;
}) {
  const { locale, t } = useLanguage();
  const ko = locale === "ko";
  const [first, setFirst] = useState(start.pos === list.mine ? start.day : mine[0].day);
  const [second, setSecond] = useState(start.pos !== list.mine ? start.day : others[0].day);
  const partner = list.people[others.find(o => o.day === second)!.pos-1].name;
  const options = (turns: Turn[]) => turns.map(turn => <option key={turn.day} value={turn.day}>
    {turn.day.slice(0,4)} · {formatTurn(turn.day, locale)} · {list.people[turn.pos-1].name}
  </option>);
  return <Confirm title={t(rotationLabels[list.kind]) + (ko ? " 순서 바꾸기" : " · Swap turns")} busy={busy} close={close}
    action={ko ? "동의 확인 · 교환" : "Agreed, swap"} submit={() => run("exchange_rotation", { p_mine: first, p_other: second, p_consent: true })}>
    <label>{ko ? "내 차례" : "My turn"}<select disabled={busy} value={first} onChange={e => setFirst(e.target.value)}>{options(mine)}</select></label>
    <label>{ko ? "바꿀 차례" : "Swap with"}<select disabled={busy} value={second} onChange={e => setSecond(e.target.value)}>{options(others)}</select></label>
    <div className={styles.result}>
      <span>{ko ? "교환 후" : "After swap"}</span>
      <strong>{ko ? "나" : "Me"} · {formatTurn(second, locale)}</strong>
      <strong>{partner} · {formatTurn(first, locale)}</strong>
    </div>
    <p>{ko ? partner + "님과 미리 합의하셨나요? 교환하면 두 사람에게 변경 알림이 가요."
      : "Has " + partner + " agreed? You’ll both be notified of the change."}</p>
  </Confirm>;
}

function Roster({ kind, today, list, close, run, busy }: {
  kind: RotationKind; today: string; list?: Rotation; close?: () => void; run: Operation; busy: boolean;
}) {
  const { locale } = useLanguage();
  const ko = locale === "ko";
  const [people, setPeople] = useState<Participant[]>(list?.people ?? []);
  const sunday = new Date(Date.parse(today) + ((7 - new Date(today).getUTCDay()) % 7) * 86400000).toISOString().slice(0,10);
  const [start, setStart] = useState(list?.turns[0].day ?? (kind === "prayer" ? sunday : today));
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Participant[]>();
  const [error, setError] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const badDate = !start || start < today || days(start, today)>365 || (kind === "prayer" && new Date(start).getUTCDay()!==0);
  const unchanged = list && start === list.turns[0].day && people.length === list.people.length && people.every((p,i) => p.id === list.people[i].id);
  const valid = !badDate && !unchanged && people.length>=2 && people.length<=100 && people.every(p => p.name);

  function move(i: number, step: number) {
    const next = [...people];
    next.splice(i+step, 0, ...next.splice(i, 1));
    setPeople(next);
  }
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    return startVisibleRead({
      interval: 0, delay: 300, timeout: 10000,
      async read(signal) {
        const {data, error} = await createClient().rpc("rotation_candidates", {p_kind: kind, p_query: q}).abortSignal(signal);
        if (error) throw error;
        return data;
      },
      clearPrivate: () => setResults(undefined),
      receive: setResults, onError: () => setError(true),
    });
  }, [kind, query]);
  return <section className={styles.editor} data-editor-active="true">
    <div className={styles.heading}>
      <h2>{ko ? list ? "명단 관리" : "명단 만들기" : list ? "Manage roster" : "Start a rotation"}</h2>
      {close && <button onClick={close}>{ko ? "취소" : "Cancel"}</button>}
    </div>
    <p>{ko ? "위에서부터 한 주씩 반복해요. 첫 번째 참여자가 명단을 관리하고, 각자 본인 순서를 바꿀 수 있어요."
      : "The order repeats weekly. The first participant manages the list. Everyone can swap their own turns."}</p>
    <label>{ko ? "첫 날짜" : "Start date"}<input type="date" min={today} value={start} onChange={e => setStart(e.target.value)} /></label>
    {badDate && <p role="alert">{ko ? "1년 이내의 날짜를 선택해 주세요. 대표기도는 주일만 가능해요." : "Choose a date within one year. Prayer must start on Sunday."}</p>}
    <label>{ko ? "참여자 추가" : "Add participants"}
      <span className={styles.search}><Search size={18} aria-hidden /><input type="search" value={query} maxLength={60}
        placeholder={ko ? "이름 두 글자 이상" : "At least two letters"} onChange={e => {setQuery(e.target.value); setResults(undefined); setError(false);}} /></span>
    </label>
    {error && <p role="alert">{ko ? "검색에 실패했어요." : "Search unavailable."}</p>}
    {results?.length === 0 && <p>{ko ? "일치하는 참여자가 없어요." : "No matches."}</p>}
    {results?.map(p => {
      const included = people.some(person => p.id === person.id);
      return <button className={styles.soft} key={p.id} disabled={included || people.length>=100}
        onClick={() => {setPeople([...people,p]); setResults(undefined); setQuery("");}}>
        {included ? <Check size={16} /> : <Plus size={16} />}{p.name}{p.group && " · " + p.group}
      </button>;
    })}
    <ol className={styles.rows}>
      {people.map((p,i) => <li key={p.id}>
        <small>{i+1}</small><strong>{p.name || (ko ? "연결 해제" : "Unlinked")}</strong>
        <div className={styles.spacer} />
        <button disabled={!i} aria-label={p.name + (ko ? " 위로" : " up")} onClick={() => move(i,-1)}><ArrowUp size={16}/></button>
        <button disabled={i === people.length-1} aria-label={p.name + (ko ? " 아래로" : " down")} onClick={() => move(i,1)}><ArrowDown size={16}/></button>
        <button aria-label={p.name + (ko ? " 제외" : " remove")} onClick={() => setPeople(people.filter(person => person !== p))}><X size={16}/></button>
      </li>)}
    </ol>
    <p className={styles.note}>{ko ? "교적이 연결된 참여자 2명 이상을 선택해 주세요." : "Select at least two linked members."}</p>
    <button className={styles.primary} disabled={!valid} onClick={() => setConfirm(true)}>{ko ? "명단 저장" : "Save roster"}</button>
    {confirm && <Confirm title={ko ? "이 순서로 시작할까요?" : "Start this rotation?"}
      close={() => setConfirm(false)} busy={busy} action={ko ? list ? "동의받고 변경" : "명단 만들기" : list ? "Agreed, replace" : "Create"}
      submit={() => run("save_rotation",{p_start:start,p_members:people.map(p => p.id),p_consent:!!list})}>
      <strong>{start} · {people.map(p=>p.name).join(" → ")}</strong>
      {list && <p>{ko ? "기존 일정과 교환 내역이 새 순서로 대체돼요. 변경되는 분들께 미리 동의를 받으셨나요?" : "All upcoming turns and swaps will be replaced. Has everyone affected agreed?"}</p>}
      <p>{ko ? "새 명단에 있는 분만 일정을 보고 알림을 받아요. 명단에서 빠지면 관리자도 열람할 수 없어요." : "Only listed participants receive updates and have access, including admins."}</p>
    </Confirm>}
  </section>;
}
