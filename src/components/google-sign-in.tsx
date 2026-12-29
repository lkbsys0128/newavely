"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { spaceReturnPath } from "@/lib/member-space";
import { notifyAuthChange } from "@/lib/auth-tab-sync";
import { browserGeneration } from "@/lib/auth-generation";
import { createClient } from "@/lib/supabase/browser";
import { isGoogleWebClientId, renderGoogleIdentityButton } from "@/lib/google-identity";

const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const googleIdentityEnabled = isGoogleWebClientId(googleClientId);

export function GoogleSignIn({ returnTo = "/" }: { returnTo?: string }) {
  const { t, locale } = useLanguage();
  const noteId = useId();
  const [pending, setPending] = useState(false);
  const [slow, setSlow] = useState(false);
  const [failed, setFailed] = useState(false);
  const identitySlot = useRef<HTMLDivElement>(null);
  const signingIn = useRef(false);

  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setSlow(true), 10_000);
    return () => window.clearTimeout(timer);
  }, [pending]);

  useEffect(() => {
    const container = identitySlot.current;
    if (!googleIdentityEnabled || !container) return;
    const controller = new AbortController();
    const generation = browserGeneration();
    const unavailable = () => { if (!controller.signal.aborted) setFailed(true); };
    async function exchange(token: string, nonce: string) {
      if (controller.signal.aborted || signingIn.current) return;
      if (generation !== browserGeneration()) {
        window.location.reload();
        return;
      }
      const startedAt = window.location.href;
      const dialog = container?.closest("dialog");
      signingIn.current = true;
      setPending(true);
      setSlow(false);
      setFailed(false);
      try {
        const { data, error } = await createClient().auth.signInWithIdToken({
          provider: "google", token, nonce,
        });
        if (error || !data.session) throw new Error("google_identity_exchange_failed");
        if (generation !== browserGeneration()) {
          window.location.reload();
          return;
        }
        // createBrowserClient writes the existing Supabase SSR cookies. A full
        // navigation makes the current server-side account gate read them.
        const secure = window.location.protocol === "https:" ? "; Secure" : "";
        document.cookie = `newavely-return=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
        notifyAuthChange("SIGNED_IN");
        // A late credential can still establish a session after Back or Close.
        // Reconcile the current page, never restore an abandoned destination.
        if (controller.signal.aborted || startedAt !== window.location.href || dialog?.open === false) {
          window.location.reload();
          return;
        }
        const destination = spaceReturnPath(returnTo);
        const { pathname, search, hash } = window.location;
        // A fragment navigation (even to the same #notes) keeps the guest layout.
        // Reload both the note and the shared menu with the new session cookies.
        if (destination.includes("#") && destination.split("#")[0] === pathname + search) {
          if (destination !== pathname + search + hash) {
            window.history.replaceState(window.history.state, "", destination);
          }
          window.location.reload();
        } else {
          window.location.replace(destination);
        }
      } catch {
        signingIn.current = false;
        if (!controller.signal.aborted) {
          setFailed(true);
          setPending(false);
        }
      }
    }
    void renderGoogleIdentityButton({
      clientId: googleClientId, container, locale, signal: controller.signal,
      onCredential: (token, nonce) => { void exchange(token, nonce); },
      onUnavailable: unavailable,
    }).catch(unavailable);
    return () => controller.abort();
  }, [locale, returnTo]);

  async function signInWithGoogleRedirect() {
    if (signingIn.current || pending) return;
    signingIn.current = true;
    setPending(true);
    setSlow(false);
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
      signingIn.current = false;
      setFailed(true);
      setPending(false);
    }
  }

  return <div className="google-sign-in" lang={locale}>
    {googleIdentityEnabled ? <>
      <div ref={identitySlot} className="google-identity-slot" hidden={pending || failed} />
      {pending && !slow && <p className="google-sign-in-note" role="status">{t("homeSigningIn")}</p>}
    </> : <button className="google-button" type="button" disabled={pending} aria-busy={pending}
      aria-describedby={noteId} onClick={signInWithGoogleRedirect}>
      {t(pending ? "homeSigningIn" : "homeGoogleSignIn")}
    </button>}
    <p className="google-sign-in-note" id={noteId}>{t("homeRegistrationNote")}</p>
    {pending && slow && <p className="google-sign-in-note" role="status">{t("homeSignInSlow")}</p>}
    {failed && <p className="google-sign-in-error" role="alert">{t("homeSignInError")}</p>}
    {((pending && slow) || (googleIdentityEnabled && failed)) && <button className="google-sign-in-retry" type="button" onClick={() => window.location.reload()}>
      {t("homeSignInRetry")}
    </button>}
  </div>;
}
