"use client";

import { useId, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Pencil } from "lucide-react";
import { useLanguage } from "./language-provider";

export function IconAction({ label, children, className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button {...props} type={props.type ?? "button"} className={`secondary-button action-icon ${className}`} aria-label={label} title={label}>{children}</button>;
}

export function ActionOptions({ label, icon, children, disabled = false }: { label: string; icon: ReactNode; children: ReactNode; disabled?: boolean }) {
  const id = useId();
  const panel = useRef<HTMLDialogElement>(null);
  return <div className="action-options">
    <IconAction label={label} disabled={disabled} popoverTarget={id} aria-haspopup="dialog"
      onClick={() => {
        // Browsers without the Popover API still support native modal dialogs.
        if (typeof panel.current?.showPopover !== "function") panel.current?.showModal();
      }}>{icon}</IconAction>
    <dialog ref={panel} id={id} popover="auto" aria-label={label} className="action-options-panel"
      onClick={(event) => {
        const action = (event.target as Element).closest("button, a");
        const dialog = event.currentTarget;
        if (action && !action.matches(":disabled, [aria-disabled='true']")) {
          if (dialog.open) dialog.close();
          else dialog.hidePopover();
        } else if (event.target === dialog && dialog.open) {
          const r = dialog.getBoundingClientRect();
          if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
        }
      }}>
      <strong className="action-options-title">{label}</strong>
      {children}
    </dialog>
  </div>;
}

export function EditOptions({ children, label, disabled }: { children: ReactNode; label?: string; disabled?: boolean }) {
  const { t } = useLanguage();
  return <ActionOptions label={label ?? t("edit")} disabled={disabled} icon={<Pencil size={19} aria-hidden="true" />}>{children}</ActionOptions>;
}
