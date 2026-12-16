"use client";

import { useId, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { spaceReturnPath } from "@/lib/member-space";
import { createClient } from "@/lib/supabase/browser";

export function GoogleSignIn({ returnTo = "/" }: { returnTo?: string }) {
  const { t, locale } = useLanguage();
  const noteId = useId();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signInWithGoogle() {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      const destination = encodeURIComponent(spaceReturnPath(returnTo));
      const secure = window.location.protocol === "https:" ? "; Secure" : "";
      document.cookie = `newavely-return=${destination}; Path=/; Max-Age=600; SameSite=Lax${secure}`;
      const { error } = await createClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
      if (error) throw error;
    } catch {
      setFailed(true);
      setPending(false);
    }
  }

  return <div className="google-sign-in" lang={locale}>
    <button className="google-button" type="button" disabled={pending} aria-busy={pending}
      aria-describedby={noteId} onClick={signInWithGoogle}>
      {t(pending ? "homeSigningIn" : "homeGoogleSignIn")}
    </button>
    <p className="google-sign-in-note" id={noteId}>{t("homeRegistrationNote")}</p>
    {failed && <p className="google-sign-in-error" role="alert">{t("homeSignInError")}</p>}
  </div>;
}
