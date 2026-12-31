import { redirect } from "next/navigation";
import { createHash } from "node:crypto";
import { getRoleLabController } from "@/lib/role-lab-server";
import { LocalizedText } from "@/components/language-provider";
import { getRenderNavigation } from "@/lib/supabase/render-navigation";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { YearPlanner } from "./year-planner";

export default async function GroupYearsPage() {
  const { role } = await getRenderNavigation();
  if (role !== "owner" && role !== "admin" && role !== "staff") redirect("/groups");
  const { supabase, user } = await getRequestAuth();
  if (process.env.ROLE_LAB_ENABLED === "true") {
    const controller = await getRoleLabController().catch(() => null);
    if (!controller || !user) redirect("/role-lab");
    const identity = controller.config.identities.find(item => item.authUserId === user.id);
    if (user.id !== controller.token.owner && identity?.role !== role) redirect("/role-lab");
    const scope = createHash("sha256").update(controller.token.nonce + ":" + user.id).digest("hex");
    const { YearPractice } = await import("./year-practice");
    return <main className="main-content management-content">
      <YearPractice key={scope} scope={scope} owner={role === "owner"} draftOnly={role === "staff"} />
    </main>;
  }
  const { data, error } = await supabase.rpc("read_group_year");
  if (error?.code === "42501") redirect("/groups");
  return <main className="main-content management-content">
    {data && !error ? <YearPlanner key={data.revision} initial={data} draftOnly={role === "staff" || data.draftOnly === true} /> :
      <p role="alert"><LocalizedText id="pastoralUnavailable" /></p>}
  </main>;
}
