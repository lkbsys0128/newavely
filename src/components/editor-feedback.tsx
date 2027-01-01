"use client";

import { AlertCircle, Check, Clock3 } from "lucide-react";
import { useLanguage } from "./language-provider";
import styles from "./editor-feedback.module.css";

/** A local operation's actual outcome, never an inferred success. */
export function EditorFeedback({ pending = false, message = "", tone = "info" }: {
  pending?: boolean; message?: string; tone?: "info" | "success" | "error";
}) {
  const { t } = useLanguage();
  const status = pending ? t("uiSaving") : tone !== "error" ? message : "";
  const error = !pending && tone === "error" ? message : "";
  return <div className={styles.feedback}>
    <p role="status" aria-atomic="true" data-tone={!pending && tone === "success" ? "success" : "info"}>
      {status && <>{pending ? <Clock3 size={16} aria-hidden /> : tone === "success" ? <Check size={16} aria-hidden /> : null}<span>{status}</span></>}
    </p>
    {error && <p role="alert" data-tone="error"><AlertCircle size={16} aria-hidden /><span>{error}</span></p>}
  </div>;
}
