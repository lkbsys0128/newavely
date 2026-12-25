"use client";

import type { ButtonHTMLAttributes } from "react";
import { X } from "lucide-react";
import { useLanguage } from "./language-provider";

export function EditorCloseButton(props: Pick<ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "disabled">) {
  const { t } = useLanguage();
  return <button {...props} type="button" className="editor-close-button" aria-label={t("close")} title={t("close")}><X size={20} aria-hidden="true" /></button>;
}
