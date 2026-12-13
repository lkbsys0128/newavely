"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Newspaper, Link2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { WaveLine } from "./wave-line";
import { useLanguage } from "@/components/language-provider";
import { createClient } from "@/lib/supabase/browser";

export function AuthPanel({ edition }: { edition?: ReactNode }) {
  const { t, locale } = useLanguage();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  async function signInWithGoogle() {
    if (pending) return;
    setPending(true); setFailed(false);
    try {
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) throw error;
    } catch { setFailed(true); setPending(false); }
  }

  return (
    <section className="community-home newave-landing" lang={locale}>
      <header className="newave-landing-hero">
        <div className="newave-landing-copy">
          <div className="newave-christmas-greeting">
            <Image alt="" src="/seasonal/christmas/star.svg" width={32} height={40} className="newave-christmas-star" />
            <p>{t("homeChristmas")}</p>
          </div>
          <p className="newave-landing-kicker">Community Church of Seattle</p>
          <h1>Newave</h1>
          <div className="community-keyphrase">
            <h2 lang="en"><span>{t("homeMottoLead")}</span><span>{t("homeMottoRevival")}</span></h2>
            <p>{t("homeMottoMeaning")}</p>
          </div>
        </div>
        <WaveLine />
      </header>
      <div className="newave-landing-content">
        <section className="newave-landing-account" aria-label={t("homeAccount")}>
          <div className="community-home-signin">
            <button className="google-button" disabled={pending} aria-busy={pending} onClick={signInWithGoogle} type="button">
              <span className="google-dot" aria-hidden="true" />
              {t(pending ? "homeSigningIn" : "homeGoogleSignIn")}
            </button>
            {failed ? <p role="alert">{t("homeSignInError")}</p> : null}
          </div>
          <p>{t("homeRegistrationNote")}</p>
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
