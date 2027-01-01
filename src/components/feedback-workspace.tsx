"use client";

import Link from "next/link";
import { MemberName } from "@/components/member-name";
import { TitleHelp } from "@/components/page-help-button";
import { Bug, ChevronDown, CircleHelp, Lightbulb, MessageSquare, Search, Send } from "lucide-react";
import { useActionState, useRef, useState } from "react";
import { createAdminFeedbackMessage, updateAdminFeedbackMessage, type ActionState } from "@/app/actions";
import type { AppUser } from "@/lib/app-page-data";
import type { MessageKey } from "@/lib/i18n";
import { hasPermission } from "@/lib/rbac";
import type { AdminFeedbackMessage } from "@/lib/types";
import { useLanguage } from "./language-provider";
import { PageView, PageViews } from "./page-views";
import css from "./feedback-workspace.module.css";

const categories = {
  feature: { label: "feedbackFeature", hint: "feedbackFeatureHint", icon: Lightbulb },
  bug: { label: "feedbackBug", hint: "feedbackBugHint", icon: Bug },
  question: { label: "feedbackQuestion", hint: "feedbackQuestionHint", icon: CircleHelp },
  other: { label: "feedbackOther", hint: "feedbackOtherHint", icon: MessageSquare },
} as const;
const statuses = {
  open: "feedbackOpen",
  reviewing: "feedbackReviewing",
  resolved: "feedbackResolved",
  closed: "feedbackClosed",
} as const;
const filters = { active: "feedbackActive", finished: "feedbackFinished", all: "feedbackAll" } as const;
type Category = AdminFeedbackMessage["category"];
type Status = AdminFeedbackMessage["status"];
type Filter = keyof typeof filters;
type PageWindow = {filter:Filter; page:number; more:boolean};
const feedbackHref = (filter:Filter,page:number) => `/feedback?status=${filter}&p=${page}#feedback-list`;
type FeedbackAction = (previous: ActionState, form: FormData) => Promise<ActionState>;
const emptyState: ActionState = { ok: false, message: "" };
const emptyDraft = { category: "feature" as Category, title: "", message: "" };

export function FeedbackPageContent({ user, adminFeedbackMessages, hostSkillRequest=false, createAction = createAdminFeedbackMessage,
  updateAction = updateAdminFeedbackMessage, pageWindow }: {
  user: Pick<AppUser, "role">;
  adminFeedbackMessages: AdminFeedbackMessage[];
  hostSkillRequest?:boolean;
  pageWindow?:PageWindow;
  createAction?: FeedbackAction;
  updateAction?: FeedbackAction;
}) {
  const { locale, t } = useLanguage();
  const canReview = hasPermission(user.role, "roles:manage");
  const inboxView = { id: "feedback-list", label: canReview ? "viewFeedbackInbox" : "viewFeedbackSent" } as const;
  const composeView = { id: "feedback-create", label: "viewCompose" } as const;
  const views = canReview ? [inboxView, composeView] : [composeView, inboxView];

  return <section className={css.workspace} lang={locale} aria-labelledby="feedback-title">
    <header className={css.header}><h1 id="feedback-title">{t("feedback")}<TitleHelp /></h1></header>
    <PageViews defaultView={hostSkillRequest?composeView.id:views[0].id} views={views} compact>
      <PageView view="feedback-list">
        <FeedbackInbox key={pageWindow ? pageWindow.filter+":"+pageWindow.page : "fixture"} messages={adminFeedbackMessages} canReview={canReview} updateAction={updateAction} pageWindow={pageWindow} />
      </PageView>
      <PageView view="feedback-create">
        <FeedbackComposer createAction={createAction} canReview={canReview} hostSkillRequest={hostSkillRequest} />
      </PageView>
    </PageViews>
  </section>;
}

function FeedbackComposer({ createAction, canReview, hostSkillRequest }: { createAction: FeedbackAction; canReview: boolean; hostSkillRequest:boolean }) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState(()=>hostSkillRequest?{...emptyDraft,title:t("aiSkillHostRequestSubject")}:emptyDraft);
  const [result, submit, pending] = useActionState(async (previous: ActionState, data: FormData) => {
    const next = await createAction(previous, data).catch(() => ({ ok: false, message: t("feedbackFormError") }));
    if (next.ok) setDraft(emptyDraft);
    return next;
  }, emptyState);

  return <section id="feedback-create" className={`${css.compose} feedback-compose-panel`} aria-label={t("viewCompose")}>
    <form action={submit} className={`management-form ${css.form}`} aria-busy={pending}>
      <fieldset className={css.categories} disabled={pending}>
        <legend>{t("feedbackKind")}</legend>
        <div className={css.choices}>
          {(Object.keys(categories) as Category[]).map(category => {
            const { icon: Icon, label } = categories[category];
            return <label key={category}>
              <input type="radio" name="category" value={category} checked={draft.category === category}
                onChange={() => setDraft({ ...draft, category })} />
              <span><Icon size={16} aria-hidden />{t(label)}</span>
            </label>;
          })}
        </div>
      </fieldset>
      <label className={css.field}>
        {t("feedbackSubject")}
        <input name="title" value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })}
          placeholder={t("feedbackSubjectPlaceholder")} minLength={2} maxLength={80} required readOnly={pending} />
      </label>
      <label className={css.field}>
        {t("feedbackBody")}
        <textarea name="message" value={draft.message} onChange={event => setDraft({ ...draft, message: event.target.value })}
          placeholder={t(categories[draft.category].hint)} aria-describedby="feedback-privacy" minLength={5}
          maxLength={1000} rows={4} required readOnly={pending} />
      </label>
      <div className={css.composeMeta}>
        <small id="feedback-privacy">{t("feedbackPrivacyHint")}</small>
        <small aria-hidden>{draft.message.length}/1000</small>
      </div>
      <div className={css.formActions}>
        <button className="primary-button" type="submit" disabled={pending}>
          <Send size={16} aria-hidden />{t(pending ? "feedbackSending" : "feedbackSend")}
        </button>
      </div>
      <FeedbackResult result={result} pending={pending} success={canReview ? "feedbackSentAdmin" : "feedbackSent"} />
    </form>
  </section>;
}

function isActive(message: AdminFeedbackMessage) {
  return message.status === "open" || message.status === "reviewing";
}

function FeedbackInbox({ messages, canReview, updateAction, pageWindow }: {
  messages: AdminFeedbackMessage[];
  canReview: boolean;
  updateAction: FeedbackAction;
  pageWindow?:PageWindow;
}) {
  const { locale, t } = useLanguage();
  const [localFilter, setFilter] = useState<Filter>(canReview ? "active" : "all");
  const filter=pageWindow?.filter ?? localFilter;
  const [search, setSearch] = useState("");
  const [lastSaved, setLastSaved] = useState("");
  const query = search.trim().toLocaleLowerCase();
  const matching = messages.filter(message => {
    const fields = [message.title, message.message, t(categories[message.category].label)];
    if (canReview) fields.push(message.reporterName, message.reporterGroupName);
    return !query || fields.some(field => field.toLocaleLowerCase().includes(query));
  });
  const active = matching.filter(isActive);
  const finished = matching.filter(message => !isActive(message));
  const byFilter = { active, finished, all: matching };
  const shown = byFilter[filter];
  const searchLabel=pageWindow ? t("feedbackPageSearch") : t("feedbackSearch");
  const formatDate = new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", {
    timeZone: "America/Los_Angeles", year: "numeric", month: "short", day: "numeric",
  });

  return <section className={css.inbox} id="feedback-list" aria-label={t(canReview ? "viewFeedbackInbox" : "viewFeedbackSent")}>
    {(pageWindow || messages.length > 0) && <div className={css.tools}>
      <div className={css.filters} role="group" aria-label={t("feedbackFilter")}>
        {(Object.keys(filters) as Filter[]).map(option => pageWindow ? <Link key={option} prefetch={false}
          href={feedbackHref(option,0)} aria-current={filter===option?"page":undefined}>{t(filters[option])}</Link>
          : <button key={option} type="button" aria-pressed={filter === option}
            onClick={() => { setFilter(option); setLastSaved(""); }}>
            {t(filters[option])}<span>{byFilter[option].length}</span>
          </button>)}
      </div>
      <label className={`search-field ${css.search}`}>
        <Search size={17} aria-hidden />
        <input type="search" value={search} onChange={event => { setSearch(event.target.value); setLastSaved(""); }}
          aria-label={searchLabel} placeholder={searchLabel} />
      </label>
    </div>}
    {pageWindow && <nav className={css.pager} aria-label={t("feedbackFilter")}>
      {pageWindow.page>0 ? <Link className="secondary-button" prefetch={false} href={feedbackHref(filter,pageWindow.page-1)}>{t("feedbackPrevious")}</Link> : <span />}
      <small role="status">{t("feedbackPage")} {pageWindow.page+1} · {messages.length} {t("feedbackEntries")}</small>
      {pageWindow.more ? <Link className="secondary-button" prefetch={false} href={feedbackHref(filter,pageWindow.page+1)}>{t("feedbackNext")}</Link> : <span />}
    </nav>}
    {!pageWindow && messages.length === 100 && <small className={css.limit}>{t("feedbackRecentLimit")}</small>}
    <div role="status" className={css.notice}>{lastSaved && t("feedbackUpdated")}</div>
    {shown.length === 0 ? <p className={css.empty}>{t(messages.length || (pageWindow && pageWindow.filter!=="all") ? "feedbackNoResults"
      : canReview ? "feedbackInboxEmpty" : "feedbackSentEmpty")}</p> :
      <ul className={css.rows}>
        {shown.map(message => <FeedbackRow key={message.id} message={message} canReview={canReview}
          date={formatDate.format(new Date(message.createdAt))} updateAction={updateAction}
          onSaved={() => setLastSaved(message.id)} />)}
      </ul>}
  </section>;
}

function FeedbackRow({ message, canReview, date, updateAction, onSaved }: {
  message: AdminFeedbackMessage;
  canReview: boolean;
  date: string;
  updateAction: FeedbackAction;
  onSaved: () => void;
}) {
  const { t } = useLanguage();
  const [visited, setVisited] = useState(false);
  const details = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const { icon: Icon, label } = categories[message.category];

  return <li>
    <details ref={details} name="feedback-thread" className={css.thread} onToggle={event => { if (event.currentTarget.open) setVisited(true); }}>
      <summary ref={summary} className={css.row}>
        <Icon className={css.categoryIcon} size={19} aria-hidden />
        <span className={css.rowHeading}>
          <span className={css.rowMeta}>
            <span className={css.status} data-status={message.status}>{t(statuses[message.status])}</span>
            <time dateTime={message.createdAt}>{date}</time>
          </span>
          <strong>{message.title}</strong>
          <span className={css.rowDate}>
            {t(label)}
            {canReview && <span><MemberName inline id={message.reporterMemberId} name={message.reporterName} /> · {message.reporterGroupName}</span>}
          </span>
        </span>
        <ChevronDown className={css.arrow} size={17} aria-hidden />
      </summary>
      {visited && <div className={css.detail}>
        <p className={css.body}>{message.message}</p>
        {canReview
          ? <FeedbackReview message={message} updateAction={updateAction} onSaved={onSaved} />
          : message.adminNote && <div className={css.note}><strong>{t("feedbackNote")}</strong><p>{message.adminNote}</p></div>}
        <button className={`secondary-button ${css.closeDetail}`} type="button" onClick={() => {
          if (details.current) details.current.open = false;
          summary.current?.focus({ preventScroll: true });
          summary.current?.scrollIntoView({ block: "nearest" });
        }}>{t("close")}</button>
      </div>}
    </details>
  </li>;
}

function FeedbackReview({ message, updateAction, onSaved }: {
  message: AdminFeedbackMessage;
  updateAction: FeedbackAction;
  onSaved: () => void;
}) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState<{ status: Status; note: string } | null>(null);
  const { status, note } = draft ?? { status: message.status, note: message.adminNote };
  const changed = status !== message.status || note.trim() !== message.adminNote.trim();
  const [result, submit, pending] = useActionState(async (previous: ActionState, data: FormData) => {
    const next = await updateAction(previous, data).catch(() => ({ ok: false, message: t("feedbackFormError") }));
    if (next.ok) {
      setDraft(null);
      onSaved();
    }
    return next;
  }, emptyState);

  return <form action={submit} aria-busy={pending} className={`management-form ${css.form} ${css.review}`}
    onSubmit={event => { if (!changed || pending) event.preventDefault(); }}>
    <input type="hidden" name="id" value={message.id} />
    <label className={css.field}>
      {t("feedbackStatus")}
      <select name="status" value={status} onChange={event => setDraft({ status: event.target.value as Status, note })} disabled={pending}>
        {(Object.keys(statuses) as Status[]).map(option => <option key={option} value={option}>{t(statuses[option])}</option>)}
      </select>
    </label>
    <label className={css.field}>
      {t("feedbackNote")}
      <textarea name="adminNote" value={note} onChange={event => setDraft({ status, note: event.target.value })}
        aria-describedby={`feedback-note-${message.id}`} rows={3} readOnly={pending} />
    </label>
    <small className={css.helper} id={`feedback-note-${message.id}`}>{t("feedbackNoteVisibility")}</small>
    <div className={css.formActions}>
      <button className="secondary-button" type="submit" disabled={!changed || pending}>{t(pending ? "feedbackUpdating" : "feedbackUpdate")}</button>
    </div>
    <FeedbackResult result={result.ok ? emptyState : result} pending={pending} success="feedbackUpdated" pendingKey="feedbackUpdating" />
  </form>;
}

function FeedbackResult({ result, success, pending = false, pendingKey = "feedbackSending" }: {
  result: ActionState; success: MessageKey; pending?: boolean; pendingKey?: MessageKey;
}) {
  const { locale, t } = useLanguage();
  return <>
    <p className={css.result} data-pending={pending} role="status">
      {pending ? t(pendingKey) : result.ok && result.message ? t(success) : ""}
    </p>
    {!pending && !result.ok && result.message && <p className={css.result} data-ok="false" role="alert">
      {locale === "ko" ? result.message : t("feedbackFormError")}
    </p>}
  </>;
}
