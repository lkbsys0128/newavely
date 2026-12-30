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
    function refresh() {
      if (document.hidden || !navigator.onLine || requested.current === today) return;
      // The tab may have slept through several dates. Wait for the latest clock snapshot.
      if (document.documentElement.dataset.seattleDate !== today) return;
      requested.current = today;
      router.refresh();
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [router, serverDay, today]);
}
