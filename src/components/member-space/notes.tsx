"use client";


import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { reconcileApplications, type Application } from "@/lib/sermon-applications";
import { BookHeart, Check, LockKeyhole, NotebookPen, Search, Trash2, X } from "lucide-react";
import { CollectionHeading } from "../collection-heading";
import { noteArchivePath, noteHistoryKinds, type Actor, type Note, type NoteHistoryKind, type Summary, type Viewer } from "@/lib/member-space";
import type { MessageKey } from "@/lib/i18n";
import { usePwaUpdateBlocker } from "../pwa-update";
import { useLanguage } from "../language-provider";
import { Heading, Login, Pager, PrivateBoundary, Status, errorKey, invoke, usePrivate } from "./common";
import { GroupPrayerPanel } from "./group-prayers";
import { useRecordsReturn } from "./records-return";
import { HistoryMonthPicker, HistoryMonthReset } from "./history-month-picker";

type NoteTabs = { answers: boolean; select: (answers: boolean) => void };
type NoteDraft = { body: string; applications: Application[] };

function hasContent(value: NoteDraft) {
  return !!value.body.trim() || value.applications.some(item => item.answer.trim());
}

function hasEdits(value: NoteDraft, saved: NoteDraft) {
  // Clearing a new draft is a no-op. Clearing a saved note still requires explicit deletion.
  return value !== saved && (hasContent(value) || hasContent(saved));
}

export function BulletinNotes({ viewer, date, active, prayerId, questions, sermon, allowApplyLink = false }: {
  viewer: Viewer; date: string; active: boolean; prayerId?: string;
  questions?: Application[]; sermon?: string; allowApplyLink?: boolean;
}) {
  const { t } = useLanguage();
  const label = t(prayerId ? "mxReflection" : "mxNotes");
  const hasApplications = !prayerId && !!questions?.length;
  const triggerLabel = hasApplications ? t("mxOpenNotes") : label;
  const NoteIcon = prayerId ? BookHeart : NotebookPen;
  const dialog = useRef<HTMLDialogElement>(null);
  const prayerOpener = useRef<HTMLButtonElement | null>(null);
  const [opened, setOpened] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [answers, select] = useState(false);
  const open = useCallback((application = false) => {
    const panel = dialog.current;
    if (!panel) return;
    select(application);
    if (panel.open) return;
    // Even a direct archive or sign-in link needs a Sharing entry underneath.
    const fragment = application && allowApplyLink && location.hash === "#apply" ? "#apply" : "#notes";
    if (location.hash !== fragment || history.state?.bulletinNote !== date) {
      history.replaceState(null, "", prayerId ? "#prayer-program" : "#sharing");
      history.pushState({ bulletinNote: date }, "", fragment);
    }
    setLoaded(true);
    setOpened(true);
    panel.showModal();
    panel.scrollTop = 0;
  }, [date, prayerId, allowApplyLink]);
  function dismiss() {
    if ((location.hash === "#notes" || location.hash === "#apply") && history.state?.bulletinNote === date) history.back();
    else dialog.current?.close();
  }
  useEffect(() => {
    function sync() {
      if (active && allowApplyLink && location.hash === "#apply") open(true);
      else if (active && location.hash === "#notes") open();
      else dialog.current?.close();
    }
    sync();
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, [active, open, allowApplyLink]);
  const path = prayerId ? "/prayer#notes" : "/bulletin?date=" + date + "#notes";
  return (
    <>
      {active && (
        <button type="button" className={prayerId ? "mx-note-trigger mx-reflection-trigger" : "mx-note-trigger"} aria-label={triggerLabel} title={triggerLabel}
          aria-haspopup="dialog" aria-expanded={opened} aria-controls="sermon-notes" onClick={(event) => {
            if (prayerId) prayerOpener.current = event.currentTarget;
            open(hasApplications);
          }}>
          <span role="status">{t("mxUnsaved")}</span>
          <NoteIcon size={23} aria-hidden />
          <small>{triggerLabel}</small>
        </button>
      )}
      <dialog ref={dialog} className="mx mx-notes" id="sermon-notes" aria-labelledby="sermon-notes-title"
        onCancel={(event) => { event.preventDefault(); dismiss(); }}
        onClose={() => {
          setOpened(false);
          // Chrome can clear native dialog focus when it follows #prayer-program.
          const trigger = prayerOpener.current;
          prayerOpener.current = null;
          if (trigger?.isConnected && location.hash === "#prayer-program" && document.activeElement === document.body) {
            trigger.focus();
          }
        }}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const rect = event.currentTarget.getBoundingClientRect();
          if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dismiss();
        }}>
        <div className="mx-note-panel">
          <header>
            <div>
              <h3 id="sermon-notes-title"><NoteIcon size={20} aria-hidden />{label}</h3>
              <small>{date}{sermon && " · " + sermon}</small>
            </div>
            <button type="button" aria-label={t("close")} title={t("close")} onClick={dismiss}>
              <X size={22} aria-hidden />
            </button>
          </header>
          {/* Keep the revision queue alive when the dialog closes during an autosave. */}
          {loaded && (typeof viewer === "string" ? (
            <Login viewer={viewer} path={path} note={prayerId ? "prayer" : "bulletin"} />
          ) : (
            <PrivateBoundary actor={viewer} key={viewer.account + viewer.member + date}>
              <LoadNote actor={viewer} date={date} edition={prayerId} active={active && opened}
                questions={questions} tabs={{ answers, select }} />
              {!prayerId && <GroupPrayerPanel actor={viewer} active={active && opened} title={t("mxNoteGroupPrayers")} />}
            </PrivateBoundary>
          ))}
          {(!prayerId || typeof viewer === "object") && (
            <Link className="mx-note-archive-link" href={noteArchivePath(prayerId ? "reflection" : "sermon")} prefetch={false}>
              <NoteIcon size={20} aria-hidden />{t(prayerId ? "mxReflectionArchive" : "mxSermonArchive")}
            </Link>
          )}
        </div>
      </dialog>
    </>
  );
}

function LoadNote({
  actor,
  date,
  edition,
  active = true,
  back,
  questions,
  tabs,
}: {
  questions?: Application[];
  tabs?: NoteTabs;
  actor: Actor;
  date?: string;
  edition?: string;
  active?: boolean;
  back?: () => void;
}) {
  const [note, setNote] = useState<Note>();
  const [error, setError] = useState<MessageKey>();
  const [version, reload] = useState(0);
  useEffect(() => {
    let current = true;
    invoke<Note>(actor, date && edition ? "reflection" : date ? "current" : "note", { date, edition }).then(
      (value) => {
        if (current) setNote(value);
      },
      (e) => {
        if (current) setError(errorKey(e));
      },
    );
    return () => {
      current = false;
    };
  }, [actor, date, edition, version]);
  const reset = useCallback(() => {
    setNote(undefined);
    setError(undefined);
    reload((v) => v + 1);
  }, []);
  if (!note)
    return (
      <>
        <Status error={error} reload={reset} />
        {back && (
          <button onClick={back}>
            <Back />
          </button>
        )}
      </>
    );
  return <NoteEditor actor={actor} note={note} active={active} reset={reset} back={back} questions={questions} tabs={tabs} />;
}

function Back() {
  const { t } = useLanguage();
  return <>{t("mxBack")}</>;
}

function NoteEditor({
  actor,
  note,
  active,
  reset,
  back,
  questions,
  tabs,
}: {
  questions?: Application[];
  tabs?: NoteTabs;
  actor: Actor;
  note: Note;
  active: boolean;
  reset: () => void;
  back?: () => void;
}) {
  const { t, locale } = useLanguage();
  const [text, setText] = useState(() => ({
    body: note.body,
    applications: note.prayer ? [] : reconcileApplications(questions, note.applications),
  }));
  const [saved, setSaved] = useState(text);
  const [archiveAnswers, selectArchive] = useState(!note.body.trim());
  const { answers, select } = tabs ?? { answers: archiveAnswers, select: selectArchive };
  const hasQuestions = text.applications.length > 0;
  const total = text.applications.reduce((sum, item) => sum + item.answer.length, 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey>();
  const [removing, setRemoving] = useState(false);
  const [hidden, setHidden] = useState(false);
  const ref = useRef({
    value: text,
    saved: text,
    revision: note.revision,
    saving: null as Promise<void> | null,
    blocked: false,
  });
  const dirty = hasEdits(text, saved);
  usePwaUpdateBlocker(dirty || busy || removing);
  const blank = !hasContent(text);
  function change(next: typeof text) {
    ref.current.value = next;
    setText(next);
  }
  // One in-flight revision. A later keystroke queues the latest snapshot, never a stale write.
  const flush = useCallback(
    function save(keepalive = false): Promise<void> {
      const state = ref.current;
      // A blur can start the save just before a link click. Both await the same revision queue.
      if (state.saving) return state.saving;
      if (state.blocked || state.value === state.saved || !hasContent(state.value)) return Promise.resolve();
      setBusy(true);
      setError(undefined);
      const snapshot = state.value;
      state.saving = invoke<{ revision: string }>(
        actor,
        "save",
        { edition: note.edition, revision: state.revision, body: snapshot.body, prayer: note.prayer,
          applications: note.prayer ? undefined : snapshot.applications },
        keepalive,
      ).then(result => {
        state.saved = snapshot;
        state.revision = result.revision;
        setSaved(snapshot);
      }).catch(e => {
        state.blocked = true;
        setError(errorKey(e) === "mxConflict" ? "mxConflict" : "mxFailure");
      }).finally(() => {
        state.saving = null;
        setBusy(false);
        if (!state.blocked && state.value !== snapshot) return save(true);
      });
      return state.saving;
    },
    [actor, note.edition, note.prayer],
  );
  useEffect(() => {
    if (!dirty || error || removing) return;
    const timer = window.setTimeout(() => void flush(), active ? 900 : 0);
    return () => window.clearTimeout(timer);
  }, [text, dirty, error, active, removing, flush]);
  const [resume, requestResume] = useState(0);
  useEffect(() => {
    let disposed = false;
    const visibility = () => {
      if (document.hidden) {
        setHidden(true);
        void flush(true);
        return;
      }
      const revision = ref.current.revision;
      invoke<Note>(actor, revision ? "note" : note.prayer ? "reflection" : "current", { edition: note.edition, date: note.date }).then(
        (current) => {
          if (disposed || document.hidden) return;
          const state = ref.current;
          if (
            !state.saving &&
            revision === state.revision &&
            (current.edition !== note.edition || current.revision !== state.revision)
          ) {
            if (!hasEdits(state.value, state.saved)) {
              reset();
              return;
            }
            state.blocked = true;
            setError("mxConflict");
          }
          setHidden(false);
          setError((old) => (old === "mxUnavailable" ? undefined : old));
        },
        () => {
          if (!disposed) setError("mxUnavailable");
        },
      );
    };
    const unsaved = () => !!ref.current.saving || hasEdits(ref.current.value, ref.current.saved);
    const leave = (e: BeforeUnloadEvent) => {
      if (unsaved()) {
        void flush(true);
        e.preventDefault();
        e.returnValue = true;
      }
    };
    let navigating = false;
    const navigate = (e: MouseEvent) => {
      const link =
        e.target instanceof Element && e.target.closest<HTMLAnchorElement>('a[href]:not([target="_blank"])');
      if (unsaved() && link) {
        e.preventDefault();
        e.stopPropagation();
        if (navigating) return;
        navigating = true;
        void flush(true).then(() => {
          navigating = false;
          if (!disposed && !unsaved() && link.origin === location.origin) location.assign(link.href);
        });
      }
    };
    const finish = () => void flush(true);
    window.addEventListener("beforeunload", leave);
    window.addEventListener("pagehide", finish);
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("click", navigate, true);
    if (resume) visibility();
    return () => {
      disposed = true;
      finish();
      window.removeEventListener("beforeunload", leave);
      window.removeEventListener("pagehide", finish);
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("click", navigate, true);
    };
  }, [actor, flush, note.date, note.edition, note.prayer, reset, resume]);
  async function remove() {
    if (ref.current.saving || !window.confirm(t(hasQuestions ? "mxDeleteWithAnswers" : "mxDeleteNote"))) return;
    ref.current.blocked = true;
    setRemoving(true);
    try {
      await invoke(actor, "delete", { edition: note.edition, revision: ref.current.revision });
      (back || reset)();
    } catch (e) {
      setRemoving(false);
      setError(errorKey(e));
    }
  }
  function discard(action: () => void) {
    if (busy || (dirty && !window.confirm(t("mxDiscard")))) return;
    ref.current.blocked = true;
    action();
  }
  if (hidden) return <Status error={error} reload={() => requestResume((v) => v + 1)} />;
  return (
    <div className="mx-editor" data-pwa-managed data-save-blocked={dirty && (blank || !!error) || undefined}>
      {back && (
        <>
          <button type="button" disabled={busy} onClick={() => discard(back)}>
            <Back />
          </button>
          <Heading eyebrow={t(note.prayer ? "mxReflection" : "mxNotes") + " · " + note.date} title={note.title} wave={false} />
        </>
      )}
      {hasQuestions && <div className="mx-note-tabs" role="group" aria-label={t("mxNotes")}>
        <button type="button" aria-pressed={!answers} onClick={() => select(false)}>{t("mxMemoTab")}</button>
        <button type="button" aria-pressed={answers} onClick={() => select(true)}>{t("mxApplyTab")}</button>
      </div>}
      <div className="mx-note-status">
        <small>
          <LockKeyhole size={16} aria-hidden />
          {t(hasQuestions ? "mxPrivateShort" : "mxPrivate")}
        </small>
        <small role="status">
          {busy ? (
            t("mxSaving")
          ) : error ? null : dirty ? (
            t(blank ? "mxEmptyText" : "mxDirty")
          ) : hasContent(saved) ? (
            <>
              <Check size={16} aria-hidden />
              {t("mxSaved")}
            </>
          ) : null}
        </small>
      </div>
      {error && (
        <div role="alert">
          {t(error)}{" "}
          <button
            type="button"
            onClick={() => {
              if (error === "mxConflict") discard(reset);
              else {
                ref.current.blocked = false;
                setError(undefined);
                void flush();
              }
            }}
          >
            {t(error === "mxConflict" ? "mxReload" : "mxRetry")}
          </button>
        </div>
      )}
      {hasQuestions && answers ? <>
        {text.applications.map((item, index) => (
          <label className="mx-answer" key={index}>
            <span className="mx-prompt">
              <b>{questions?.length && index >= questions.length ? t("mxPreviousPrompt") : "Q" + (index + 1)}</b>
              <span>{locale === "en" && item.en || item.question}</span>
            </span>
            <textarea rows={3} maxLength={Math.max(item.answer.length, 10000 - total + item.answer.length)}
              value={item.answer} placeholder={t("mxAnswer")}
              autoComplete="off" disabled={removing} onBlur={() => void flush()}
              onChange={event => change({ ...text, applications: text.applications.map((row, i) =>
                i === index ? { ...row, answer: event.target.value } : row) })} />
          </label>
        ))}
        {total >= 10000 && <small role="status">{t("mxAnswerLimit")}</small>}
      </> : <label>
        <span>{t("mxHint")}</span>
        <textarea aria-label={t(note.prayer ? "mxReflection" : "mxNotes")}
          rows={back ? 12 : 6} maxLength={10000} autoComplete="off" spellCheck={false}
          disabled={removing} value={text.body} onChange={event => change({ ...text, body: event.target.value })}
          onBlur={() => void flush()} />
      </label>}
      <div className="mx-tools">
        {back &&
          (note.current ? (
            note.prayer ? <Link href={"/prayer?id=" + note.edition + "#notes"}>{t("mxPrayer")}</Link> :
            <Link href={"/bulletin?date=" + note.date + "#notes"}>{t("mxBulletin")}</Link>
          ) : (
            <small>{t(note.prayer ? "mxUnavailable" : "mxPast")}</small>
          ))}
        {hasContent(saved) && (
          <button type="button" disabled={busy || removing} onClick={remove}>
            <Trash2 size={16} aria-hidden />
            {t("mxDelete")}
          </button>
        )}
      </div>
    </div>
  );
}

const noteHistoryLabels = { all: "mxNoteFilterAll", reflection: "mxNoteFilterReflection", sermon: "mxNoteFilterSermon" } as const;

export function Archive({ actor, recent = false, children, initialKind = "all" }: {
  actor: Actor;
  recent?: boolean;
  children?: ReactNode;
  initialKind?: NoteHistoryKind;
}) {
  const { t, locale } = useLanguage();
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchButton = useRef<HTMLButtonElement>(null);
  const searchId = useId();
  const [offset, setOffset] = useState(0);
  const [kind, setKind] = useState(initialKind);
  const [month, setMonth] = useState<string | null>(null);
  const [edition, select] = useState("");
  const listPosition = useRef(0);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const listId = useId();
  const list = usePrivate<Summary[] | { state: "legacy"; items: Summary[] }>(
    actor,
    recent ? "recent" : "filtered_archive",
    recent ? {} : { query, offset, kind, month },
    0,
    query ? 320 : 0,
  );
  const legacy = !!list.data && !Array.isArray(list.data);
  const notes = Array.isArray(list.data) ? list.data : list.data?.items;
  const filtered = !!query || (!legacy && month !== null);
  const recentList = useRecordsReturn(recent, !notes && !list.error);
  const selected = legacy ? "all" : kind;
  function closeSearch() {
    setSearchOpen(false);
    if (query) { setQuery(""); setOffset(0); }
    searchButton.current?.focus();
  }
  if (edition)
    return (
      <LoadNote
        key={edition}
        actor={actor}
        edition={edition}
        back={() => {
          select("");
          list.reload();
          requestAnimationFrame(() => window.scrollTo({ top: listPosition.current, behavior: "instant" }));
        }}
      />
    );
  return (
    <>
      {!recent && children}
      {recent ? (
        <>
          <CollectionHeading title={t("mxRecords")} />
          <h2 className="mx-recent-title">{t("mxRecent")}</h2>
        </>
      ) : (
        <>
          <CollectionHeading title={t("mxAllNotes")} headingRef={listHeading}>
            {!legacy && <HistoryMonthPicker compact value={month} change={(next) => {
              if (month !== next) { setMonth(next); setOffset(0); }
            }} />}
            <button type="button" ref={searchButton} aria-expanded={searchOpen} aria-controls={searchId}
              aria-label={t(searchOpen ? "close" : "mxSearch")} title={t(searchOpen ? "close" : "mxSearch")}
              onClick={() => searchOpen ? closeSearch() : setSearchOpen(true)}>
              {searchOpen ? <X size={21} aria-hidden /> : <Search size={21} aria-hidden />}
            </button>
          </CollectionHeading>
          <div id={searchId} hidden={!searchOpen}>
            {searchOpen && <input
              className="mx-note-history-search"
              type="search"
              autoFocus
              onKeyDown={e => { if (e.key === "Escape" && !e.nativeEvent.isComposing) closeSearch(); }}
              aria-label={t("mxSearch")}
              placeholder={t("mxSearch")}
              autoComplete="off"
              spellCheck={false}
              maxLength={150}
              value={query}
              onChange={(e) => { setQuery(e.target.value); setOffset(0); }}
            />}
          </div>
          {!legacy && (
            <div className="mx-note-history-filters" role="group" aria-label={t("mxNoteFilterKind")}>
              {noteHistoryKinds.map(option => (
                <button key={option} type="button" aria-pressed={kind === option} aria-controls={listId}
                  onClick={() => {
                    if (kind === option) return;
                    setKind(option);
                    setOffset(0);
                    if (window.location.pathname === "/space/notes") {
                      window.history.replaceState(null, "", noteArchivePath(option));
                    }
                  }}>
                  {t(noteHistoryLabels[option])}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {!recent && !legacy && month && <HistoryMonthReset month={month} onReset={() => { setMonth(null); setOffset(0); }} />}
      <div ref={recentList} id={listId} className={recent ? "mx-recent-list" : "mx-note-history-list"} aria-busy={!notes && !list.error}>
        {!notes ? <Status error={list.error} reload={list.reload} /> : (
          <>
            {!notes.length && recent && <div className="mx-note-starters">
              <Link href="/bulletin#notes" prefetch={false}>{t("mxThis")}</Link>

            </div>}
            {!notes.length && !recent && (
              <p>
                {t(filtered || offset ? "mxNoMatch" : "mxNoNote")}{" "}
                {!filtered && !offset && selected !== "reflection" && <Link href="/bulletin#notes" prefetch={false}>{t("mxThis")}</Link>}
                {!filtered && !offset && selected === "all" && " · "}
                {!filtered && !offset && selected !== "sermon" && <Link href="/prayer#notes" prefetch={false}>{t("mxPrayer")}</Link>}
              </p>
            )}
            {(recent ? notes.slice(0, 2) : notes).map((n, i) => {
              const day = new Date(n.date + "T12:00:00Z");
              const Icon = n.prayer ? BookHeart : NotebookPen;
              const group = (legacy || !month) && n.date.slice(0, 7) !== notes[i - 1]?.date.slice(0, 7);
              return (
                <div key={n.edition}>
                  {!recent && group && (
                    <h2 className="mx-meta">
                      {day.toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" })}
                    </h2>
                  )}
                  <button type="button" className="mx-entry" data-tone={n.prayer ? "mint" : "gold"} onClick={() => {
                    listPosition.current = window.scrollY;
                    select(n.edition);
                    window.scrollTo({ top: 0, behavior: "instant" });
                  }}>
                    {recent && <Icon size={19} aria-hidden />}
                    <span>
                      <b>{t(n.prayer ? "mxNoteFilterReflection" : "mxNoteFilterSermon")}</b>
                      <strong>{n.title}</strong>
                      {!recent && n.excerpt && <small>{n.excerpt}</small>}
                    </span>
                    <time dateTime={n.date} aria-label={day.toLocaleDateString(locale, { dateStyle: "full", timeZone: "UTC" })}>
                      {n.date.slice(5).replace("-", ".")}
                    </time>
                  </button>
                </div>
              );
            })}
            {!recent && (
              <>
                <Pager page={offset} size={12} more={notes.length === 12} change={(next) => {
                  listHeading.current?.focus();
                  setOffset(next);
                }} />
                <small className="mx-note-privacy">
                  <LockKeyhole size={16} aria-hidden /> {t("mxPrivate")}
                </small>
              </>
            )}
          </>
        )}
      </div>
      {recent && children}
    </>
  );
}
