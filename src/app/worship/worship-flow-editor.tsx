"use client";

import {
  closestCenter, DndContext, DragOverlay, KeyboardSensor, MouseSensor, pointerWithin, TouchSensor,
  useDraggable, useDroppable, useSensor, useSensors, type Active, type CollisionDetection, type DragEndEvent,
} from "@dnd-kit/core";
import { arrayMove, rectSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Plus, X } from "lucide-react";
import { useId, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { joinWorshipFlow, splitWorshipFlow, worshipFlowLimit, worshipFlowPresets } from "@/lib/worship-song-flow";
import css from "./worship-flow-editor.module.css";

type Part = { id: string; label: string };
type Tools = "parts" | "text";
const sequenceId = "sequence";

const detectTarget: CollisionDetection = args => {
  if (!args.pointerCoordinates) {
    return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter(item => item.id !== sequenceId) });
  }
  const hits = pointerWithin(args);
  const partHits = hits.filter(item => item.id !== sequenceId);
  return partHits.length ? partHits : hits;
};

function Preset({ label, disabled, add }: { label: string; disabled: boolean; add: () => void }) {
  const { t } = useLanguage();
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: "preset-" + label, data: { label }, disabled });
  return <button ref={setNodeRef} type="button" className={`secondary-button ${css.preset}`}
    disabled={disabled} data-dragging={isDragging || undefined}
    onMouseDown={event => listeners?.onMouseDown?.(event)} onTouchStart={event => listeners?.onTouchStart?.(event)}
    aria-label={`${t("worshipMusicFlowParts")} · ${label}`} onClick={add}>
    <Plus size={14} aria-hidden />{label}
  </button>;
}

function SortablePart({ part, position, disabled, remove }: {
  part: Part; position: number; disabled: boolean; remove: () => void;
}) {
  const { t } = useLanguage();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging, isOver } =
    useSortable({ id: part.id, data: { label: part.label }, disabled });
  const name = `${part.label} (${position + 1})`;
  return <li ref={setNodeRef} className={css.part} data-dragging={isDragging || undefined}
    data-targeted={isOver && !isDragging || undefined}
    style={{ transform: CSS.Transform.toString(transform), transition }}>
    <button type="button" ref={setActivatorNodeRef} className={css.handle} disabled={disabled} {...attributes} {...listeners}
      aria-label={`${t("worshipMusicFlowMove")} · ${name}`}>
      <GripVertical size={15} aria-hidden /><span>{part.label}</span>
    </button>
    <button type="button" className={css.remove} disabled={disabled} onClick={remove}
      aria-label={`${t("worshipMusicFlowRemove")} · ${name}`}>
      <X size={15} aria-hidden />
    </button>
  </li>;
}

function FlowSequence({ parts, disabled, remove }: {
  parts: Part[]; disabled: boolean; remove: (id: string) => void;
}) {
  const { t } = useLanguage();
  const { setNodeRef, isOver, over } = useDroppable({ id: sequenceId, disabled });
  const targeted = isOver || parts.some(part => part.id === over?.id);
  return <div ref={setNodeRef} className={css.sequence} data-targeted={targeted || undefined}>
    {parts.length ? <SortableContext items={parts.map(part => part.id)} strategy={rectSortingStrategy}>
      <ol aria-label={t("worshipMusicFlow")} className={css.parts}>
        {parts.map((part, index) => <SortablePart key={part.id} part={part} position={index}
          disabled={disabled} remove={() => remove(part.id)} />)}
      </ol>
    </SortableContext> : <p className={css.hint}>{t("worshipMusicFlowDrop")}</p>}
  </div>;
}

export function WorshipFlowEditor({ value, onChange, disabled = false }: {
  value: string; onChange: (value: string) => void; disabled?: boolean;
}) {
  const { t } = useLanguage();
  const id = useId();
  const [tools, setTools] = useState<Tools | null>(null);
  const [draft, setDraft] = useState<{ value: string; parts: Part[] }>();
  const [draggedLabel, setDraggedLabel] = useState<string>();
  const [limitReached, setLimitReached] = useState(false);
  // Keep duplicate parts individually draggable and honor updated text after a plan reload.
  const parts = draft?.value === value ? draft.parts
    : splitWorshipFlow(value).map((label, index) => ({ id: `initial-${index}`, label }));
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 160, tolerance: 7 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function commit(next: Part[]) {
    const serialized = joinWorshipFlow(next.map(part => part.label));
    setLimitReached(serialized === null);
    if (serialized === null) return;
    setDraft({ value: serialized, parts: next });
    if (serialized !== value) onChange(serialized);
  }

  function insert(label: string, index = parts.length) {
    const part = { id: crypto.randomUUID(), label };
    commit([...parts.slice(0, index), part, ...parts.slice(index)]);
  }

  function labelFor(active: Active) {
    const label = active.data.current?.label;
    return typeof label === "string" ? label : "";
  }

  function drop({ active, over }: DragEndEvent) {
    setDraggedLabel(undefined);
    if (disabled || !over || over.id === active.id) return;
    const target = over.id === sequenceId ? parts.length : parts.findIndex(part => part.id === over.id);
    if (target < 0) return;
    const source = parts.findIndex(part => part.id === active.id);
    if (source === -1) {
      const label = labelFor(active);
      if (label) insert(label, target);
      return;
    }
    const destination = Math.min(target, parts.length - 1);
    if (source !== destination) commit(arrayMove(parts, source, destination));
  }

  return <section className={css.builder} aria-labelledby={id + "-heading"} data-no-tab-swipe>
    <div className={css.toolbar}>
      <h3 id={id + "-heading"}>{t("worshipMusicFlowBuilder")}</h3>
      <button type="button" className={css.tool} aria-expanded={tools === "parts"} aria-controls={id + "-parts"}
        onClick={() => setTools(tools === "parts" ? null : "parts")}>
        <Plus size={15} aria-hidden />{t("worshipMusicFlowParts")}
      </button>
      <button type="button" className={css.tool} aria-expanded={tools === "text"} aria-controls={id + "-text"}
        onClick={() => setTools(tools === "text" ? null : "text")}>{t("worshipMusicFlowDirect")}</button>
    </div>
    <DndContext id={id} sensors={sensors} collisionDetection={detectTarget}
      onDragStart={({ active }) => setDraggedLabel(labelFor(active))}
      onDragEnd={drop} onDragCancel={() => setDraggedLabel(undefined)}
      accessibility={{
        screenReaderInstructions: { draggable: t("worshipMusicFlowKeyboard") },
        announcements: {
          onDragStart: ({ active }) => `${t("worshipMusicFlowPicked")} · ${labelFor(active)}`,
          onDragOver: ({ over }) => {
            const index = parts.findIndex(part => part.id === over?.id);
            return index >= 0 ? `${t("worshipMusicFlowPosition")} ${index + 1}` : undefined;
          },
          onDragEnd: ({ active, over }) => `${t(over ? "worshipMusicFlowDropped" : "worshipMusicFlowCancelled")} · ${labelFor(active)}`,
          onDragCancel: () => t("worshipMusicFlowCancelled"),
        },
      }}>
      <FlowSequence parts={parts} disabled={disabled} remove={partId => commit(parts.filter(part => part.id !== partId))} />
      <div id={id + "-parts"} hidden={tools !== "parts"}>
        {tools === "parts" && <>
          <p className={css.paletteHint}>{t("worshipMusicFlowInstructions")}</p>
          <div className={css.palette} role="group" aria-label={t("worshipMusicFlowParts")}>
            {worshipFlowPresets.map(label => <Preset key={label} label={label} disabled={disabled} add={() => insert(label)} />)}
          </div>
        </>}
      </div>
      <DragOverlay dropAnimation={null}>
        {draggedLabel && <div className={css.overlay} aria-hidden="true">{draggedLabel}</div>}
      </DragOverlay>
    </DndContext>
    <div id={id + "-text"} hidden={tools !== "text"}>
      {tools === "text" && <label>{t("worshipMusicFlow")}
        <textarea rows={2} maxLength={worshipFlowLimit} value={value} placeholder={t("worshipMusicFlowExample")}
          onChange={event => {
            setLimitReached(false);
            setDraft(undefined);
            onChange(event.target.value);
          }} />
      </label>}
    </div>
    {limitReached && <p className={css.hint} role="alert">{t("worshipMusicFlowMax")}</p>}
  </section>;
}
