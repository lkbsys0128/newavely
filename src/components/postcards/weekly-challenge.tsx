"use client";

import Link from "next/link";
import { usePageDisclosure } from "@/lib/page-return";
import { useEffect, useState } from "react";
import { Check, ChevronDown, LockKeyhole, Sprout, Trash2 } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { Actor } from "@/lib/member-space";
import { postcardWeek, postcards, giftBit, type GiftWeek, type Seed, type PostcardProgress as Week } from "@/lib/daily-postcard";
import { invoke, Status, usePrivate } from "../member-space/common";
import { SeedPicker, NextClue, seedNames } from "./seeds";
import { GrowthTimeline } from "./growth-tree";
import { GiftBoxes } from "./gift-boxes";
import { EdenGarden } from "./eden-garden";
import styles from "./daily-postcard.module.css";

export type Entry = { day: string; topic: string; body: string; id: string };
type Props = {
  roomEnabled?: boolean;
  today: string;
  choice: Seed;
  choose: (seed: Seed) => void;
  moment?: [string, string, string];
  finish: () => void;
  celebrate: boolean;
  onMark: (progress: Week) => void;
  actor?: Actor;
  demo: Week;
  update: (value: Week) => void;
  entries: Entry[];
  remove: (id: string) => void;
  version: number;
};

export function WeeklyChallenge(props: Props) {
  return props.actor ? <ReadWeek {...props} actor={props.actor} /> : <Board {...props} initial={props.demo} />;
}

function ReadWeek(props: Props & { actor: Actor }) {
  const result = usePrivate<Week>(props.actor, "postcard_challenge", { day: props.today, done: null });
  return result.data ? <Board {...props} initial={result.data} /> : <Status {...result} />;
}

function Board({ actor, roomEnabled, choice, choose, moment, finish, celebrate, onMark, initial, today, update, entries, remove, version }: Props & { initial: Week }) {
  const { locale, t } = useLanguage();
  const [week, setWeek] = useState(initial);
  useEffect(() => { if (actor) update(initial); }, [actor, initial, update]);
  const [justFinished, setJustFinished] = useState<Props["moment"]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [archive, setArchive] = usePageDisclosure("archive", false);
  const [garden, setGarden] = usePageDisclosure("garden", false);
  const days = postcardWeek(today);
  const bit = 1 << days.indexOf(today);
  const completed = !!(week.marks & bit);
  const full = week.marks === 127;
  const total = days.filter((_, i) => week.marks & (1 << i)).length;
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "narrow", timeZone: "UTC" });
  const dateLabel = new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" });

  async function toggle() {
    if (busy) return;
    setError(false);
    setBusy(true);
    try {
      const marks = week.marks ^ bit;
      const seed = week.seed ?? choice;
      const result = actor
        ? await invoke<Week>(actor, "postcard_challenge", { day: today, done: !completed, ...(!completed ? { seed } : {}) })
        : {
          opened: week.opened, seed: !marks && week.stage === 1 ? null : seed,
          marks, garden: week.garden + Number(marks === 127) - Number(full),
          stage: week.stage + Number(!!marks) - Number(!!week.marks),
        };
      onMark(result);
      setJustFinished(completed ? undefined : moment);
      setWeek(result);
      update(result);
      if (result.marks === 127) setGarden(true);
    } catch { setError(true); }
    finally { setBusy(false); }
  }

  async function claim(gift: GiftWeek) {
    if (busy || gift > week.stage || !week.seed) throw new Error("unavailable");
    setBusy(true);
    try {
      const result = actor
        ? await invoke<Week>(actor, "postcard_gift", { day: today, gift })
        : { ...week, opened: week.opened | giftBit(gift) };
      if (result.seed !== week.seed || !(result.opened & giftBit(gift))) throw new Error("changed");
      setWeek(result);
      update(result);
      setGarden(true);
    } finally { setBusy(false); }
  }
  const gifts = { opened: week.opened, count: week.garden, claim };

  const calendar = <ol className={styles.days}>
      {days.map((day, i) => {
        const date = new Date(day + "T12:00:00Z");
        const checked = !!(week.marks & (1 << i));
        return <li key={day} aria-current={day === today ? "date" : undefined}>
          <time dateTime={day}>
            <span className="visually-hidden">{dateLabel.format(date)}{checked && `, ${t("communityDone")}`}</span>
            <span aria-hidden="true">{weekday.format(date)}</span>
          </time>
          <span aria-hidden="true" data-day-checked={checked}>{checked ? <Check size={18} strokeWidth={2.6} aria-hidden /> : date.getUTCDate()}</span>
        </li>;
      })}
    </ol>;

  const room = actor && roomEnabled && completed && bit !== 1 &&
    <Link className={styles.roomLink} prefetch={false} href="/profile?room=gifts">
      {locale === "ko" ? "마이룸 선물 고르기" : "Choose a gift for my room"}
    </Link>;

  const picker = !week.seed && <SeedPicker choice={choice} choose={choose} busy={busy} />;
  if (moment) return <section className={styles.moment} data-quick-step>
    <div aria-live="polite" aria-atomic="true">
      {completed && <strong><Check size={17} aria-hidden />{full ? t("edenEarned") : t("treeWeek").replace("{n}", String(week.stage)) + " · " + seedNames[week.seed ?? choice][locale]}</strong>}
      <p>{completed && celebrate ? justFinished === moment ? moment[2] : t("momentReturn") : moment[0]}</p>
    </div>
    {picker}
    {room}
    {completed && calendar}
    {week.seed && <GiftBoxes quick seed={week.seed} current={week.stage} {...gifts} />}
    {completed && week.seed && <NextClue current={week.stage} seed={week.seed} />}
    <button type="button" className={styles.response} data-quick-complete disabled={busy}
      onClick={completed ? finish : toggle}>
      {!completed && <Sprout size={19} aria-hidden />}
      {busy ? t("challengeSaving") : completed ? t("momentFinish") : moment[1]}
    </button>
    {error && <small role="alert">{t("challengeError")}</small>}
    {completed ? <button className={styles.undo} type="button" disabled={busy} onClick={toggle} data-quick-undo>
      {t("challengeUndo")}
    </button> : week.seed && <small>{t(total || week.stage === 25 ? "momentAgain" : week.stage ? "treeNextStep" : "momentHint")}</small>}
  </section>;

  return <section className={styles.progress} aria-label={t("challengeTitle")}>
    <div className={styles.weekHeading}>
      <strong>{t("challengeTitle")}</strong>
      <span>{total} / 7</span>
    </div>
    {calendar}
    {picker}
    <div aria-live="polite" className={styles.finish}>
      {completed && <strong><Check size={19} aria-hidden />{t(full ? "challengeFull" : "challengeDone")}</strong>}
      <button className={styles.mark} data-mark-topic type="button" aria-pressed={completed} disabled={busy}
        onClick={toggle}>{t(completed ? "challengeUndo" : "challengeMark")}</button>
    </div>
    {error && <small role="alert">{t("challengeError")}</small>}
    {room}
    {week.seed && <GrowthTimeline current={week.stage} seed={week.seed} gifts={gifts} />}
    <button type="button" className={styles.expand} data-garden aria-expanded={garden} onClick={() => setGarden(!garden)}>
      <Sprout size={20} aria-hidden /><span>{t("edenTitle")} · {t("edenCount").replace("{n}", String(week.garden))}<small>{t(full ? "edenEarned" : "momentGarden")}</small></span>
      <ChevronDown size={17} aria-hidden />
    </button>
    {garden && <EdenGarden key={week.garden} count={week.garden} seed={week.seed} opened={week.opened} />}
    <button type="button" className={styles.expand} data-archive aria-expanded={archive} onClick={() => setArchive(!archive)}>
      <LockKeyhole size={18} aria-hidden /><span>{t("challengeArchive")}</span><ChevronDown size={17} aria-hidden />
    </button>
    {archive && (actor
      ? <ReadEntries actor={actor} day={today} key={version} />
      : <Entries items={entries} onDelete={remove} />)}
    <small>{t("challengeReset")}</small>
  </section>;
}

function ReadEntries({ actor, day }: { actor: Actor; day: string }) {
  const result = usePrivate<{items: Entry[]}>(actor, "postcard_list", { day });
  if (!result.data || result.refreshing) return <Status {...result} />;
  return <Entries items={result.data.items} onDelete={async id => {
    await invoke(actor, "postcard_delete", { day, id });
    result.reload();
  }} />;
}

function Entries({ items, onDelete }: { items: Entry[]; onDelete: (id: string) => void | Promise<void> }) {
  const { locale, t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function erase(id: string) {
    if (busy || !window.confirm(t("challengeConfirm"))) return;
    setBusy(true);
    setFailed(false);
    try { await onDelete(id); }
    catch { setFailed(true); }
    finally { setBusy(false); }
  }
  return <div className={styles.entries}>
    {!items.length && <small>{t("challengeEmpty")}</small>}
    {items.map(item => <article key={item.id}>
      <div><strong>{item.day.slice(5).replace("-", "/")} · {postcards.find(p => p.id === item.topic)?.[locale].topic}</strong>
        <button type="button" disabled={busy} aria-label={t("challengeDelete")} onClick={() => erase(item.id)}>
          <Trash2 size={17} aria-hidden />
        </button>
      </div>
      <p>{item.body}</p>
    </article>)}
    {failed && <small role="alert">{t("challengeError")}</small>}
  </div>;
}
