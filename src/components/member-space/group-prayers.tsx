"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Heart, LockKeyhole, Pencil, PenLine, RefreshCw, Trash2 } from "lucide-react";
import { EditOptions, IconAction } from "../action-tools";
import type { Actor, GroupPrayer, GroupPrayers } from "@/lib/member-space";
import { useLanguage } from "../language-provider";
import { MemberAvatar } from "../member-avatar";
import { Status, useMutation, usePrivate } from "./common";

type Props = { actor: Actor; onChange?: () => void; version?: number };

type DeleteProps = { id: string; revision: string; onChange: () => void };

function DeleteButton({ id, revision, onChange, mutation }: DeleteProps & { mutation: ReturnType<typeof useMutation> }) {
  const { t } = useLanguage();
  return (
    <button type="button" className="mx-group-delete" disabled={mutation.busy} onClick={() => {
      if (confirm(t("mxGroupDelete"))) void mutation.run("group_prayer_delete", { id, revision }, onChange);
    }}>
      <Trash2 size={16} aria-hidden /> {t("mxDelete")}
    </button>
  );
}

export function DeleteGroupPrayer({ actor, ...props }: DeleteProps & { actor: Actor }) {
  const { t } = useLanguage();
  const mutation = useMutation(actor);
  return (
    <>
      <DeleteButton {...props} mutation={mutation} />
      {mutation.error && <p role="alert">{t(mutation.error)}</p>}
    </>
  );
}

export function GroupPrayerPanel(props: Props) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>();
  return (
    <details className="mx-prayer-history-gatherings mx-group-prayers" onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>
        <span><Heart size={18} aria-hidden />{t("mxGroupBoard")}</span>
        <ChevronDown size={18} aria-hidden />
      </summary>
      {open && <GroupBoard {...props} key={props.version} draft={draft} setDraft={setDraft} />}
    </details>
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
  const { locale, t } = useLanguage();
  const listing = usePrivate<GroupPrayers>(actor, "group_prayers", {}, nextExpiry);
  const mutation = useMutation(actor);
  const { busy, error, run } = mutation;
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
      <form className="mx-group-editor" data-editor-active="true" onSubmit={e => {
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
        <div className="mx-group-byline">
          <MemberAvatar value={item.avatar} />
          <div>
            <h3>{item.name}</h3>
            <small><time dateTime={item.until}>{t("mxGroupUntil")} {new Date(item.until).toLocaleString(locale, {
              timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
            })}</time></small>
          </div>
          {revision && !editor && (
            <EditOptions label={t("mxMyPrayer")} disabled={busy}>
              <button type="button" onClick={() => setDraft({ scope, id, revision, body, consent: false })}>
                <Pencil size={16} aria-hidden />{t("mxEdit")}
              </button>
              <DeleteButton id={id} revision={revision} onChange={changed} mutation={mutation} />
            </EditOptions>
          )}
        </div>
        {editor?.id === id ? form(editor) : <p className="mx-body">{body}</p>}
      </article>
    );
  }
  return (
    <>
      <div className="mx-group-toolbar">
        <small><LockKeyhole size={14} aria-hidden />{t("mxGroupVisibility")}</small>
        <div>
          <IconAction label={t("mxRefresh")} disabled={busy} onClick={listing.reload}><RefreshCw size={17} aria-hidden /></IconAction>
          {!editor && <button type="button" className="mx-primary" disabled={busy}
            onClick={() => setDraft({ scope, body: "", consent: false })}>
            <PenLine size={17} aria-hidden />{t("mxGroupWrite")}
          </button>}
        </div>
      </div>
      {draft && !editor && <p role="status">{t("mxChanged")}</p>}
      {error && !editor && <p role="alert">{t(error)}</p>}
      {editor && !editor.id && form(editor)}
      {!data.items.length && !editor && <p>{t("mxNoPrayer")}</p>}
      <div className="mx-topic-list">{data.items.map(topic)}</div>
    </>
  );
}
