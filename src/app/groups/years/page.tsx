import { redirect } from "next/navigation";
import { LocalizedText } from "@/components/language-provider";
import { getRenderNavigation } from "@/lib/supabase/render-navigation";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { YearPlanner } from "./year-planner";

export default async function GroupYearsPage() {
  const { role } = await getRenderNavigation();
  if (role !== "owner" && role !== "admin") redirect("/groups");
  const { supabase } = await getRequestAuth();
  const { data, error } = await supabase.rpc("read_group_year");
  if (error?.code === "42501") redirect("/groups");
  return <main className="main-content management-content">
    {data && !error ? <YearPlanner key={data.revision} initial={data} /> :
      <p role="alert"><LocalizedText id="pastoralUnavailable" /></p>}
  </main>;
}
