"use client";

import { createClient } from "@/lib/supabase/browser";
import { useLanguage } from "@/components/language-provider";

export function SignOutButton({ enabled }: { enabled: boolean }) {
  const { t, locale } = useLanguage();
  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    window.location.href = "/";
  }

  return (
    <button lang={locale} className="sign-out-button" disabled={!enabled} onClick={signOut} type="button">
      {t("signOut")}
    </button>
  );
}
