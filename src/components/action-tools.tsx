"use client";

import { useId, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";

export function IconAction({ label, children, className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button {...props} type={props.type ?? "button"} className={`secondary-button action-icon ${className}`} aria-label={label} title={label}>{children}</button>;
}

export function ActionOptions({ label, icon, children }: { label: string; icon: ReactNode; children: ReactNode }) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  return <div className="action-options">
    <IconAction label={label} popoverTarget={id} aria-haspopup="dialog">{icon}</IconAction>
    <div ref={panel} id={id} popover="auto" role="dialog" aria-label={label} className="action-options-panel"
      onClick={(event) => { if ((event.target as Element).closest("button, a")) panel.current?.hidePopover(); }}>
      <strong className="action-options-title">{label}</strong>
      {children}
    </div>
  </div>;
}
