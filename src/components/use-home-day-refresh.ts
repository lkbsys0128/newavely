"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

// The heading has a Seattle clock. Birthdays, events and deadlines are server snapshots.
export function useHomeDayRefresh(serverDay: string, today: string) {
  const router = useRouter();
  const requested = useRef<string | null>(null);
  useEffect(() => {
    if (serverDay === today) {
      requested.current = null;
      return;
    }

    let timer: number | undefined;
    function cancel() {
      window.clearTimeout(timer);
      timer = undefined;
    }
    function needsRefresh() {
      return !document.hidden && navigator.onLine && requested.current !== today &&
        document.documentElement.dataset.seattleDate === today;
    }
    function schedule() {
      if (!needsRefresh()) return cancel();
      if (timer !== undefined) return;
      // Back can briefly remount a stale snapshot while WebKit starts a document reload.
      // Let that navigation take over before starting a competing RSC refresh.
      timer = window.setTimeout(() => {
        timer = undefined;
        if (!needsRefresh()) return;
        requested.current = today;
        router.refresh();
      }, 750);
    }

    schedule();
    document.addEventListener("visibilitychange", schedule);
    window.addEventListener("online", schedule);
    window.addEventListener("pageshow", schedule);
    window.addEventListener("pagehide", cancel);
    return () => {
      cancel();
      document.removeEventListener("visibilitychange", schedule);
      window.removeEventListener("online", schedule);
      window.removeEventListener("pageshow", schedule);
      window.removeEventListener("pagehide", cancel);
    };
  }, [router, serverDay, today]);
}
