"use client";

import { useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Pencil } from "lucide-react";
import { EditOptions } from "./action-tools";
import { useLanguage } from "./language-provider";

/** Keeps existing forms and server actions intact while sharing the edit entry point. */
export function EditableForm({ children, canEdit = true, initiallyEditing = false, busy = false, menuActions, onSubmit, className = "", ...props }: ComponentProps<"form"> & {
  canEdit?: boolean; initiallyEditing?: boolean; busy?: boolean; menuActions?: ReactNode;
}) {
  const { t, locale } = useLanguage();
  const [editing, setEditing] = useState(initiallyEditing);
  const fields = useRef<HTMLFieldSetElement>(null);
  return <form {...props} className={`${className} editable-form`} data-editing={canEdit && editing} onSubmit={event => {
    if (!canEdit || !editing || busy) { event.preventDefault(); return; }
    onSubmit?.(event);
  }}>
    {canEdit ? <div className="editable-form-tools" lang={locale}>
      <EditOptions disabled={busy}>
        <button type="button" onClick={() => {
          setEditing(true);
          requestAnimationFrame(() => fields.current?.querySelector<HTMLElement>("input:not([type=hidden]):not(:disabled), select:not(:disabled), textarea:not(:disabled)")?.focus());
        }}><Pencil size={17} aria-hidden="true" />{t("editContent")}</button>
        {menuActions}
      </EditOptions>
    </div> : null}
    <fieldset ref={fields} className="editable-form-fields" disabled={!canEdit || !editing || busy}>{children}</fieldset>
  </form>;
}
