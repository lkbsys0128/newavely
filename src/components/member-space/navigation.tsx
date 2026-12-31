"use client";
import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { SeasonalGreeting } from "@/components/seasonal-greeting";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Bell, BookOpen, CalendarDays, ChevronDown, ChevronRight, Compass, House, Link2, ShieldCheck, UserRound, Users } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { confirmHomeInstall, watchInstallGuide } from "@/lib/pwa-install";
import { useScrollVisibility } from "../use-scroll-visibility";
import type { Actor, Sessions } from "@/lib/member-space";
import { useLanguage } from "../language-provider";
import { WaveLine } from "../wave-line";
import { Login, usePrivate } from "./common";

export function BottomNav() {
  const path = usePathname();
  const { t, locale } = useLanguage();
  const dockRef = useRef<HTMLElement>(null);
  useScrollVisibility(dockRef, path, "(max-width: 760px) and (min-height: 501px)");
  if (path === "/role-lab" || path === "/worship/preview") return null;
  return (
    <div className="mx-dock-space">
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
    </div>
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

export function HomeScreenInstallGuide() {
  const { t, locale } = useLanguage();
  const [visible, setVisible] = useState(false);
  useEffect(() => watchInstallGuide(setVisible), []);
  if (!visible) return null;
  return (
    <details className="home-screen-install-guide" lang={locale}>
      <summary>
        <Image src="/pwa/newavely-v2-192.png" alt={t("pwaIconAlt")} width={48} height={48} unoptimized />
        <span className="home-screen-install-copy">
          <strong>{t("pwaInstallTitle")}</strong>
          <small>{t("pwaInstallSubtitle")}</small>
        </span>
        <ChevronDown size={20} aria-hidden="true" />
      </summary>
      <div className="home-screen-install-steps">
        <div>
          <strong>iPhone · Safari</strong>
          <ol>
            <li>{t("pwaIosShare")}</li>
            <li>{t("pwaIosAdd")}</li>
          </ol>
        </div>
        <div>
          <strong>Android · Chrome</strong>
          <ol>
            <li>{t("pwaAndroidMenu")}</li>
            <li>{t("pwaAndroidAdd")}</li>
          </ol>
        </div>
        <p>{t("pwaBrowserNote")}</p>
        <button type="button" onClick={confirmHomeInstall}>{t("pwaAlreadyInstalled")}</button>
      </div>
    </details>
  );
}

export function GuestCover({ edition }: { edition: ReactNode }) {
  const { t, locale } = useLanguage();
  return (
    <section className="mx mx-cover mx-cover-guest" lang={locale}>
      <SeasonalGreeting />
      <header className="mx-guest-intro">
        <p lang="en">NEWAVE · SEATTLE</p>
        <h1 className="mx-guest-title">{t("mxWeekly")}<TitleHelp /></h1>
        <WaveLine />
      </header>
      {edition}
      <HomeScreenInstallGuide />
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
