import type { ReactNode } from "react";

// Use inline inside an existing link, button or label. Its surrounding action remains available.
export function MemberName({ id, name, inline, children, className }: {
  id?: string | null; name: string; inline?: boolean; children?: ReactNode; className?: string;
}) {
  if (!name.trim()) return children ?? name;
  const props = { "data-profile-id": id || undefined, "data-profile-name": name, className };
  return inline ? <span {...props}>{children ?? name}</span>
    : <button {...props} type="button" aria-haspopup="dialog">{children ?? name}</button>;
}
