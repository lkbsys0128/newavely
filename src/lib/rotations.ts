"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import { startVisibleRead } from "./visible-read";

export const rotationLabels = { prayer: "prayerRotation", qt: "qtRotation" } as const;
export type RotationKind = keyof typeof rotationLabels;
export type RotationSummary = {
  kind: RotationKind;
  next: string;
  upcoming: boolean;
  pair: { day: string; name: string | null }[];
};
export type Participant = { id: string; name: string | null; group?: string; manager?: boolean; rosterOnly?: boolean };
export type Turn = { day: string; pos: number };
export type Rotation = RotationSummary & {
  canRequest: boolean;
  requests: { id: string; requester: number; partner: number; original: string; proposed: string }[];
  revision: number; editor: boolean; people: Participant[]; mine: number; turns: Turn[];
};
type Board = { today: string; lists: Rotation[]; setup: RotationKind[] };

export function rotationCaption(list: RotationSummary, index: number, locale: string) {
  const ko = locale === "ko";
  if (list.upcoming) return (ko ? ["첫 순서", "다음 순서"] : ["First", "Following"])[index];
  if (list.kind === "prayer") return (ko ? ["이번 주일", "다음 주일"] : ["This Sunday", "Next Sunday"])[index];
  return (ko ? ["현재 담당", "다음 담당"] : ["Current", "Next"])[index];
}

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
