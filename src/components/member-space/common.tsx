"use client";

import Link from "next/link";
import { useEffect, useState, useRef, type ReactNode } from "react";
import { ArrowUpRight, type LucideIcon } from "lucide-react";
import type { Actor, Viewer } from "@/lib/member-space";
import type { MessageKey } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/browser";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { useLanguage } from "../language-provider";
import { WaveLine } from "../wave-line";

const messages: Record<string, MessageKey> = {
  invalid: "mxInvalid",
  correction: "mxCorrection",
  limited: "mxLimited",
  changed: "mxChanged",
  conflict: "mxConflict",
  unavailable: "mxUnavailable",
};

export async function invoke<T>(actor: Actor, op: string, args: object = {}, keepalive = false): Promise<T> {
  const response = await fetch("/api/member-space", {
    method: "POST",
    cache: "no-store",
    keepalive,
    credentials: "same-origin",
    headers: { "content-type": "application/json", "x-newavely": "member" },
    body: JSON.stringify({ ...actor, op, args }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json();
  if (!response.ok || data.error) throw new Error(data.error || "retry");
  return data;
}

export function errorKey(error: unknown): MessageKey {
  return error instanceof Error && Object.hasOwn(messages, error.message)
    ? messages[error.message]
    : "mxError";
}

export function usePrivate<T>(actor: Actor, op: string, args: object = {}, poll = 0, delay = 0) {
  const key = JSON.stringify([actor, op, args]);
  const [version, refresh] = useState(0);
  const [result, set] = useState<{ key: string; data?: T; error?: MessageKey }>();
  useEffect(() => {
    let current = true,
      sequence = 0;
    const load = () => {
      const token = ++sequence;
      if (document.hidden) {
        set(undefined);
        return;
      }
      const [who, action, input] = JSON.parse(key);
      invoke<T>(who, action, input).then(
        (data) => {
          if (current && token === sequence) set({ key, data });
        },
        (error) => {
          if (current && token === sequence) set({ key, error: errorKey(error) });
        },
      );
    };
    const timer = window.setTimeout(load, delay);
    const interval = poll ? window.setInterval(load, poll) : undefined;
    document.addEventListener("visibilitychange", load);
    return () => {
      current = false;
      window.clearTimeout(timer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", load);
    };
  }, [key, version, poll, delay]);
  return { ...(result?.key === key ? result : {}), reload: () => refresh((v) => v + 1) };
}

export function PrivateBoundary({ actor, children }: { actor: Actor; children: ReactNode }) {
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    const resume = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    window.addEventListener("pageshow", resume);
    const sub = hasSupabaseEnv()
      ? createClient().auth.onAuthStateChange((event, session) => {
          if (event === "SIGNED_OUT" || (session && session.user.id !== actor.account)) setExpired(true);
        }).data.subscription
      : null;
    return () => {
      sub?.unsubscribe();
      window.removeEventListener("pageshow", resume);
    };
  }, [actor.account]);
  return expired ? <Login viewer="guest" path="/space" /> : children;
}

export function Login({
  viewer,
  path,
  note = false,
}: {
  viewer: "pending" | "guest";
  path: string;
  note?: boolean;
}) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function signIn() {
    if (busy) return;
    setFailed(false);
    setBusy(true);
    try {
      document.cookie =
        "newavely-return=" +
        encodeURIComponent(path) +
        "; Path=/; Max-Age=600; SameSite=Lax" +
        (location.protocol === "https:" ? "; Secure" : "");
      const { error } = await createClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: location.origin + "/auth/callback" },
      });
      if (error) throw error;
    } catch {
      setBusy(false);
      setFailed(true);
    }
  }
  return (
    <div className="mx-login" id={path === "/" ? "sign-in" : undefined}>
      {note && <strong>{t("mxWrite")}</strong>}
      <p>{t(viewer === "pending" ? "mxPending" : note ? "mxWriteSub" : path === "/" ? "homeRegistrationNote" : "mxGuest")}</p>
      {viewer === "pending" ? (
        <Link className="mx-primary" href="/">
          {t("mxConnect")}
        </Link>
      ) : (
        <button className={path === "/" ? "google-button" : "mx-primary"} type="button" disabled={busy} aria-busy={busy} onClick={signIn}>
          {t(busy ? "homeSigningIn" : note ? "mxSignWrite" : path === "/" ? "homeGoogleSignIn" : "mxSign")}
        </button>
      )}
      {failed && <p role="alert">{t("homeSignInError")}</p>}
    </div>
  );
}

export function Gate({
  viewer,
  path,
  children,
}: {
  viewer: Viewer;
  path: string;
  children: (actor: Actor) => ReactNode;
}) {
  return typeof viewer === "string" ? (
    <Login viewer={viewer} path={path} />
  ) : (
    <PrivateBoundary key={viewer.account + viewer.member} actor={viewer}>
      {children(viewer)}
    </PrivateBoundary>
  );
}

export function Status({ error, reload }: { error?: MessageKey; reload: () => void }) {
  const { t } = useLanguage();
  return error ? (
    <div role="alert">
      {t(error)}{" "}
      <button type="button" onClick={reload}>
        {t("mxRetry")}
      </button>
    </div>
  ) : (
    <p role="status">{t("mxLoading")}</p>
  );
}

export function Heading({
  eyebrow,
  title,
  subtitle,
  wave = true,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  wave?: boolean;
}) {
  return (
    <header className="mx-heading">
      <p className="mx-meta">{eyebrow}</p>
      <h1>{title}</h1>
      {subtitle && <p>{subtitle}</p>}
      {wave && <WaveLine />}
    </header>
  );
}

export function Row({
  href,
  icon: Icon,
  title,
  sub,
  onClick,
}: {
  href?: string;
  icon: LucideIcon;
  title: string;
  sub?: string;
  onClick?: () => void;
}) {
  const content = (
    <>
      <Icon aria-hidden size={22} />
      <span>
        <strong>{title}</strong>
        {sub && <small>{sub}</small>}
      </span>
      <ArrowUpRight aria-hidden size={20} />
    </>
  );
  return href ? (
    <Link href={href} className="mx-row">
      {content}
    </Link>
  ) : (
    <button type="button" className="mx-row" onClick={onClick}>
      {content}
    </button>
  );
}

export function Pager({
  page,
  size,
  more,
  change,
}: {
  page: number;
  size: number;
  more: boolean;
  change: (offset: number) => void;
}) {
  const { t } = useLanguage();
  return (
    <div className="mx-tools">
      {page > 0 && (
        <button type="button" onClick={() => change(page - size)}>
          {t("mxPrev")}
        </button>
      )}
      {more && (
        <button type="button" onClick={() => change(page + size)}>
          {t("mxMore")}
        </button>
      )}
    </div>
  );
}

export function useMutation(actor: Actor) {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey>();
  async function run<T>(op: string, args: object, success: (result: T) => void) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(undefined);
    try {
      success(await invoke<T>(actor, op, args));
    } catch (e) {
      setError(errorKey(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return { run, busy, error };
}
