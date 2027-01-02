"use client";

import { ChevronDown, Mic, Plus, RotateCw, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { useLanguage } from "@/components/language-provider";
import { useUnsavedDraftGuard } from "@/components/use-unsaved-draft-guard";
import { authoredLanguage } from "@/lib/content-language";
import type { MessageKey } from "@/lib/i18n";
import { mcTipsAction, type McTipsData, type TipCommand } from "./mc-tip-actions";
import css from "./mc-tips.module.css";

export function McTips({ day, initial, preview = false }: {
  day: string; initial: Awaited<ReturnType<typeof mcTipsAction>>; preview?: boolean;
}) {
  const { t } = useLanguage();
  const [data, setData] = useState<McTipsData | null>(typeof initial === "string" ? null : initial);
  const [mode, setMode] = useState<"view" | "edit" | "request">("view");
  const [items, setItems] = useState<McTipsData["items"]>([]);
  const [index, setIndex] = useState("");
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState<MessageKey>();
  const [error, setError] = useState<MessageKey | undefined>(typeof initial === "string" ? initial : undefined);
  const [pending, run] = useTransition();
  const dirty = mode === "edit" ? JSON.stringify(items) !== JSON.stringify(data?.items) : !!message.trim();
  useUnsavedDraftGuard(dirty, t("wwDiscard"));

  function finish() {
    setMode("view");
    setMessage("");
    setIndex("");
    setItems([]);
    setError(undefined);
  }
  function submit(cmd: TipCommand) {
    if (pending) return;
    setNotice(undefined);
    setError(undefined);
    run(async () => {
      try {
        if (preview && data) {
          if (cmd.action === "edit") setData({ ...data, items:cmd.items, revision:data.revision+1 });
          if (cmd.action === "resolve") setData({ ...data, requests:data.requests.filter(r => r.id !== cmd.id) });
          if (cmd.action === "request") setData({ ...data, requests:[{ id:crypto.randomUUID(), sunday:day, author:null,
            topic:cmd.index === null ? null : data.items[cmd.index].title, message:cmd.message, resolved:false }, ...data.requests] });
        } else {
          const result = await mcTipsAction(day,cmd);
          if (typeof result === "string") {
            if (result === "wwForbidden") { setData(null); finish(); }
            setError(result);
            return;
          }
          setData(result);
        }
        finish();
        setNotice(preview ? "dutyPreview" : cmd.action === "request" ? "mcTipSent" :
          cmd.action === "resolve" ? "mcTipResolved" : cmd.action === "edit" ? "wwSaved" : undefined);
      } catch { setError("wwError"); }
    });
  }

  const count = data?.requests.filter(r => !r.resolved).length ?? 0;
  const [expanded, setExpanded] = useState(!!data?.host);
  return <section className={css.guide} aria-label={t("mcTipHeading")}>
    <button type="button" className={css.toggle} aria-expanded={expanded} aria-controls="mc-tips-body"
      onClick={() => setExpanded(!expanded)}>
      <Mic size={18} aria-hidden/><strong>{t("mcTipHeading")}</strong>
      {count > 0 && <span>{t("mcTipPending")} {count}</span>}
      <ChevronDown size={18} aria-hidden/>
    </button>
    <div id="mc-tips-body" hidden={!expanded} className={css.body}>
      {data && mode !== "edit" && <ol className={css.list}>
        {data.items.map((item,i) => <li key={i} lang={authoredLanguage(item.title+item.body)}>
          <strong>{item.title}</strong><p>{item.body}</p>
        </li>)}
      </ol>}
      {data && mode === "view" && (data.manager || data.host) && <>
        <div className={css.actions}>
          {data.host && <button type="button" disabled={pending} onClick={() => {
            setMode("request"); setNotice(undefined); setError(undefined);
          }}>{t("mcTipRequest")}</button>}
          {data.manager && <button type="button" disabled={pending} onClick={() => {
            setItems(data.items); setMode("edit"); setNotice(undefined); setError(undefined);
          }}>{t("mcTipEdit")}</button>}
          {!preview && <button type="button" aria-label={t("mcTipReload")} disabled={pending}
            onClick={() => submit({action:"read"})}><RotateCw size={16} aria-hidden/></button>}
        </div>
        {!!data.requests.length && <div className={css.inbox}>
          <strong>{t(data.manager ? "mcTipInbox" : "mcTipMine")}</strong>
          {data.requests.map(r => <article key={r.id}>
            <small>{r.sunday}{r.author && " · "+r.author} · {t(r.resolved ? "mcTipDone" : "mcTipPending")}</small>
            <strong lang={authoredLanguage(r.topic ?? "")}>{r.topic ?? t("mcTipAll")}</strong>
            <p lang={authoredLanguage(r.message)}>{r.message}</p>
            {data.manager && !r.resolved && <button type="button" disabled={pending}
              onClick={() => submit({action:"resolve",id:r.id})}>{t("mcTipResolve")}</button>}
          </article>)}
        </div>}
      </>}
      {data && mode !== "view" && <form onSubmit={e => {
        e.preventDefault();
        submit(mode === "edit" ? { action:"edit", revision:data.revision, items }
          : { action:"request", revision:data.revision, index:index === "" ? null : Number(index), message:message.trim() });
      }}>
        <fieldset disabled={pending}>
          <legend>{t(mode === "edit" ? "mcTipEdit" : "mcTipRequest")}</legend>
          {mode === "request" ? <>
            <label>{t("mcTipTopic")}<select value={index} onChange={e => setIndex(e.target.value)}>
              <option value="">{t("mcTipAll")}</option>
              {data.items.map((item,i) => <option key={i} value={i}>{i+1}. {item.title}</option>)}
            </select></label>
            <label>{t("mcTipMessage")}<textarea value={message} rows={4} maxLength={600} required
              placeholder={t("mcTipExample")} onChange={e => setMessage(e.target.value)} /></label>
            <small>{t("mcTipPrivacy")} · {message.length}/600</small>
          </> : <>
            <small>{t("mcTipShared")}</small>
            {items.map((item,i) => <div key={i} className={css.row}>
              <label>{i+1}. {t("mcTipTitle")}<input value={item.title} maxLength={60} required
                onChange={e => setItems(items.map((v,j) => i === j ? {...v,title:e.target.value} : v))}/></label>
              <button type="button" disabled={items.length===1} aria-label={t("mcTipRemove")+" "+(i+1)}
                onClick={() => setItems(items.filter((_,j) => j !== i))}><Trash2 size={17} aria-hidden/></button>
              <label>{t("mcTipBody")}<textarea value={item.body} rows={3} maxLength={500} required
                onChange={e => setItems(items.map((v,j) => i === j ? {...v,body:e.target.value} : v))}/></label>
            </div>)}
            <button type="button" disabled={items.length>=12} onClick={() => setItems([...items,{title:"",body:""}])}>
              <Plus size={16} aria-hidden/>{t("mcTipAdd")}</button>
          </>}
          <div className={css.actions}>
            <button type="button" onClick={() => { if (!dirty || window.confirm(t("wwDiscard"))) finish(); }}>{t("wwCancel")}</button>
            <button type="submit" className={css.primary} disabled={!dirty || (mode === "edit" && items.some(v => !v.title.trim() || !v.body.trim()))}>
              {t(mode === "edit" ? "wwSave" : "mcTipSend")}</button>
          </div>
        </fieldset>
      </form>}
      {error && <p role="alert">{t(error)}</p>}
      {!data && <button type="button" disabled={pending} onClick={() => submit({action:"read"})}>{t("mcTipReload")}</button>}
      {notice && <p role="status">{t(notice)}</p>}
    </div>
  </section>;
}
