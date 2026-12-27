import type { Week } from "@/lib/weekly-worship";
import type { worshipAction } from "./actions";

type ScriptUpdate = NonNullable<Parameters<typeof worshipAction>[0]["update"]>;
type Result = Awaited<ReturnType<typeof worshipAction>>;

// Keep the user's original source and text across both requests. Never publish
// a replacement draft or silently adopt a changed announcement digest.
export async function saveAndPublishScript(
  update: ScriptUpdate,
  submit: (value: ScriptUpdate) => Promise<Result>,
  onSaved: (week: Week) => void,
): Promise<Result> {
  if (update.key !== "script" || update.state !== "done" || !update.reviewed) return { error: "mcReview" };
  const saved = await submit({ ...update, state: "review", reviewed: false });
  if ("error" in saved) return saved;
  onSaved(saved.week);
  const task = saved.week.tasks.script;
  if (!task || task.state !== "review" || task.revision !== update.revision + 1 || task.script !== update.script) {
    return { error: "wwConflict" };
  }
  if (saved.week.basis?.script !== update.basis) return { error: "wwChanged" };
  return submit({ ...update, revision: task.revision });
}
