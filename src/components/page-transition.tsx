"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Changing the note filter must not remount the archive and reset its search.
  const transitionKey = pathname === "/space/notes" ? pathname : `${pathname}?${searchParams.toString()}`;

  return (
    <div className="page-transition" key={transitionKey}>
      {children}
    </div>
  );
}
