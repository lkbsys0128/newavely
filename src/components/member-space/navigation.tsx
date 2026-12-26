"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Bell, BookOpen, CalendarDays, ChevronRight, Compass, House, Link2, ShieldCheck, UserRound, Users } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import type { Actor, Sessions } from "@/lib/member-space";
import { useLanguage } from "../language-provider";
import { WaveLine } from "../wave-line";
import { Login, usePrivate } from "./common";

export function BottomNav() {
  const path = usePathname();
  const { t, locale } = useLanguage();
  const dockRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const dock = dockRef.current;
    if (!dock) return;
    const mobile = window.matchMedia("(max-width: 760px) and (min-height: 501px)");
    // Ignore rubber-band scrolling beyond either end of the document.
    const position = () => {
      const root = document.documentElement;
      return Math.max(0, Math.min(window.scrollY, root.scrollHeight - root.clientHeight));
    };
    let anchor = 0;
    let hidden = false;
    function show() {
      hidden = false;
      anchor = position();
      dock?.removeAttribute("data-scroll-hidden");
    }
    function scroll() {
      const y = position();
      // Measure cumulative travel from the last reversal, not per-event deltas.
      if (hidden) {
        anchor = Math.max(anchor, y);
        if (y <= 8 || anchor - y >= 10) show();
      } else {
        anchor = Math.min(anchor, y);
        if (y - anchor < 32 || !dock?.offsetHeight || dock.matches(":has(:focus-visible)")) return;
        hidden = true;
        anchor = y;
        dock.setAttribute("data-scroll-hidden", "");
      }
    }
    function configure() {
      window.removeEventListener("scroll", scroll);
      show();
      if (mobile.matches) window.addEventListener("scroll", scroll, { passive: true });
    }
    configure();
    mobile.addEventListener("change", configure);
    window.addEventListener("pageshow", show);
    dock.addEventListener("focusin", show);
    return () => {
      mobile.removeEventListener("change", configure);
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("pageshow", show);
      dock.removeEventListener("focusin", show);
    };
  }, [path]);
  if (path === "/role-lab" || path === "/worship/preview") return null;
  return (
    <nav ref={dockRef} lang={locale} className="mx-bottom" aria-label={t("mxCommunity")}>
      {(
        [
          ["/", "mxHome", House],
          ["/bulletin", "mxBulletin", BookOpen],
          ["/community", "mxCommunity", Users],
          ["/space", "mxSpace", UserRound],
        ] as const
      ).map(([href, label, Icon]) => (
        <Link
          key={href}
          href={href}
          prefetch={false}
          aria-label={t(label)}
          aria-current={
            path === href || (href !== "/" && path.startsWith(href + "/")) ? "page" : undefined
          }
        >
          <Icon size={20} aria-hidden />
          <span>{t(label)}</span>
        </Link>
      ))}
    </nav>
  );
}

function checkInInterval({ items }: Sessions) {
  return items.some(s => s.kind === "group" && (s.today || s.state === "open")) ? 60_000 : 120_000;
}

export function OpenCheckIns({ actor }: { actor: Actor }) {
  const { t, locale } = useLanguage();
  const { data } = usePrivate<Sessions>(actor, "sessions", {}, checkInInterval);
  const open = data?.items.filter((s) => s.kind === "group" && s.eligible && s.state === "open" && !s.confirmed);
  if (!open?.length) return null;
  return <div className="mx" lang={locale}>
    {open.map((s) => (
      <Link className="mx-confirmed" key={s.session} href={"/community?session=" + s.session}>
        {s.label || t("mxPrayer")} · {t("mxOpenNow")} <ArrowUpRight size={18} aria-hidden />
      </Link>
    ))}
  </div>;
}

const guestShortcuts = [
  ["/prayer", "mxPrayer", "mxPrayerTab", BookOpen],
  ["/bulletin#calendar", "mxCalendar", "bulletinCalendarTab", CalendarDays],
  ["/bulletin#news", "mxNews", "homeNewsShort", Bell],
  ["/links", "mxLinks", "links", Link2],
] as const;

export function GuestCover({ edition }: { edition: ReactNode }) {
  const { t, locale } = useLanguage();
  return (
    <section className="mx mx-cover mx-cover-guest" lang={locale}>
      <header className="mx-guest-intro">
        <p lang="en">NEWAVE · SEATTLE</p>
        <h1 className="mx-guest-title">{t("mxWeekly")}</h1>
        <WaveLine />
      </header>
      {edition}
      <div className="mx-guest-access">
        <div className="mx-guest-sign-in">
          <Login viewer="guest" path="/" />
          <div className="mx-guest-assistance">
            <Link href="/guide" prefetch={false}>
              <Compass size={17} aria-hidden />
              {t("firstVisitGuide")}
            </Link>
            <Link href="/privacy" prefetch={false}>
              <ShieldCheck size={17} aria-hidden />
              {t("privacyLink")}
            </Link>
          </div>
        </div>
        <nav className="mx-guest-shortcuts" aria-label={t("homeResources")}>
          {guestShortcuts.map(([href, label, shortLabel, Icon]) => (
            <Link href={href} key={href} prefetch={false}>
              <Icon size={20} aria-hidden />
              <span className="mx-shortcut-label">{t(label)}</span>
              <span className="mx-shortcut-compact">{t(shortLabel)}</span>
              <ChevronRight size={17} aria-hidden />
            </Link>
          ))}
        </nav>
      </div>
    </section>
  );
}
