"use client";

import { useEffect, useEffectEvent, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ArrowLeft, Check, ChevronDown, ChevronRight, Copy, LockKeyhole, HandHeart, MailOpen, MoveRight, PencilLine, Shuffle, Sprout, X } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { dailyPostcard, drawPostcard, postcards, postcardWeek, isSeed, type Seed, type PostcardProgress } from "@/lib/daily-postcard";
import { Meadow } from "./growth-tree";
import { GuidedMinute } from "./guided-minute";
import { PrayerSheet } from "../member-space/group-prayer-reader";
import styles from "./daily-postcard.module.css";
import { usePostcardDraft } from "./use-postcard-draft";
import type { Actor } from "@/lib/member-space";
import { invoke, PrivateBoundary } from "../member-space/common";
import { WeeklyChallenge, type Entry } from "./weekly-challenge";

function Stamp({ theme }: { theme: string }) {
  return <span className={styles.stamp} aria-hidden="true">
    <span className={styles.paper}>
      <span className={styles.art} style={{ backgroundImage: `url("/newave/postcards/${theme}.webp")` }} />
    </span>
    <span className={styles.seal} />
  </span>;
}

function PostcardNote({ item, save, privacy }: {
  item: (typeof postcards)[number]; save?: (body: string) => Promise<boolean>; privacy: string;
}) {
  const { t, locale } = useLanguage();
  const { note, starters: messages, ideas } = item[locale];
  const starters = messages ?? ideas;
  const care = !!ideas, thanks = item.id === "thanks";
  const [result, setResult] = useState<"saving" | "long" | "failed" | "saved" | "exists">();
  const [choice, setChoice] = useState<number>();
  const suggestion = choice === undefined ? undefined : starters?.[choice];
  const { field, ready, feedback, changed, insertStarter, copyNote } =
    usePostcardDraft(() => { setChoice(undefined); setResult(undefined); });

  async function saveNote() {
    const body = field.current?.value;
    if (!save || !body?.trim() || result === "saving") return;
    if (body.length > 1500) return setResult("long");
    setResult("saving");
    try {
      const saved = await save(body);
      setResult(field.current?.value === body ? (saved ? "saved" : "exists") : undefined);
    } catch { setResult("failed"); }
  }
  const label = t(care ? "homePostcardIdeas" : thanks ? "homeThanksExamples" : "homeGreetingExamples");
  const copied = t(thanks ? "homeThanksCopied" : "homeGreetingCopied");
  const manual = t(thanks ? "homeThanksManual" : "homeGreetingManual");
  return <>
    {starters && <div className={styles.starters} role="group" aria-label={label}>
      <span>{label}</span>
      <div className={styles.choices}>
        {starters.map(({ label }, index) =>
          <button key={index} type="button" data-starter={care ? undefined : index} data-idea={care ? index : undefined} aria-pressed={choice === index}
            onClick={() => setChoice(choice === index ? undefined : index)}>{label}</button>)}
      </div>
      <div aria-live="polite" aria-atomic="true">
        {suggestion && <div className={styles.suggestion}>
          <p>{suggestion.text}</p>
          <button type="button" data-apply-starter onClick={() => insertStarter(suggestion.text)}>
            {t(ready ? "homeStarterAppend" : care ? "homePostcardUseIdea" : "homeStarterUse")}<MoveRight size={17} aria-hidden />
          </button>
        </div>}
      </div>
    </div>}
    <label>{note[0]}
      <textarea ref={field} rows={3} placeholder={note[1]} autoComplete="off" spellCheck={false}
        aria-describedby={privacy} onInput={event => { changed(event.currentTarget.value); setResult(undefined); }} />
    </label>
    <div className={styles.copyRow}>
      {messages && <button type="button" data-copy-note disabled={!ready} onClick={copyNote}>
        <Copy size={16} aria-hidden />{t(thanks ? "homeThanksCopy" : "homeGreetingCopy")}
      </button>}
      {save && ready && <button type="button" data-save-private disabled={result === "saving"} onClick={saveNote}>
        <LockKeyhole size={16} aria-hidden />{t("challengeSave")}
      </button>}
      {messages && <small role="status">{feedback && (feedback === "copied" ? copied : manual)}</small>}
      {result && <small aria-live="polite">{t(result === "long" ? "challengeLong" : result === "exists" ? "challengeExists" :
        result === "saved" ? "challengeSaved" : result === "failed" ? "challengeError" : "challengeSaving")}</small>}
    </div>
  </>;
}

// The synthetic design preview has no account. Only its simulated date
// and seed choice survives a reload in this tab. Never persist a member's data here.
const previewKey = "newavely:design-preview:postcard-day";
const noSubscription = () => () => {};

type Props = { roomEnabled?: boolean; today: string; actor?: Actor; initialProgress?: PostcardProgress; challengeDemo?: boolean; children?: ReactNode; prayerReader?: ReactNode; sample?: boolean; onSampleMark?: (checked: boolean) => void };

export function DailyPostcard(props: Props) {
  // A late home refresh may add the reader after today's draft was started.
  const content = <Postcard key={props.today} {...props} />;
  return props.actor ? <PrivateBoundary key={props.actor.account + props.actor.member} actor={props.actor}>
    {content}
  </PrivateBoundary> : content;
}

function Postcard({ today, roomEnabled, actor, initialProgress, challengeDemo, children, prayerReader, onSampleMark, sample = false }: Props) {
  const { locale, t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const recommended = dailyPostcard(today);
  const enabled = !!actor || challengeDemo || sample;
  const [open, setOpen] = useState(false);
  const [details, setDetails] = useState(false);
  const [weekOnly, setWeekOnly] = useState(false);
  const quick = enabled && !details && !weekOnly;
  const [exploring, setExploring] = useState(false);

  function showSection(section: "quick" | "details" | "week") {
    setWeekOnly(section === "week");
    if (section !== "week") setDetails(section === "details");
    requestAnimationFrame(() => {
      const modal = dialog.current;
      if (!modal?.open) return;
      const target = modal.querySelector<HTMLElement>(section === "details" ? "[data-writing]" : "[data-week-section]");
      target?.focus({ preventScroll: true });
      if (section !== "details") modal.scrollTop = 0;
      else target?.scrollIntoView({ block: "start" });
    });
  }
  const week = postcardWeek(today);
  const bit = 1 << Math.max(0, week.indexOf(today));
  const preview = challengeDemo && !actor && !sample;
  const previewSeed = useSyncExternalStore(noSubscription, () => {
    if (!preview) return null;
    try {
      const [date, seed] = (sessionStorage.getItem(previewKey) ?? "").split(":");
      return date === today && isSeed(seed) ? seed : null;
    } catch { return null; }
  }, () => null);
  const [choice, setChoice] = useState<Seed>("apple");
  const [liveProgress, setProgress] = useState<PostcardProgress>();
  // The Seattle date and the account/member pair key this component. A new
  // day's server snapshot may arrive after the local clock has already changed.
  const progress = liveProgress ?? initialProgress ?? {
    opened: 0, marks: sample ? bit - 1 : previewSeed ? bit : 0, garden: sample && bit !== 1 ? 2 : 0,
    seed: sample && bit !== 1 ? "apple" as const : previewSeed,
    stage: sample ? (bit === 1 ? 0 : 3) : previewSeed ? 1 : 0,
  };
  function marked(next: PostcardProgress) {
    if (sample && !actor) onSampleMark?.(!!(next.marks & bit));
    setExploring(false);
    if (!preview) return;
    try {
      if (next.marks & bit) sessionStorage.setItem(previewKey, today + ":" + next.seed);
      else sessionStorage.removeItem(previewKey);
    } catch { /* The preview can still run in memory. */ }
  }
  const [entries, setEntries] = useState<Entry[]>([]);
  const [version, setVersion] = useState(0);
  async function save(topic: string, body: string) {
    if (actor) {
      const response = await invoke<{saved: boolean}>(actor, "postcard_save", { day: today, topic, body });
      setVersion(v => v + 1);
      return response.saved;
    }
    const previous = entries.find(item => item.topic === topic);
    if (previous) return previous.body === body;
    setEntries(items => [...items, { day: today, id: topic, topic, body }]);
    return true;
  }
  const [card, setSelected] = useState(recommended);
  const [visited, setVisited] = useState(() => new Set([recommended?.id]));
  const [choosing, setChoosing] = useState(false);
  const [draw, setDraw] = useState<ReturnType<typeof drawPostcard> | null>(null);
  const reel = useRef<HTMLDivElement>(null);
  const drawButton = useRef<HTMLButtonElement>(null);
  const switcher = useRef<HTMLButtonElement>(null);
  const prayerLink = useRef<HTMLButtonElement>(null);
  const [reading, setReading] = useState(false);
  const canRead = card?.id === "prayer" && !!prayerReader;
  const active = canRead && reading;
  // Losing and regaining access requires a new click without clearing the personal draft.
  if (reading && !canRead) setReading(false);

  function selectTopic(item: (typeof postcards)[number]) {
    setSelected(item);
    setExploring(true);
    setVisited(prev => new Set(prev).add(item.id));
    setChoosing(false);
    setDraw(null);
  }

  const reveal = useEffectEvent(() => {
    if (draw && dialog.current?.open) selectTopic(draw.target);
  });

  useEffect(() => {
    if (!draw) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const strip = reel.current;
    if (motion.matches || !strip?.animate) {
      reveal();
      return;
    }
    // Each translate unit is one stamp slot. Hold the chosen stamp briefly
    // under the pointer, then open just that postcard.
    const end = `translateX(-${draw.last * 100}%)`;
    const animation = strip.animate([
      { transform: `translateX(-${draw.first * 100}%)`, easing: "cubic-bezier(.18,.52,.2,1)" },
      { transform: end, offset: .84 },
      { transform: end },
    ], { duration: 1650, fill: "both" });
    const finish = () => reveal();
    animation.onfinish = finish;
    motion.addEventListener("change", finish);
    return () => {
      motion.removeEventListener("change", finish);
      animation.onfinish = null;
      animation.cancel();
    };
  }, [draw]);

  useEffect(() => {
    const modal = dialog.current;
    if (!modal?.open) return;
    if (!active) {
      prayerLink.current?.focus();
      return;
    }
    modal.scrollTop = 0;
    document.getElementById(id + "-prayer")?.focus({ preventScroll: true });
    const close = () => {
      setReading(false);
      modal.close();
    };
    const hide = () => { if (document.hidden) close(); };
    window.addEventListener("pagehide", close);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", close);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [active, id]);

  const focusTopic = useEffectEvent(() => {
    const modal = dialog.current;
    if (!modal?.open) return;
    modal.scrollTop = 0;
    if (draw) {
      drawButton.current?.focus({ preventScroll: true });
      return;
    }
    const target = choosing ? modal.querySelector<HTMLButtonElement>("[data-topic][aria-pressed=true]") : switcher.current;
    target?.focus({ preventScroll: !choosing });
  });
  useEffect(() => { focusTopic(); }, [choosing]);

  if (!card) return null;
  const copy = card[locale];
  const done = !!(progress.marks & bit);
  const days = week.filter((_, i) => progress.marks & (1 << i)).length;
  const celebrate = quick && done && !exploring;
  const success = t(days === 7 ? "challengeFull" : days > 1 ? "challengeDone" :
    progress.stage === 1 ? "momentFirst" : progress.stage === 25 ? "treeFull" : "momentGrew");
  const title = <span className={styles.heading}>
    <MailOpen size={17} strokeWidth={1.65} aria-hidden />
    <b>{t("homeRecommendation")}</b><span>{copy.topic}</span>
  </span>;

  const quickTools = quick && !choosing;
  const drawControl = <button type="button" ref={drawButton} className={styles.draw} data-draw-topic
    onClick={() => {
      if (draw) return selectTopic(draw.target);
      const next = drawPostcard(card);
      if (dialog.current) dialog.current.scrollTop = 0;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return selectTopic(next.target);
      setChoosing(false);
      setDraw(next);
    }}>
    {draw ? <MoveRight size={16} aria-hidden /> : <Shuffle size={16} aria-hidden />}
    {t(draw ? "homePostcardReveal" : "homePostcardDraw")}
  </button>;
  const weekControl = enabled && !choosing && !draw && <button type="button" className={styles.jump} data-jump-week
    onClick={() => showSection("week")}>
    <Sprout size={18} aria-hidden />{t("challengeJump")}
  </button>;

  // Drafts never leave their fields unless the member explicitly saves a body.
  return <div className={styles.wrapper} data-theme-id={card.id} lang={locale}>
    <button type="button" className={styles.card} data-illustrated={!!enabled} data-completed={done} data-postcard={card.id}
      aria-haspopup="dialog" aria-controls={id} onClick={() => { dialog.current?.showModal(); setOpen(true); }}>
      {title}
      <strong className={styles.question}>{copy.question}</strong>
      <span className={styles.action}><span>{done ? t("challengeDone") : enabled ? t("momentStart") : copy.action}</span>
        {done ? <Check size={20} aria-hidden /> : <MoveRight size={21} aria-hidden />}</span>
      <Stamp theme={card.id} />
      {enabled && <Meadow stage={progress.stage} seed={progress.seed ?? choice} />}
    </button>
    <dialog id={id} ref={dialog} className={styles.dialog} aria-labelledby={weekOnly ? undefined : id + (active ? "-prayer" : "-title")}
      aria-label={weekOnly ? t("challengeTitle") : undefined}
      onClose={() => { setOpen(false); setDetails(false); setWeekOnly(false); setExploring(false); setReading(false); setChoosing(false); setDraw(null); }}
      onCancel={event => {
        if (active || choosing || draw) {
          setDraw(null);
          event.preventDefault();
          setChoosing(false);
          setReading(false);
        }
      }}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className={styles.panel} hidden={active} data-quick={quickTools}>
        {weekOnly ? <div className={styles.toolbar}>
          <button type="button" className={styles.switcher} data-back-week onClick={() => showSection(details ? "details" : "quick")}>
            <ArrowLeft size={18} aria-hidden />{details ? copy.action : t("momentBack")}
          </button>
          <button type="button" aria-label={t("close")} onClick={() => dialog.current?.close()}><X size={20} aria-hidden /></button>
        </div> :
        <div className={styles.cover}>
          <div className={styles.toolbar}>
            <h2 id={id + "-title"} aria-live="polite" aria-atomic="true">
              {draw ? <span className={styles.heading}>{t("homePostcardDrawing")}</span> : title}
            </h2>
            <button type="button" className={styles.switcher} ref={switcher} data-change-topic
              aria-expanded={choosing} onClick={() => { setDraw(null); setChoosing(!choosing); }}>
              {t("homePostcardTopics")}<ChevronDown size={16} aria-hidden />
            </button>
            <button type="button" aria-label={t("close")} onClick={() => dialog.current?.close()}>
              <X size={20} aria-hidden />
            </button>
          </div>
          <div className={styles.message} data-choosing={choosing}>
            {!choosing && <div className={styles.prompt} aria-hidden={!!draw}>
              {celebrate ? <p className={styles.success} role="status">{success}</p> : <p className={styles.question}>{copy.question}</p>}
              <Stamp theme={card.id} />
            </div>}
            {draw && <div className={styles.window} aria-hidden="true">
              <div className={styles.reel} ref={reel} data-postcard-reel>
                {draw.strip.map((item, index) => <Stamp key={index} theme={item.id} />)}
              </div>
            </div>}
            {!quickTools && <>{drawControl}{weekControl}</>}
          </div>
          {quickTools && <Meadow stage={progress.stage} seed={progress.seed ?? choice} />}
        </div>}
        {choosing && <div className={styles.topics} role="group" aria-label={t("homePostcardTopics")}>
          {postcards.map(item => <button type="button" key={item.id} data-topic={item.id}
            aria-pressed={item === card} onClick={() => selectTopic(item)}>
            <span className={styles.thumbnail} aria-hidden style={{ backgroundImage: `url("/newave/postcards/${item.id}.webp")` }} />
            <span><strong>{item[locale].topic}</strong>
              {item === recommended && <small>{t("homePostcardPick")}</small>}
              <span>{item[locale].action}</span>
            </span>
            {item === card && <Check size={19} aria-hidden />}
          </button>)}
        </div>}
        <div className={styles.fields} hidden={choosing} inert={!!draw}>
          <div className={styles.writing} data-writing tabIndex={-1} hidden={quick || weekOnly}>
            {enabled && <button type="button" className={styles.more} onClick={() => showSection("quick")}>
              <ArrowLeft size={16} aria-hidden />{t("momentBack")}
            </button>}
            {postcards.map(item => {
              const steps = item[locale].minute;
              return steps && visited.has(item.id) && <GuidedMinute key={item.id} steps={steps}
                visible={!weekOnly && !quick && !choosing && !draw && !active && item === card} />;
            })}
            {canRead && <button type="button" ref={prayerLink} data-open-group-prayer
              className={styles.prayerLink} onClick={() => setReading(true)}>
              <HandHeart size={21} aria-hidden />
              <span>{t("mxPrayPostcard")}</span>
              <ChevronRight size={17} aria-hidden />
            </button>}
            {/* Retain only visited fields, in the DOM, for this date and account. */}
            {postcards.filter(item => visited.has(item.id)).map(item => {
              const form = item[locale];
              const privacy = id + "-privacy-" + item.id;
              return <div key={item.id} hidden={item !== card} className={styles.draft}>
                {form.extra && <label>{form.extra[0]}
                  <input type="text" placeholder={form.extra[1]} autoComplete="off" spellCheck={false}
                    aria-describedby={privacy} />
                </label>}
                <PostcardNote item={item} privacy={privacy} save={enabled ? body => save(item.id, body) : undefined} />
                <small id={privacy}>{t(!enabled ? "homePostcardPrivacy" : !actor ? "challengeSample" :
                  form.starters ? "homeGreetingPrivacy" : "homeThanksPrivacy")}</small>
              </div>;
            })}
          </div>
          {enabled && open && <div data-week-section tabIndex={-1} className={styles.weekSection}>
            <WeeklyChallenge today={today} actor={actor} roomEnabled={roomEnabled} demo={progress} update={setProgress}
              moment={quick ? copy.moment : undefined} celebrate={celebrate}
              choice={choice} choose={setChoice} onMark={marked} finish={() => dialog.current?.close()}
              entries={entries} remove={id => setEntries(items => items.filter(item => item.id !== id))} version={version} />
          </div>}
          <div hidden={quick || weekOnly || !children}>{children}</div>
        </div>
        {quickTools && <div className={styles.tools}>
          {drawControl}
          {!draw && <button data-practice type="button" onClick={() => showSection("details")}>
            <PencilLine size={18} aria-hidden />{copy.action}
          </button>}
          {weekControl}
        </div>}
      </div>
      {active && <PrayerSheet titleId={id + "-prayer"} sample={sample}
        back={() => setReading(false)} close={() => dialog.current?.close()}>
        {prayerReader}
      </PrayerSheet>}
    </dialog>
  </div>;
}
