"use client";

import { useLayoutEffect, useState } from "react";

type Snapshot<T> = {
  account: string;
  list: string;
  origin: string;
  detail: string;
  value: T;
  scrollY: number;
  expires: number;
  visitedDetail: boolean;
};

// One short-lived, tab-memory-only return. Never put roster search text in a URL,
// history state, storage or server request. Only existing member detail links save it.
let pendingReturn: Snapshot<unknown> | undefined;
const lifetime = 10 * 60_000;

function originKey() {
  return location.pathname + location.search;
}

export function retainListReturn(pathname: string, search: string) {
  if (!pendingReturn) return;
  const current = pathname + (search ? "?" + search : "");
  if (pendingReturn.expires < Date.now()) clearListReturn();
  else if (pathname === pendingReturn.detail) pendingReturn.visitedDetail = true;
  // A restored App Router segment may already be mounted. Discard the old
  // snapshot after its layout effects, even when it did not need to read it.
  else if (current !== pendingReturn.origin || pendingReturn.visitedDetail) clearListReturn();
}

export function clearListReturn() {
  pendingReturn = undefined;
}

export function useListReturn<T>(account: string, list: string) {
  const [snapshot] = useState(() => {
    if (typeof window === "undefined") return undefined;
    const saved = pendingReturn;
    if (!saved || saved.expires < Date.now() || saved.account !== account ||
      saved.list !== list || saved.origin !== originKey()) return undefined;
    return saved as Snapshot<T>;
  });

  useLayoutEffect(() => {
    if (!snapshot) return;
    if (pendingReturn === snapshot) clearListReturn();
    // Let the list's restored filters, tab and native route scroll finish first.
    let next = 0;
    const frame = requestAnimationFrame(() => {
      next = requestAnimationFrame(() => {
        if (originKey() === snapshot.origin) window.scrollTo({ top: snapshot.scrollY, behavior: "instant" });
      });
    });
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(next); };
  }, [snapshot]);

  function remember(detailHref: string, value: T) {
    const target = new URL(detailHref, location.origin);
    if (target.origin !== location.origin || !/^\/members\/[^/]+$/.test(target.pathname)) return;
    pendingReturn = {
      account, list, origin: originKey(), detail: target.pathname, value,
      scrollY: window.scrollY, expires: Date.now() + lifetime, visitedDetail: false,
    };
  }

  return { restored: snapshot?.value, remember };
}
