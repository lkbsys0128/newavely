"use client";

import { useEffect, useEffectEvent } from "react";
import type { Actor, GroupPrayers } from "@/lib/member-space";
import { groupPrayerReading } from "@/lib/group-prayer-reading";
import { Status, usePrivate } from "./common";
import { PrayerWindow, PrayerReading } from "./group-prayer-reader";

export function GroupPrayerMoment({ actor }: { actor: Actor }) {
  return (
    <PrayerWindow key={actor.account + ":" + actor.member}>
      <PrivateReading actor={actor} />
    </PrayerWindow>
  );
}

// PrayerWindow mounts this component only after an explicit open. Closing
// disposes of the response, the pending request and the expiry timer.
function PrivateReading({ actor }: { actor: Actor }) {
  const { data, error, refreshing, reload } = usePrivate<GroupPrayers>(actor, "group_prayers");
  const reading = data && !refreshing ? groupPrayerReading(data) : null;
  const expiresIn = reading?.expiresIn;
  const refresh = useEffectEvent(reload);
  useEffect(() => {
    if (!expiresIn || !Number.isFinite(expiresIn)) return;
    const timer = window.setTimeout(() => refresh(), expiresIn);
    return () => window.clearTimeout(timer);
  }, [data, expiresIn]);

  if (!data || refreshing) return <Status error={error} reload={reload} />;
  if (data.scope && !reading) return <Status error="mxUnavailable" reload={reload} />;
  return <PrayerReading reading={reading} refresh={reload} />;
}
