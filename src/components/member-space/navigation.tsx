"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, BookOpen, House, UserRound, Users } from "lucide-react";
import type { Actor, Sessions, Viewer } from "@/lib/member-space";
import { useLanguage } from "../language-provider";
import { WeeklyEditionLink } from "../weekly-edition";
import { Heading, Login, usePrivate } from "./common";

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

function Opportunities({ actor }: { actor: Actor }) {
  const { t } = useLanguage();
  const { data } = usePrivate<Sessions>(actor, "sessions", {}, 60000);
  return data?.items
    .filter((s) => s.eligible && s.state === "open" && !s.confirmed)
    .map((s) => (
      <Link className="mx-confirmed" key={s.session} href={"/community?session=" + s.session}>
        {s.label || t(s.kind === "worship" ? "mxWorship" : "mxPrayer")} · {t("mxOpenNow")} <ArrowUpRight size={18} aria-hidden />
      </Link>
    ));
}

export function Cover({
  viewer,
  date,
  state,
}: {
  viewer: Viewer;
  date?: string;
  state?: "empty" | "unavailable";
}) {
  const { t, locale } = useLanguage();
  const stamp = date
    ? new Date(date + "T12:00:00Z")
        .toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
        .toUpperCase()
    : "";
  const guest = viewer === "guest";
  return (
    <section className={guest ? "mx mx-cover mx-cover-guest" : "mx mx-cover"} lang={locale}>
      <div>
        <Heading
          eyebrow={"THE WEEKLY WAVE" + (stamp ? " / " + stamp : "")}
          title={t("mxWeekly")}
          subtitle={t("mxWeeklySub")}
          wave={!guest}
        />
        {guest && <Login viewer="guest" path="/" />}
      </div>
      <div>
        <WeeklyEditionLink date={date} state={state} />
        {typeof viewer === "object" && <Opportunities actor={viewer} />}
        <nav className="mx-cover-links" aria-label={t("homeResources")}>
          {(
            [
              ["/prayer", "mxPrayer"],
              ["/community?kind=group", "mxGroup"],
              [typeof viewer === "object" ? "/calendar" : "/bulletin#calendar", "mxCalendar"],
              ["/bulletin#news", "mxNews"],
              ["/links", "mxLinks"],
            ] as const
          ).map(([href, label], i) => (
            <Link className="mx-row" href={href} key={href}>
              {!guest && <small>0{i + 1}</small>}
              <span>{t(label)}</span>
              <ArrowUpRight size={18} aria-hidden />
            </Link>
          ))}
        </nav>
        <footer>
          <p className="mx-meta">
            {t("homeMottoLead")} {t("homeMottoRevival")}
          </p>
          <small>Community Church of Seattle · Newave</small>
          <small>{t("homeMottoMeaning")}</small>
        </footer>
      </div>
    </section>
  );
}
