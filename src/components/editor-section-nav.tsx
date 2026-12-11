"use client";

import type { ReactNode } from "react";

export type EditorSection = { id: string; label: string; icon?: ReactNode; count?: number };

export function EditorSectionNav({ label, sections, value, onChange, disabled = false }: {
  label: string;
  sections: EditorSection[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return <nav className="editor-section-nav" aria-label={label}>
    {sections.map(section => <button type="button" key={section.id} disabled={disabled}
      aria-pressed={value === section.id} onClick={event => {
        onChange(section.id);
        event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
      }}>
      {section.icon}<span>{section.label}</span>{section.count !== undefined ? <small>{section.count}</small> : null}
    </button>)}
  </nav>;
}
