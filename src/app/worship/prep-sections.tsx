import type { ReactNode } from "react";
import Link from "next/link";
import { BookOpen, ChevronRight, Mic, Music2, Presentation } from "lucide-react";
import { LocalizedText } from "@/components/language-provider";
import { labels, type Step } from "@/lib/weekly-worship";
import { worshipTeams, type WorshipTeam } from "@/lib/worship-workspaces";
import css from "./worship.module.css";

const owners = [
  { id: "sermon", title: labels.sermon[1], icon: BookOpen, tasks: ["sermon"] },
  { id: "music", ...worshipTeams.music, icon: Music2 },
  { id: "service", ...worshipTeams.service, icon: Presentation },
  { id: "script", title: labels.script[1], icon: Mic, tasks: ["script"] },
] as const;

// The two personal assignments have no team workspace. Only link team
// headings when the current viewer already has access to that team's page.
export function PrepSections({ teamHref, beforeNavigate, isDone, renderTask, shortcut }: {
  teamHref: (team: WorshipTeam) => string | undefined;
  beforeNavigate?: (event: { preventDefault: () => void }) => void;
  isDone: (step: Step) => boolean;
  renderTask: (step: Step) => ReactNode;
  shortcut?: ReactNode;
}) {
  return <section className={css.prepSections}>
    <div className={css.prepHeading}>
      <h2><LocalizedText id="wwTaskDetails" /></h2>
      {shortcut}
    </div>
    <div className={css.prepGroups}>
      {owners.map(({ id, title, icon: Icon, tasks }) => {
        const team = id === "music" || id === "service";
        const href = team ? teamHref(id) : undefined;
        const heading = <>
          <Icon size={17} aria-hidden />
          <LocalizedText id={title} />
          {team && <small>
            <LocalizedText id="wwDone" />
            <span>{tasks.filter(isDone).length} / {tasks.length}</span>
          </small>}
          {href && <ChevronRight size={16} aria-hidden />}
        </>;
        return <section key={id} className={css.prepGroup} data-owner={id}>
          <h3>{href
            ? <Link className={css.ownerTitle} href={href} onNavigate={beforeNavigate} prefetch={false}>{heading}</Link>
            : <div className={css.ownerTitle}>{heading}</div>}
          </h3>
          {tasks.map(renderTask)}
        </section>;
      })}
    </div>
  </section>;
}
