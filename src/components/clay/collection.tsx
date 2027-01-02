"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { BookOpen, Check, Gift, House } from "lucide-react";
import { useLanguage } from "../language-provider";
import { DailyPostcard } from "../postcards/daily-postcard";
import { invoke, PrivateBoundary, Status, usePrivate } from "../member-space/common";
import { ListEmptyState } from "../list-empty-state";
import type { Actor } from "@/lib/member-space";
import type { Edit, Room, Spot } from "@/lib/clay-room";
import { gifts, order, stories, chapter, found } from "./catalog";
import { Figure, GiftFrame, nameOf } from "./art";
import { Garden } from "./garden";
import { firstFurnishedZone, SavedRoomCover } from "./room-cover";
import { MemberAvatar } from "../member-avatar";
import { ProfileIdentity } from "../profile-identity";
import css from "./room.module.css";

export function PrivateRoom({ actor, garden }: { actor: Actor; garden: boolean }) {
  return <PrivateBoundary actor={actor}><Loaded actor={actor} garden={garden} /></PrivateBoundary>;
}

function Loaded({ actor, garden }: { actor: Actor; garden: boolean }) {
  const read = usePrivate<Room | {state: "legacy"}>(actor, "clay_room", {action: "read"});
  const en = useLanguage().locale === "en";
  if (!read.data || read.refreshing) return <main className="main-content"><Status {...read} /></main>;
  if ("state" in read.data) return <main className="main-content">
    <p>{en ? "Room storage is not connected yet." : "마이룸 저장 기능을 준비 중이에요."}</p>
    <button type="button" onClick={() => read.reload()}>{en ? "Try again" : "다시 시도"}</button>
    <Link prefetch={false} href="/profile">{en ? "Back to profile" : "내 프로필로 돌아가기"}</Link>
  </main>;
  return <Collection actor={actor} initial={read.data} garden={garden} reload={read.reload} />;
}

const empty: Room = { day: "2027-01-04", revision: 0, owned: [], layout: [], eligible: false, claimed: false, canRestore: false, restores: 0 };
export function SampleRoom({ compare = false, previewCard = false, profile = false, quality = false, stress = false }: { compare?: boolean; previewCard?: boolean; profile?: boolean; quality?: boolean; stress?: boolean }) {
  if (!compare && !quality && !stress) return <Collection initial={empty} />;

  // An opt-in scene for comparing scale. Never seed an actual member's room.
  const layout: Spot[] = stress ? gifts.map(({id}) => [id, 0, 150 + (id % 6) * 140, 200 + (Math.floor(id / 6) % 4) * 200, false]) : quality ? [
    [17, 0, 225, 255, false], [64, 0, 730, 255, false],
    [88, 0, 240, 750, false], [149, 0, 740, 750, false],
  ] : [
    [1, 0, 65, 235, false],
    [149, 0, 824, 154, false], [3, 0, 400, 385, false],
    [25, 0, 863, 526, false], [4, 0, 508, 708, false],
    [5, 0, 438, 586, false], [2, 0, 595, 691, true],
    [0, 0, 288, 676, false], [8, 0, 784, 993, false],
    [6, 0, 126, 626, false],
  ];
  return <Collection garden profile={profile} previewCard={previewCard} initial={{
    ...empty, layout, owned: layout.map(p=>p[0]), day: "2027-01-14", revision: 11,
  }} />;
}

function Collection({ initial, actor, garden, reload, previewCard, profile }: {
  initial: Room; actor?: Actor; garden?: boolean; reload?: () => void; previewCard?: boolean; profile?: boolean;
}) {
  const en = useLanguage().locale === "en";
  const t = (ko: string, english: string) => en ? english : ko;
  const name = (i: number) => nameOf(i, en);
  const [data, setData] = useState(initial);
  const [card, setCard] = useState(!!previewCard);
  const [tab, setTab] = useState(garden ? 1 : 0);
  const [picked, pick] = useState(5);
  const [scene, setScene] = useState(0);
  const [category, filter] = useState(0);
  const [text, search] = useState("");
  const [page, turn] = useState(0);
  const [layout, update] = useState(initial.layout);
  const [selected, select] = useState<number | null>(null);
  const [zone, changeZone] = useState(() => firstFurnishedZone(initial.layout));
  const [sampleProfile, setSampleProfile] = useState(!!profile);
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  const [notice, say] = useState("");
  const locked = useRef(false);
  const previous = useRef<Spot[] | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const head = useRef<HTMLElement>(null);
  const { owned, claimed, eligible } = data;
  const total = stories.filter((_, n) => found(n,owned)).length;
  const changed = JSON.stringify(layout) !== JSON.stringify(data.layout);
  const full = owned.length === gifts.length;
  const weekday = new Date(data.day + "T12:00Z").getUTCDay();
  const pair = stories[chapter(picked)].pair;
  const other = pair.find(id => id !== picked);
  const match = (value: string) => value.toLowerCase().replace(/\s/g, "");
  function matches(group: number, query: string) {
    return order.filter(i => {
      const story = stories[chapter(i)];
      return (!group || gifts[i].kind === group) &&
        match([gifts[i].name, gifts[i].en, story.topic, story.english, story.ref, story.reference].join(" ")).includes(match(query));
    });
  }
  const results = matches(category, text);
  function move(group: number, query: string, n=0) {
    const first = matches(group, query)[12*n];
    if (first !== undefined) pick(first);
    filter(group); search(query); turn(n);
  }
  function navigate(next: number) {
    if (next === 2) setScene(chapter(picked));
    setTab(next); say("");
    requestAnimationFrame(() => head.current?.scrollIntoView({block:"nearest"}));
  }
  function reveal(id: number) {
    move(0,"",Math.floor(order.indexOf(id)/12)); pick(id); navigate(0);
  }
  function practice(done: boolean) {
    if (actor || claimed || full) return;
    setData({...data, eligible: done});
  }
  function advance() {
    if (actor || !claimed || full) return;
    const date = new Date(data.day + "T12:00Z");
    date.setUTCDate(date.getUTCDate() + (weekday === 6 ? 2 : 1));
    setData({...data, day:date.toISOString().slice(0,10),eligible:false,claimed:false});
    say("");
  }
  async function apply(edit: Edit) {
    if (locked.current || error) return;
    if (edit.action === "claim" && (!eligible || owned.includes(edit.item))) return;
    if (edit.action === "restore" && (!data.canRestore || !window.confirm(t("저장한 이전 배치로 돌아갈까요? 선물은 그대로 남아요.", "Restore the previous layout? All gifts stay yours.")))) return;
    locked.current = true;
    wait(true); say("");
    try {
      let next: Room;
      if (actor) {
        const response = await invoke<Room | {state:string}>(actor, "clay_room", {...edit,revision:data.revision,day:data.day});
        if ("state" in response || response.revision !== data.revision+1) throw new Error("changed");
        next = response;
      } else {
        next = {...data, revision:data.revision+1};
        if (edit.action === "claim") {
          next.owned = [...owned,edit.item]; next.eligible = false; next.claimed = true;
        } else {
          next.layout = edit.action === "save" ? edit.layout : previous.current ?? [];
          previous.current = data.layout; next.canRestore = true;
          if (edit.action === "restore") next.restores++;
        }
      }
      setData(next);
      if (edit.action !== "claim") {
        update(next.layout); select(null);
        say(edit.action === "restore" ? t("배치를 복원했어요.", "Layout restored.") : t("배치를 저장했어요.", "Layout saved."));
      } else {
        const n = chapter(edit.item);
        say(name(edit.item) + t(" 획득!", " collected!") + (found(n,next.owned) && !found(n,owned) ? t(" 말씀 앨범 한 장 완성!", " Bible scene unlocked!") : ""));
      }
    } catch { fail(true); }
    finally { wait(false); locked.current = false; }
  }

  const story = stories[scene];
  const has = owned.includes(picked);
  const date = new Intl.DateTimeFormat(en ? "en-US":"ko-KR",{ month:"short", day:"numeric",weekday:"short",timeZone:"UTC" }).format(new Date(data.day+"T12:00Z"));
  const labels = [t("전체","All"),t("인물","People"),t("동물","Animals"),t("자연","Nature"),t("소품","Decor"),t("건물","Buildings")];

  if (!actor && sampleProfile) return <main className="main-content" lang={en?"en":"ko"}>
    <div className="editor-workspace profile-workspace self-profile">
      <ProfileIdentity
        cover={<SavedRoomCover layout={data.layout} />}
        avatar={<div className="profile-avatar-editor"><span className={css.sampleAvatar}>
          <MemberAvatar size="large" value={{kind:"preset", preset:"bible-david"}} />
        </span></div>}
        name={t("김하늘","Haneul Kim")} affiliation={t("올리브순 · 찬양팀","Olive group · Worship team")}
        onSampleEdit={()=>{changeZone(firstFurnishedZone(data.layout));setSampleProfile(false);}}
      />
      <p className="meta">{t("내 프로필 예시 · 새로고침하면 초기화돼요","Sample profile · resets on reload")}</p>
    </div>
  </main>;

  return <main className="main-content" lang={en?"en":"ko"}>
    <div className={css.room} data-editor-active="true" data-compare={tab===1 && card}>
      <header ref={head}>
        <h1>{t("나의 성경 마을","My Bible village")}</h1>
        {actor ? <Link href="/profile" prefetch={false}>{t("내 프로필","Profile")}</Link> :
          profile ? <button type="button" onClick={()=>{setSampleProfile(true);setCard(false);}}>{t("내 프로필 예시","Sample profile")}</button> :
          <small>{t("체험용 · 새로고침하면 초기화돼요","Demo · resets on reload")}</small>}
      </header>
      <nav aria-label={t("마이룸 메뉴","Room views")}>
        {[Gift,House,BookOpen].map((Icon,n)=><button key={n} type="button" aria-pressed={tab===n} onClick={()=>navigate(n)}>
          <Icon size={17} aria-hidden />{[t("선물 고르기","Gifts"),t("마이룸","Room"),t("말씀 앨범","Bible album")][n]}
        </button>)}
      </nav>
      {error && <div role="alert">{t("변경을 확인할 수 없어요. 다시 조회하면 저장하지 않은 배치가 사라져요.", "Unable to verify the change. Reloading discards unsaved edits.")}
        <button type="button" onClick={reload}>{t("다시 조회","Reload")}</button></div>}
      <div role="status">{busy ? t("저장 중…","Saving…") : notice}</div>
      {tab===0 && <>
        <div className={css.line}>
          <div><strong>{date} · {full ? t("수집 완료","Complete") : claimed ? t("오늘 수령 완료","Collected today") : eligible ? t("1개 선택 가능","Choose one") : t("오늘의 제안","Today’s invitation")}</strong>
            <small>{owned.length} / 150 · {t("월~토 하루 한 개","One per day, Mon–Sat")}</small></div>
          {!actor && !full && (claimed
            ? <button type="button" onClick={advance}>{t("다음 날 체험","Next day")}</button>
            : !eligible && <button type="button" className={css.primary} onClick={()=>practice(true)}>{t("실천 완료 체험","Try completing")}</button>)}
          {actor && !eligible && !claimed && !full && <Link href="/" prefetch={false}>{weekday===0?t("주일은 쉬어가요","Rest on Sunday"):t("홈에서 실천하기","Go to home")}</Link>}
        </div>
        {!actor && !claimed && !full && <details className={css.demo}>
          <summary>{t("홈 엽서로 실천해 보기","Practice with the home postcard")}</summary>
          <DailyPostcard today={data.day} sample onSampleMark={practice} />
        </details>}
        {results.length>0 && <div className={css.hero}>
          <div className={css.stage}><span><Figure id={picked} detail /></span></div>
          <div className={css.detail}>
            <button type="button" onClick={()=>navigate(2)}>{en?stories[chapter(picked)].english:stories[chapter(picked)].topic} ›</button>
            <h2 aria-live="polite">{name(picked)}</h2>
            {pair.includes(picked) && other!==undefined && <button type="button" onClick={()=>reveal(other)}>
              {t("짝꿍","Pair")} · {name(other)} {owned.includes(other)?"✓":"›"}</button>}
            {has ? <button type="button" className={css.primary} onClick={()=>{
              select(picked); changeZone(layout.find(p=>p[0]===picked)?.[1]??zone); navigate(1);
            }}>{t("마이룸에 놓기","Place in room")}</button> :
            eligible && <button type="button" className={css.primary} disabled={busy||error} onClick={()=>apply({action:"claim",item:picked})}>{t("이 선물 받기","Collect gift")}</button>}
          </div>
        </div>}
        <div className={css.filters}>
          {labels.map((s,n)=><button key={s} type="button" aria-pressed={category===n} onClick={()=>move(n,text)}>{s}</button>)}
        </div>
        <label className={css.search}><span>{t("선물 검색","Find a gift")}</span>
          <input type="search" ref={field} value={text} placeholder={t("이름 또는 말씀 장면","Name or Bible scene")} onChange={e=>move(category,e.target.value)} /></label>
        {!results.length && <ListEmptyState inline message={t("검색 결과가 없어요.","No matching gifts.")} action={t("전체 보기","Show all")} onReset={()=>{ move(0,""); field.current?.focus(); }} />}
        <div className={css.grid}>
          {results.slice(12*page,12*page+12).map(i=><button type="button" key={i} data-gift={i}
            aria-label={name(i)+(owned.includes(i)?t(" · 보유"," · owned"):"")} aria-pressed={i===picked}
            onClick={()=>{pick(i);say("");head.current?.scrollIntoView({block:"nearest"});}}>
            <GiftFrame id={i} />{name(i)}{owned.includes(i)&&<Check size={17} aria-hidden />}
          </button>)}
        </div>
        {results.length>12 && <div className={css.pager}>
          <button type="button" disabled={!page} onClick={()=>move(category,text,page-1)}>{t("이전","Prev")}</button>
          <span>{results.length}{t("개"," gifts")} · {page+1} / {Math.ceil(results.length/12)}</span>
          <button type="button" disabled={12*(page+1)>=results.length} onClick={()=>move(category,text,page+1)}>{t("다음","Next")}</button>
        </div>}
      </>}
      {tab===1 && <Garden memberId={actor?.member} {...{en,card,setCard,owned,layout,update,zone,changeZone,selected,select,apply,changed,reveal}}
        disabled={busy||error} saved={data.layout} canRestore={data.canRestore} restores={data.restores} />}
      {tab===2 && <>
        <label className={css.scene}>{t("모은 장면","Collected")} · {total} / 25
          <select value={scene} onChange={e=>setScene(Number(e.target.value))}>
            {stories.map((s,i)=><option key={i} value={i}>{i+1}. {en?s.english:s.topic}{found(i,owned)?" ✓":""}</option>)}
          </select>
        </label>
        <div className={css.stage}>{story.pair.map(i=><span key={i}><Figure id={i} detail /></span>)}</div>
        <div className={css.pager}>{story.pair.map(i=><button key={i} type="button" onClick={()=>reveal(i)}>{name(i)} {owned.includes(i)?"✓":"›"}</button>)}</div>
        <article className={css.reading}>
          <small>{found(scene,owned)?t("수집 완료","Collected"):t("미리보기 · 두 선물을 모으면 완성","Preview · collect both gifts")} · {en?story.reference:story.ref}</small>
          <h2>{en?story.english:story.title}</h2>
          <p>{en ? story.summary : story.copy}</p><p>{en ? story.reflection : story.question}</p>
        </article>
      </>}
    </div>
  </main>;
}
