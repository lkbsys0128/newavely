"use client";

import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, ChevronUp, GripVertical } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { AnnouncementRow } from "@/lib/announcements";
import ui from "./announcement-ui.module.css";
import css from "./weekly-review.module.css";

function OrderRow({ id, label, first, last, disabled, move }: {
  id: number; label: string; first: boolean; last: boolean; disabled: boolean; move: (delta: number) => void;
}) {
  const { t } = useLanguage();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled });
  return <li ref={setNodeRef} className={css.orderRow} data-dragging={isDragging || undefined}
    style={{ transform: CSS.Translate.toString(transform), transition }}>
    <button type="button" className={`${ui.iconAction} ${css.grip}`} ref={setActivatorNodeRef}
      {...attributes} {...listeners} disabled={disabled} aria-label={t("cueMoveItem").replace("{item}", label)}>
      <GripVertical size={20} aria-hidden />
    </button>
    <span>{label}</span>
    <button type="button" className={ui.iconAction} disabled={disabled || first}
      aria-label={`${t("adsMoveUp")} · ${label}`} onClick={() => move(-1)}><ChevronUp size={18} aria-hidden /></button>
    <button type="button" className={ui.iconAction} disabled={disabled || last}
      aria-label={`${t("adsMoveDown")} · ${label}`} onClick={() => move(1)}><ChevronDown size={18} aria-hidden /></button>
  </li>;
}

export function AnnouncementOrder({ rows, order, disabled, onChange }: {
  rows: AnnouncementRow[]; order: number[]; disabled: boolean; onChange: (next: number[]) => void;
}) {
  const { t } = useLanguage();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const name = (id: number) => `${order.indexOf(id) + 1}. ${rows[id].title}`;
  function move(from: number, to: number) {
    if (disabled || from === to || from < 0 || to < 0 || to >= order.length) return;
    onChange(arrayMove(order, from, to));
  }
  return <DndContext id="ads-order" collisionDetection={closestCenter} sensors={sensors}
    modifiers={[({ transform }) => ({ ...transform, x: 0 })]}
    accessibility={{
      screenReaderInstructions: { draggable: t("cueOrderKeyboard") },
      announcements: {
        onDragStart: ({ active }) => t("cueDragPicked").replace("{item}", name(Number(active.id))),
        onDragOver: ({ over }) => over ? t("cueDragOver").replace("{item}", name(Number(over.id))) : undefined,
        onDragEnd: ({ active }) => t("cueDragDropped").replace("{item}", rows[Number(active.id)].title),
        onDragCancel: () => t("cueDragCancelled"),
      },
    }}
    onDragEnd={({ active, over }) => {
      if (over) move(order.indexOf(Number(active.id)), order.indexOf(Number(over.id)));
    }}>
    <SortableContext items={order} strategy={verticalListSortingStrategy}>
      <ol className={ui.list} aria-labelledby="ads-dialog-title">
        {order.map((id, i) => <OrderRow key={id} id={id} label={name(id)}
          first={i === 0} last={i === order.length - 1} disabled={disabled} move={delta => move(i, i + delta)} />)}
      </ol>
    </SortableContext>
  </DndContext>;
}
