"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Newspaper, Link2 } from "lucide-react";
import { useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { createClient } from "@/lib/supabase/browser";

export function AuthPanel() {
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
    <section className="community-home community-welcome" lang={locale}>
      <header className="community-home-heading">
        <Image alt="" className="seasonal-logo community-home-logo" height={72} priority src="/newave-icon.png" width={56} />
        <div>
          <p className="eyebrow">Community Church of Seattle</p>
          <h1>Newavely</h1>
          <p className="community-home-subtitle">{t("homeWelcome")}</p>
        </div>
      </header>
      <div className="community-keyphrase">
        <h2 lang="en"><span>{t("homeMottoLead")}</span><span>{t("homeMottoRevival")}</span></h2>
        <p>{t("homeMottoMeaning")}</p>
      </div>
      <nav className="community-home-links" aria-label={t("homeResources")}>
        <Link href="/bulletin"><Newspaper size={24} aria-hidden="true" /><span><strong>{t("homeBulletin")}</strong><small>{t("homeBulletinDetail")}</small></span><ArrowUpRight size={20} aria-hidden="true" /></Link>
        <Link href="/links"><Link2 size={24} aria-hidden="true" /><span><strong>{t("homeLinks")}</strong><small>{t("homeLinksDetail")}</small></span><ArrowUpRight size={20} aria-hidden="true" /></Link>
      </nav>
      <section className="community-home-account" aria-labelledby="home-account-title">
        <div><h2 id="home-account-title">{t("homeAccount")}</h2><p>{t("homeAccountDetail")}</p></div>
        <div className="community-home-signin">
          <button className="google-button" disabled={pending} aria-busy={pending} onClick={signInWithGoogle} type="button">
            <span className="google-dot" aria-hidden="true" />
            {t(pending ? "homeSigningIn" : "homeGoogleSignIn")}
          </button>
          {failed ? <p role="alert">{t("homeSignInError")}</p> : null}
          <p className="meta">{t("homeRegistrationNote")}</p>
        </div>
      </section>
    </section>
  );
}
