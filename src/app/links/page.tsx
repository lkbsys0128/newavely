import { TitleHelp } from "@/components/page-help-button";
import { renderAccess } from "@/lib/supabase/individual-access";
import { LinksPageContent } from "@/components/dashboard";
import { isRegisteredMember } from "@/lib/registration-access";
import type { AppUser } from "@/lib/app-page-data";
import { getPublicLinks, type PublicLink } from "@/lib/public-links";
import { getAnonymousLinks } from "@/lib/anonymous-links";
import { roles, type Role } from "@/lib/rbac";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { getRenderMemberRow } from "@/lib/supabase/current-member-row";

export const dynamic = "force-dynamic";

export default async function LinksPage() {
  let user: Pick<AppUser, "role"> | null = null;
  let importantLinks: PublicLink[] = [];
  let error = "";
  try {
    if (!hasSupabaseEnv()) throw new Error("setup");
    const { supabase, user: authUser } = await getRequestAuth();
    importantLinks = await (authUser ? getPublicLinks(supabase) : getAnonymousLinks());
    if (authUser) {
      const { data: member } = await getRenderMemberRow(supabase, authUser.id);
      if (member && isRegisteredMember(member) && roles.includes(member.role as Role)) {
        user = { role: member.role as Role };
      }
    }
  } catch {
    error = "링크를 불러오지 못했습니다. 잠시 후 다시 확인해주세요.";
  }
  return <main className="main-content">
    {error ? <section className="panel"><h1>링크<TitleHelp /></h1><p role="alert" className="error-message">{error}</p></section>
      : <LinksPageContent delegated={Boolean(user && (await renderAccess()).includes("linkManage"))} user={user} importantLinks={importantLinks} />}
  </main>;
}
