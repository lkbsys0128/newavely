"use client";

import { useEffect, useLayoutEffect } from "react";
import { trackHomeInstall } from "@/lib/pwa-install";
import { holdPwaUpdate, watchPwaUpdates } from "@/lib/pwa-update";

export function PwaUpdate({ revision }: { revision?: string }) {
  useEffect(trackHomeInstall, []);
  useEffect(() => {
    if (revision) return watchPwaUpdates(revision);
  }, [revision]);
  return null;
}

export function usePwaUpdateBlocker(blocked: boolean) {
  useLayoutEffect(() => {
    if (blocked) return holdPwaUpdate();
  }, [blocked]);
}
