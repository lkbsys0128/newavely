"use client";

import { timeoutSignal } from "@/lib/browser-compat";
import { MemberName } from "@/components/member-name";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowLeftRight, ArrowUp, Bell, Check, ChevronLeft, ChevronRight, LockKeyhole, Plus, Search, UsersRound, X } from "lucide-react";
import { CollectionHeading } from "../collection-heading";
import { useLanguage } from "../language-provider";
import { createClient } from "@/lib/supabase/browser";
import { startVisibleRead } from "@/lib/visible-read";
import { calendarDays, calendarMonth } from "@/lib/bulletin-calendar";
import { formatTurn, rotationCaption, rotationLabels, useRotations, type Rotation, type RotationKind, type Participant, type Turn } from "@/lib/rotations";
import styles from "./rotations.module.css";

type Operation = (rpc: "request_rotation_exchange" | "review_rotation_exchange" | "save_rotation", params: Record<string, unknown>) => Promise<void>;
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
        .abortSignal(timeoutSignal(15000));
      if (error) throw error;
      if (rpc === "request_rotation_exchange") {
        setStatus(ko ? "관리자에게 요청했어요. 승인 전까지 기존 일정이 유지돼요." : "Request sent. Your schedule stays the same until approval.");
      } else if (rpc === "review_rotation_exchange") {
        setStatus(params.p_decision === "approve" ? ko ? "승인했어요. 두 사람에게 변경 알림을 보냈어요." : "Approved. Both participants were notified."
          : params.p_decision === "decline" ? ko ? "반려했어요. 기존 일정이 유지돼요." : "Declined. No change to the schedule."
          : ko ? "요청을 취소했어요." : "Request withdrawn.");
      } else {
        setStatus(ko ? "명단을 저장했어요. 참여자만 일정을 볼 수 있어요." : "Saved. Only participants can see this schedule.");
      }
    } catch (error) {
      setStatus(error && typeof error === "object" && "message" in error && error.message === "pending"
        ? ko ? "이미 승인 대기 중인 요청이 있어요." : "A request is already pending."
        : ko ? "변경 결과를 확인하지 못했어요. 최신 일정을 확인해 주세요." : "Could not confirm the change. Check the latest schedule.");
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
  const pending = list.requests.some(q => q.requester === list.mine);
  const reserved = new Set(list.requests.flatMap(q => [q.original, q.proposed]));
  const available = !list.canRequest || pending ? [] : list.turns.filter(turn =>
    turn.day >= today && days(turn.day, today) <= 364 && list.people[turn.pos-1].name &&
    !list.people[turn.pos-1].rosterOnly && !reserved.has(turn.day));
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
        <ArrowLeftRight size={17} aria-hidden />{ko ? "변경 요청" : "Request change"}</button>}
    </section>
    <dl className={styles.pair}>
      {list.pair.map(({day,name},index) => <div key={day}>
        <dt>{rotationCaption(list, index, locale)} <time dateTime={day}>{day.slice(5).replace("-", "/")}</time></dt>
        <dd>{name ? <MemberName name={name} /> : (ko ? "연결 해제" : "Unlinked")}</dd>
      </div>)}
    </dl>
    {!list.canRequest && list.requests.length === 0 && <p className={styles.note}>{list.editor
      ? ko ? "본인 요청은 승인할 수 없어요. 상대방에게 변경 요청을 부탁해 주세요." : "You cannot approve your own request. Ask your partner to submit it."
      : ko ? "명단에 승인 가능한 관리자가 없어요." : "No admin is available on this roster."}</p>}
    {list.requests.length > 0 && <RequestQueue list={list} busy={busy} run={run} />}
    {list.kind === "qt" ? <QtCalendar list={list} today={today}
      available={mine.length && others.length ? available : []} onSwap={setSwap} /> : <>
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
          <strong>{list.people[turn.pos-1].name ? <MemberName id={list.people[turn.pos-1].id} name={name(turn.pos)} /> : name(turn.pos)}</strong>
          {me && <span>{ko ? "나" : "Me"}</span>}
          <div className={styles.spacer} />
          {mine.length > 0 && others.length > 0 && available.includes(turn) && <button
            aria-label={(ko ? "변경 요청 " : "Request change ") + date + " " + name(turn.pos)} onClick={() => setSwap(turn)}>
            <ArrowLeftRight size={17} aria-hidden /></button>}
        </li>;
      })}
    </ol>
    </>}
    <div className={styles.footer}>
      <p className={styles.note}><LockKeyhole size={15} aria-hidden />{ko ? "참여자 " + list.people.length + "명만 공개" : "Private to " + list.people.length + " participants"}</p>
      {list.editor && !list.requests.length && <button onClick={() => edit(true)}><UsersRound size={16} aria-hidden />{ko ? "명단 관리" : "Manage roster"}</button>}
    </div>
    <p className={styles.note}><Bell size={15} aria-hidden />{ko ? "전날 오전 9시 알림 · 시애틀 시간" : "Reminder the day before at 9 AM Seattle time"}</p>
    {swap && <Exchange list={list} mine={mine} others={others} start={swap} busy={busy} run={run} close={() => setSwap(undefined)} />}
  </>;
}

function RequestQueue({ list, busy, run }: { list: Rotation; busy: boolean; run: Operation }) {
  const { locale } = useLanguage();
  const ko = locale === "ko";
  const [review, setReview] = useState<{ id: string; approve: boolean }>();
  const selected = list.requests.find(q => q.id === review?.id);
  const pair = (q: Rotation["requests"][number], after = false) => <div className={styles.requestDates}>
    {[q.requester, q.partner].map((pos,i) => <span key={pos}>
      <small>{ko ? i ? "상대방" : "요청자" : i ? "Partner" : "From"}</small>
      <strong>{list.people[pos-1].name ? <MemberName id={list.people[pos-1].id} name={list.people[pos-1].name!} /> : (ko ? "연결 해제" : "Unlinked")}</strong>
      {formatTurn(i === Number(after) ? q.original : q.proposed,locale)}
    </span>)}
  </div>;
  return <section className={styles.queue}>
    <h2>{ko ? "승인 대기" : "Pending approval"} · {list.requests.length}</h2>
    {list.requests.map(q => <div key={q.id}>
      {pair(q)}
      {q.requester === list.mine
        ? <button disabled={busy} className={styles.soft} onClick={() => run("review_rotation_exchange", {
          p_request: q.id, p_decision: "cancel",
        })}>{ko ? "요청 취소" : "Withdraw"}</button>
        : <>
          <button disabled={busy} onClick={() => setReview({id:q.id,approve:false})}>{ko ? "반려" : "Decline"}</button>
          <button disabled={busy || !list.people[q.requester-1].name || !list.people[q.partner-1].name}
            className={styles.primary} onClick={() => setReview({id:q.id,approve:true})}>{ko ? "승인" : "Approve"}</button>
        </>}
    </div>)}
    {selected && review && <Confirm title={review.approve ? ko ? "변경을 승인할까요?" : "Approve this change?"
      : ko ? "요청을 반려할까요?" : "Decline this request?"}
      busy={busy} action={review.approve ? ko ? "승인하기" : "Approve change" : ko ? "반려하기" : "Decline request"}
      close={() => setReview(undefined)} submit={() => run("review_rotation_exchange", {
        p_request: selected.id, p_decision: review.approve ? "approve" : "decline",
      })}>
      <p>{review.approve ? ko ? "승인 후 일정" : "After approval" : ko ? "기존 일정" : "Current dates"}</p>
      {pair(selected,review.approve)}
      <p>{review.approve ? ko ? "위 일정으로 변경하고 두 사람에게 알려요." : "Both participants will receive these new dates."
        : ko ? "기존 일정을 유지하고 요청자에게 알려요." : "The dates stay the same and the requester will be notified."}</p>
    </Confirm>}
  </section>;
}

function QtCalendar({ list, today, available, onSwap }: {
  list: Rotation; today: string; available: Turn[]; onSwap: (turn: Turn) => void;
}) {
  const { locale } = useLanguage();
  const ko = locale === "ko";
  const first = calendarMonth(list.turns[0].day);
  const lastTurn = new Date(list.turns[list.turns.length-1].day);
  if (lastTurn.getUTCDay() === 1) lastTurn.setUTCDate(lastTurn.getUTCDate() + 5);
  const last = calendarMonth(lastTurn.toISOString());
  const home = list.upcoming ? first : calendarMonth(today);
  const [month, setMonth] = useState(home);
  const dates = calendarDays(month);
  const title = new Intl.DateTimeFormat(ko ? "ko-KR" : "en-US", {
    year: "numeric", month: "long", timeZone: "UTC",
  }).format(new Date(month));
  const turns = new Map(list.turns.map(turn => [turn.day, turn]));
  const inMonth = (day: string) => day.slice(0,7) === month.slice(0,7);
  const weekdays = ko ? Array.from("일월화수목금토") : ["Su","Mo","Tu","We","Th","Fr","Sa"];
  return <section aria-label={ko ? "큐티나눔 달력" : "QT calendar"}>
    <div className={styles.heading}>
      <h2 aria-live="polite">{title}</h2>
      {month !== home && <button onClick={() => setMonth(home)}>{ko ? list.upcoming ? "첫 달" : "이번 달" : "Reset"}</button>}
      <button aria-label={ko ? "이전 달" : "Previous month"} disabled={month <= first}
        onClick={() => setMonth(calendarMonth(month,-1))}><ChevronLeft size={19}/></button>
      <button aria-label={ko ? "다음 달" : "Next month"} disabled={month >= last}
        onClick={() => setMonth(calendarMonth(month,1))}><ChevronRight size={19}/></button>
    </div>
    <div className={styles.weekdays} aria-hidden>{weekdays.map(label => <span key={label}>{label}</span>)}</div>
    <div className={styles.month}>
      {dates.map((day, index) => {
        const column = index % 7;
        // One exchange still refers to Monday, even when Saturday is in the next month.
        if (column > 1 && turns.has(dates[index - column + 1])) return null;
        const turn = turns.get(day);
        const range = turn && column === 1 ? dates.slice(index, index + 6) : [day];
        if (!range.some(inMonth)) return null;
        const mine = turn?.pos === list.mine;
        const name = turn && (list.people[turn.pos-1].name ?? (ko ? "연결 해제" : "Unlinked"));
        const content = <>
          {range.map(date => <time key={date} dateTime={date} data-adjacent={!inMonth(date)}
            aria-current={date === today ? "date" : undefined}>{Number(date.slice(-2))}</time>)}
          {turn && <span>{name && list.people[turn.pos-1].name ? <MemberName id={list.people[turn.pos-1].id} inline={available.includes(turn)} name={name} /> : name}{mine && (ko ? " · 나" : " · Me")}</span>}
        </>;
        const cell = {
          style: { gridColumn: `${column+1} / span ${range.length}` },
          "data-mine": mine,
          "data-turn": !!turn,
          "data-week": range.length > 1,
          "data-edge": column,
        };
        return turn && available.includes(turn)
          ? <button key={day} {...cell} aria-label={(ko ? "변경 요청 " : "Request change ") +
              formatTurn(day,locale) + (range.length > 1 ? " – " + formatTurn(range[5],locale) : "") + " " + name}
              onClick={() => onSwap(turn)}>{content}</button>
          : <div key={day} {...cell}>{content}</div>;
      })}
    </div>
  </section>;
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
  const other = list.people[others.find(o => o.day === second)!.pos-1];
  const partner = other.name && <MemberName id={other.id} name={other.name} />;
  const options = (turns: Turn[]) => turns.map(turn => <option key={turn.day} value={turn.day}>
    {ko ? turn.day.slice(0,4) + " · " + formatTurn(turn.day, locale) : turn.day} · {list.people[turn.pos-1].name}
  </option>);
  return <Confirm title={t(rotationLabels[list.kind]) + (ko ? " 변경 요청" : " · Request change")} busy={busy} close={close}
    action={ko ? "동의 확인 · 요청" : "Agreed, request"} submit={() => run("request_rotation_exchange", { p_mine: first, p_other: second, p_consent: true })}>
    <label>{ko ? "내 차례" : "My turn"}<select disabled={busy} value={first} onChange={e => setFirst(e.target.value)}>{options(mine)}</select></label>
    <label>{ko ? "바꿀 차례" : "Swap with"}<select disabled={busy} value={second} onChange={e => setSecond(e.target.value)}>{options(others)}</select></label>
    <div className={styles.result}>
      <span>{ko ? "승인 후" : "After approval"}</span>
      <strong>{ko ? "나" : "Me"} · {formatTurn(second, locale)}</strong>
      <strong>{partner} · {formatTurn(first, locale)}</strong>
    </div>
    <p>{ko ? <>{partner}님과 미리 합의하셨나요? 관리자가 승인하면 순서가 바뀌고 두 사람에게 알림이 가요.</>
      : <>Has {partner} agreed? Only admin approval changes the dates and notifies both of you.</>}</p>
  </Confirm>;
}

function Roster({ kind, today, list, close, run, busy }: {
  kind: RotationKind; today: string; list?: Rotation; close?: () => void; run: Operation; busy: boolean;
}) {
  const { locale } = useLanguage();
  const ko = locale === "ko";
  const [people, setPeople] = useState<Participant[]>(list?.people ?? []);
  const sunday = new Date(Date.parse(today) + ((7 - new Date(today).getUTCDay()) % 7) * 86400000).toISOString().slice(0,10);
  const initialStart = list?.turns.find(turn => turn.day >= today)?.day ?? (kind === "prayer" ? sunday : today);
  const earliest = !list && kind === "qt" ? new Date(Date.parse(today) - 6 * 86400000).toISOString().slice(0,10) : today;
  const [start, setStart] = useState(initialStart);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Participant[]>();
  const [error, setError] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const badDate = !start || start < earliest || days(start, today)>365 || (kind === "prayer" && new Date(start).getUTCDay()!==0);
  const participantTag = (person: Participant) => person.rosterOnly ? (ko ? " · 명단만" : " · Roster only")
    : person.manager ? (ko ? " · 관리자" : " · Admin") : "";
  const unchanged = list && start === initialStart && people.length === list.people.length && people.every((p,i) => p.id === list.people[i].id);
  const valid = !badDate && !unchanged && people.length>=2 && people.length<=100 && people.every(p => p.name) && people.some(p => p.manager);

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
    <p>{ko ? "위에서부터 한 주씩 반복해요. 명단에 있는 관리자만 변경 요청을 승인하고 명단을 관리할 수 있어요."
      : "The order repeats weekly. Only listed admins can review requests and manage the roster."}</p>
    <label>{ko ? "첫 날짜" : "Start date"}<input type="date" min={earliest} value={start} onChange={e => setStart(e.target.value)} /></label>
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
        {included ? <Check size={16} /> : <Plus size={16} />}{p.name && <MemberName inline id={p.id} name={p.name} />}{participantTag(p)}{p.group && " · " + p.group}
      </button>;
    })}
    <ol className={styles.rows}>
      {people.map((p,i) => <li key={p.id}>
        <small>{i+1}</small><strong>{p.name ? <MemberName id={p.id} name={p.name} /> : (ko ? "연결 해제" : "Unlinked")}{participantTag(p)}</strong>
        <div className={styles.spacer} />
        <button disabled={!i} aria-label={p.name + (ko ? " 위로" : " up")} onClick={() => move(i,-1)}><ArrowUp size={16}/></button>
        <button disabled={i === people.length-1} aria-label={p.name + (ko ? " 아래로" : " down")} onClick={() => move(i,1)}><ArrowDown size={16}/></button>
        <button aria-label={p.name + (ko ? " 제외" : " remove")} onClick={() => setPeople(people.filter(person => person !== p))}><X size={16}/></button>
      </li>)}
    </ol>
    {people.some(p => p.rosterOnly) && <p className={styles.note}>{ko
      ? "‘명단만’ 참여자는 순서표에 이름만 표시되며 열람·교환·알림은 제공되지 않아요."
      : "Roster-only participants are listed by name without access, exchanges or alerts."}</p>}
    <p className={styles.note}>{ko ? "관리자 또는 최고관리자 1명을 포함해 2명 이상 선택해 주세요." : "Select at least two members, including an admin or owner."}</p>
    <button className={styles.primary} disabled={!valid} onClick={() => setConfirm(true)}>{ko ? "명단 저장" : "Save roster"}</button>
    {confirm && <Confirm title={ko ? "이 순서로 시작할까요?" : "Start this rotation?"}
      close={() => setConfirm(false)} busy={busy} action={ko ? list ? "동의받고 변경" : "명단 만들기" : list ? "Agreed, replace" : "Create"}
      submit={() => run("save_rotation",{p_start:start,p_members:people.map(p => p.id),p_consent:!!list})}>
      <strong>{start} · {people.map((p,i) => <span key={p.id}>{i > 0 && " → "}{p.name && <MemberName id={p.id} name={p.name} />}</span>)}</strong>
      {list && <p>{ko ? "기존 일정과 교환 내역이 새 순서로 대체돼요. 변경되는 분들께 미리 동의를 받으셨나요?" : "All upcoming turns and swaps will be replaced. Has everyone affected agreed?"}</p>}
      <p>{ko ? "새 명단에 있는 분만 일정을 보고 알림을 받아요. 명단에서 빠지면 관리자도 열람할 수 없어요." : "Only listed participants receive updates and have access, including admins."}</p>
    </Confirm>}
  </section>;
}
