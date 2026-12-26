import type { ReactNode, Ref } from "react";
import { WaveLine } from "./wave-line";

export function CollectionHeading({ title, links, community, children, headingRef }: {
  title: string;
  links?: boolean;
  community?: boolean;
  children?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <header className="collection-heading">
      <div>
        <span lang="en">{links ? "NEWAVE" : community ? "COMMUNITY" : "MY SPACE"}</span>
        <h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{title}</h1>
      </div>
      {links && <WaveLine />}
      {children}
    </header>
  );
}
