"use client";

import { useEffect, useEffectEvent } from "react";
import type { Actor, GroupPrayers } from "@/lib/member-space";
import { groupPrayerReading } from "@/lib/group-prayer-reading";
import { PrivateBoundary, Status, usePrivate } from "./common";
import { PrayerWindow, PrayerReading } from "./group-prayer-reader";

export function GroupPrayerMoment({ actor }: { actor: Actor }) {
  return (
    <PrayerWindow key={actor.account + ":" + actor.member}>
      <PrivateReading actor={actor} />
    </PrayerWindow>
  );
}

// Community pages already have a Gate. The postcard needs its own session
// boundary, mounted only while the private reader is on screen.
export function HomeGroupPrayer({ actor }: { actor: Actor }) {
  return <PrivateBoundary key={actor.account + ":" + actor.member} actor={actor}>
    <PrivateReading actor={actor} />
  </PrivateBoundary>;
}

// Closing either reader disposes of the response, pending request and timer.
function PrivateReading({ actor }: { actor: Actor }) {
  const { data, error, refreshing, reload, elapsedMs } = usePrivate<GroupPrayers>(actor, "group_prayers");
  const reading = data && !refreshing ? groupPrayerReading(data, elapsedMs) : null;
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
