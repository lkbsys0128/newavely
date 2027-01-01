"use client";

import { newUuid } from "@/lib/browser-compat";
import {
  DndContext, DragOverlay, KeyboardSensor, MouseSensor, pointerWithin, TouchSensor,
  useDraggable, useDroppable, useSensor, useSensors, type Active, type CollisionDetection, type DragEndEvent,
  type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { arrayMove, rectSortingStrategy, SortableContext, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronRight, GripVertical, Plus } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import {
  expandWorshipFlow, worshipMeasures, worshipPartTone, joinWorshipFlow, splitWorshipFlow, withWorshipFlowNumber, worshipFlowLimit, worshipFlowPresets,
  worshipPartLyricsLimit, type WorshipPartLyrics,
} from "@/lib/worship-song-flow";
import { WorshipPartEditor } from "./worship-part-editor";
import sequence from "./worship-sequence.module.css";
import css from "./worship-flow-editor.module.css";

type Part = { id: string; label: string };
type Tools = "parts" | "text";
type PartControl = { partId?: string; panelId: string; toggle: (partId: string, button: HTMLButtonElement) => void };
const emptyLyrics: readonly WorshipPartLyrics[] = [];
const sequenceId = "sequence";

const detectPointerTarget: CollisionDetection = args => {
  const hits = pointerWithin(args);
  const partHits = hits.filter(item => item.id !== sequenceId);
  return partHits.length ? partHits : hits;
};

function Preset({ label, disabled, add }: { label: string; disabled: boolean; add: () => void }) {
  const { t } = useLanguage();
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: "preset-" + label, data: { label }, disabled });
  return <button ref={setNodeRef} type="button" className={`secondary-button ${css.preset} ${sequence.tone}`} data-tone={worshipPartTone(label)}
    disabled={disabled} data-dragging={isDragging || undefined}
    onMouseDown={event => listeners?.onMouseDown?.(event)} onTouchStart={event => listeners?.onTouchStart?.(event)}
    aria-label={`${t("worshipMusicFlowParts")} · ${label}`} onClick={add}>
    <Plus size={14} aria-hidden />{label}
  </button>;
}

function SortablePart({ part, position, last, disabled, partControl }: {
  part: Part; position: number; last: boolean; disabled: boolean; partControl: PartControl;
}) {
  const { t, locale } = useLanguage();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging, isOver } =
    useSortable({ id: part.id, data: { label: part.label }, disabled });
  const name = `${part.label} (${position + 1})`;
  const measure = worshipMeasures(part.label);
  const editing = partControl.partId === part.id;
  return <li ref={setNodeRef} className={css.part} data-dragging={isDragging || undefined}
    data-targeted={isOver && !isDragging || undefined}
    data-editing={editing || undefined}
    style={{ transform: CSS.Transform.toString(transform), transition }}>
    <div className={`${css.partToken} ${sequence.tone}`} data-tone={worshipPartTone(part.label)}>
      <button type="button" ref={setActivatorNodeRef} className={css.handle} disabled={disabled} {...attributes} {...listeners}
        aria-label={`${t("worshipMusicFlowMove")} · ${name}`}>
        <GripVertical size={15} aria-hidden />
      </button>
      <button type="button" className={css.partLabel} disabled={disabled}
        aria-label={`${t("worshipMusicFlowPartEdit")} · ${name}`}
        aria-expanded={editing} aria-controls={editing ? partControl.panelId : undefined}
        onClick={event => partControl.toggle(part.id, event.currentTarget)}>
        {measure?.bars ? measure.name + " · " + measure.bars + (locale === "ko" ? "" : " ") + t("musicDocUnit") : part.label}
      </button>
    </div>
    {!last && <ChevronRight size={12} className={css.connector} aria-hidden />}
  </li>;
}

function FlowSequence({ parts, disabled, partControl }: {
  parts: Part[]; disabled: boolean; partControl: PartControl;
}) {
  const { t } = useLanguage();
  const { setNodeRef, isOver, over } = useDroppable({ id: sequenceId, disabled });
  const targeted = isOver || parts.some(part => part.id === over?.id);
  return <div ref={setNodeRef} className={css.sequence} data-targeted={targeted || undefined}>
    {parts.length ? <SortableContext items={parts.map(part => part.id)} strategy={rectSortingStrategy}>
      <ol aria-label={t("worshipMusicFlow")} className={css.parts}>
        {parts.map((part, index) => <SortablePart key={part.id} part={part} position={index}
          last={index === parts.length - 1} disabled={disabled} partControl={partControl} />)}
      </ol>
    </SortableContext> : <p className={css.hint}>{t("worshipMusicFlowDrop")}</p>}
  </div>;
}

export function WorshipFlowEditor({
  value, lyrics = emptyLyrics, editingPartId, onPartChange, onChange, onLyricsChange, disabled = false,
}: {
  value: string;
  lyrics?: readonly WorshipPartLyrics[];
  editingPartId?: string;
  onPartChange: (partId?: string) => void;
  onChange: (value: string) => void;
  onLyricsChange: (lyrics: WorshipPartLyrics[] | undefined) => void;
  disabled?: boolean;
}) {
  const { t } = useLanguage();
  const id = useId();
  const [tools, setTools] = useState<Tools | null>(null);
  const [draft, setDraft] = useState<{ value: string; parts: Part[] }>();
  const [draggedLabel, setDraggedLabel] = useState<string>();
  const [limitReached, setLimitReached] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const partButton = useRef<HTMLButtonElement | null>(null);
  const keyboardTarget = useRef<string>(undefined);
  // Keep duplicate parts individually draggable and honor updated text after a plan reload.
  const parts = draft?.value === value ? draft.parts
    : splitWorshipFlow(value).map((label, index) => ({ id: `initial-${index}`, label }));
  const editingPart = parts.find(part => part.id === editingPartId);
  const editingLyrics = lyrics.find(entry => entry.label === editingPart?.label);
  const partPanelId = id + "-part";
  // Keyboard movement follows the play order even when the sequence wraps.
  const partKeyboardCoordinates: KeyboardCoordinateGetter = (event, { active, currentCoordinates, context }) => {
    const previous = event.code === "ArrowLeft" || event.code === "ArrowUp";
    if (!previous && event.code !== "ArrowRight" && event.code !== "ArrowDown") return;
    event.preventDefault();
    const index = parts.findIndex(part => part.id === (keyboardTarget.current ?? active));
    const next = index < 0 ? undefined : parts[index + (previous ? -1 : 1)];
    const targetRect = next && context.droppableRects.get(next.id);
    if (!next || !targetRect || !context.collisionRect) return;
    keyboardTarget.current = next.id;
    return {
      x: currentCoordinates.x + targetRect.left - context.collisionRect.left,
      y: currentCoordinates.y + targetRect.top - context.collisionRect.top,
    };
  };
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 160, tolerance: 7 } }),
    useSensor(KeyboardSensor, { coordinateGetter: partKeyboardCoordinates }),
  );

  function commit(next: Part[]) {
    const serialized = joinWorshipFlow(next.map(part => part.label));
    setLimitReached(serialized === null);
    if (serialized === null) return;
    setDraft({ value: serialized, parts: next });
    if (serialized !== value) onChange(serialized);
  }

  function insert(label: string, index = parts.length) {
    const part = { id: newUuid(), label };
    commit([...parts.slice(0, index), part, ...parts.slice(index)]);
  }

  function closePart() {
    onPartChange();
    partButton.current?.focus();
  }

  function removePart(partId: string) {
    commit(parts.filter(part => part.id !== partId));
    onPartChange();
    addButton.current?.focus();
  }

  function changeNumber(part: Part, number: string) {
    const measure = worshipMeasures(part.label);
    if (measure && number && !/^[1-9]\d{0,2}$/.test(number)) return;
    const label = measure ? measure.name + (number ? " (" + number + ")" : "") : withWorshipFlowNumber(part.label, number);
    if (label === null || label === part.label) return;
    commit(parts.map(item => item.id === part.id ? { ...item, label } : item));
  }

  function changeLyrics(label: string, text: string) {
    const index = lyrics.findIndex(entry => entry.label === label);
    if (index < 0 && (!text || lyrics.length >= worshipPartLyricsLimit)) return;
    const next = [...lyrics];
    if (index < 0) next.push({ label, text });
    else if (text) next[index] = { label, text };
    else next.splice(index, 1);
    onLyricsChange(next.length ? next : undefined);
  }

  function labelFor(active: Active) {
    const label = active.data.current?.label;
    return typeof label === "string" ? label : "";
  }

  function drop({ active, over }: DragEndEvent) {
    const targetId = keyboardTarget.current ?? over?.id;
    keyboardTarget.current = undefined;
    setDraggedLabel(undefined);
    if (disabled || !targetId || targetId === active.id) return;
    const target = targetId === sequenceId ? parts.length : parts.findIndex(part => part.id === targetId);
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
      <button ref={addButton} type="button" className={css.tool} aria-expanded={tools === "parts"} aria-controls={id + "-parts"}
        onClick={() => setTools(tools === "parts" ? null : "parts")}>
        <Plus size={15} aria-hidden />{t("worshipMusicFlowParts")}
      </button>
      <button type="button" className={css.tool} aria-expanded={tools === "text"} aria-controls={id + "-text"}
        onClick={() => setTools(tools === "text" ? null : "text")}>{t("worshipMusicFlowDirect")}</button>
    </div>
    {parts.length > 0 && <p className={css.hint}>{t("worshipMusicFlowReorderHint")}</p>}
    <DndContext id={id} sensors={sensors} collisionDetection={args => args.pointerCoordinates
      ? detectPointerTarget(args) : [{ id: keyboardTarget.current ?? args.active.id }]}
      onDragStart={({ active }) => setDraggedLabel(labelFor(active))}
      onDragEnd={drop} onDragCancel={() => {
        keyboardTarget.current = undefined;
        setDraggedLabel(undefined);
      }}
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
      <FlowSequence parts={parts} disabled={disabled} partControl={{
        partId: editingPartId, panelId: partPanelId,
        toggle: (partId, button) => {
          if (editingPartId === partId) closePart();
          else {
            partButton.current = button;
            onPartChange(partId);
          }
        },
      }} />
      <div id={partPanelId} hidden={!editingPart}>
        {editingPart && <WorshipPartEditor key={editingPart.id} id={partPanelId} label={editingPart.label}
          text={editingLyrics?.text ?? ""} lyricsLimitReached={!editingLyrics && lyrics.length >= worshipPartLyricsLimit}
          sharedLyrics={parts.some(part => part.id !== editingPart.id && part.label === editingPart.label)}
          onNumber={number => changeNumber(editingPart, number)}
          onText={text => changeLyrics(editingPart.label, text)} onClose={closePart} onRemove={() => removePart(editingPart.id)} />}
      </div>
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
      {tools === "text" && <><label>{t("worshipMusicFlow")}
        <textarea rows={2} maxLength={worshipFlowLimit} value={value} placeholder={t("musicDocExample")}
          onChange={event => {
            setLimitReached(false);
            if (editingPart) onPartChange();
            setDraft(undefined);
            onChange(event.target.value);
          }} />
      </label>
      <button type="button" className={css.tool} disabled={!value.trim()} onClick={() => {
        const expanded = expandWorshipFlow(value);
        if (!expanded) { setLimitReached(true); return; }
        setLimitReached(false);
        setDraft(undefined);
        onPartChange();
        onChange(expanded.flow);
      }}>{t("musicDocExpand")}</button></>}
    </div>
    {limitReached && <p className={css.hint} role="alert">{t("worshipMusicFlowMax")}</p>}
  </section>;
}
