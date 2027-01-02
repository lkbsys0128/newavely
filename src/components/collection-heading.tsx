import { TitleHelp } from "@/components/page-help-button";
import type { ReactNode, Ref } from "react";
import { WaveLine } from "./wave-line";

export function CollectionHeading({ title, links, community, eyebrow, children, headingRef }: {
  title: string;
  eyebrow?: string;
  links?: boolean;
  community?: boolean;
  children?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <header className="collection-heading" data-community={community}>
      <div>
        <span lang="en">{eyebrow ?? (links ? "NEWAVE" : community ? "COMMUNITY" : "MY SPACE")}</span>
        <h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{title}<TitleHelp /></h1>
      </div>
      {links && <WaveLine />}
      {children}
    </header>
  );
}
