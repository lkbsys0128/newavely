"use client";

import { rememberPage } from "@/lib/page-return";
import { ArrowLeft, Bell, BellRing, CalendarCheck, CheckCheck, ChevronRight, ClipboardList,
  BookOpen, ChartNoAxesCombined, CircleAlert, Megaphone, Mic, Music, UserPlus,
  KeyRound, MessageSquare, Newspaper, Settings2, Users, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { useLanguage } from "./language-provider";
import { inboxDestination, inboxTime, inboxOptions, topics, ministryTopics, type Inbox, type InboxItem, type InboxTopic } from "@/lib/inbox";
import { loadInbox, type InboxChange } from "@/lib/supabase/inbox";
import { PushSettings } from "./push-settings";
import styles from "./notification-center.module.css";

const labels = { ...topics, ...ministryTopics };
const icons = {
  prayerTurnRequest: CalendarCheck, qtTurnRequest: BookOpen, prayerTurnDeclined: CalendarCheck, qtTurnDeclined: BookOpen,
  bulletin: Newspaper, prayer: ClipboardList, worshipDuty: CalendarCheck,
  groupArrival: Users, familyArrival: UserPlus, sermonReady: BookOpen, musicNeeded: Music,
  adsReady: Megaphone, scriptReady: Mic, sourceError: CircleAlert, prayerFailed: CircleAlert,
  bulletinFailed: CircleAlert, prayerUsage: ChartNoAxesCombined,
  prayerTurn: CalendarCheck, qtTurn: BookOpen, prayerTurnChanged: CalendarCheck, qtTurnChanged: BookOpen,
  prayerDuty: CalendarCheck, request: KeyRound, link: Users, feedback: MessageSquare,
  approved: KeyRound, granted: KeyRound, revoked: KeyRound, rejected: KeyRound };

export type NotificationSettingsHandle = { openSettings: () => void };

export function NotificationCenter({ closeMenu, settingsRef }: { closeMenu: () => void; settingsRef?: Ref<NotificationSettingsHandle> }) {
  const { t, locale } = useLanguage();
  const router = useRouter();
  const pathname = usePathname();
  const panel = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [box, setBox] = useState<Inbox | null>(null);
  const [settings, setSettings] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  const lastLoad = useRef(0);
  const unread = box?.items.filter(item => !item.read).map(item => item.id) ?? [];
  const options = inboxOptions(box);

  const refresh = useCallback(async (change?: InboxChange) => {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      setBox(await loadInbox(change));
      lastLoad.current = Date.now();
      return true;
    } catch {
      // Keep the last successful inbox and unread count on a failed refresh.
      setFailed(true);
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    function onReturn() {
      if (!document.hidden && Date.now() - lastLoad.current > 60000) void refresh();
    }
    function onChange() { if (!document.hidden) void refresh(); }
    onReturn();
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("newavely:inbox", onChange);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("newavely:inbox", onChange);
    };
  }, [refresh]);

  useEffect(() => { panel.current?.close(); }, [pathname]);

  function open(showSettings = false) {
    closeMenu();
    trigger.current?.focus({ preventScroll: true });
    setSettings(showSettings);
    panel.current?.showModal();
    if (Date.now() - lastLoad.current > 5000 || failed) void refresh();
  }

  useImperativeHandle(settingsRef, () => ({ openSettings: () => open(true) }));

  function toggleTopic(event: React.ChangeEvent<HTMLInputElement>) {
    if (!box) return;
    const key = event.currentTarget.value as InboxTopic;
    const muted = box.muted.includes(key) ? box.muted.filter(k => k !== key) : [...box.muted, key];
    void refresh({ p_muted: muted });
  }

  async function visit(item: InboxItem) {
    if (busy) return;
    // Reading is best-effort. Existing destination permissions still apply.
    if (!item.read) await refresh({ p_read: [item.id] });
    if (!panel.current?.open) return;
    panel.current.close();
    rememberPage();
    router.push(inboxDestination(item).href);
  }

  const label = t("inboxTitle") + (unread.length ? ", " + t("inboxCount").replace("{count}", String(unread.length)) : "");
  return <>
    <button ref={trigger} className="nav-tool nav-tool-inbox" aria-label={label} data-tooltip={t("inboxTitle")}
      type="button" aria-haspopup="dialog" onClick={() => open()}>
      <Bell size={20} aria-hidden />
      {unread.length > 0 && <span className={styles.badge} aria-hidden>{unread.length > 99 ? "99+" : unread.length}</span>}
    </button>
    <dialog ref={panel} lang={locale} className={styles.panel} aria-labelledby="inbox-title"
      onClick={event => { if (event.target === event.currentTarget) panel.current?.close(); }}>
      <div className={styles.frame}>
        <header>
          {settings && <button type="button" aria-label={t("inboxBack")} onClick={() => setSettings(false)}><ArrowLeft size={19}/></button>}
          <h2 id="inbox-title">{t(settings ? "inboxSettings" : "inboxTitle")}</h2>
          {!settings && <button type="button" title={t("inboxSettings")} aria-label={t("inboxSettings")}
            onClick={() => setSettings(true)}><Settings2 size={19}/></button>}
          <button type="button" aria-label={t("close")} onClick={() => panel.current?.close()}><X size={21}/></button>
        </header>
        {!settings && box && <div className={styles.tools}>
          <span>{t("inboxHistory")}</span>
          {unread.length > 0 && <button type="button" disabled={busy} onClick={() => refresh({ p_read: unread })}>
            <CheckCheck size={16} aria-hidden/>{t("inboxReadAll")}
          </button>}
        </div>}
        <div className={styles.scroll} key={String(settings)} aria-busy={busy}>
          {failed && <div className={styles.state} role="alert">{t("inboxError")}
            <button type="button" disabled={busy} onClick={() => refresh()}>{t("inboxRetry")}</button></div>}
          {!box ? (!failed && <p role="status" className={styles.state}>{t("inboxLoading")}</p>)
            : settings ? <><section className={styles.settingsGroup} aria-label={t("uiAppInbox")}>
              <h3>{t("uiAppInbox")}</h3><p>{t("uiAppInboxHint")}</p>{options.map(key => {
              const muted = box.muted.includes(key);
              return <label key={key} className={styles.option}>
                {t(labels[key])}
                <input type="checkbox" role="switch" checked={!muted} disabled={busy}
                  value={key} onChange={toggleTopic}/>
              </label>;
            })}</section><PushSettings/></> : box.items.length === 0 ? <p className={styles.state}>
              <Bell size={24} aria-hidden/>{t(options.every(topic => box.muted.includes(topic)) ? "inboxOff" : "inboxEmpty")}
            </p> : <>{([false,true] as const).map(read => {
              const items = box.items.filter(item => item.read === read);
              if (!items.length) return null;
              return <section key={String(read)} aria-label={t(read ? "uiInboxRead" : "uiInboxUnread")}>
                <h3 className={styles.groupHeading}>{t(read ? "uiInboxRead" : "uiInboxUnread")} · {items.length}</h3>
                <ul>{items.map(item => {
              const Icon = item.important ? BellRing : icons[item.kind];
              return <li key={item.id}>
                <button className={styles.row} type="button" disabled={busy} data-unread={!item.read} onClick={() => visit(item)}>
                  <Icon size={19} aria-hidden/>
                  <span>
                    {item.date && <time dateTime={item.date}>{item.date.slice(5).replace("-", "/")} </time>}
                    {t(inboxDestination(item).title)}
                    <span className={styles.meta}>
                      <time dateTime={item.at}>{inboxTime(item.at, locale)}</time>
                    </span>
                  </span>
                  {item.read ? <ChevronRight size={15} aria-hidden/> : <span role="img" aria-label={t("inboxUnread")} className={styles.dot}/>}
                </button>
              </li>;
            })}</ul></section>;
            })}</>}
        </div>
      </div>
    </dialog>
  </>;
}
