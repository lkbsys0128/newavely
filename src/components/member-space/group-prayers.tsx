"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Heart, Plus, RefreshCw, Trash2 } from "lucide-react";
import type { Actor, GroupPrayer, GroupPrayers } from "@/lib/member-space";
import { useLanguage } from "../language-provider";
import { MemberAvatar } from "../member-avatar";
import { Status, useMutation, usePrivate } from "./common";

type Props = { actor: Actor; onChange?: () => void; version?: number };

export function DeleteGroupPrayer({ actor, id, revision, onChange }: Props & { id: string; revision: string }) {
  const { t } = useLanguage();
  const { busy, error, run } = useMutation(actor);
  return (
    <>
      <button type="button" disabled={busy} onClick={() => {
        if (confirm(t("mxGroupDelete"))) void run("group_prayer_delete", { id, revision }, () => onChange?.());
      }}>
        <Trash2 size={16} aria-hidden /> {t("mxDelete")}
      </button>
      {error && <p role="alert">{t(error)}</p>}
    </>
  );
}

export function GroupPrayerPanel(props: Props) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  return (
    <details className="mx-prayer-history-gatherings mx-group-prayers" onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>
        <span><Heart size={18} aria-hidden />{t("mxGroupBoard")}</span>
        <ChevronDown size={18} aria-hidden />
      </summary>
      {open && <GroupBoard {...props} key={props.version} />}
    </details>
  );
}

type Draft = { scope: string; body: string; consent: boolean; id?: string; revision?: string };

function nextExpiry(data: GroupPrayers) {
  if (!data.now || !data.items.length) return 0;
  return Math.max(1, Math.min(...data.items.map(item => Date.parse(item.until))) - Date.parse(data.now));
}

function GroupBoard({ actor, onChange }: Props) {
  const { locale, t } = useLanguage();
  const listing = usePrivate<GroupPrayers>(actor, "group_prayers", {}, nextExpiry);
  const { busy, error, run } = useMutation(actor);
  const [draft, setDraft] = useState<Draft>();
  const data = listing.data;
  // Reauthorize at the first expiry, using the server clock rather than the phone's date.
  const [expired, setExpired] = useState<GroupPrayers>();
  useEffect(() => {
    if (!data) return;
    const delay = nextExpiry(data);
    if (!delay) return;
    const timer = window.setTimeout(() => setExpired(data), delay);
    return () => window.clearTimeout(timer);
  }, [data]);
  if (!data || listing.refreshing || expired === data) return <Status error={listing.error} reload={listing.reload} />;
  if (!data.scope) return <p>{t("mxNoGroup")}</p>;
  const scope = data.scope;
  const editor = draft?.scope === scope && (!draft.id || data.items.some(item =>
    item.id === draft.id && item.revision === draft.revision)) ? draft : undefined;
  function changed() {
    setDraft(undefined);
    listing.reload();
    onChange?.();
  }
  function form(value: Draft) {
    return (
      <form onSubmit={e => {
        e.preventDefault();
        if (value.consent && value.body.trim()) void run("group_prayer_share", value, changed);
      }}>
        <label>{t("mxMyPrayer")}
          <textarea required rows={4} maxLength={1500} autoComplete="off" spellCheck={false}
            value={value.body} disabled={busy} onChange={e => setDraft({ ...value, body: e.target.value })} />
        </label>
        <label className="mx-consent">
          <input type="checkbox" required checked={value.consent} disabled={busy}
            onChange={e => setDraft({ ...value, consent: e.target.checked })} />
          {t("mxGroupConsent")}
        </label>
        <button className="mx-primary" disabled={busy || !value.consent || !value.body.trim()}>{t("mxShare")}</button>
        <button type="button" disabled={busy} onClick={() => setDraft(undefined)}>{t("mxCancel")}</button>
        {error && <p role="alert">{t(error)}</p>}
      </form>
    );
  }
  function topic(item: GroupPrayer) {
    const { id, revision, body } = item;
    return (
      <article className="mx-topic" key={id}>
        <div className="mx-topic-line">
          <h2><MemberAvatar value={item.avatar} /><span>{item.name}</span></h2>
          {revision && !editor && <button type="button" onClick={() => setDraft({ scope, id, revision, body, consent: false })}>
            {t("mxEdit")}
          </button>}
        </div>
        <small>{t("mxUntil")} · <time dateTime={item.until}>{new Date(item.until).toLocaleString(locale, {
          timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
        })}</time></small>
        {editor?.id === id ? form(editor) : <p className="mx-body">{body}</p>}
        {revision && !editor && <DeleteGroupPrayer actor={actor} id={id} revision={revision} onChange={changed} />}
      </article>
    );
  }
  return (
    <>
      <div className="mx-tools">
        <strong>{data.groupName}</strong>
        <button type="button" disabled={busy} onClick={listing.reload}><RefreshCw size={16} aria-hidden />{t("mxRefresh")}</button>
      </div>
      <small>{t("mxGroupAudience")}</small>
      {draft && !editor && <p role="status">{t("mxChanged")}</p>}
      {!editor ? <button type="button" className="mx-primary" onClick={() => setDraft({ scope, body: "", consent: false })}>
        <Plus size={18} aria-hidden />{t("mxAdd")}
      </button> : !editor.id && form(editor)}
      {!data.items.length && !editor && <p>{t("mxNoPrayer")}</p>}
      <div className="mx-topic-list">{data.items.map(topic)}</div>
    </>
  );
}
