import { Circle, CircleCheck, CircleDashed, Clock3 } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { labels, type Step, type Week } from "@/lib/weekly-worship";
import { worshipTaskStatus } from "@/lib/worship-progress";
import css from "./worship.module.css";

const symbols = { done: CircleCheck, todo: Circle, working: CircleDashed, review: Clock3 };

export function TaskStatus({ status, long }: { status: ReturnType<typeof worshipTaskStatus>; long?: boolean }) {
  const { t } = useLanguage();
  const Icon = symbols[status.state];
  return <span className={css.progressState} data-state={status.state} data-long={long || undefined}>
    <Icon size={14} aria-hidden />{t(status.label)}
  </span>;
}

export function TaskSegments({ tasks, week, current }: { tasks: readonly Step[]; week: Week; current: string }) {
  const { t } = useLanguage();
  return <span className={css.segments} aria-hidden>
    {tasks.map(key => {
      const { state, label } = worshipTaskStatus(week, key, current);
      return <span key={key} data-state={state} data-complete={state === "done"}
        title={t(key === "script" ? "wwScriptText" : labels[key][0]) + " · " + t(label)} />;
    })}
  </span>;
}
