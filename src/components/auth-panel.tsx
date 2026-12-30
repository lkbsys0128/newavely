"use client";

import { TitleHelp } from "./page-help-button";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Newspaper, Link2 } from "lucide-react";
import type { ReactNode } from "react";
import { GoogleSignIn } from "./google-sign-in";
import { WaveLine } from "./wave-line";
import { useLanguage } from "@/components/language-provider";

export function AuthPanel({ edition }: { edition?: ReactNode }) {
  const { t, locale } = useLanguage();
  return (
    <section className="community-home newave-landing" lang={locale}>
      <header className="newave-landing-hero">
        <div className="newave-landing-copy">
          <div className="newave-christmas-greeting">
            <Image alt="" src="/seasonal/christmas/star.svg" width={32} height={40} className="newave-christmas-star" />
            <p>{t("homeChristmas")}</p>
          </div>
          <p className="newave-landing-kicker">Community Church of Seattle</p>
          <h1>Newave<TitleHelp /></h1>
          <div className="community-keyphrase">
            <h2 lang="en"><span>{t("homeMottoLead")}</span><span>{t("homeMottoRevival")}</span></h2>
            <p>{t("homeMottoMeaning")}</p>
          </div>
        </div>
        <WaveLine />
      </header>
      <div className="newave-landing-content">
        <section className="newave-landing-account" id="sign-in" aria-label={t("homeAccount")}>
          <GoogleSignIn />
        </section>
        {edition}
        <nav className="community-home-links" aria-label={t("homeResources")}>
          {!edition && <Link href="/bulletin"><Newspaper size={24} aria-hidden="true" /><span><strong>{t("homeBulletin")}</strong><small>{t("homeBulletinDetail")}</small></span><ArrowUpRight size={20} aria-hidden="true" /></Link>}
          <Link href="/links"><Link2 size={24} aria-hidden="true" /><span><strong>{t("homeLinks")}</strong><small>{t("homeLinksDetail")}</small></span><ArrowUpRight size={20} aria-hidden="true" /></Link>
        </nav>
      </div>
    </section>
  );
}
