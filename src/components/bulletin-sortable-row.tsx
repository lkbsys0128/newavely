"use client";
import { useLanguage } from "@/components/language-provider";

import type { ReactNode } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Pencil } from "lucide-react";

export function BulletinSortableRow({ id, index, title, person, open, disabled, onToggle, children }: {
  id: string; index: number; title: string; person: string; open: boolean;
  disabled: boolean; onToggle: () => void; children: ReactNode;
}) {
  const { t } = useLanguage();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled });
  return <details ref={setNodeRef} className={`web-bulletin-edit-row${isDragging ? " is-dragging" : ""}`} open={open}
    style={{ transform: CSS.Transform.toString(transform), transition }}>
    <summary onClick={event => { event.preventDefault(); if (!disabled) onToggle(); }}>
      <button ref={setActivatorNodeRef} {...attributes} {...listeners} type="button" disabled={disabled}
        className="prayer-icon-button prayer-drag-handle" title={t("uiReorder")} aria-label={t("uiReorderItem").replace("{number}", () => String(index + 1)).replace("{title}", () => String(title || t("uiNewItem")))}
        onClick={event => { event.preventDefault(); event.stopPropagation(); }}><GripVertical size={20} /></button>
      <span className="web-bulletin-row-number">{String(index + 1).padStart(2, "0")}</span>
      <span className="web-bulletin-row-summary"><strong>{title || t("uiNewItem")}</strong>{person ? <small>{person}</small> : null}</span>
      <Pencil size={16} aria-hidden="true" />
    </summary>
    {children}
  </details>;
}
