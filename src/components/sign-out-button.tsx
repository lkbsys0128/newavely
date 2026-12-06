"use client";

import { createClient } from "@/lib/supabase/browser";
import { useLanguage } from "@/components/language-provider";
import { LogOut } from "lucide-react";

export function SignOutButton({ enabled, compact = false }: { enabled: boolean; compact?: boolean }) {
  const { t, locale } = useLanguage();
  async function signOut() {
    if (!window.confirm(t("signOutConfirm"))) return;
    const supabase = createClient();
    await supabase.auth.signOut();
    window.location.href = "/";
  }

  return (
    <button lang={locale} className={compact ? "nav-tool nav-tool-account" : "sign-out-button"}
      aria-label={t("signOut")} title={compact ? t("signOut") : undefined} data-tooltip={compact ? t("signOut") : undefined}
      disabled={!enabled} onClick={signOut} type="button">
      {compact ? <LogOut size={18} aria-hidden="true" /> : t("signOut")}
    </button>
  );
}
