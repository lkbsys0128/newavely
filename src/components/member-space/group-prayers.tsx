"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Trash2 } from "lucide-react";
import type { Actor, GroupPrayer, GroupPrayers } from "@/lib/member-space";
import { usePwaUpdateBlocker } from "../pwa-update";
import { useLanguage } from "../language-provider";
import { PrayerByline, PrayerPanel, PrayerToolbar } from "./prayer-panel";
import { Status, useMutation, usePrivate } from "./common";

type Props = { actor: Actor; onChange?: () => void; version?: number };

type DeleteProps = { id: string; revision: string; onChange: () => void };

function removePrayer(mutation: ReturnType<typeof useMutation>, { id, revision, onChange }: DeleteProps, prompt: string) {
  if (confirm(prompt)) void mutation.run("group_prayer_delete", { id, revision }, onChange);
}

export function DeleteGroupPrayer({ actor, ...props }: DeleteProps & { actor: Actor }) {
  const { t } = useLanguage();
  const mutation = useMutation(actor);
  return (
    <>
      <button type="button" className="mx-group-delete" disabled={mutation.busy}
        onClick={() => removePrayer(mutation, props, t("mxGroupDelete"))}>
        <Trash2 size={16} aria-hidden />{t("mxDelete")}
      </button>
      {mutation.error && <p role="alert">{t(mutation.error)}</p>}
    </>
  );
}

export function GroupPrayerPanel({ children, title, active = true, ...props }: Props & {
  children?: ReactNode; title?: string; active?: boolean;
}) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState<Draft>();
  usePwaUpdateBlocker(!!draft);
  // Keep the local draft, but stop reads and discard the board when its dialog closes.
  if (!active) return null;
  return (
    <PrayerPanel title={title ?? t("mxGroupBoard")}>
      <GroupBoard {...props} key={props.version} draft={draft} setDraft={setDraft} />
      {children}
    </PrayerPanel>
  );
}

type Draft = { scope: string; body: string; consent: boolean; id?: string; revision?: string };

function nextExpiry(data: GroupPrayers) {
  if (!data.now || !data.items.length) return 0;
  return Math.max(1, Math.min(...data.items.map(item => Date.parse(item.until))) - Date.parse(data.now));
}

function GroupBoard({ actor, onChange, draft, setDraft }: Props & {
  draft?: Draft; setDraft: (draft?: Draft) => void;
}) {
  const { t } = useLanguage();
  const listing = usePrivate<GroupPrayers>(actor, "group_prayers", {}, nextExpiry);
  const mutation = useMutation(actor);
  const { busy, error, run } = mutation;
  const data = listing.data;
  // Reauthorize at the first expiry, using the server clock rather than the phone's date.
  const [expired, setExpired] = useState<GroupPrayers>();
  const delay = data ? nextExpiry(data) : 0;
  const remaining = delay - (listing.elapsedMs ?? 0);
  useEffect(() => {
    if (!data || remaining <= 0) return;
    const timer = window.setTimeout(() => setExpired(data), remaining);
    return () => window.clearTimeout(timer);
  }, [data, remaining]);
  if (!data || listing.refreshing || expired === data || (delay > 0 && remaining <= 0)) {
    return <Status error={listing.error} reload={listing.reload} />;
  }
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
      <form className="mx-group-editor" data-pwa-managed data-editor-active="true" onSubmit={e => {
        e.preventDefault();
        if (value.consent && value.body.trim()) void run("group_prayer_share", value, changed);
      }}>
        <label>
          <span>{t("mxMyPrayer")} · {data?.groupName}</span>
          <textarea required rows={4} maxLength={1500} autoComplete="off" spellCheck={false}
            value={value.body} disabled={busy} onChange={e => setDraft({ ...value, body: e.target.value })} />
        </label>
        <small>{t("mxGroupAudience")}</small>
        <label className="mx-consent">
          <input type="checkbox" required checked={value.consent} disabled={busy}
            onChange={e => setDraft({ ...value, consent: e.target.checked })} />
          {t("mxGroupConsent")}
        </label>
        <div className="mx-group-submit">
          <button type="button" disabled={busy} onClick={() => setDraft(undefined)}>{t("mxCancel")}</button>
          <button className="mx-primary" disabled={busy || !value.consent || !value.body.trim()}>{t("mxShare")}</button>
        </div>
        {error && <p role="alert">{t(error)}</p>}
      </form>
    );
  }
  function topic(item: GroupPrayer) {
    const { id, revision, body } = item;
    return (
      <article className="mx-topic" key={id}>
        <PrayerByline name={item.name} avatar={item.avatar} until={item.until} busy={busy}
          edit={revision && !editor ? () => setDraft({ scope, id, revision, body, consent: false }) : undefined}
          remove={revision ? () => removePrayer(mutation, { id, revision, onChange: changed }, t("mxGroupDelete")) : undefined} />
        {editor?.id === id ? form(editor) : <p className="mx-body">{body}</p>}
      </article>
    );
  }
  return (
    <>
      <PrayerToolbar audience={t("mxGroupVisibility")} busy={busy} refresh={listing.reload}
        write={editor ? undefined : () => setDraft({ scope, body: "", consent: false })} />
      {draft && !editor && <p role="status">{t("mxChanged")}</p>}
      {error && !editor && <p role="alert">{t(error)}</p>}
      {editor && !editor.id && form(editor)}
      {!data.items.length && !editor && <p>{t("mxNoPrayer")}</p>}
      <div className="mx-topic-list">{data.items.map(topic)}</div>
    </>
  );
}
