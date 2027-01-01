import { splitCompositeMemberName } from "@/lib/member-names";
import type { ReactNode } from "react";

// Use inline inside an existing link, button or label. Its surrounding action remains available.
export function MemberName({ id, name, inline, children, className }: {
  id?: string | null; name: string; inline?: boolean; children?: ReactNode; className?: string;
}) {
  if (!name.trim()) return children ?? name;
  const display = name.trim().replace(/\s+(형제|자매|목사|장로|집사|간사|순장|팀장)님?$/u, "");
  const lookup = id ? name : splitCompositeMemberName(display).koreanName || display;
  const props = { "data-profile-id": id || undefined, "data-profile-name": lookup, className };
  return inline ? <span {...props}>{children ?? name}</span>
    : <button {...props} type="button" aria-haspopup="dialog">{children ?? name}</button>;
}

// Bulletin and worship assignments may contain several people in one field.
export function MemberNames({ names, inline, freeText }: { names: string; inline?: boolean; freeText?: boolean }) {
  // Guest bylines and department credits are not references to a registered member.
  if (freeText && /외부|초청|초빙|객원|게스트|\bguest\b/i.test(names)) return names;
  return names.split(/(\s*[,·、/＆&]\s*)/u).map((part, index) => index % 2 || !part.trim()
    || (freeText && (part.trim().length > 100 || /(?:팀|부서|위원회|교회|사무실|\bteam|\bministry)$/i.test(part.trim())))
    ? part : <MemberName key={index} name={part} inline={inline} />);
}
