"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { SignOutDialog } from "@/components/sign-out-button";

export function ConfirmPreview({ initial }: { initial: "idle" | "pending" | "failed" | "done" }) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState(initial);

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  return <>
    <h1>{t("signOut")}</h1>
    <button className="secondary-button" type="button" onClick={() => {
      setStatus(initial);
      dialog.current?.showModal();
    }}>{t("signOut")}</button>
    <SignOutDialog dialog={dialog} status={status} preventDismiss={() => status === "pending"}
      onConfirm={() => setStatus("done")} onReload={() => { setStatus("idle"); }} />
  </>;
}
