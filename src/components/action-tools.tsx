"use client";

import { useId, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Pencil } from "lucide-react";
import { useLanguage } from "./language-provider";

export function IconAction({ label, children, className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button {...props} type={props.type ?? "button"} className={`secondary-button action-icon ${className}`} aria-label={label} title={label}>{children}</button>;
}

export function ActionOptions({ label, icon, children, disabled = false }: { label: string; icon: ReactNode; children: ReactNode; disabled?: boolean }) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  return <div className="action-options">
    <IconAction label={label} disabled={disabled} popoverTarget={id} aria-haspopup="dialog">{icon}</IconAction>
    <div ref={panel} id={id} popover="auto" role="dialog" aria-label={label} className="action-options-panel"
      onClick={(event) => {
        const action = (event.target as Element).closest("button, a");
        if (action && !action.matches(":disabled, [aria-disabled='true']") && panel.current?.hidePopover) panel.current.hidePopover();
      }}>
      <strong className="action-options-title">{label}</strong>
      {children}
    </div>
  </div>;
}

export function EditOptions({ children, label, disabled }: { children: ReactNode; label?: string; disabled?: boolean }) {
  const { t } = useLanguage();
  return <ActionOptions label={label ?? t("edit")} disabled={disabled} icon={<Pencil size={19} aria-hidden="true" />}>{children}</ActionOptions>;
}
