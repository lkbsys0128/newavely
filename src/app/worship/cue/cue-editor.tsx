"use client";

import { newUuid } from "@/lib/browser-compat";
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, Eye, GripVertical, Plus, Save, Undo2, X } from "lucide-react";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { useLanguage } from "@/components/language-provider";
import { formatClockTime } from "@/lib/clock-time";
import {
  cueEditorOrder, cueItemIds, cueLayoutLimit, cueNameLimit, validCueAssignee, worshipCues, worshipCuePeople, worshipCueRoles,
  type CueEdits, type CueLayoutItem, type CueRowEdit, type CueSettings, type CueSources,
} from "@/lib/worship-cue";
import { CueDraftPreview, type DraftView } from "./cue-draft-preview";
import { CueAssigneeOptions } from "./cue-assignee-options";
import { saveCueSettings } from "./actions";
import css from "./cue.module.css";

const errors = {
  invalid: "cueEditInvalid",
  missingName: "cueNameRequired",
  conflict: "cueEditConflict",
  denied: "cueEditDenied",
  failed: "wwError",
} as const;
const instructionFields = [["mic", "cueMic", 80], ["screen", "cueScreen", 120], ["note", "cueNote", 500]] as const;
type CueFields = Record<"title" | "assignee" | "name" | "seconds" | "mic" | "screen" | "note", string>;
type Cue = ReturnType<typeof worshipCues>[number];

function duration(seconds: number) {
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

function fields(edit?: CueRowEdit & { title?: string; assignee?: string }): CueFields {
  return {
    assignee: edit?.assignee ?? "", name: "",
    title: edit?.title ?? "", seconds: edit?.seconds === undefined ? "" : duration(edit.seconds),
    mic: edit?.mic ?? "", screen: edit?.screen ?? "", note: edit?.note ?? "",
  };
}

function rowEdit(row: CueFields): CueRowEdit {
  const edit: CueRowEdit = {};
  if (/^(?:[0-5]?[0-9]:[0-5][0-9]|60:00)$/.test(row.seconds.trim())) {
    const [minutes, seconds] = row.seconds.split(":").map(Number);
    edit.seconds = minutes * 60 + seconds;
  }
  for (const [field] of instructionFields) {
    const value = row[field].trim();
    if (value) edit[field] = value;
  }
  return edit;
}

function readGuides(form: HTMLFormElement) {
  const values = new FormData(form);
  const guides: Record<string, string> = {};
  for (const { guide } of Object.values(worshipCueRoles)) {
    const text = String(values.get(guide) ?? "").trim();
    if (text) guides[guide] = text;
  }
  return guides;
}

function SortableCue({ cue, original, people, row, index, focusTitle, restored, disabled, keyboardHelp, update, remove, previewLead, insertAfter }: {
  cue: Cue;
  original?: Cue;
  people: string[];
  row: CueFields;
  index: number;
  focusTitle: boolean;
  restored: boolean;
  previewLead: () => void;
  insertAfter?: () => void;
  disabled: boolean;
  keyboardHelp: string;
  update: (field: keyof CueFields, value: string) => void;
  remove: () => void;
}) {
  const { t, locale } = useLanguage();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: cue.id, disabled });
  const titleInput = useRef<HTMLInputElement>(null);
  const summary = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!focusTitle && !restored) return;
    summary.current?.scrollIntoView({ block: "center" });
    (focusTitle ? titleInput : summary).current?.focus({ preventScroll: true });
  }, [focusTitle, restored]);
  const label = cue.label || t(cue.title);

  return <li ref={setNodeRef} className={css.sortableCue} data-dragging={isDragging || undefined}
    style={{ transform: CSS.Translate.toString(transform), transition }}>
    <button ref={setActivatorNodeRef} {...attributes} {...listeners} type="button" className={css.cueGrip} disabled={disabled}
      aria-describedby={attributes["aria-describedby"]+" "+keyboardHelp} aria-label={t("cueMoveItem").replace("{item}", (index+1)+". "+label)}>
      <GripVertical size={20} aria-hidden />
    </button>
    <details className={css.cueItemDetails} open={focusTitle || undefined}>
      <summary ref={summary}><span>{label}</span><time dateTime={cue.start}>{formatClockTime(cue.start, locale, "cue")}</time><ChevronDown size={16} aria-hidden /></summary>
      <div className={css.editFields}>
        {!original && <label className={css.editWide}>{t("cueItemTitle")}
          <input ref={titleInput} value={row.title} maxLength={100} onChange={event => update("title",event.target.value)} />
        </label>}
        {!original && <label className={css.editWide}>{t("cuePerson")}
          <select value={row.assignee} onChange={event => update("assignee", event.target.value)}>
            <option value="">{t("cueUnassigned")}</option>
            <option value="manual">{t("cueEnterName")}</option>
            <CueAssigneeOptions people={people} />
          </select>
        </label>}
        {!original && row.assignee === "manual" && <label className={css.editWide}>{t("cueLeadName")}
          <input value={row.name} maxLength={cueNameLimit} autoComplete="off" onChange={event => update("name", event.target.value)} />
        </label>}
        {!original && (cue.owner || cue.assignedRole) && <button className={css.previewLead} type="button"
          aria-haspopup="dialog" onClick={previewLead}><Eye size={16} aria-hidden />{t("cuePreviewLead")}</button>}
        {(!original || original.seconds > 0) && <label>{t("cueEditDuration")}
          <input value={row.seconds} maxLength={5} placeholder={duration(original?.seconds ?? 0)}
            onChange={event => update("seconds",event.target.value)} />
        </label>}
        {instructionFields.map(([field, labelKey, maxLength]) => {
          const props = { value: row[field], maxLength, onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => update(field,event.target.value) };
          if (field === "note") return <label className={css.editWide} key={field}>{t(labelKey)}<textarea {...props} rows={2} /></label>;
          const placeholder = field === "mic" ? original?.mic : original?.screen && t(original.screen);
          return <label key={field}>{t(labelKey)}<input {...props} placeholder={placeholder} /></label>;
        })}
        {insertAfter && <button type="button" className={css.addAfter} onClick={insertAfter}>
          <Plus size={16} aria-hidden />{t("cueInsertHere")}
        </button>}
      </div>
    </details>
    <button type="button" className={css.cueRemove} disabled={disabled}
      aria-label={t("cueRemoveItem").replace("{item}",label)} onClick={remove}><X size={18} aria-hidden /></button>
  </li>;
}

export function CueEditor({ source, settings, preview, myNames, initialFocus, onDirty, onCancel, onSave }: {
  source: CueSources;
  settings: CueSettings;
  preview: boolean;
  myNames: string[];
  initialFocus?: string;
  onDirty: () => void;
  onCancel: () => void;
  onSave: (result: CueSettings) => void;
}) {
  const { t, locale } = useLanguage();
  const [pending, start] = useTransition();
  const [error, setError] = useState<keyof typeof errors | "missingTitle">();
  const { edits } = settings;
  const defaults = worshipCues({ ...source, cueSettings: undefined });
  const original = new Map(defaults.map(cue => [cue.id, cue]));
  const initialLayout = edits.layout ?? cueItemIds;
  const [sequence, setSequence] = useState(() => cueEditorOrder(edits));
  const { slots, hidden: excluded } = sequence;
  const order = slots.filter(id => !excluded.has(id));
  const editor = useRef<HTMLFormElement>(null);
  const [draftView, setDraftView] = useState<DraftView>();
  const lastAssigned = useRef<string>(undefined);
  const picker = useRef<HTMLDialogElement>(null);
  const [rows, setRows] = useState<Record<string,CueFields>>(() => Object.fromEntries([
    ...defaults.map(cue => [cue.id, fields(edits.rows?.[cue.title])] as const),
    ...initialLayout.flatMap(item => typeof item === "string" ? [] : [[item.id, fields(item)] as const]),
  ]));
  const [time, setTime] = useState(edits.time ?? "");
  const [restoring, setRestoring] = useState("");
  const [added, setAdded] = useState<string>();
  const [restored, setRestored] = useState<string>();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 7 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const hidden = defaults.filter(cue => excluded.has(cue.id));
  const restoreId = excluded.has(restoring) ? restoring : hidden[0]?.id;
  const restorePosition = restoreId ? slots.slice(0, slots.indexOf(restoreId)).filter(id => !excluded.has(id)).length + 1 : 0;
  const atLimit = order.length >= cueLayoutLimit;
  const layout = order.map((id): CueLayoutItem => {
    if (original.has(id)) return id as typeof cueItemIds[number];
    const row = rows[id];
    const assignee = row.assignee === "manual" ? "person:" + row.name.trim().replace(/\s+/g, " ") : row.assignee;
    return { id, title: row.title.trim(), ...rowEdit(row), ...(assignee && { assignee }) };
  });
  const currentRows: Record<string,CueRowEdit> = { ...edits.rows };
  for (const cue of defaults) {
    const entry = rowEdit(rows[cue.id]);
    if (Object.keys(entry).length) currentRows[cue.title] = entry;
    else delete currentRows[cue.title];
  }
  const sameAsDefault = layout.length === cueItemIds.length && layout.every((item,index) => item === cueItemIds[index]);
  const current = worshipCues({ ...source, cueSettings: { ...settings, edits: { time: time || undefined, layout, rows: currentRows } } });
  const people = worshipCuePeople([...defaults, ...current]).filter(name => validCueAssignee("person:" + name));
  const cueName = (id: string | number) => {
    const row = current.find(cue => cue.id === id);
    return row?.label || t(row?.title ?? "cueCustom");
  };

  function insert(after?: string) {
    if (atLimit) return;
    picker.current?.close();
    const id = "custom-"+newUuid();
    const position = after ? slots.indexOf(after) + 1 : 0;
    setRows(previous => ({ ...previous, [id]: fields() }));
    setAdded(id);
    setSequence({ slots: [...slots.slice(0,position), id, ...slots.slice(position)], hidden: excluded });
    onDirty();
  }

  function restore() {
    if (atLimit || !restoreId) return;
    const remaining = new Set(excluded);
    remaining.delete(restoreId);
    setSequence({ slots, hidden: remaining });
    setRestored(restoreId);
    setRestoring("");
    onDirty();
  }

  function showDraft(rowId = lastAssigned.current) {
    if (pending || !editor.current) return;
    const fromRow = layout.find(item => typeof item !== "string" && item.id === rowId);
    const value = fromRow && typeof fromRow !== "string" ? fromRow.assignee : undefined;
    setDraftView({ value: value ?? initialFocus ?? "", rowId, guides: readGuides(editor.current) });
  }

  const previewButton = <button type="button" className={css.previewButton} disabled={pending}
    aria-haspopup="dialog" onClick={() => showDraft()}><Eye size={16} aria-hidden />{t("cuePreview")}</button>;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (layout.some(item => typeof item !== "string" && !item.title)) {
      setError("missingTitle");
      return;
    }
    if (layout.some(item => typeof item !== "string" && item.assignee && !validCueAssignee(item.assignee))) {
      setError("missingName");
      return;
    }
    if (order.some(id => rows[id].seconds.trim() && rowEdit(rows[id]).seconds === undefined)) {
      setError("invalid");
      return;
    }
    const draft: CueEdits = {};
    if (edits.views) {
      // Keep excluded built-in slots for restoration but discard deleted custom items.
      const live = new Set(slots);
      draft.views = {};
      for (const [key, view] of Object.entries(edits.views)) {
        if (key.startsWith("lead:") && !live.has(key.slice(5))) continue;
        const marks = Object.fromEntries(Object.entries(view.marks ?? {}).filter(([id]) => live.has(id)));
        if (view.guide || Object.keys(marks).length) draft.views[key] = { ...view, marks };
      }
    }
    if (time) draft.time = time;
    if (Object.keys(currentRows).length) draft.rows = currentRows;
    if (!sameAsDefault) draft.layout = layout;
    if (excluded.size) draft.removed = Object.fromEntries([...excluded].map(id => [id, slots.indexOf(id)]));
    const guides = readGuides(event.currentTarget);
    if (Object.keys(guides).length) draft.guides = guides;

    setError(undefined);
    start(async () => {
      try {
        const result = preview
          ? { version: settings.version + 1, edits: draft, editable: true }
          : await saveCueSettings({ day: source.day, version: settings.version, edits: {
            ...draft, ...(settings.edits.layout && sameAsDefault ? { layout: null } : {}),
          } });
        if (typeof result === "string") setError(result);
        else onSave(result);
      } catch {
        setError("failed");
      }
    });
  }

  return <>
  <form ref={editor} className={css.editor} onSubmit={submit} aria-labelledby="cue-editor-title" data-editor-active="true">
    <div className={css.editHeading}><h2 id="cue-editor-title">{t("cueEdit")}</h2>{previewButton}</div>
    <p>{t("cueEditScope")}</p>
    <fieldset disabled={pending}>
      <label className={css.editStart}>
        <span>{t("cueEditStart")}</span>
        <input type="time" value={time} onChange={event => { setTime(event.target.value); onDirty(); }} />
        <small>{t("cueEditDefault").replace("{value}", formatClockTime(source.time || "14:00", locale, "cue"))}</small>
      </label>
      <div className={css.cueOrderBar}>
        <h3>{t("cueRun")}</h3>
        <button type="button" className="secondary-button" disabled={atLimit} aria-haspopup="dialog"
          onClick={() => order.length ? picker.current?.showModal() : insert()}>
          <Plus size={16} aria-hidden />{t("cueAddItem")}
        </button>
      </div>
      <dialog ref={picker} className={css.positionPicker} aria-labelledby="cue-position-title">
        <div className={css.pickerTop}>
          <h3 id="cue-position-title">{t("cueInsertTitle")}</h3>
          <button type="button" aria-label={t("close")} onClick={() => picker.current?.close()}><X size={20} aria-hidden /></button>
        </div>
        <div className={css.positions}>
          <button type="button" onClick={() => insert()}><Plus size={17} aria-hidden />{t("cueInsertFirst")}</button>
          {current.map(cue => <button type="button" key={cue.id} onClick={() => insert(cue.id)}>
            <Plus size={17} aria-hidden />
            <span>{t("cueInsertAfter").replace("{item}", () => cue.label || t(cue.title))}</span>
            <time dateTime={cue.end}>{formatClockTime(cue.end, locale, "cue")}</time>
          </button>)}
        </div>
      </dialog>
      <p id="cue-order-instructions" className={css.cueOrderHint}>{t("cueOrderHint")}</p>
      {atLimit && <p className={css.cueOrderHint}>{t("cueOrderLimit").replace("{count}",String(cueLayoutLimit))}</p>}
      {restoreId && <div className={css.restoreRow}>
        <span>{t("cueRestoreHint")}</span>
        <select aria-label={t("cueHiddenItems")} value={restoreId} onChange={event => setRestoring(event.target.value)}>
          {hidden.map(cue => <option value={cue.id} key={cue.id}>{t(cue.title)}</option>)}
        </select>
        <button type="button" className="secondary-button" disabled={atLimit} onClick={restore}>
          <Undo2 size={16} aria-hidden />{t("cueRestoreAt").replace("{number}", String(restorePosition))}
        </button>
      </div>}
      <DndContext id="cue-order-editor" sensors={sensors} collisionDetection={closestCenter}
        accessibility={{
          screenReaderInstructions: { draggable: t("cueOrderKeyboard") },
          announcements: {
            onDragStart: ({ active }) => t("cueDragPicked").replace("{item}",cueName(active.id)),
            onDragOver: ({ over }) => over ? t("cueDragOver").replace("{item}",cueName(over.id)) : undefined,
            onDragEnd: ({ active }) => t("cueDragDropped").replace("{item}",cueName(active.id)),
            onDragCancel: () => t("cueDragCancelled"),
          },
        }}
        onDragEnd={({ active, over }) => {
          if (!over || active.id === over.id) return;
          setSequence({ slots: arrayMove(slots, slots.indexOf(String(active.id)), slots.indexOf(String(over.id))), hidden: excluded });
          onDirty();
        }}>
        <SortableContext items={order} strategy={verticalListSortingStrategy}>
          <ol className={css.cueOrderList} aria-label={t("cueRun")}>
            {current.map((cue,index) => <SortableCue key={cue.id} cue={cue} people={people} original={original.get(cue.id)} row={rows[cue.id]}
              index={index} focusTitle={added === cue.id} restored={restored === cue.id}
              insertAfter={atLimit ? undefined : () => insert(cue.id)} disabled={pending} keyboardHelp="cue-order-instructions"
              previewLead={() => showDraft(cue.id)}
              update={(field,value) => {
                if (field === "name" || field === "assignee") lastAssigned.current = cue.id;
                setRows(previous => ({ ...previous, [cue.id]: { ...previous[cue.id], [field]: value } }));
                if (error === "missingName" && (field === "assignee" || field === "name")) setError(undefined);
                if ((error === "missingTitle" && field === "title") || (error === "invalid" && field === "seconds")) setError(undefined);
                onDirty();
              }}
              remove={() => {
                if (original.has(cue.id)) {
                  setRestoring(cue.id);
                  setSequence({ slots, hidden: new Set(excluded).add(cue.id) });
                } else {
                  setSequence({ slots: slots.filter(id => id !== cue.id), hidden: excluded });
                  setRows(previous => {
                    const remaining = { ...previous };
                    delete remaining[cue.id];
                    return remaining;
                  });
                }
                if (error === "missingTitle" || error === "missingName" || error === "invalid") setError(undefined);
                onDirty();
              }} />)}
          </ol>
        </SortableContext>
      </DndContext>
      {current.length === 0 && <p className={css.emptyCue}>{t("cueEmptyOrder")}</p>}
      <details className={css.editRow}>
        <summary><span>{t("cueFocusGuide")}</span><ChevronDown size={16} aria-hidden /></summary>
        <div className={css.editFields}>
          {Object.values(worshipCueRoles).map(({ guide, label }) => <label className={css.editWide} key={guide}>
            {t(label)}
            <textarea name={guide} rows={2} maxLength={500} placeholder={t(guide)} defaultValue={edits.guides?.[guide]} onChange={onDirty} />
          </label>)}
        </div>
      </details>
      {error && <p role="alert">{t(error === "missingTitle" ? "cueItemTitleRequired" : errors[error])}</p>}
      <div className={css.editActions}>
        <button type="button" className="secondary-button" onClick={onCancel}>{t("worshipMusicCancel")}</button>
        {previewButton}
        <button type="submit" className="primary-button"><Save size={16} aria-hidden />{t(pending ? "cueEditSaving" : "cueEditSave")}</button>
      </div>
    </fieldset>
  </form>
  {draftView && <CueDraftPreview source={source} myNames={myNames} cues={current} start={draftView} onClose={() => setDraftView(undefined)} />}
  </>;
}
