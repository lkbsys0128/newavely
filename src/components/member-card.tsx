"use client";

import { type ReactNode, type RefObject, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { X, UsersRound, HandHeart } from "lucide-react";
import { useLanguage } from "./language-provider";
import { MemberAvatar } from "./member-avatar";

type Profile = {
  name: string; group: string | null; avatar: unknown; ministries: string[]; message: string | null;
};
type Selection = { anchor: HTMLElement; pinned: boolean };
const sheetQuery = "(max-width: 760px), (max-height: 500px) and (max-width: 1024px) and (pointer: coarse)";
const selector = "[data-profile-name]";
const panel = "[data-profile-panel]";

function trigger(target: EventTarget | null) {
  return target instanceof Element ? target.closest<HTMLElement>(selector) : null;
}

// One host per page, including dense rosters. Never preload a directory or keep profiles across visits.
export function MemberCardHost() {
  return <PageCards key={usePathname()} />;
}

function PageCards() {
  const closeCard = useRef<() => void>(() => {});
  const dialog = useRef<HTMLDialogElement>(null);
  const [selection, select] = useState<(Selection & { sheet: boolean }) | null>(null);
  useEffect(() => {
    const mobile = window.matchMedia(sheetQuery);
    let timer: number | undefined;
    let current: Selection | null = null;
    let tabbing = false;
    function show(next: Selection | null) {
      clearTimeout(timer);
      current = next;
      select(next && { ...next, sheet: mobile.matches });
    }
    function dismiss() { show(null); }
    function resize() {
      // Keep an explicitly opened profile across rotation, never convert a hover to a modal.
      show(current?.pinned ? current : null);
    }
    function enter(event: PointerEvent) {
      if (mobile.matches || event.pointerType !== "mouse" || current?.pinned) return;
      const anchor = trigger(event.target);
      if (anchor === current?.anchor || (event.target instanceof Element && event.target.closest(panel))) {
        clearTimeout(timer);
      } else if (anchor) {
        clearTimeout(timer);
        timer = window.setTimeout(() => {
          if (anchor.isConnected) show({ anchor, pinned: false });
        }, 220);
      }
    }
    function leave(event: PointerEvent) {
      if (current?.pinned || event.pointerType !== "mouse") return;
      if (event.target instanceof Element && event.target.closest(selector + "," + panel)) {
        clearTimeout(timer);
        timer = window.setTimeout(dismiss, 180);
      }
    }
    function click(event: MouseEvent) {
      const anchor = trigger(event.target);
      if (!anchor || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      // A tap on the name must not also toggle attendance, follow a row link or select a checkbox.
      event.preventDefault();
      event.stopPropagation();
      show(current?.anchor === anchor && current.pinned ? null : { anchor, pinned: true });
    }
    function outside(event: Event) {
      if (event.target instanceof Element && !event.target.closest(selector + "," + panel)) dismiss();
    }
    function focus(event: FocusEvent) {
      // Dialog autofocus and focus restoration can also match :focus-visible in WebKit.
      const fromTab = tabbing;
      tabbing = false;
      if (!(event.target instanceof HTMLElement) || event.target.closest(panel)) return;
      // Native dialog cleanup (including Strict Mode replay) restores the enclosing row button.
      if (current?.pinned && event.target === current.anchor.closest("button,a,summary")) return;
      if (!fromTab || mobile.matches) return outside(event);
      const anchor = trigger(event.target) ?? (event.target.matches("button,a,summary")
        ? event.target.querySelector<HTMLElement>(selector) : null);
      if (anchor && event.target.matches(":focus-visible")) show({ anchor, pinned: false });
      else outside(event);
    }
    closeCard.current = () => {
      dialog.current?.close();
      if (current?.pinned) current.anchor.closest<HTMLElement>("button,a,summary")?.focus({ preventScroll: true });
      dismiss();
    };
    function endTab() { tabbing = false; }
    function keydown(event: KeyboardEvent) {
      tabbing = event.key === "Tab";
      if (tabbing) clearTimeout(timer);
      if (event.key !== "Escape" || !current) return;
      event.preventDefault();
      event.stopPropagation();
      closeCard.current();
    }
    function close(event: Event) {
      if (event.target instanceof Element && event.target.contains(current?.anchor ?? null)) dismiss();
    }
    mobile.addEventListener("change", resize);
    document.addEventListener("pointerover", enter);
    document.addEventListener("pointerout", leave);
    document.addEventListener("click", click, true);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", focus);
    document.addEventListener("keydown", keydown, true);
    document.addEventListener("keyup", endTab, true);
    document.addEventListener("close", close, true);
    document.addEventListener("visibilitychange", dismiss);
    window.addEventListener("hashchange", dismiss);
    window.addEventListener("pagehide", dismiss);
    return () => {
      clearTimeout(timer);
      mobile.removeEventListener("change", resize);
      document.removeEventListener("pointerover", enter);
      document.removeEventListener("pointerout", leave);
      document.removeEventListener("click", click, true);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("keydown", keydown, true);
      document.removeEventListener("keyup", endTab, true);
      document.removeEventListener("close", close, true);
      document.removeEventListener("visibilitychange", dismiss);
      window.removeEventListener("hashchange", dismiss);
      window.removeEventListener("pagehide", dismiss);
    };
  }, []);

  return selection && <Card dismiss={() => closeCard.current()} dialog={dialog} {...selection}
    key={selection.anchor.dataset.profileId || selection.anchor.dataset.profileName} />;
}

// No lookup in the sample room. Real cards use the same session-bound endpoint.
export function useMemberCard(memberId?: string, name?: string) {
  const [profile, setProfile] = useState<Profile | null>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!memberId && !name) return;
    const controller = new AbortController();
    const signal = controller.signal;
    const timer = window.setTimeout(() => { controller.abort(); setFailed(true); }, 10000);
    const start = window.setTimeout(() => {
      fetch("/api/member-card", {
        method: "POST", credentials: "same-origin", cache: "no-store", signal,
        headers: { "Content-Type": "application/json", "X-Newavely": "member" },
        body: JSON.stringify(memberId ? { id: memberId } : { name }),
      }).then(async response => {
        if (!response.ok && ![403, 404].includes(response.status)) throw Error();
        const value = response.ok ? await response.json() : null;
        if (!signal.aborted) setProfile(value);
      }).catch(() => { if (!signal.aborted) setFailed(true); }).finally(() => clearTimeout(timer));
    }, 0);
    return () => { clearTimeout(start); clearTimeout(timer); controller.abort(); };
  }, [memberId, name]);

  return { profile, failed };
}

export function MemberCardContent({ id, name, profile, failed, action, dismiss, subtitle, children }: {
  id: string; name: string; profile?: Profile | null; failed: boolean;
  action?: HTMLElement | null; dismiss: () => void; subtitle?: string; children?: ReactNode;
}) {
  const { t } = useLanguage();
  return (
    <>
      <header>
        <MemberAvatar size="large" value={profile?.avatar} />
        <strong id={id}>{profile?.name ?? name}{subtitle && <small>{subtitle}</small>}</strong>
        <button type="button" onClick={dismiss} aria-label={t("close")}><X size={19} aria-hidden /></button>
      </header>
      <div className="profile-card-body">
        {children}
        {profile ? <>
          <dl>
            <div><dt><HandHeart size={16} aria-hidden />{t("cardMinistry")}</dt>
              <dd>{profile.ministries.join(" · ") || t("cardNone")}</dd></div>
            <div><dt><UsersRound size={16} aria-hidden />{t("cardGroup")}</dt>
              <dd>{profile.group || t("cardNone")}</dd></div>
          </dl>
          <div className="profile-card-note">
            <strong>{t("profileToday")}</strong>
            <p>{profile.message || t("cardNoMessage")}</p>
          </div>
        </> : <p role="status">{t(failed ? "cardFailed" : profile === null ? "cardUnavailable" : "cardLoading")}</p>}
        {action && <button className="profile-card-action" type="button" onClick={() => {
          dismiss();
          action.click();
        }}>{action.getAttribute("aria-label") || t(action.matches('a[href^="/members/"]') ? "cardDetails" : "cardAction")}</button>}
      </div>
    </>
  );
}

function Card({ anchor, pinned, sheet, dialog, dismiss }: Selection & {
  sheet: boolean; dialog: RefObject<HTMLDialogElement | null>; dismiss: () => void;
}) {
  const { locale } = useLanguage();
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const name = anchor.dataset.profileName!;
  const memberId = anchor.dataset.profileId;
  const action = anchor.parentElement?.closest<HTMLElement>("a[href],button,summary");

  const { profile, failed } = useMemberCard(memberId, name);

  useLayoutEffect(() => {
    if (sheet) {
      const modal = dialog.current!;
      modal.showModal();
      return () => modal.close();
    }
    const card = ref.current!;
    const box = card.parentElement!;
    // A temporary attendance preview can disappear while the pointer moves onto this card.
    let r = anchor.getBoundingClientRect();
    const place = () => {
      if (anchor.isConnected) r = anchor.getBoundingClientRect();
      const bounds = box.getBoundingClientRect();
      const left = Math.max(0, Math.min(r.left - bounds.left, bounds.width - card.offsetWidth));
      const below = r.bottom - bounds.top + 8;
      const above = r.top - bounds.top - card.offsetHeight - 8;
      const limit = bounds.height - card.offsetHeight;
      const top = Math.max(0, Math.min(limit, below <= limit ? below : above));
      card.style.transform = `translate(${left}px,${top}px)`;
    };
    const observer = new ResizeObserver(place);
    observer.observe(card);
    observer.observe(box);
    window.addEventListener("scroll", place, true);
    place();
    return () => { observer.disconnect(); window.removeEventListener("scroll", place, true); };
  }, [anchor, dialog, sheet]);

  useEffect(() => {
    if (pinned) ref.current?.focus({ preventScroll: true });
  }, [pinned, sheet]);

  const content = <MemberCardContent {...{ id, name, profile, failed, action, dismiss }} />;
  const host = anchor.closest("dialog[open], [popover]") ?? document.body;
  if (sheet) return createPortal(
    <dialog data-profile-panel ref={dialog} className="profile-card" lang={locale} aria-labelledby={id}
      onCancel={event => { event.preventDefault(); dismiss(); }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const r = event.currentTarget.getBoundingClientRect();
        if (event.clientY < r.top || event.clientX < r.left || event.clientX > r.right) dismiss();
      }}>
      {content}
    </dialog>, host);

  return createPortal(<div className="profile-card-bounds">
    <div data-profile-panel ref={ref} className="profile-card" lang={locale} role="dialog" aria-labelledby={id} tabIndex={-1}>
      {content}
    </div>
  </div>, host);
}
