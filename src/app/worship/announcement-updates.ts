"use client";

import { useEffect, useState } from "react";

// Same-browser hint only. Never broadcast the announcements, fetch on a
// timer, or treat a notification as permission to read or replace an edit.
export function notifyAnnouncementUpdate(day: string) {
  try {
    const channel = new BroadcastChannel("newavely:ads:" + day);
    channel.postMessage("changed");
    channel.close();
  } catch { /* Manual refresh also works without a channel. */ }
}

export function useAnnouncementUpdate(day: string, enabled: boolean) {
  const [changed, setChanged] = useState("");
  useEffect(() => {
    if (!enabled || typeof BroadcastChannel === "undefined") return;
    try {
      const channel = new BroadcastChannel("newavely:ads:" + day);
      channel.onmessage = e => { if (e.data === "changed") setChanged(day); };
      return () => channel.close();
    } catch { /* Browser policy can block cross-tab messages. */ }
  }, [day, enabled]);
  return [changed === day, () => setChanged("")] as const;
}
