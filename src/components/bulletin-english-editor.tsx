"use client";

import { prayerSlot, type BulletinContent, type BulletinRow } from "@/lib/bulletin-content";
import type { PublicLink } from "@/lib/public-links";
import { reflectionParagraphs } from "@/lib/bulletin-reflection";
import { bulletinTitleSourceMatches } from "@/lib/bulletin-translation";
import { useLanguage } from "./language-provider";

type Update = (fn: (next: BulletinContent) => void) => void;

export function BulletinEnglishEditor({ content, title, section, links, update }: { content: BulletinContent; title: string; section: number; links: PublicLink[]; update: Update }) {
  const { t } = useLanguage();
  return <div className="bulletin-english-editor">
    <p className="meta">{t("bulletinTranslationHelp")}</p>
    {section < 0 ? <>
      <label>{t("bulletinEnglishTitle")}<small lang="ko">{title}</small><input lang="en" maxLength={120} value={content.titleEn?.value ?? ""} onChange={e => update(next => { next.titleEn = { source: title, value: e.target.value }; })} /></label>
      {links.map((link, index) => <section className="bulletin-english-row" key={link.id}>
        <h3>{link.title}</h3>
        {(["title", "description"] as const).map(field => <label key={field}>{index + 1}. {t(field === "title" ? "bulletinEnglishLinkTitle" : "bulletinEnglishLinkDescription")}
          <small lang="ko">{link[field]}</small><input lang="en" maxLength={field === "title" ? 120 : 2000} value={content.linksEn?.find(item => item.url === link.url)?.[field]?.value ?? ""} onChange={e => update(next => {
            const rows = next.linksEn ?? []; const item = rows.find(row => row.url === link.url) ?? { url: link.url };
            item[field] = { source: link[field] ?? "", value: e.target.value };
            next.linksEn = [...rows.filter(row => row.url !== link.url), item];
          })} />
        </label>)}
      </section>)}
    </> : content.sections[section].rows.map((row, index) => <RowEnglish prayer={prayerSlot(section, row)} key={row.id} row={row} index={index} onChange={change => update(next => { const target = next.sections[section].rows.find(item => item.id === row.id); if (target) change(target); })} />)}
  </div>;
}

function RowEnglish({ row, index, onChange, prayer }: { prayer: ReturnType<typeof prayerSlot>; row: BulletinRow; index: number; onChange: (fn: (row: BulletinRow) => void) => void }) {
  const { t } = useLanguage();
  const labels = { title: "bulletinEnglishTitle", body: "bulletinEnglishBody", person: "bulletinEnglishPerson", linkLabel: "bulletinEnglishLinkTitle" } as const;
  const paragraphs = reflectionParagraphs(row.en?.body?.value ?? "");
  return <section className="bulletin-english-row">
    <h3>{index + 1}. {row.title}</h3>
    {(["title", "person", "body", "linkLabel"] as const).filter(field => field === "title" || Boolean(row[field]) || (field === "linkLabel" && row.url)).map(field => {
      if (prayer && (field === "person" || (field === "body" && prayer === "next"))) return null;
      const value = row.en?.[field]; const source = row[field] ?? "";
      const props = { lang: "en", value: value?.value ?? "", maxLength: field === "body" ? 10000 : field === "linkLabel" ? 80 : 120,
        onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(target => { target.en = { ...target.en, [field]: { source, value: event.target.value } }; }) };
      return <label key={field}>{index + 1}. {t(labels[field])}<small lang="ko">{source}</small>
        {value && !(field === "title" ? bulletinTitleSourceMatches(source, value.source) : value.source === source) ? <small role="status">{t("bulletinTranslationStale")}</small> : null}
        {field === "body" ? <textarea {...props} rows={5} /> : <input {...props} />}
      </label>;
    })}
    {row.reflectionNotes?.length ? row.reflectionNotes.map((note, ni) => {
      const text = paragraphs[ni] ?? "";
      return <label key={note.text}>{index + 1}-{ni + 1}. {t("bulletinEnglishNote")}<small lang="ko">{note.note}</small>
        <textarea lang="en" rows={5} maxLength={10000} disabled={!text} value={row.en?.reflectionNotes?.value.find(item => item.text === text)?.note ?? ""} onChange={event => onChange(target => {
          const value = (target.en?.reflectionNotes?.value ?? []).filter(item => item.text !== text && paragraphs.includes(item.text));
          target.en = { ...target.en, reflectionNotes: { source: JSON.stringify(target.reflectionNotes ?? []), value: [...value, { text, note: event.target.value }] } };
        })} />
      </label>;
    }) : null}
  </section>;
}
