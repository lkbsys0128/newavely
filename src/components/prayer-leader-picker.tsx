"use client";

import { MemberName } from "@/components/member-name";
import { Check, ChevronDown, UserRoundPlus, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { assignPrayerLeader, resolvePrayerLine, searchPrayerLeaders, type PrayerLeader } from "@/lib/prayer-leaders";
import { useLanguage } from "./language-provider";
import { MemberAvatar } from "./member-avatar";

type Props = {
  leaders: PrayerLeader[];
  detail: string;
  pending: boolean;
  onChange: (detail: string) => void;
};

export function PrayerLeaderPicker({ leaders, detail, pending, onChange }: Props) {
  const { t, locale } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const title = useId();
  const [target, setTarget] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const lines = detail.split("\n");
  const slots = lines.map((line, index) => {
    const { label, name, key, assigned, leader: person } = resolvePrayerLine(line, leaders);
    return { index, label: locale === "en" && key ? t(key) : label, name, person, assigned };
  }).filter(slot => slot.person || !slot.name || slot.assigned);
  // Keep unstructured prayer text intact when adding the first leader.
  if (!slots.length) slots.push({ index: lines.length, label: "", name: "", person: undefined, assigned: false });
  const selected = slots.find(slot => slot.index === target);
  const results = selected ? searchPrayerLeaders(query, leaders) : [];
  // Measure the formatted line once, including any separator or new line.
  const remaining = selected ? 500 - (assignPrayerLeader(detail, selected.index, "_").length - 1) : 0;

  function choose(name: string) {
    if (!selected || pending) return;
    const next = name === selected.person?.name ? detail : assignPrayerLeader(detail, selected.index, name);
    if (next.length > 500) return;
    dialog.current?.close();
    if (next !== detail) onChange(next);
  }

  return <>
    <div className="prayer-leader-slots">
      {slots.map(({ index, label, name, person }) => (
        <button type="button" key={index} disabled={pending} aria-haspopup="dialog"
          title={t("prayerLeaderSelect")} onClick={() => {
            setTarget(index);
            setQuery("");
            dialog.current?.showModal();
            search.current?.focus();
          }}>
          {label && <span>{label}</span>}
          <span className="prayer-leader">
            {person?.avatar ? <MemberAvatar value={person.avatar} /> : <UserRoundPlus size={17} aria-hidden />}
            <span>{name ? <MemberName inline name={person?.name ?? name}>{name}</MemberName> : t("prayerLeaderAdd")}{person?.avatar === null && <small>{t("prayerLeaderAmbiguous")}</small>}</span>
            <ChevronDown size={16} aria-hidden />
          </span>
        </button>
      ))}
    </div>
    <dialog ref={dialog} className="prayer-leader-picker" aria-labelledby={title}
      onClose={() => setTarget(null)}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div>
        <header>
          <strong id={title}>{selected?.label ? selected.label + " · " : ""}{t("prayerLeaderSelect")}</strong>
          <button type="button" className="prayer-icon-button" aria-label={t("close")} onClick={() => dialog.current?.close()}>
            <X size={18} aria-hidden />
          </button>
        </header>
        <input type="search" ref={search} aria-label={t("prayerLeaderSearch")} placeholder={t("prayerLeaderSearch")}
          autoComplete="off" value={query} onChange={event => setQuery(event.target.value)}
          onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} />
        {selected && <div className="prayer-leader-results" key={query}>
          {selected.person && !query && <button type="button" disabled={pending} onClick={() => choose("")}>
            <X size={16} aria-hidden />{t("prayerLeaderClear")}
          </button>}
          {results.map(person => (
            <button type="button" key={person.name} aria-pressed={selected.person === person}
              disabled={pending || person.name.length > remaining}
              onClick={() => choose(person.name)}>
              {person.avatar && <MemberAvatar value={person.avatar} />}
              <span><MemberName inline name={person.name} />{!person.avatar && <small>{t("prayerLeaderAmbiguous")}</small>}</span>
              {selected.person === person && <Check size={18} aria-hidden />}
            </button>
          ))}
        </div>}
        {selected && !results.length && <p role="status">{t("prayerLeaderEmpty")}</p>}
      </div>
    </dialog>
  </>;
}
