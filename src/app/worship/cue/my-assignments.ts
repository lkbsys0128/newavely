import "server-only";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { worshipCues, worshipCuePeople, type CueSources } from "@/lib/worship-cue";

// The sheet stores display labels, not member IDs. Only return labels already
// visible on this Sunday, and only when the signed-in member is the sole match.
export async function myCueNames(source: CueSources, memberId?: string): Promise<string[]> {
  if (!memberId) return [];
  const labels = worshipCuePeople(worshipCues(source));
  const names = labels.map(label => label.normalize().replace(/\s+(형제|자매|목사|장로|집사|권사|전도사|간사|순장|팀장)님?$/u, ""));
  const candidates = [...new Set([...labels.map(label => label.normalize()), ...names])]
    .filter(name => name.length <= 60 && !/["\\\p{Cc}]/u.test(name));
  if (!candidates.length) return [];
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return [];
    const { data, count, error } = await supabase.rpc("get_member_profile_directory", {}, { count: "exact" })
      .select("id,name").in("name", candidates);
    if (error || !Array.isArray(data) || data.length !== count) return [];
    return labels.filter((label, index) => {
      const exact = data.filter(row => row.name === label.normalize());
      const matches = exact.length ? exact : data.filter(row => row.name === names[index]);
      return matches.length === 1 && matches[0].id === memberId;
    });
  } catch {
    // Personalization must never prevent reading the authorized cue sheet.
    return [];
  }
}
