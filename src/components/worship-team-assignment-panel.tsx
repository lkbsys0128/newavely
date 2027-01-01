import { readWorshipTeamAssignments } from "@/lib/supabase/worship-team-access";
import { WorshipTeamAssignmentForm } from "./worship-team-assignment-form";

export async function WorshipTeamAssignmentPanel({ memberId, labels }: { memberId: string; labels: string[] }) {
  const assigned = await readWorshipTeamAssignments(memberId);
  return <WorshipTeamAssignmentForm memberId={memberId} assigned={assigned} labels={labels} />;
}
