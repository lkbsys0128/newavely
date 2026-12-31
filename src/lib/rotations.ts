"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import { startVisibleRead } from "./visible-read";

export const rotationLabels = { prayer: "prayerRotation", qt: "qtRotation" } as const;
export type RotationKind = keyof typeof rotationLabels;
export type RotationSummary = { kind: RotationKind; next: string };
export type Participant = { id: string; name: string | null; group?: string };
export type Turn = { day: string; pos: number };
export type Rotation = RotationSummary & {
  revision: number; editor: boolean; people: Participant[]; mine: number; turns: Turn[];
};
type Board = { today: string; lists: Rotation[]; setup: RotationKind[] };

export function formatTurn(day: string, locale: string) {
  return new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", {
    month: "short", day: "numeric", weekday: "short", timeZone: "UTC",
  }).format(new Date(day));
}

export function useRotations(summary: true, enabled: boolean): { lists: RotationSummary[] } | null | undefined;
export function useRotations(summary: false, enabled: boolean, revision: number): Board | null | undefined;
export function useRotations(summary: boolean, enabled: boolean, revision = 0) {
  const [state, setState] = useState<{ version: number; data: Board | null }>();
  useEffect(() => {
    if (!enabled) return;
    const stop = startVisibleRead({
      delay: 0, interval: 0, timeout: 12000,
      async read(signal) {
        const { data, error } = await createClient().rpc("member_rotations", { p_summary: summary }).abortSignal(signal);
        if (error || !Array.isArray(data?.lists)) throw new Error("unavailable");
        return data;
      },
      receive: data => setState({ version: revision, data }),
      onError: () => setState({ version: revision, data: null }),
      clearPrivate: () => setState(undefined),
    });
    return () => { stop(); setState(undefined); };
  }, [summary, enabled, revision]);
  return enabled && state?.version === revision ? state.data : undefined;
}
