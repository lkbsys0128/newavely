"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Bell, BookOpen, CalendarDays, ChevronRight, House, Link2, UserRound, Users } from "lucide-react";
import type { Actor, Sessions } from "@/lib/member-space";
import { useLanguage } from "../language-provider";
import { WeeklyEditionLink } from "../weekly-edition";
import { WaveLine } from "../wave-line";
import { Login, usePrivate } from "./common";

export function BottomNav() {
  const path = usePathname();
  const { t, locale } = useLanguage();
  if (
    !["/", "/prayer", "/bulletin", "/community", "/design-preview", "/links"].includes(path) &&
    !path.startsWith("/space")
  )
    return null;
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
          aria-label={t(label)}
          aria-current={
            path === href || (href === "/space" && path.startsWith("/space/")) ? "page" : undefined
          }
        >
          <Icon size={21} aria-hidden />
        </Link>
      ))}
    </nav>
  );
}

export function OpenCheckIns({ actor }: { actor: Actor }) {
  const { t, locale } = useLanguage();
  const { data } = usePrivate<Sessions>(actor, "sessions", {}, 60000);
  const open = data?.items.filter((s) => s.eligible && s.state === "open" && !s.confirmed);
  if (!open?.length) return null;
  return <div className="mx" lang={locale}>
    {open.map((s) => (
      <Link className="mx-confirmed" key={s.session} href={"/community?session=" + s.session}>
        {s.label || t(s.kind === "worship" ? "mxWorship" : "mxPrayer")} · {t("mxOpenNow")} <ArrowUpRight size={18} aria-hidden />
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

export function GuestCover({ date, state }: { date?: string; state?: "empty" | "unavailable" }) {
  const { t, locale } = useLanguage();
  return (
    <section className="mx mx-cover mx-cover-guest" lang={locale}>
      <header className="mx-guest-intro">
        <p lang="en">NEWAVE · SEATTLE</p>
        <h1 className="mx-guest-title">{t("mxWeekly")}</h1>
        <WaveLine />
        <Login viewer="guest" path="/" />
      </header>
      <div>
        <WeeklyEditionLink date={date} state={state} />
        <nav className="mx-guest-shortcuts" aria-label={t("homeResources")}>
          {guestShortcuts.map(([href, label, Icon]) => (
            <Link href={href} key={href}>
                <Icon size={20} aria-hidden />
              {t(label)}
                <ChevronRight size={16} aria-hidden />
            </Link>
          ))}
        </nav>
      </div>
    </section>
  );
}
