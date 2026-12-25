"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Bell, BookOpen, CalendarDays, ChevronRight, House, Link2, UserRound, Users } from "lucide-react";
import type { ReactNode } from "react";
import type { Actor, Sessions } from "@/lib/member-space";
import { useLanguage } from "../language-provider";
import { WaveLine } from "../wave-line";
import { Login, usePrivate } from "./common";

export function BottomNav() {
  const path = usePathname();
  const { t, locale } = useLanguage();
  if (path === "/role-lab" || path === "/worship/preview") return null;
  return (
    <nav lang={locale} className="mx-bottom" aria-label={t("mxCommunity")}>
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
          <Icon size={21} aria-hidden />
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
  ["/prayer", "mxPrayer", BookOpen],
  ["/bulletin#calendar", "mxCalendar", CalendarDays],
  ["/bulletin#news", "mxNews", Bell],
  ["/links", "mxLinks", Link2],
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
          <Link href="/guide" prefetch={false} className="mx-guest-guide">{t("firstVisitGuide")}</Link>
        </div>
        <nav className="mx-guest-shortcuts" aria-label={t("homeResources")}>
          {guestShortcuts.map(([href, label, Icon]) => (
            <Link href={href} key={href} prefetch={false}>
              <Icon size={20} aria-hidden />
              <span>{t(label)}</span>
              <ChevronRight size={17} aria-hidden />
            </Link>
          ))}
        </nav>
      </div>
    </section>
  );
}
