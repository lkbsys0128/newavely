import { useState, useSyncExternalStore } from "react";
import { pointMode, type PointMode } from "@/lib/worship-cue-personal";

function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  return () => window.removeEventListener("storage", notify);
}

// The saved value is only a display choice, never a role, name, or Sunday's schedule.
export function usePointMode(key: string | undefined, hasFocus: boolean, lead: boolean) {
  const storageKey = key && "newavely-cue-mode-v1-"+key;
  const [temporary, setTemporary] = useState<PointMode>();
  const saved = useSyncExternalStore(subscribe, () => {
    try { return storageKey ? localStorage.getItem(storageKey) : null; }
    catch { return null; }
  }, () => null);
  function choose(mode: PointMode) {
    setTemporary(mode);
    if (storageKey) {
      try { localStorage.setItem(storageKey,mode); } catch { /* Keep the in-page selection. */ }
    }
  }
  return { mode:pointMode(hasFocus,lead,temporary ?? saved), choose };
}
