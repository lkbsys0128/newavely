"use client";

import { HealthInputHint } from "@/components/health-input-hint";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Check, ChevronRight, LockKeyhole, NotebookPen, NotebookText, Trash2, X } from "lucide-react";
import { noteHistoryKinds, type Actor, type Note, type NoteHistoryKind, type Summary, type Viewer } from "@/lib/member-space";
import type { MessageKey } from "@/lib/i18n";
import { useLanguage } from "../language-provider";
import { Heading, Login, Pager, PrivateBoundary, Row, Status, errorKey, invoke, usePrivate } from "./common";
import { HistoryMonthPicker } from "./history-month-picker";

export function BulletinNotes({ viewer, date, active, prayerId }: { viewer: Viewer; date: string; active: boolean; prayerId?: string }) {
  const { t } = useLanguage();
  const label = t(prayerId ? "mxReflection" : "mxNotes");
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const open = useCallback(() => {
    const panel = dialog.current;
    if (!panel || panel.open) return;
    // Even a direct archive or sign-in link needs a Sharing entry underneath.
    if (location.hash !== "#notes" || history.state?.bulletinNote !== date) {
      history.replaceState(null, "", prayerId ? "#prayer-program" : "#sharing");
      history.pushState({ bulletinNote: date }, "", "#notes");
    }
    setLoaded(true);
    setOpened(true);
    panel.showModal();
    panel.scrollTop = 0;
  }, [date, prayerId]);
  function dismiss() {
    if (location.hash === "#notes" && history.state?.bulletinNote === date) history.back();
    else dialog.current?.close();
  }
  useEffect(() => {
    function sync() {
      if (active && location.hash === "#notes") open();
      else dialog.current?.close();
    }
    sync();
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, [active, open]);
  const path = prayerId ? "/prayer#notes" : "/bulletin?date=" + date + "#notes";
  return (
    <>
      {active && (
        <button type="button" className="mx-note-trigger" aria-label={label} title={label}
          aria-haspopup="dialog" aria-expanded={opened} aria-controls="sermon-notes" onClick={open}>
          <span role="status">{t("mxUnsaved")}</span>
          <NotebookPen size={23} aria-hidden />
        </button>
      )}
      <dialog ref={dialog} className="mx mx-notes" id="sermon-notes" aria-labelledby="sermon-notes-title"
        onCancel={(event) => { event.preventDefault(); dismiss(); }}
        onClose={() => setOpened(false)}
        onClick={(event) => { if (event.target === event.currentTarget) dismiss(); }}>
        <div className="mx-note-panel">
          <header>
            <h3 id="sermon-notes-title">{label}</h3>
            <button type="button" aria-label={t("close")} title={t("close")} onClick={dismiss}>
              <X size={22} aria-hidden />
            </button>
          </header>
          {/* Keep the revision queue alive when the dialog closes during an autosave. */}
          {loaded && (typeof viewer === "string" ? (
            <Login viewer={viewer} path={path} note={prayerId ? "prayer" : "bulletin"} />
          ) : (
            <PrivateBoundary actor={viewer} key={viewer.account + viewer.member + date}>
              <LoadNote actor={viewer} date={date} edition={prayerId} active={active && opened} />
            </PrivateBoundary>
          ))}
          {(!prayerId || typeof viewer === "object") && (
            <Row icon={NotebookText} title={t("mxArchive")} sub={t("mxArchiveSub")}
              href={prayerId ? "/space/notes?kind=reflection" : "/space/notes"} />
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
}: {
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
  return <NoteEditor actor={actor} note={note} active={active} reset={reset} back={back} />;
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
}: {
  actor: Actor;
  note: Note;
  active: boolean;
  reset: () => void;
  back?: () => void;
}) {
  const { t } = useLanguage();
  const noteHintId = useId();
  const [text, setText] = useState(note.body);
  const [saved, setSaved] = useState(note.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey>();
  const [removing, setRemoving] = useState(false);
  const [hidden, setHidden] = useState(false);
  const ref = useRef({
    value: note.body,
    saved: note.body,
    revision: note.revision,
    saving: false,
    blocked: false,
  });
  const dirty = text !== saved;
  const blank = !text.trim();
  // One in-flight revision. A later keystroke queues the latest snapshot, never a stale write.
  const flush = useCallback(
    async function save(keepalive = false) {
      const state = ref.current;
      if (state.saving || state.blocked || state.value === state.saved || !state.value.trim()) return;
      state.saving = true;
      setBusy(true);
      setError(undefined);
      const body = state.value;
      try {
        const result = await invoke<{ revision: string }>(
          actor,
          "save",
          { edition: note.edition, revision: state.revision, body, prayer: note.prayer },
          keepalive,
        );
        state.saved = body;
        state.revision = result.revision;
        setSaved(body);
      } catch (e) {
        state.blocked = true;
        setError(errorKey(e) === "mxConflict" ? "mxConflict" : "mxFailure");
      } finally {
        state.saving = false;
        setBusy(false);
        if (!state.blocked && state.value !== body) await save(true);
      }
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
            if (state.value === state.saved) {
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
    const unsaved = () => ref.current.saving || ref.current.saved !== ref.current.value;
    const leave = (e: BeforeUnloadEvent) => {
      if (unsaved()) {
        void flush(true);
        e.preventDefault();
        e.returnValue = true;
      }
    };
    const navigate = (e: MouseEvent) => {
      const link =
        e.target instanceof Element && e.target.closest<HTMLAnchorElement>('a[href]:not([target="_blank"])');
      if (unsaved() && link) {
        e.preventDefault();
        e.stopPropagation();
        void flush(true).then(() => {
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
    if (ref.current.saving || !window.confirm(t("mxDeleteNote"))) return;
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
    <div className="mx-editor" data-save-blocked={dirty && (blank || !!error) || undefined}>
      {back && (
        <>
          <button type="button" disabled={busy} onClick={() => discard(back)}>
            <Back />
          </button>
          <Heading eyebrow={note.date} title={note.title} wave={false} />
        </>
      )}
      <label>
        <span>{t("mxHint")}</span>
        <textarea
          aria-label={t(note.prayer ? "mxReflection" : "mxNotes")}
          aria-describedby={noteHintId}
          rows={back ? 12 : 6}
          maxLength={10000}
          autoComplete="off"
          spellCheck={false}
          disabled={removing}
          value={text}
          onChange={(event) => {
            ref.current.value = event.target.value;
            setText(event.target.value);
          }}
          onBlur={() => void flush()}
        />
      </label>
      <HealthInputHint id={noteHintId} />
      <div className="mx-note-status">
        <small>
          <LockKeyhole size={16} aria-hidden />
          {t("mxPrivate")}
        </small>
        <small role="status">
          {busy ? (
            t("mxSaving")
          ) : error ? null : dirty ? (
            t(blank ? "mxEmptyText" : "mxDirty")
          ) : saved ? (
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
      <div className="mx-tools">
        {back &&
          (note.current ? (
            note.prayer ? <Link href={"/prayer?id=" + note.edition + "#notes"}>{t("mxPrayer")}</Link> :
            <Link href={"/bulletin?date=" + note.date + "#notes"}>{t("mxBulletin")}</Link>
          ) : (
            <small>{t(note.prayer ? "mxUnavailable" : "mxPast")}</small>
          ))}
        {saved && (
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
  const filtered = !!query || (!legacy && (kind !== "all" || month !== null));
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
      {children}
      {recent ? (
        <h2 className="mx-meta">{t("mxRecent")}</h2>
      ) : (
        <>
          <header className="mx-history-header">
            <h1 className="mx-community-title" ref={listHeading} tabIndex={-1}>{t("mxAllNotes")}</h1>
            <p>{t("mxArchiveSub")}</p>
          </header>
          <div className="mx-history-toolbar mx-note-history-toolbar">
            <input
              className="mx-note-history-search"
              type="search"
              aria-label={t("mxSearch")}
              placeholder={t("mxSearch")}
              autoComplete="off"
              spellCheck={false}
              maxLength={150}
              value={query}
              onChange={(e) => { setQuery(e.target.value); setOffset(0); }}
            />
            {!legacy && <HistoryMonthPicker value={month} change={(next) => {
              if (month !== next) { setMonth(next); setOffset(0); }
            }} />}
          </div>
          {!legacy && (
            <div className="mx-history-filters mx-note-history-filters" role="group" aria-label={t("mxNoteFilterKind")}>
              {noteHistoryKinds.map(option => (
                <button key={option} type="button" aria-pressed={kind === option} aria-controls={listId}
                  onClick={() => { if (kind !== option) { setKind(option); setOffset(0); } }}>
                  {t(noteHistoryLabels[option])}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      <div id={listId} className={recent ? undefined : "mx-note-history-list"} aria-busy={!notes && !list.error}>
        {!notes ? <Status {...list} /> : (
          <>
            {!notes.length && (
              <p>
                {t(filtered || offset ? "mxNoMatch" : "mxNoNote")}{" "}
                {!filtered && !offset && <Link href="/bulletin#notes">{t("mxThis")}</Link>}
              </p>
            )}
            {notes.map((n, i) => {
              const day = new Date(n.date + "T12:00:00Z");
              const group = (legacy || !month) && n.date.slice(0, 7) !== notes[i - 1]?.date.slice(0, 7);
              return (
                <div key={n.edition}>
                  {!recent && group && (
                    <h2 className="mx-meta">
                      {day.toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" })}
                    </h2>
                  )}
                  <button type="button" className="mx-row mx-entry" onClick={() => {
                    listPosition.current = window.scrollY;
                    select(n.edition);
                    window.scrollTo({ top: 0, behavior: "instant" });
                  }}>
                    <time dateTime={n.date}>
                      {recent ? (
                        n.date.slice(5).replace("-", ".")
                      ) : (
                        <>
                          <b>{n.date.slice(8)}</b>
                          {day.toLocaleDateString(locale, { weekday: "short", timeZone: "UTC" })}
                        </>
                      )}
                    </time>
                    <span>
                      {(recent || legacy || kind === "all") && <small>{t(n.prayer ? "mxReflection" : "mxNotes")}</small>}
                      <strong>{n.title}</strong>
                      {!recent && <small>{n.excerpt}</small>}
                    </span>
                    <ChevronRight size={20} aria-hidden />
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
                <small>
                  <LockKeyhole size={16} aria-hidden /> {t("mxPrivate")}
                </small>
              </>
            )}
          </>
        )}
      </div>
    </>
  );
}
