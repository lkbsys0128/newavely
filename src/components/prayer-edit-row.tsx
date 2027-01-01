"use client";

import { newUuid } from "@/lib/browser-compat";
import { MemberName } from "@/components/member-name";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Trash2, Plus, ChevronDown } from "lucide-react";
import { changePrayerItemType, prayerItemTypes, selectPrayerSource, toPrayerEditEntry, type PrayerEditEntry } from "@/lib/prayer-editor";
import { PrayerLinkEditor } from "@/components/prayer-link-editor";
import { parseBibleLink } from "@/lib/bible-links";
import { useRef, useState } from "react";
import { useLanguage } from "./language-provider";
import { MemberAvatar } from "./member-avatar";
import { assignPrayerLeader, findPrayerLeader, prayerLine, searchPrayerLeaders, type PrayerLeader } from "@/lib/prayer-leaders";
import { PrayerLeaderPicker } from "./prayer-leader-picker";
import { ArchiveButton } from "./prayer-song-archive";

type Props = { entry: PrayerEditEntry; index: number; pending: boolean; onlyRow: boolean; leaders: PrayerLeader[];
  onChange: (entry: PrayerEditEntry) => void; onDelete: () => void };

function PrayerDetail({ entry, index, pending, leaders, onChange }: Omit<Props, "onlyRow" | "onDelete">) {
  const { t, locale } = useLanguage();
  const field = useRef<HTMLTextAreaElement>(null);
  const [line, setLine] = useState(0);
  const [active, setActive] = useState(false);
  const lines = entry.detail.split("\n");
  const current = Math.min(line, lines.length - 1);
  const { name } = prayerLine(lines[current]);
  const match = findPrayerLeader(name, leaders);
  const choices = active && !match && name
    ? searchPrayerLeaders(name, leaders).filter(person => person.avatar).slice(0, 5)
    : [];
  function track(target: HTMLTextAreaElement) {
    setLine(target.value.slice(0, target.selectionStart).split("\n").length - 1);
    setActive(target.selectionStart === target.selectionEnd);
  }
  return <div className="prayer-person-field" lang={locale}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setActive(false); }}
    onKeyDown={event => { if (event.key === "Escape") setActive(false); }}>
    <label><span className="prayer-mobile-label">{t("prayerLeaderField")}</span>
      <textarea ref={field} aria-label={t("prayerLeaderRow").replace("{n}", String(index + 1))}
        rows={2} maxLength={500} placeholder={t("prayerLeaderPlaceholder")} disabled={pending} value={entry.detail}
        onSelect={event => track(event.currentTarget)} onFocus={event => track(event.currentTarget)}
        onChange={event => { track(event.currentTarget); onChange({ ...entry, detail: event.currentTarget.value }); }} />
    </label>
    {choices.length > 0 && <div className="prayer-person-options" role="group" aria-label={t("prayerLeaderSelect")}>
      {choices.map(person => {
        const detail = assignPrayerLeader(entry.detail, current, person.name);
        return <button type="button" key={person.name} disabled={pending || detail.length > 500}
          onMouseDown={event => event.preventDefault()}
          onClick={() => {
            onChange({ ...entry, detail });
            const end = detail.split("\n").slice(0, current + 1).join("\n").length;
            requestAnimationFrame(() => { field.current?.focus(); field.current?.setSelectionRange(end, end); });
          }}><MemberAvatar value={person.avatar} /><MemberName inline name={person.name} /></button>;
      })}
    </div>}
    {leaders.length > 0 && <PrayerLeaderPicker leaders={leaders} detail={entry.detail} pending={pending}
      onChange={detail => onChange({ ...entry, detail })} />}
  </div>;
}

export function PrayerEditRow({ entry, index, pending, onlyRow, onChange, onDelete, leaders }: Props) {
  const { t } = useLanguage();
  const [expandedChoice,setExpanded] = useState(index === 0 || !entry.detail.trim());
  const expanded = expandedChoice || (entry.kind === "custom" && !entry.title.trim());
  function setLinkMode(url: string, mode: "auto" | "image" | "external") {
    const sourceModes = { ...entry.sourceModes };
    if (mode === "auto") delete sourceModes[url]; else sourceModes[url] = mode;
    onChange({ ...entry, sourceModes });
  }
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: entry.key, disabled: pending });
  return <div ref={setNodeRef} className={`prayer-edit-row p1-prayer-row${isDragging ? " is-dragging" : ""}`} data-expanded={expanded} onInvalidCapture={() => setExpanded(true)}
    style={{ transform: CSS.Transform.toString(transform), transition }}>
    <div className="prayer-row-position">
      <button ref={setActivatorNodeRef} {...attributes} {...listeners} className="prayer-icon-button prayer-drag-handle" type="button"
        title={t("uiPrayerMove")} aria-label={`${index + 1} · ${t("uiPrayerMove")}`} disabled={pending}><GripVertical size={20} /></button>
      <span className="prayer-number">{String(index + 1).padStart(2, "0")}</span>
    </div>
    <button type="button" className="prayer-row-summary" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
      <span><strong>{entry.title || entry.kind}</strong>{!expanded && entry.detail && <small>{entry.detail}</small>}</span>
      <ChevronDown aria-hidden size={18} />
      <span className="sr-only">{t(expanded ? "uiPrayerCollapse" : "uiPrayerExpand")}</span>
    </button>
    <div className="prayer-item-fields">
      <label><span className="prayer-mobile-label">항목</span><select aria-label={`${index + 1}번 항목`} value={entry.kind} disabled={pending}
        onChange={(event) => onChange(changePrayerItemType(entry, event.target.value))}>
        {prayerItemTypes.map((type) => <option key={type} value={type}>{type}</option>)}<option value="custom">직접 입력</option>
      </select></label>
      {entry.kind === "custom" ? <label><span>직접 입력</span><input aria-label={`${index + 1}번 직접 입력`} value={entry.title} required maxLength={120} disabled={pending}
        onChange={(event) => onChange({ ...entry, title: event.target.value, customTitle: event.target.value })} /></label> : null}
    </div>
    <div className="prayer-item-content">{entry.kind === "기도"
      ? <PrayerDetail entry={entry} index={index} pending={pending} leaders={leaders} onChange={onChange} />
      : <label><span className="prayer-mobile-label">찬양 제목 · 내용</span><textarea aria-label={`${index + 1}번 내용`} rows={2} value={entry.detail} maxLength={500} disabled={pending}
        onChange={(event) => onChange({ ...entry, detail: event.target.value })} /></label>}
      {entry.kind === "찬양" && <ArchiveButton disabled={pending} label={t("prayerGenerationSong").replace("{count}", String(index + 1))}
        choose={({ entry: song }) => {
          if ((entry.detail.trim() || entry.sourceUrl || entry.additionalSourceUrls?.some(Boolean)) && !window.confirm(t("songArchiveReplace"))) return;
          onChange(toPrayerEditEntry(song, entry.key));
        }} />}
      {entry.kind === "묵상/나눔" || entry.kind === "찬양" || entry.sourceUrl ? <PrayerLinkEditor url={entry.sourceUrl} text={entry.sourceLabels?.[entry.sourceUrl ?? ""]}
        displayMode={entry.sourceModes?.[entry.sourceUrl ?? ""]} onDisplayModeChange={(mode) => setLinkMode(entry.sourceUrl ?? "", mode)}
        bible={entry.kind === "묵상/나눔" || Boolean(parseBibleLink(entry.sourceUrl))} disabled={pending} label={`${index + 1}번`}
        onChange={(sourceUrl, text, songTitle) => onChange({ ...selectPrayerSource(entry, sourceUrl, songTitle), sourceLabels: { ...entry.sourceLabels, [sourceUrl]: text } })} /> : null}
      {(entry.additionalSourceUrls ?? []).map((url, linkIndex) => {
        const label = `${index + 1}번 추가 링크 ${linkIndex + 1}`;
        const update = (value: string, text: string) => onChange({ ...entry, additionalSourceUrls: entry.additionalSourceUrls?.map((item, i) => i === linkIndex ? value : item), sourceLabels: { ...entry.sourceLabels, [value]: text } });
        return <div className="prayer-extra-link" key={entry.linkKeys?.[linkIndex] ?? linkIndex}>
          <div className="prayer-extra-link-heading"><span>링크 {linkIndex + 2}</span>
            <button type="button" className="prayer-icon-button" title="추가 링크 삭제" aria-label={`${label} 삭제`} disabled={pending}
              onClick={() => onChange({ ...entry, additionalSourceUrls: entry.additionalSourceUrls?.filter((_, i) => i !== linkIndex), linkKeys: entry.linkKeys?.filter((_, i) => i !== linkIndex) })}><Trash2 size={16} /></button></div>
          <PrayerLinkEditor url={url} text={entry.sourceLabels?.[url]} displayMode={entry.sourceModes?.[url]} onDisplayModeChange={(mode) => setLinkMode(url, mode)} bible={entry.kind === "묵상/나눔" || Boolean(parseBibleLink(url))} disabled={pending} label={label} onChange={update} />
        </div>;
      })}
      {entry.kind === "찬양" || entry.kind === "묵상/나눔" || entry.sourceUrl || entry.additionalSourceUrls?.length ?
        <button type="button" className="secondary-button prayer-add-link" disabled={pending || (entry.additionalSourceUrls?.length ?? 0) >= 9}
          onClick={() => onChange({ ...entry, additionalSourceUrls: [...(entry.additionalSourceUrls ?? []), ""], linkKeys: [...(entry.linkKeys ?? []), newUuid()] })}><Plus size={16} />링크 추가</button> : null}
    </div>
    <div className="prayer-row-tools"><button className="prayer-icon-button" type="button" title={t("uiPrayerDelete")} aria-label={`${index + 1} · ${t("uiPrayerDelete")}`}
      disabled={pending || onlyRow} onClick={onDelete}><Trash2 size={17} /></button></div>
  </div>;
}
