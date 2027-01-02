"use client";

import { usePageReturn } from "@/lib/page-return";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { retainListReturn } from "@/lib/list-return";

export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  usePageReturn(pathname, search);
  useEffect(() => retainListReturn(pathname, search), [pathname, search]);
  // Changing the note filter must not remount the archive and reset its search.
  const transitionKey = pathname === "/space/notes" ? pathname : `${pathname}?${search}`;

  return (
    <div className="page-transition" key={transitionKey}>
      {children}
    </div>
  );
}
