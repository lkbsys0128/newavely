import Link from "next/link";
import { ClipboardList, ChevronRight } from "lucide-react";
import { LocalizedText } from "@/components/language-provider";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { isSunday, labels, states, stateLabels, steps, type Step, type Progress } from "@/lib/weekly-worship";
import { cueHref, worshipTeamHomeHref, worshipTeams, type WorshipTeam, type WorshipPreviewParams } from "@/lib/worship-workspaces";
import { WorshipProgressShare } from "./worship-progress-share";
import css from "./worship.module.css";

type Dashboard = { day: string; progress: Record<Step, Progress> };

export async function readSharedWorshipDashboard(): Promise<Dashboard | "forbidden" | "error"> {
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return "forbidden";
    const { data, error } = await supabase.rpc("read_shared_worship_dashboard");
    if (error?.code === "42501") return "forbidden";
    if (error || !data || !isSunday(data.day) || !steps.every(key => states.includes(data.progress?.[key]))) return "error";
    return { day: data.day, progress: Object.fromEntries(steps.map(key => [key, data.progress[key]])) as Dashboard["progress"] };
  } catch { return "error"; }
}

export function SharedWorshipDashboard({ data, teams, preview }: { data: Dashboard; teams: readonly WorshipTeam[]; preview?: WorshipPreviewParams }) {
  const done = steps.filter(key => data.progress[key] === "done").length;
  return <section className={css.board}>
    <div className={css.workspaceHeader}>
      <div className={css.overviewTitle}>
        <h1><LocalizedText id="wwOverview" /></h1>
        <WorshipProgressShare day={data.day} />
      </div>
      <time className={css.date} dateTime={data.day}>{data.day}</time>
    </div>
    <div className={css.workspaceMeta}>
      <Link href={cueHref(data.day, preview)} prefetch={false}><ClipboardList size={18} aria-hidden /><LocalizedText id="cueTitle" /></Link>
      <small><LocalizedText id="wwReadOnly" /></small>
    </div>
    <div className={css.progressCard}>
      <div className={css.summary}><span id="shared-worship-progress"><LocalizedText id="wwProgress" /></span>
        <strong>{done} / {steps.length} <LocalizedText id="wwDone" /></strong></div>
      <progress aria-labelledby="shared-worship-progress" value={done} max={steps.length} />
    </div>
    <section className={css.workspaceSection}>
      <h2><LocalizedText id="wwTaskDetails" /></h2>
      {steps.map(key => <div key={key} className={css.sharedTask}>
        <span className={css.detail}><strong><LocalizedText id={labels[key][0]} /></strong>
          <small><LocalizedText id={labels[key][1]} /></small></span>
        <small className={css.progressState} data-state={data.progress[key]}><LocalizedText id={stateLabels[data.progress[key]]} /></small>
      </div>)}
    </section>
    {teams.length > 0 && <section className={css.workspaceSection}>
      <h2><LocalizedText id="wwTeamPages" /></h2>
      {teams.map(team => <Link key={team} href={worshipTeamHomeHref(team, data.day)} className={css.sharedTask} prefetch={false}>
        <strong><LocalizedText id={worshipTeams[team].title} /></strong><ChevronRight size={16} aria-hidden />
      </Link>)}
    </section>}
  </section>;
}
