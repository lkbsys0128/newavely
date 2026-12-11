"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { getReadAttendanceIds } from "@/lib/attendance-read-state";
import type { AttendanceEvent } from "@/lib/types";

const changedEvent = "newavely:attendance-read-state";
const serverSnapshot = () => null;

export function useAttendanceReadState(userId: string, events: AttendanceEvent[], selectedId: string | null) {
  const storageKey = `newavely:read-attendance-events:${userId}`;
  const subscribe = useCallback((notify: () => void) => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === storageKey) notify();
    };
    const onLocal = (event: Event) => {
      if ((event as CustomEvent<string>).detail === storageKey) notify();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(changedEvent, onLocal);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(changedEvent, onLocal);
    };
  }, [storageKey]);
  const getSnapshot = useCallback(() => {
    try { return window.localStorage.getItem(storageKey); } catch { return null; }
  }, [storageKey]);
  const raw = useSyncExternalStore(subscribe, getSnapshot, serverSnapshot);
  const readIds = useMemo(() => getReadAttendanceIds(raw, events, selectedId), [raw, events, selectedId]);

  useEffect(() => {
    try {
      // Merge with the latest storage value so another tab's read marks survive.
      const current = window.localStorage.getItem(storageKey);
      const next = JSON.stringify([...getReadAttendanceIds(current, events, selectedId)]);
      if (current === next) return;
      window.localStorage.setItem(storageKey, next);
      window.dispatchEvent(new CustomEvent(changedEvent, { detail: storageKey }));
    } catch {
      // Storage denial must not prevent attendance entry.
    }
  }, [raw, events, selectedId, storageKey]);
  return readIds;
}
