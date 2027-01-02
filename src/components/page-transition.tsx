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
  // In-place filters and date changes must keep search, keyboard focus and editors mounted.
  let transitionKey = pathname === "/space/notes" ? pathname : `${pathname}?${search}`;
  if (pathname === "/calendar" || (pathname === "/design-preview" && searchParams.get("view") === "calendar")) {
    const pageParams = new URLSearchParams(search);
    pageParams.delete("date");
    transitionKey = `${pathname}?${pageParams}`;
  }

  return (
    <div className="page-transition" key={transitionKey}>
      {children}
    </div>
  );
}
